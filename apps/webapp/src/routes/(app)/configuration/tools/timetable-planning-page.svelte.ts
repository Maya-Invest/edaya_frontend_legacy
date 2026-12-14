import type { GenerateSchoolResult } from '$lib/api/mutations/timetable-generation.mutations';
import type { components } from '$lib/api/schema';
import type { TimetablePlacementOverrides } from '$lib/scheduling/timetable-placement-parameters';
import type { ClassNode } from '$lib/types/school';
import type { TimetablePlanningPort } from './application/timetable-planning';
import type { TimetableMutationResult } from './lib/timetable-generation-errors';
import { listAllEntityPagesByIds, listAllEntityPagesForIdFilters } from '$lib/api/entity-list-filters';
import { academicYearPlanningRange } from '$lib/api/planning-data';
import { teacherNameForClassSubject } from '$lib/api/teacher-display';
import { formatDateInput } from '$lib/date/format';
import { catalogSubjectName } from '$lib/i18n/catalog-label';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import {
  buildTimetablePlacementParameters,

} from '$lib/scheduling/timetable-placement-parameters';
import {
  parseTimetableGenerationError,
  timetableErrorMessage,

} from './lib/timetable-generation-errors';
import {
  selectedTimetableClasses,
  sortTimetableClasses,

} from './timetable-planning';

export type TimetableGenerationOptions = components['schemas']['TimetableGenerationOptions'];
export type ClassSubject = components['schemas']['ClassSubject'];
export type { TimetableGenerationError, TimetableMutationResult } from './lib/timetable-generation-errors';

export interface TimetablePlanningRow {
  classGroup: ClassNode;
  placementCount: number | null;
  unmetWorkloadCount: number | null;
}

export class TimetablePlanningPageState {
	constructor(private readonly ports: TimetablePlanningPort) {}

  private readonly versions = new RouteVersionSnapshot(['planning', 'subjects', 'teachers', 'school', 'periodDefinitions']);

  private activeScope: string | undefined;
  private generation = 0;

  open(scope: string) {
    this.activeScope = scope;
    this.generationResult = null;
    this.resetRange();
    void this.load().catch(() => { /* The open form presents the load error. */ });
  }

  close() {
    ++this.generation;
    this.activeScope = undefined;
    this.classSubjects = [];
    this.subjectLabels = {};
    this.teacherLabelsByClassSubjectId = {};
    this.loadStatus = 'idle';
  }

  async invalidateIfStale() {
    if (!this.activeScope || this.loadStatus === 'loading' || !this.versions.hasLoaded() || !this.versions.isStale() || this.busy)
      return;
    try {
      await this.load();
    }
    catch { /* Keep stale for the next visit; PageQuery owns first-paint errors. */ }
  }

  classSubjects = $state<ClassSubject[]>([]);
  subjectLabels = $state<Record<string, string>>({});
  teacherLabelsByClassSubjectId = $state<Record<string, string>>({});
  generationResult = $state<GenerateSchoolResult | null>(null);
  busy = $state(false);
  generationPhase = $state<'idle' | 'generating' | 'refreshing'>('idle');
  loadStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
  loadError = $state('');
  activeRange = $state<{ startDate: string; endDate: string } | null>(null);

  get academicYearRange() {
    return academicYearPlanningRange(this.ports.academicContext.year);
  }

  get range() {
    if (this.activeRange) {
      return this.activeRange;
    }
    const period = this.ports.academicContext.period;
    const year = this.ports.academicContext.year;
    return {
      startDate: formatDateInput(period?.startDate ?? year?.startDate),
      endDate: formatDateInput(period?.endDate ?? year?.endDate),
    };
  }

  resetRange() {
    this.activeRange = null;
  }

  get classes() {
    return sortTimetableClasses(
      this.ports.academicContext.classes.filter(row => row.academicYearId === this.ports.academicContext.yearId),
      this.ports.academicContext.gradeLevels,
    );
  }

  get rows(): TimetablePlanningRow[] {
    return this.classes.map((classGroup) => {
      const diagnostics = this.generationResult?.classGroups.find(result => result.classGroupId === classGroup.id);
      return {
        classGroup,
        placementCount: diagnostics?.placements.length ?? null,
        unmetWorkloadCount: diagnostics?.unmetWorkloads.length ?? null,
      };
    });
  }

  get eligibleClassCount() {
    return this.rows.length;
  }

  get canGenerateSchoolInitial() {
    return this.eligibleClassCount > 0;
  }

