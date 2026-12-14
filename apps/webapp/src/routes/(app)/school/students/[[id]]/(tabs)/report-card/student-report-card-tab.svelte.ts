import type { PageLoadMeta } from '$lib/page/load-state';
import type { GradeScale, ReportCardResult } from '$lib/types/report-cards';
import type { StudentReports } from '../../../application/reports';
import type { StudentDetailHost } from '../../../lib/student-detail-host';
import type { PageQueryRequest } from '../../../lib/student-page-status';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { reportCommands, ReportOperations } from '$lib/application/report-cards';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveStudentPageLoad } from '../../../lib/student-page-status';
import { AnnualReportCardState } from '../../annual-report-card-state.svelte';
import { reportPublicationBlocked } from './report-selection';

const STUDENT_REPORT_CARD_TAB_KEY = Symbol('student-report-card-tab');

export interface StudentReportCardTabSlice {
  studentId: string;
  reportCardResults: ReportCardResult[];
  gradeScales: GradeScale[];
}

export type StudentReportCardTabSeed = Partial<Omit<StudentReportCardTabSlice, 'studentId'>>;

function emptySlice(studentId: string): StudentReportCardTabSlice {
  return {
    studentId,
    reportCardResults: [],
    gradeScales: [],
  };
}

export class StudentReportCardTabState {
  private readonly versionedQuery;
  private readonly commands;
  private readonly operations = new ReportOperations();
  readonly annual;
  invalidateIfStale = () => this.versionedQuery.invalidateIfStale();
  get performWriteReportSectionComments() { return this.port.writeSections; }
  get performRequestDocumentIssuance() { return this.port.issue; }
  get performWriteHomeroomReportComment() { return this.port.writeHomeroom; }

  slice = $state<StudentReportCardTabSlice | null>(null);

  private generation = 0;
  private requestVersion = 0;
  private currentUrl?: URL;
  private loadedIdentity = $state('');
  private loadStatus = $state<PageLoadMeta>({ status: 'loading' });
  constructor(private readonly getPage: () => StudentDetailHost, private readonly port: StudentReports) {
    this.annual = new AnnualReportCardState(getPage, port);
    this.versionedQuery = new VersionedRouteQuery(port.versions());
    this.commands = reportCommands(port);
  }

  private identity(studentId: string) { return JSON.stringify([this.generation, this.port.identity(), studentId]); }
  private run(studentId: string, periodId: string, request: () => Promise<unknown>, errorMessage?: string) {
    const identity = this.identity(studentId);
    return this.operations.run(JSON.stringify([identity, periodId]), () => identity === this.identity(studentId) && this.loadedIdentity === identity, current =>
      this.port.mutate({
        current,
        request: async () => {
          await request();
          return true;
        },
        errorMessage,
        versionKeys: ['students', 'reportCards'],
        onSuccess: () => this.refreshResults(studentId),
      }));
  }

  cacheKey = (url: URL) => `${url.pathname}:${this.identity(studentDetailIdFromPathname(url.pathname) ?? '')}`;
  statusFor(studentId: string): PageLoadMeta {
    if (!this.port.allowed('REPORT_CARD_READ', { studentId, classId: this.getPage().findStudent(studentId)?.classId }))
      return { status: 'denied' };
    return this.loadedIdentity === this.identity(studentId) ? this.loadStatus : { status: 'loading' };
  }

  clear() {
    this.operations.clear();
    this.generation++;
    this.requestVersion++;
    this.currentUrl = undefined;
    this.loadedIdentity = '';
    this.versionedQuery.clear();
    this.annual.clear();
    this.slice = null;
  }

  seed(studentId: string, data: StudentReportCardTabSeed) {
    if (!this.slice || this.slice.studentId !== studentId) {
      this.slice = { ...emptySlice(studentId), ...data, studentId };
      return;
    }
    this.slice = { ...this.slice, ...data, studentId };
  }

  private forStudent(studentId: string) {
    return this.loadedIdentity === this.identity(studentId) && this.slice?.studentId === studentId ? this.slice : null;
  }

