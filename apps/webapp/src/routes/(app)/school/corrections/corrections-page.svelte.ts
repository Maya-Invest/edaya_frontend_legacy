import type { components } from '$lib/api/schema';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { createCorrections, Decision } from './application/service';
import { resolvePageLoad } from '$lib/queries/page-status';
import { SvelteSet } from 'svelte/reactivity';

export type CorrectionItem = components['schemas']['TeacherCorrectionsResponse']['items'][number];
export type CorrectionDetail = components['schemas']['TeacherCorrectionDetailResponse'];
export interface CorrectionDependencies {
  scope: { scopeGeneration: number; periodId?: string | null };
  error: (message: string) => void;
  service: ReturnType<typeof createCorrections>;
  retry: (request: () => Promise<unknown>) => Promise<unknown>;
  mutate: (options: { request: () => Promise<boolean>; apply: () => void; rollback: () => void; successMessage: string }) => Promise<boolean | null>;
}

export class CorrectionsPageState {
  constructor(private readonly dependencies: CorrectionDependencies) {}

  private disposed = false;
  private readGeneration = 0;
  dispose() {
    this.disposed = true;
    this.readGeneration++;
    this.listGeneration++;
    this.listInput = null;
    this.listKey = null;
    this.items = [];
    this.detail = null;
    this.total = 0;
    this.loadingMore = false;
    this.listLoading = false;
  }

  items = $state<CorrectionItem[]>([]);
  detail = $state<CorrectionDetail | null>(null);
  filters = $state<components['schemas']['TeacherCorrectionsResponse']['filters']>({ classes: [], teachers: [], students: [] });
  total = $state(0);
  listLoading = $state(false);
  loadingMore = $state(false);
  loadMoreError = $state(false);
  private offset = $state(0);
  private listKey = $state<string | null>(null);
  get hasLoadedList() { return this.listKey !== null; }
  private listInput: Omit<components['schemas']['ListTeacherCorrectionsQuery'], 'offset' | 'limit'> | null = null;
  private listGeneration = 0;
  get hasMore() {
    return this.offset < this.total && !this.loadMoreError;
  }

  async loadMore() {
    if (this.listLoading || this.loadingMore || !this.hasMore || !this.listInput)
      return;
    const generation = this.listGeneration;
    const scope = this.dependencies.scope.scopeGeneration;
    this.loadingMore = true;
    try {
      const response = await this.dependencies.service.list({ ...this.listInput, offset: this.offset, limit: this.limit });
      if (generation !== this.listGeneration || scope !== this.dependencies.scope.scopeGeneration)
        return;
      const seen = new SvelteSet(this.items.map(item => item.id));
      this.items = [...this.items, ...response.items.filter(item => !seen.has(item.id))];
      this.offset += response.items.length;
      this.total = response.total;
      if (response.items.length === 0)
        this.offset = response.total;
    }
    catch {
      if (generation === this.listGeneration && scope === this.dependencies.scope.scopeGeneration) {
        this.loadMoreError = true;
        this.dependencies.error('Impossible de charger les corrections.');
      }
    }
    finally {
      if (generation === this.listGeneration)
        this.loadingMore = false;
    }
  }

  readonly limit = 25;
  async retryDocument(issuanceId: string): Promise<boolean> {
    return await this.dependencies.retry(() => this.dependencies.service.retry(issuanceId)) !== null;
  }

  async decide(decision: Decision, reason: string, confirmed: boolean, translate: (key: string) => string): Promise<boolean> {
    const detail = this.detail;
    if (!detail)
      return false;
    const previous = this.items;
    const total = this.total;
    const generation = this.listGeneration;
    const scope = this.dependencies.scope.scopeGeneration;
    const result = await this.dependencies.mutate({
      request: () => this.dependencies.service.decide(detail.correction, decision, reason, confirmed),
      apply: () => {
        this.items = this.items.filter(item => item.id !== detail.correction.id);
        this.total = Math.max(0, total - 1);
      },
      rollback: () => {
        if (generation !== this.listGeneration || scope !== this.dependencies.scope.scopeGeneration)
          return;
        this.items = previous;
        this.total = total;
      },
      successMessage: translate(`marks.${decision === 'withdraw' ? 'withdrawn' : decision === 'publish' ? 'published' : decision === 'approve' && detail.correction.workflow === 'report_comments' ? 'approved_pending_publication' : decision === 'approve' ? 'approved' : 'rejected'}`),
    });
    return result !== null;
  }

  query = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
    empty: () => ({}),
    load: async (signal) => {
      if (this.disposed)
        return {};
      const read = ++this.readGeneration;
      const scope = this.dependencies.scope.scopeGeneration;
      const workflow = url.searchParams.get('workflow') || undefined;
      const correctionId = url.searchParams.get('correction');
      const input = {
        workflow: workflow as components['schemas']['ListTeacherCorrectionsQuery']['workflow'],
        status: (url.searchParams.get('status') || 'pending') as components['schemas']['ListTeacherCorrectionsQuery']['status'],
        classGroupId: url.searchParams.get('classGroupId') || undefined,
        teacherSubjectId: url.searchParams.get('teacherSubjectId') || undefined,
        studentId: url.searchParams.get('studentId') || undefined,
        search: url.searchParams.get('search') || undefined,
        from: url.searchParams.get('from') ? `${url.searchParams.get('from')}T00:00:00.000Z` : undefined,
        to: url.searchParams.get('to') ? `${url.searchParams.get('to')}T23:59:59.999Z` : undefined,
        periodId: workflow === 'grades' || workflow === 'report_comments' ? this.dependencies.scope.periodId || undefined : undefined,
      };
      const key = JSON.stringify([this.dependencies.scope.scopeGeneration, input, url.searchParams.get('refresh')]);
      const reload = key !== this.listKey;
      if (reload) {
        this.listGeneration += 1;
        this.listLoading = true;
        this.listKey = null;
        this.listInput = null;
        this.loadingMore = false;
        this.loadMoreError = false;
        this.offset = 0;
        this.items = [];
        this.total = 0;
      }
      const generation = this.listGeneration;
      try {
        const [response, detail] = await Promise.all([
          reload ? this.dependencies.service.list({ ...input, offset: 0, limit: this.limit }) : Promise.resolve(null),
          correctionId ? this.dependencies.service.get({ correctionId }) : Promise.resolve(null),
        ]);
        signal.throwIfAborted();
        if (read !== this.readGeneration || scope !== this.dependencies.scope.scopeGeneration)
          return {};
        if (response) {
          this.listKey = key;
          this.listInput = input;
          this.offset = response.items.length;
          this.items = response.items;
          this.filters = response.filters;
          this.total = response.total;
        }
        this.detail = detail;
        return {};
      }
      finally {
        if (generation === this.listGeneration)
          this.listLoading = false;
      }
    },
    hasItems: () => this.total > 0 || this.detail !== null,
    errorMessage: 'Impossible de charger les corrections.',
  }, request);
}