  async load() {
    if (!this.activeScope)
      return;
    const generation = ++this.generation;
    const versions = this.versions.capture();
    this.loadStatus = 'loading';
    this.loadError = '';
    try {
      const yearId = this.ports.academicContext.yearId;
      const classSubjects = await listAllEntityPagesForIdFilters(
        query => this.ports.listClassSubjects(query),
        [{ field: 'classGroupId', ids: this.classes.map(row => row.id) }],
      );
      if (generation !== this.generation)
        return;
      const classSubjectIds = classSubjects.map(row => row.id);
      const [subjects, teacherAssignments] = await Promise.all([
        listAllEntityPagesByIds(query => this.ports.listSubjects(query), classSubjects.map(row => row.subjectId)),
        listAllEntityPagesForIdFilters(query => this.ports.listTeacherAssignments(query), [{ field: 'classSubjectId', ids: classSubjectIds }], { extraQuery: { academicYearId: yearId, status: 'active' } }),
      ]);
      if (generation !== this.generation)
        return;
      const teachers = await listAllEntityPagesByIds(query => this.ports.listTeachers(query), teacherAssignments.map(row => row.teacherId));
      if (generation !== this.generation)
        return;
      this.classSubjects = classSubjects;
      this.subjectLabels = Object.fromEntries(subjects.map(subject => [
        subject.id,
        catalogSubjectName(subject.name, this.ports.language(), subject.shortName),
      ]));
      const instructorSources = {
        teachersRaw: teachers,
        teacherAssignmentsRaw: teacherAssignments,
        staffMembersRaw: [],
        staffAssignmentsRaw: [],
      };
      this.teacherLabelsByClassSubjectId = Object.fromEntries(
        classSubjectIds.map(classSubjectId => [
          classSubjectId,
          teacherNameForClassSubject(classSubjectId, instructorSources, ''),
        ]),
      );
      this.loadStatus = 'ready';
      this.versions.markLoaded(versions);
    }
    catch (error) {
      if (generation !== this.generation)
        return;
      this.loadStatus = 'error';
      this.loadError = timetableErrorMessage(error, this.ports.translate);
      throw error;
    }
  }

  private describeMutationError(error: unknown) {
    return parseTimetableGenerationError(error, this.ports.translate, {
      classLabels: Object.fromEntries(this.classes.map(row => [row.id, row.name])),
      classSubjectLabels: Object.fromEntries(this.classSubjects.map(row => [row.id, this.subjectLabels[row.subjectId]]).filter((entry): entry is [string, string] => Boolean(entry[1]))),
      locale: this.ports.language() === 'fr' ? 'fr-FR' : 'en-US',
    });
  }

  private async runMutation<T>(
    request: () => Promise<T>,
    options?: { reportInModal?: boolean },
  ): Promise<TimetableMutationResult<T>> {
    this.busy = true;
    let failure: ReturnType<typeof parseTimetableGenerationError> | undefined;
    try {
      const result = await this.ports.executeMutation({
        request: async () => {
          try {
            return await request();
          }
          catch (error) {
            failure = this.describeMutationError(error);
            throw error;
          }
        },
        onSuccess: () => {
          this.generationPhase = 'refreshing';
          return this.load();
        },
        versionKeys: ['planning'],
      }, {
        bump: key => this.ports.entityVersions.bump(key),
        success: message => this.ports.toast.success(message),
        error: (message) => {
          if (!failure || !options?.reportInModal)
            this.ports.toast.error(failure?.summary ?? message);
        },
        translate: this.ports.translate,
      });
      return result !== null
        ? { ok: true, value: result }
        : { ok: false, error: failure! };
    }
    finally {
      this.busy = false;
      this.generationPhase = 'idle';
    }
  }

  async generate(input: {
    classGroupIds: string[];
    startDate: string;
    endDate: string;
    options?: TimetableGenerationOptions;
  } & TimetablePlacementOverrides): Promise<TimetableMutationResult<GenerateSchoolResult>> {
    const academicYearId = this.ports.academicContext.yearId;
    const schoolId = this.ports.academicContext.schools[0]?.id;
    this.generationPhase = 'generating';
    return this.runMutation(async () => {
        let classes: ClassNode[];
        try {
          classes = selectedTimetableClasses(this.classes, input.classGroupIds);
        }
        catch {
          throw new Error(this.ports.translate('timetable.invalidClassSelection'));
        }
        this.generationResult = null;
        const result = await this.ports.generateSchoolTimetable({
          academicYearId,
          startDate: input.startDate,
          endDate: input.endDate,
          options: input.options,
          placementParameters: buildTimetablePlacementParameters(input),
          classGroupIds: classes.map(row => row.id),
        });
        if (this.ports.academicContext.yearId === academicYearId && this.ports.academicContext.schools[0]?.id === schoolId) {
          this.generationResult = result;
          this.activeRange = { startDate: input.startDate, endDate: input.endDate };
        }
        return result;
      }, { reportInModal: true });
  }
}
