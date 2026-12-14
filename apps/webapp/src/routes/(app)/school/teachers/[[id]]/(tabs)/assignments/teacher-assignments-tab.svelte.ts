import type { components } from '$lib/api/schema';
import type { PageQueryRequest } from '../../../lib/teacher-page-status';
import type { TeachersPageState } from '../../../teachers-page.svelte';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveTeacherPageLoad } from '../../../lib/teacher-page-status';
import { teacherDetailIdFromUrl } from '../../../lib/teacher-selectors';

type TeacherAssignment = components['schemas']['TeacherAssignment'];
const TEACHER_ASSIGNMENTS_TAB_KEY = Symbol('teacher-assignments-tab');
export interface TeacherAssignmentsTabSlice {
    teacherId: string;
    assignments: TeacherAssignment[];
}
export class TeacherAssignmentsTabState {
    private readonly versionedQuery = new VersionedRouteQuery(new RouteVersionSnapshot(['teachers', 'subjects', 'staff']));
    invalidateIfStale = () => this.versionedQuery.invalidateIfStale();
    async loadClassSubjectChoices(_schoolId: string, classGroupId: string) {
        return this.getPage().directory.choices(classGroupId);
    }

    slice = $state<TeacherAssignmentsTabSlice | null>(null);
    constructor(private readonly getPage: () => TeachersPageState) {
    }

    clear() {
        this.versionedQuery.clear();
        this.slice = null;
    }

    assignmentsFor(teacherId: string): TeacherAssignment[] {
        return this.slice?.teacherId === teacherId ? this.slice.assignments : [];
    }

    removeAssignment(id: string) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            assignments: this.slice.assignments.filter(row => row.id !== id),
        };
    }

    upsertAssignment(row: TeacherAssignment) {
        if (!this.slice || this.slice.teacherId !== row.teacherId) {
            return;
        }
        const index = this.slice.assignments.findIndex(entry => entry.id === row.id);
        if (index >= 0) {
            const next = [...this.slice.assignments];
            next[index] = row;
            this.slice = { ...this.slice, assignments: next };
            return;
        }
        this.slice = {
            ...this.slice,
            assignments: [...this.slice.assignments, row],
        };
    }

    query() {
        return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolveTeacherPageLoad(url, {
            empty: () => ({}),
            load: async (signal) => {
                const teacherId = teacherDetailIdFromUrl(url);
                if (!teacherId) {
                    return {};
                }
                const page = this.getPage();
                const scope = page.teacherScope();
                const identity = page.directory.identity();
                const assignments = await page.directory.assignments(teacherId, scope.academicYearId);
                signal.throwIfAborted();
                if (identity !== page.directory.identity())
                    return {};
                await page.ensureClassSubjectsCached((assignments ?? []).flatMap(row => row.classSubjectId ? [row.classSubjectId] : []), signal);
                signal.throwIfAborted();
                if (identity !== page.directory.identity())
                    return {};
                this.slice = {
                    teacherId,
                    assignments: assignments ?? [],
                };
                page.setAssignmentCount(teacherId, (assignments ?? []).length);
                return {};
            },
            hasItems: () => true,
            errorMessage: 'Unable to load teacher assignments.',
        }, request));
    }
}
export function setTeacherAssignmentsTabState(state: TeacherAssignmentsTabState) {
    setContext(TEACHER_ASSIGNMENTS_TAB_KEY, state);
}
export function getTeacherAssignmentsTabState() {
    return getContext<TeacherAssignmentsTabState>(TEACHER_ASSIGNMENTS_TAB_KEY);
}
