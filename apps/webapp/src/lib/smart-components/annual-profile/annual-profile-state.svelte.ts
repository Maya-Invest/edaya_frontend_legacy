import type { components } from '$lib/api/schema';
import type { AnnualProfilePort } from '$lib/application/annual-profile';
import type { PageQueryRequest } from '$lib/queries/page-status';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';

type StudentProfile = components['schemas']['StudentAcademicYearProfile'];
type TeacherProfile = components['schemas']['TeacherAcademicYearProfile'];
export class AnnualProfileState {
    student = $state<StudentProfile | null>(null);
    teacher = $state<TeacherProfile | null>(null);
    options = $state<{
        id: string;
        label: string;
        shortName?: string;
        isActive: boolean;
    }[]>([]);

    busy = $state(false);
    loadedIdentity = $state('');
    constructor(private readonly ports: AnnualProfilePort, readonly kind: 'student' | 'teacher', private readonly personId: () => string) {
    }

    identity() {
        return `${this.ports.authSession.subjectId}:${this.ports.authSession.schoolId}:${this.ports.academicContext.yearId}:${this.kind}:${this.personId()}`;
    }

    async load(signal?: AbortSignal) {
        const identity = this.identity();
        const schoolId = this.ports.authSession.schoolId;
        const academicYearId = this.ports.academicContext.yearId;
        const personId = this.personId();
        if (!schoolId || !academicYearId) {
            this.student = null;
            this.teacher = null;
            this.options = [];
            return {};
        }
        this.student = null;
        this.teacher = null;
        this.options = [];
        this.loadedIdentity = '';
        if (this.kind === 'student') {
            const [profiles, options] = await Promise.all([this.ports.listStudentAcademicYearProfiles({ schoolId, academicYearId, studentId: personId }), listAllEntityPages(query => this.ports.listPlacementStatuses(query), { baseQuery: { schoolId } })]);
            signal?.throwIfAborted();
            if (identity !== this.identity())
                return {};
            this.student = profiles[0] ?? null;
            this.teacher = null;
            this.options = options.map(option => ({ ...option, label: option.name }));
        }
        else {
            const [profiles, options] = await Promise.all([this.ports.listTeacherAcademicYearProfiles({ schoolId, academicYearId, teacherId: personId }), listAllEntityPages(query => this.ports.listAcademicDisciplines(query), { baseQuery: { schoolId } })]);
            signal?.throwIfAborted();
            if (identity !== this.identity())
                return {};
            this.teacher = profiles[0] ?? null;
            this.student = null;
            this.options = options.map(option => ({ ...option, label: option.name }));
        }
        this.loadedIdentity = identity;
        return {};
    }

    query = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, { empty: () => ({}), hasItems: listPageHasItems, load: signal => this.load(signal) }, request);
    async save(input: {
        personId: string;
        academicYearId: string;
        placementStatusId: string | null;
        isRepeating: boolean | null;
        disciplineIds: string[];
        declaredHours: number | null;
        hoursPeriod: TeacherProfile['hoursPeriod'];
        hoursPeriodLabel: string | null;
    }) {
        if (input.personId !== this.personId() || input.academicYearId !== this.ports.academicContext.yearId)
            return false;
        const identity = this.identity();
        this.busy = true;
        try {
            const value = await this.ports.runMutation<unknown>(() => this.kind === 'student'
                ? this.ports.upsertStudentAcademicYearProfile({ studentId: input.personId, academicYearId: input.academicYearId, placementStatusId: input.placementStatusId, isRepeating: input.isRepeating })
                : this.ports.upsertTeacherAcademicYearProfile({ teacherId: input.personId, academicYearId: input.academicYearId, disciplineIds: input.disciplineIds, declaredHours: input.declaredHours, hoursPeriod: input.hoursPeriod, hoursPeriodLabel: input.hoursPeriodLabel }), { versionKeys: ['students', 'teachers'] });
            if (!value || identity !== this.identity())
                return false;
            await this.load();
            return true;
        }
        finally {
            this.busy = false;
        }
    }

    async remove() {
        const id = this.student?.id ?? this.teacher?.id;
        if (!id || this.loadedIdentity !== this.identity())
            return false;
        this.busy = true;
        try {
            const identity = this.identity();
            const value = await this.ports.runMutation<unknown>(() => this.kind === 'student' ? this.ports.removeStudentAcademicYearProfile({ id }) : this.ports.removeTeacherAcademicYearProfile({ id }), { versionKeys: ['students', 'teachers'] });
            if (!value || identity !== this.identity())
                return false;
            await this.load();
            return true;
        }
        finally {
            this.busy = false;
        }
    }
}
