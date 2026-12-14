import type { GradeScale } from '$lib/types/report-cards';
import type { GradeLevel } from '$lib/types/school';
import type { GradeLevelsPort } from './application/grade-levels';
import type { GradeLevelsPageSlice } from './lib/grade-levels-helpers';
import { academicContext } from '$lib/academic/context.svelte';
import { authSession } from '$lib/auth/session.svelte';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { gradeLevelIdFromUrl } from './lib/grade-levels-helpers';
import {
  readGradeLevelsListFilters,
  writeGradeLevelsListFilters,
} from './lib/grade-levels-list-filters';

const GRADE_LEVELS_VERSION_FAMILIES = [] as const;

const GRADE_LEVELS_PAGE_STATE_KEY = Symbol('grade-levels-page-state');

export type { GradeLevelsPageSlice };

function schoolId(): string {
  return authSession.schoolId ?? academicContext.schools[0]?.id ?? '';
}

export class GradeLevelsPageState {
  private gradingRequest = 0;
  gradingScales = $state<GradeScale[]>([]);
  gradingLevel = $state<GradeLevel | null>(null);
  gradingLoading = $state(false);
  gradingError = $state(false);
  slice = $state<GradeLevelsPageSlice | null>(null);

  readonly filters: ListFiltersState<{ q: string; cycle: string }>;

  private readonly versions = new RouteVersionSnapshot(GRADE_LEVELS_VERSION_FAMILIES);

  constructor(private readonly ports: GradeLevelsPort, private readonly getUrl: () => URL) {
    this.filters = new ListFiltersState(
      {
        getUrl,
        write: writeGradeLevelsListFilters,
        goto: href => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
      },
      () => readGradeLevelsListFilters(getUrl()),
    );
  }

  applySlice(data: GradeLevelsPageSlice) {
    this.slice = data;
    this.versions.markLoaded();
  }

  clear() {
    this.slice = null;
  }

  get selectedId() {
    return gradeLevelIdFromUrl(this.getUrl());
  }

  get selected() {
    const id = this.selectedId;
    if (!id) {
      return undefined;
    }
    return this.gradeLevelById(id);
  }

  gradeLevelById(id: string): GradeLevel | undefined {
    return academicContext.gradeLevelById(id);
  }

  classCountFor(levelId: string): number {
    return academicContext.classes.filter(entry => entry.gradeLevelId === levelId).length;
  }

  queryListPage() {
    return this.ports.queryGradeLevelsListPage(this);
  }

  async refreshSlice() {
    const data = await this.ports.loadGradeLevelsSlice();
    this.applySlice(data);
  }

  async invalidateIfStale() {
    if (!this.versions.isStale()) {
      return;
    }
    await this.refreshSlice();
  }

  async loadGrading(levelId?: string) {
    const request = ++this.gradingRequest;
    const generation = academicContext.scopeGeneration;
    this.gradingLoading = true;
    this.gradingError = false;
    try {
      const [level, scales] = await Promise.all([levelId ? this.ports.getGradeLevels(levelId) : null, this.ports.loadGradeScalesCatalogData(schoolId())]);
      if (request !== this.gradingRequest || generation !== academicContext.scopeGeneration)
        return;
      this.gradingLevel = level ? { ...level, shortName: level.shortName ?? level.name, cycle: level.cycle ?? '' } : null;
      this.gradingScales = scales;
    }
    catch {
      if (request === this.gradingRequest)
        this.gradingError = true;
    }
    finally {
      if (request === this.gradingRequest)
        this.gradingLoading = false;
    }
  }

  async configureGrading(input: { gradeLevelId: string; scaleId: string; expectedScaleRevision?: number; expectedRevision: number; confirmed: boolean; successMessage: string }) {
    const { successMessage, ...configuration } = input;
    const result = await this.ports.runGradeLevelsRouteMutation({
      request: () => this.ports.configureGrading({ ...configuration, academicYearId: academicContext.yearId, requestId: this.ports.newId() }),
      successMessage,
      onSuccess: async () => {
        await this.loadGrading(input.gradeLevelId);
        await this.ports.refreshAppShellData();
      },
    });
    return result !== null;
  }

  async retryGrading(levelId: string, revision: number) {
    await this.ports.runGradeLevelsRouteMutation({
      request: () => this.ports.retryGrading({ gradeLevelId: levelId, academicYearId: academicContext.yearId, expectedRevision: revision, requestId: this.ports.newId() }),
      onSuccess: () => this.loadGrading(levelId),
    });
  }

  async saveGradeLevel(input: {
    id?: string;
    name: string;
    shortName: string;
    cycle: string;
    order: number;
    successMessage?: string;
  }): Promise<boolean> {
    const sid = schoolId();
    if (!sid) {
      return false;
    }

    const id = input.id ?? this.ports.newId();
    const entity = {
      id,
      schoolId: sid,
      name: input.name.trim(),
      shortName: input.shortName.trim(),
      cycle: input.cycle.trim() || null,
      order: input.order,
    };

    const result = await this.ports.runGradeLevelsRouteMutation({
      request: () => this.ports.configureGradeLevel(entity),
      successMessage: input.successMessage,
      onSuccess: async () => {
        await this.ports.refreshAppShellData();
        await this.refreshSlice();
      },
    });
    return result !== null;
  }

  async deleteGradeLevel(input: {
    gradeLevelId: string;
    successMessage?: string;
  }): Promise<boolean> {
    const result = await this.ports.runGradeLevelsRouteMutation({
      request: () => this.ports.deleteGradeLevels({ id: input.gradeLevelId }),
      successMessage: input.successMessage,
      onSuccess: async () => {
        await this.ports.refreshAppShellData();
        await this.refreshSlice();
      },
    });
    return result !== null;
  }
}

export function setGradeLevelsPageState(state: GradeLevelsPageState) {
  setContext(GRADE_LEVELS_PAGE_STATE_KEY, state);
}

export function getGradeLevelsPageState() {
  return getContext<GradeLevelsPageState>(GRADE_LEVELS_PAGE_STATE_KEY);
}
