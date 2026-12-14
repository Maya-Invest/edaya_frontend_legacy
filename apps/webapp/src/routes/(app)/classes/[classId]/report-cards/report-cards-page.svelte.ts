import type { ReportCardResult } from '$lib/types/report-cards';
import type { ClassReports, ReportPupil, ReportRosterSelection } from './application/reports';
import { ReportOperations } from '$lib/application/report-cards';
import { readClassReportCardListFilters } from '$lib/list/list-url-filters';
import { ScopedCursorList } from '$lib/list/scoped-cursor-list.svelte';
import { getContext, setContext } from 'svelte';
import { classReportService } from './application/reports';
import { reportCardDetailIdFromUrl, reportCardsClassIdFromUrl } from './lib/report-cards-helpers';
import { queryReportCardsListPage } from './lib/report-cards-queries';

const REPORT_CARDS_PAGE_STATE_KEY = Symbol('report-cards-page-state');

export class ReportCardsPageState {
  private readonly versions;
  private readonly service;
  private readonly operations = new ReportOperations();
  private disposed = false;
  private readVersion = 0;
  constructor(private readonly getUrl: () => URL, private readonly port: ClassReports) {
    this.versions = port.versions();
    this.service = classReportService(port);
  }

  get performWriteReportSectionComments() { return this.port.writeSections; }
  get performRequestDocumentIssuance() { return this.port.issue; }
  get performWriteHomeroomReportComment() { return this.port.writeHomeroom; }
  get scope() { return this.port.identity(); }
  get shellReady() { return this.port.ready(); }
  dispose() {
    this.disposed = true;
    this.readVersion++;
    this.operations.clear();
    this.list.clear();
    this.detail = undefined;
  }

  private get selection(): ReportRosterSelection {
    return { scope: this.scope, classId: reportCardsClassIdFromUrl(this.getUrl()) ?? '', periodId: this.port.period(), filters: readClassReportCardListFilters(this.getUrl()) };
  }

  readonly list = new ScopedCursorList<ReportRosterSelection, ReportPupil, { missingValues: boolean; missingGrading: boolean }>(
    () => this.selection,
    () => {
      this.readVersion++;
      this.detail = undefined;
      this.detailRevision++;
    },
    (selection, cursor, signal) => this.service.read(selection, cursor, signal),
    (selection): Promise<ReportPupil[]> => {
      const key = this.list.key;
      return this.service.all(selection, () => !this.disposed && key === this.list.key);
    },
  );

  private detail = $state.raw<{ key: string; result: ReportCardResult; name?: string }>();
  detailRevision = $state(0);
  get selectedId() { return reportCardDetailIdFromUrl(this.getUrl()); }
  get detailScope() {
    const { scope, classId, periodId } = this.selection;
    return JSON.stringify([scope, classId, periodId, this.selectedId]);
  }

  get selected() { return this.detail?.key === this.detailScope ? this.detail.result : undefined; }

  async loadDetail(signal: AbortSignal) {
    const { classId, periodId } = this.selection;
    const id = this.selectedId;
    const key = this.detailScope;
    this.detail = undefined;
    const version = ++this.readVersion;
    const current = () => version === this.readVersion && key === this.detailScope;
    if (this.disposed || !id || !periodId)
      return false;
    try {
      const result = await this.port.detail(id, classId, periodId, signal);
      signal.throwIfAborted();
      if (!result || !current())
        return false;
      const name = this.list.current?.items.find(row => row.id === result.studentId)?.name || await this.port.name(result.studentId, signal);
      signal.throwIfAborted();
      if (!current())
        return false;
      this.detail = { key, result, name };
      return true;
    }
    catch (error) {
      if (!current() || this.port.unavailable(error))
        return false;
      throw error;
    }
  }

  studentFor(id: string) {
    if (this.selected?.studentId === id && this.detail?.name)
      return { id, name: this.detail.name };
    return this.list.current?.items.find(row => row.id === id);
  }

  selectedResult(classId: string, resultId: string) {
    return this.selected?.classId === classId && this.selected?.id === resultId ? this.selected : undefined;
  }

  patchResult(id: string, patch: Partial<ReportCardResult>) {
    if (this.detail && this.selected?.id === id)
      this.detail = { ...this.detail, result: { ...this.selected, ...patch } };
  }

  queryListPage() { return queryReportCardsListPage(this); }
  async refreshList(signal?: AbortSignal) {
    if (this.disposed)
      return;
    const snapshot = this.versions.capture();
    if (await this.list.refresh(signal))
      this.versions.markLoaded(snapshot);
  }

  async invalidateIfStale() {
    if (this.versions.hasLoaded() && this.versions.isStale()) {
      this.detailRevision++;
      await this.refreshList();
    }
  }

  private async refreshResults(classId: string) {
    if (this.selection.classId !== classId)
      return;
    this.detailRevision++;
    await this.refreshList();
  }

  private run<T>(operation: string, work: (current: () => boolean) => Promise<T>) {
    const key = this.list.key;
    return this.operations.run(JSON.stringify([key, operation]), () => !this.disposed && key === this.list.key, work);
  }

  async generateForStudent(input: { studentId: string; successMessage?: string }) {
    const { classId, periodId } = this.selection;
    if (!periodId || !classId)
      return false;
    const result = await this.run(`generate:${input.studentId}`, current => this.port.mutate({
      current,
      request: async () => {
        await this.service.generate(input.studentId, periodId);
        return true;
      },
      successMessage: input.successMessage,
      versionKeys: ['reportCards'],
      onSuccess: () => this.refreshResults(classId),
    }));
    return result === true;
  }

  async generateForClass(input: { classId: string; successMessage?: string }) {
    const { periodId, classId } = this.selection;
    if (!periodId || classId !== input.classId)
      return null;
    return this.run('class', current => this.port.mutate({
      current,
      request: async () => {
        const pending = await this.list.export({ filters: { q: '', status: 'none' } });
        return this.service.generateMissing(pending, periodId, current);
      },
      successMessage: input.successMessage,
      versionKeys: ['reportCards'],
      onSuccess: () => this.refreshResults(classId),
    }));
  }

  async exportPublished(classId: string, successMessage: string) {
    const { periodId } = this.selection;
    if (periodId && classId === this.selection.classId)
      await this.run('export', current => this.service.exportPublished(classId, periodId, successMessage, current));
  }

  async publishResult(input: { reviewedRevision?: boolean; resultId: string; successMessage?: string }) {
    const { classId, periodId } = this.selection;
    if (!periodId || !classId)
      return false;
    const result = await this.run(`publish:${input.resultId}`, async (current) => {
      const existing = this.selectedResult(classId, input.resultId) ?? await this.port.mutate({
        current,
        request: () => this.port.detail(input.resultId, classId, periodId),
        versionKeys: [],
      });
      if (!existing || !current() || (existing.revisedDraft && !input.reviewedRevision))
        return false;
      return this.port.mutate({
        current,
        request: () => this.service.publish(existing, periodId, input.reviewedRevision),
        successMessage: input.successMessage,
        versionKeys: ['reportCards'],
        onSuccess: () => this.refreshResults(classId),
      });
    });
    return result === true;
  }
}

export function setReportCardsPageState(state: ReportCardsPageState) {
  setContext(REPORT_CARDS_PAGE_STATE_KEY, state);
}

export function getReportCardsPageState() {
  return getContext<ReportCardsPageState>(REPORT_CARDS_PAGE_STATE_KEY);
}
