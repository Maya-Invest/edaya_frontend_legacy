import type { AnnualReportResult, AnnualReportReview } from '$lib/application/annual-report';
import type { StudentReports } from '../application/reports';
import type { StudentDetailHost } from '../lib/student-detail-host';
import { annualReportPublicationReady } from '$lib/application/annual-report';
import { reportCommands, ReportOperations } from '$lib/application/report-cards';

export interface AnnualReportSelection {
  studentId: string;
  targetId: string;
  sourceIds: string[];
  weights: Record<string, number>;
}

export class AnnualReportCardState {
  results = $state<AnnualReportResult[]>([]);
  studentId = $state('');
  private generation = 0;
  private requestVersion = 0;
  private scope = $state('');
  private readonly commands;
  private readonly operations = new ReportOperations();
  constructor(private readonly getPage: () => StudentDetailHost, private readonly port: StudentReports) {
    this.commands = reportCommands(port);
  }

  private identity(studentId: string) { return JSON.stringify([this.generation, this.port.identity(), studentId]); }
  private run<T>(studentId: string, periodId: string, work: (current: () => boolean) => Promise<T>) {
    const identity = this.identity(studentId);
    return this.operations.run(JSON.stringify([identity, periodId]), () => identity === this.identity(studentId) && this.isCurrent(studentId), work);
  }

  seed(studentId: string, results: AnnualReportResult[]) {
    this.requestVersion++;
    this.studentId = studentId;
    this.scope = this.identity(studentId);
    this.results = results;
  }

  isCurrent(studentId: string) { return this.studentId === studentId && this.scope === this.identity(studentId); }
  private async reload(studentId: string) {
    if (!this.isCurrent(studentId))
      return;
    await this.refresh(studentId);
  }

  clear() {
    this.operations.clear();
    this.generation++;
    this.requestVersion++;
    this.scope = '';
    this.results = [];
    this.studentId = '';
  }

  canAccess(studentId: string) {
    return this.port.any(['REPORT_CARD_GENERATE', 'REPORT_CARD_PUBLISH'], { classId: this.getPage().findStudent(studentId)?.classId });
  }

  get periods() {
    return this.port.periods()
      .toSorted((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
  }

  async refresh(studentId: string, signal?: AbortSignal) {
    if (!this.port.any(['REPORT_CARD_READ', 'REPORT_CARD_GENERATE', 'REPORT_CARD_PUBLISH'], { studentId, classId: this.getPage().findStudent(studentId)?.classId })) {
      this.clear();
      return;
    }
    const captured = this.identity(studentId);
    const version = ++this.requestVersion;
    const results = await this.port.annual(studentId, this.periods.map(period => period.id), signal);
    signal?.throwIfAborted();
    if (version !== this.requestVersion || captured !== this.identity(studentId))
      throw new DOMException('Context changed', 'AbortError');
    this.seed(studentId, results);
  }

  async generate(selection: AnnualReportSelection) {
    const { studentId, targetId } = selection;
    const response = await this.run(studentId, targetId, current => this.port.mutate({
      current,
      request: () => this.commands.generate(studentId, targetId, this.results.find(result => result.periodId === targetId)?.id, { source: 'report_cards', sourcePeriodIds: selection.sourceIds, periodWeightsByPeriodId: selection.weights }),
      versionKeys: ['reportCards', 'students'],
      successMessage: this.port.message('reportCards.annual.generated'),
      onSuccess: () => this.reload(studentId),
    }));
    return response !== null;
  }

  async publish(result: AnnualReportReview) {
    const response = await this.run(result.studentId, result.periodId, current => this.port.mutate({
      current,
      request: () => this.commands.publish(result.id, result.studentId, result.periodId, result),
      versionKeys: ['reportCards', 'students', 'documents'],
      successMessage: this.port.message('reportCards.annual.published'),
      onSuccess: () => this.reload(result.studentId),
    }));
    return response !== null;
  }

  readyForPublication(result: AnnualReportReview) { return this.isCurrent(result.studentId) && annualReportPublicationReady(this.periods, this.results, result); }

  async issue(result: AnnualReportReview) {
    if (!this.readyForPublication(result) || result.status !== 'published')
      return false;
    const response = await this.run(result.studentId, result.periodId, () => this.port.issue({
      templateKey: 'annual-report-card.v1',
      sourceId: result.id,
      studentId: result.studentId,
      classGroupId: result.classGroupId,
      academicYearId: this.port.year(),
      locale: this.port.language(),
      successMessage: this.port.message('documents.toastRequested'),
    }));
    return response !== null && response.status !== 'failed';
  }
}
