import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { GradeScale } from '$lib/types/report-cards';
import type { ConfigureScale, gradeScaleService } from './application/scales';
import type { GradeScalesPageSlice } from './lib/grade-scales-helpers';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { readGradeScaleListFilters, writeGradeScaleListFilters } from '$lib/list/list-url-filters';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { queryGradeScalesListPage } from './lib/grade-scales-queries';

const GRADE_SCALES_VERSION_FAMILIES = ['reportCards'] as const satisfies readonly EntityVersionKey[];

const GRADE_SCALES_PAGE_STATE_KEY = Symbol('grade-scales-page-state');

export type { GradeScalesPageSlice };

export interface ScalesDependencies {
  identity: () => string;
  replace: (href: string) => void;
  service: ReturnType<typeof gradeScaleService>;
}

export class GradeScalesPageState {
  slice = $state<GradeScalesPageSlice | null>(null);

  readonly filters: ListFiltersState<{ q: string }>;

  private readonly versions = new RouteVersionSnapshot(GRADE_SCALES_VERSION_FAMILIES);

  private revision = 0;
  private lifecycle = 0;

  constructor(private readonly getUrl: () => URL, private readonly dependencies: ScalesDependencies) {
    this.filters = new ListFiltersState(
      {
        getUrl,
        manualDisposal: true,
        write: writeGradeScaleListFilters,
        goto: dependencies.replace,
      },
      () => readGradeScaleListFilters(getUrl()),
    );
  }

  applySlice(data: GradeScalesPageSlice) {
    this.revision++;
    this.slice = data;
    this.versions.markLoaded();
  }

  load() {
    return this.dependencies.service.load();
  }

  dispose() {
    this.filters.dispose();
    this.clear();
  }

  clear() {
    this.revision++;
    this.lifecycle++;
    this.slice = null;
  }

  get scales() {
    return this.slice?.scales ?? [];
  }

  upsertScale(scale: GradeScale) {
    if (!this.slice) {
      return;
    }
    this.slice = {
      ...this.slice,
      scales: [scale, ...this.slice.scales.filter(entry => entry.id !== scale.id)],
    };
  }

  removeScale(id: string) {
    if (!this.slice) {
      return;
    }
    this.slice = {
      ...this.slice,
      scales: this.slice.scales.filter(scale => scale.id !== id),
    };
  }

  scaleFor(id: string) {
    return this.scales.find(scale => scale.id === id);
  }

  queryListPage() {
    return queryGradeScalesListPage(this);
  }

  async refreshSlice(options?: { keepCurrentOnEmpty?: boolean }) {
    try {
      const revision = ++this.revision;
      const identity = this.dependencies.identity();
      const data = await this.load();
      if (revision !== this.revision || identity !== this.dependencies.identity())
        return;
      if (options?.keepCurrentOnEmpty && data.scales.length === 0 && this.scales.length > 0) {
        return;
      }
      this.applySlice(data);
    }
    catch {
      // Keep the current row if reload fails after a persisted write.
    }
  }

  async invalidateIfStale() {
    if (!this.versions.isStale()) {
      return;
    }
    await this.refreshSlice();
  }

  configureScale(input: ConfigureScale) {
    const lifecycle = this.lifecycle;
    const identity = this.dependencies.identity();
    return this.dependencies.service.configure(input, () => lifecycle === this.lifecycle && identity === this.dependencies.identity(), (saved) => {
      this.revision++;
      if (saved)
        this.upsertScale(saved);
      else
        this.removeScale(input.id);
    });
  }
}

export function setGradeScalesPageState(state: GradeScalesPageState) {
  setContext(GRADE_SCALES_PAGE_STATE_KEY, state);
}

export function getGradeScalesPageState() {
  return getContext<GradeScalesPageState>(GRADE_SCALES_PAGE_STATE_KEY);
}