  reportCardResultsFor(studentId: string) {
    return this.forStudent(studentId)?.reportCardResults ?? [];
  }

  reportCardScalesFor(studentId: string) {
    return this.forStudent(studentId)?.gradeScales ?? [];
  }

  async refreshResults(studentId: string) {
    if (this.currentUrl && studentDetailIdFromPathname(this.currentUrl.pathname) === studentId)
      await this.query()(this.currentUrl);
  }

  query() {
    return this.versionedQuery.track(async (url: URL, request?: PageQueryRequest): Promise<PageLoadMeta> => {
      const studentId = studentDetailIdFromPathname(url.pathname);
      this.currentUrl = url;
      const version = ++this.requestVersion;
      const identity = studentId ? this.identity(studentId) : '';
      this.loadStatus = { status: this.loadedIdentity === identity && this.loadStatus.status === 'ready' ? 'refreshing' : 'loading' };
      if (this.loadedIdentity !== identity) {
        this.slice = null;
        this.annual.clear();
      }
      this.loadedIdentity = identity;
      if (!studentId || !this.port.allowed('REPORT_CARD_READ', { studentId, classId: this.getPage().findStudent(studentId)?.classId })) {
        this.slice = null;
        this.annual.clear();
        return this.loadStatus = { status: 'denied' };
      }
      const result = await resolveStudentPageLoad(url, {
        empty: () => ({}),
        errorMessage: this.port.message('dataState.errorDefault'),
        load: async (signal) => {
          const data = await this.port.student(studentId, this.port.year(), this.port.periods().map(period => period.id), signal);
          signal.throwIfAborted();
          if (version !== this.requestVersion || identity !== this.identity(studentId))
            throw new DOMException('Context changed', 'AbortError');
          this.seed(studentId, { reportCardResults: data.results });
          this.annual.seed(studentId, data.raw);
          return {};
        },
        hasItems: () => true,
      }, request);
      if (version === this.requestVersion && identity === this.identity(studentId) && !request?.signal.aborted)
        this.loadStatus = result;
      return result;
    });
  }

  async generateReportCard(studentId: string, periodId: string): Promise<boolean> {
    const page = this.getPage();
    const student = page.findStudent(studentId);
    const slice = this.forStudent(studentId);
    if (!periodId || !student || !slice || !this.port.periods().some(period => period.id === periodId) || !this.port.allowed('REPORT_CARD_GENERATE', { studentId, classId: slice.reportCardResults.find(result => result.academicPeriodId === periodId)?.classId || student.classId }))
      return false;

    const existing = slice.reportCardResults.find(result => result.academicPeriodId === periodId);
    if (existing?.status === 'published' && !this.port.allowed('REPORT_CARD_PUBLISH', { studentId, classId: existing.classId }))
      return false;
    return await this.run(studentId, periodId, () => this.commands.generate(studentId, periodId, existing?.id), this.port.message('dataState.errorDefault')) === true;
  }

  async publishReportCard(input: {
    resultId: string;
    studentId: string;
    periodId: string;
    reviewedRevision?: boolean;
  }): Promise<boolean> {
    const existing = this.forStudent(input.studentId)?.reportCardResults.find(r => r.id === input.resultId);
    const reviewed = input.reviewedRevision ? existing?.revisedDraft : existing;
    if (!reviewed || reviewed.status === 'published' || reportPublicationBlocked(reviewed) || !this.port.allowed('REPORT_CARD_PUBLISH', { studentId: input.studentId, classId: reviewed.classId }))
      return false;

    return await this.run(input.studentId, input.periodId, () => this.commands.publish(input.resultId, input.studentId, input.periodId, reviewed)) === true;
  }
}

export function setStudentReportCardTabState(state: StudentReportCardTabState) {
  setContext(STUDENT_REPORT_CARD_TAB_KEY, state);
}

export function getStudentReportCardTabState() {
  return getContext<StudentReportCardTabState>(STUDENT_REPORT_CARD_TAB_KEY);
}
