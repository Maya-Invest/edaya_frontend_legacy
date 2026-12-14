import type { PageLoadMeta } from '$lib/page/load-state';
import type { Guardian, HealthRecord, PedagogicalNote, StaffMember } from '$lib/types/school';
import type { LinkDraft, ProfileDependencies } from '../../../application/profile';
import type { StudentDetailHost } from '../../../lib/student-detail-host';
import type { PageQueryRequest } from '../../../lib/student-page-status';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { dateInputToIso, formatDateInput, todayDateInput } from '$lib/date/format';
import { t } from '$lib/i18n';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { studentIdentityPayload } from '$lib/people-profile-fields';
import { getContext, setContext } from 'svelte';
import { get } from 'svelte/store';
import { resolveStudentPageLoad } from '../../../lib/student-page-status';

export function sortPedagogicalNotes(notes: readonly PedagogicalNote[], studentId: string): PedagogicalNote[] {
    return notes
        .filter(note => note.studentId === studentId)
        .sort((left, right) => right.date.localeCompare(left.date));
}
export const pedagogicalNoteToneByCategory: Record<PedagogicalNote['category'], string> = {
    Comportement: 'bg-destructive/10 text-destructive',
    Travail: 'bg-highlight-soft text-highlight',
    Progression: 'bg-secondary text-foreground/80',
    Encouragement: 'bg-secondary text-foreground/80',
};
export const pedagogicalNoteCategoryKeys: Record<PedagogicalNote['category'], string> = { Comportement: 'behavior', Travail: 'work', Progression: 'progress', Encouragement: 'encouragement' };
const STUDENT_PROFILE_TAB_KEY = Symbol('student-profile-tab');
type StudentNoteCategory = 'behavior' | 'work' | 'progress' | 'encouragement';
type StudentNoteVisibility = 'staff' | 'admin_only' | 'guardian_visible';
export interface StudentProfileTabSlice {
    studentId: string;
    health?: HealthRecord;
    pedagogicalNotes: PedagogicalNote[];
    guardians: Guardian[];
    staff: Pick<StaffMember, 'id' | 'name'>[];
}
export type StudentProfileTabSeed = Partial<Omit<StudentProfileTabSlice, 'studentId'>>;
function emptySlice(studentId: string): StudentProfileTabSlice {
    return {
        studentId,
        pedagogicalNotes: [],
        guardians: [],
        staff: [],
    };
}
function studentInitials(firstName: string, lastName: string): string {
    return `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`;
}
export type StudentProfileSection = 'portrait' | 'health' | 'guardians' | 'notes';
export class StudentProfileTabState {
    private readonly queries = Object.fromEntries(['portrait', 'health', 'guardians', 'notes'].map(section => [section, new VersionedRouteQuery(new RouteVersionSnapshot(['students', 'guardians', 'enrollments', 'staff', 'documents']))])) as Record<StudentProfileSection, VersionedRouteQuery>;
    invalidateIfStale = async () => { await Promise.all(Object.values(this.queries).map(query => query.invalidateIfStale())); };
    private generation = 0;
    private metadata = $state<Partial<Record<StudentProfileSection, PageLoadMeta & { identity: string }>>>({});
    statusFor(section: StudentProfileSection, studentId: string) {
 const value = this.metadata[section];
        return value?.identity === this.identity(studentId) ? value : undefined;
}

    identity(studentId: string) {
        return JSON.stringify([this.generation, ...this.dependencies.scope(), studentId]);
    }

    performUpsertStudentHealthProfile = (...args: Parameters<ProfileDependencies['saveHealth']>) => this.dependencies.saveHealth(...args);
    performUpdateStudentStatus = (...args: Parameters<ProfileDependencies['updateStatus']>) => this.dependencies.updateStatus(...args);
    slice = $state<StudentProfileTabSlice | null>(null);
    constructor(private readonly getPage: () => StudentDetailHost, private readonly dependencies: ProfileDependencies) {
    }

    get host(): StudentDetailHost {
        return this.getPage();
    }

    clear() {
        this.generation++;
        this.metadata = {};
        Object.values(this.queries).forEach(query => query.clear());
        this.slice = null;
    }

    seed(studentId: string, data: StudentProfileTabSeed) {
        if (!this.slice || this.slice.studentId !== studentId) {
            this.slice = { ...emptySlice(studentId), ...data, studentId };
            return;
        }
        this.slice = { ...this.slice, ...data, studentId };
    }

    private forStudent(studentId: string) {
        return this.slice?.studentId === studentId ? this.slice : null;
    }

    healthFor(studentId: string) {
        return this.forStudent(studentId)?.health;
    }

    notesFor(studentId: string) {
        const slice = this.forStudent(studentId);
        return slice ? sortPedagogicalNotes(slice.pedagogicalNotes, studentId) : [];
    }

    linkedGuardians(studentId: string) {
        return (this.forStudent(studentId)?.guardians ?? [])
            .filter(guardian => guardian.studentIds.includes(studentId));
    }

    availableGuardians(studentId: string) {
        return (this.forStudent(studentId)?.guardians ?? [])
            .filter(guardian => !guardian.studentIds.includes(studentId));
    }

    staffFor(studentId: string) {
        return this.forStudent(studentId)?.staff ?? [];
    }

    patchGuardian(id: string, patch: Partial<Guardian>) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            guardians: this.slice.guardians.map(guardian => guardian.id === id ? { ...guardian, ...patch } : guardian),
        };
    }

    appendNote(note: PedagogicalNote) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            pedagogicalNotes: [...this.slice.pedagogicalNotes, note],
        };
    }

    removeNote(id: string) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            pedagogicalNotes: this.slice.pedagogicalNotes.filter(note => note.id !== id),
        };
    }

    patchNote(id: string, patch: Partial<PedagogicalNote>) {
        if (!this.slice) {
            return;
        }
        this.slice = {
            ...this.slice,
            pedagogicalNotes: this.slice.pedagogicalNotes.map(note => note.id === id ? { ...note, ...patch } : note),
        };
    }

    query(section: StudentProfileSection = 'notes') {
        return this.queries[section].track(async (url: URL, request?: PageQueryRequest) => {
            const studentId = studentDetailIdFromPathname(url.pathname);
            const student = studentId ? this.host.findStudent(studentId) : undefined;
            const permission = section === 'health' ? 'STUDENT_HEALTH_READ' : section === 'guardians' ? 'PARENT_READ' : section === 'notes' ? 'STUDENT_NOTE_READ' : 'STUDENT_READ';
            if (!this.dependencies.can(permission, { classId: student?.classId, studentId: studentId ?? undefined }))
                return { status: 'denied' as const };
            const identity = this.identity(studentId ?? '');
            this.metadata[section] = { identity, status: 'loading' };
            const result = await resolveStudentPageLoad(url, {
                empty: () => ({}),
                errorMessage: get(t)('dataState.errorDefault'),
                load: async (signal) => {
                    if (!studentId)
return {};
                    const captured = this.identity(studentId);
                    let data: StudentProfileTabSeed = {};
                    if (section === 'health')
                        data = { health: await this.dependencies.health(studentId) };
                    else if (section === 'notes')
                        data = await this.dependencies.notes(studentId, signal);
                    else if (section === 'guardians')
                        data = { guardians: await this.dependencies.guardians(studentId, signal) };
                    else
                        await this.host.loadPendingPhotoReviews();
                    signal.throwIfAborted();
                    if (captured !== this.identity(studentId))
throw new DOMException('Context changed', 'AbortError');
                    this.seed(studentId, data);
                    return {};
                },
                hasItems: () => true,
            }, request);
            if (identity === this.identity(studentId ?? ''))
this.metadata[section] = { ...result, identity };
            return result;
        });
    }

    async updateStatus(studentId: string, status: 'active' | 'inactive' | 'archived') {
        const captured = this.identity(studentId);
        const student = this.host.findStudent(studentId);
        if (!student || !this.dependencies.can('STUDENT_MANAGE', { classId: student.classId, studentId }))
return false;
        const ok = await this.performUpdateStudentStatus({ studentId, status, successMessage: get(t)('student.statusUpdated') });
        if (ok && captured === this.identity(studentId)) {
            this.host.patchStudent(studentId, { status });
            await this.host.invalidateIfStale?.();
        }
        return ok;
    }

    async updateProfile(input: {
        studentId: string;
        profile?: Record<string, string>;
        firstName: string;
        lastName: string;
        birthDate?: string;
        successMessage?: string;
    }): Promise<boolean> {
        const page = this.getPage();
        const previous = page.findStudent(input.studentId);
        const nextName = `${input.firstName.trim()} ${input.lastName.trim()}`;
        const nextBirthdate = input.birthDate === undefined ? previous?.birthdate ?? '' : formatDateInput(input.birthDate);
        const birthDatePatch = input.birthDate === undefined || input.birthDate === previous?.birthdate ? {} : { birthDate: dateInputToIso(input.birthDate) ?? null };
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.update({
                studentId: input.studentId,
                ...studentIdentityPayload(input.profile, previous),
                firstName: input.firstName.trim(),
                lastName: input.lastName.trim(),
                ...birthDatePatch,
            }),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            apply: () => {
                page.patchStudent(input.studentId, {
                    ...studentIdentityPayload(input.profile, previous),
                    firstName: input.firstName.trim(),
                    lastName: input.lastName.trim(),
                    name: nextName,
                    initials: studentInitials(input.firstName, input.lastName),
                    birthdate: nextBirthdate,
                });
            },
            rollback: () => {
                if (previous) {
                    page.patchStudent(input.studentId, previous);
                }
            },
        });
        return result !== null;
    }

    async updateProfilePhoto(input: {
        studentId: string;
        file: File;
        successMessage?: string;
    }): Promise<boolean> {
        const page = this.getPage();
        const resolvedSchoolId = this.dependencies.schoolId();
        if (!resolvedSchoolId) {
            return false;
        }
        const previous = page.findStudent(input.studentId);
        const previousPending = page.pendingPhotoFor(input.studentId);
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.publishPhoto(resolvedSchoolId, input.studentId, input.file, current),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            onSuccess: ({ photoUrl, photoAttachmentId }) => {
                page.patchStudent(input.studentId, { photoUrl, photoAttachmentId });
                page.pendingPhotoSubmissions = page.pendingPhotoSubmissions.filter(submission => submission.studentId !== input.studentId);
            },
            rollback: () => {
                page.patchStudent(input.studentId, {
                    photoUrl: previous?.photoUrl ?? null,
                    photoAttachmentId: previous?.photoAttachmentId ?? null,
                });
                if (previousPending && !page.pendingPhotoFor(input.studentId)) {
                    page.pendingPhotoSubmissions = [...page.pendingPhotoSubmissions, previousPending];
                }
            },
        });
        return result !== null;
    }

    async approvePendingPhoto(input: {
        studentId: string;
        successMessage?: string;
    }): Promise<boolean> {
        const page = this.getPage();
        const pending = page.pendingPhotoFor(input.studentId);
        if (!pending) {
            return false;
        }
        const previous = page.findStudent(input.studentId);
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.reviewPhoto(input.studentId, pending),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            onSuccess: () => {
                page.patchStudent(input.studentId, {
                    photoUrl: this.dependencies.service.photoUrl(pending.attachmentId),
                    photoAttachmentId: pending.attachmentId,
                });
                page.pendingPhotoSubmissions = page.pendingPhotoSubmissions.filter(submission => submission.id !== pending.id);
            },
            rollback: () => {
                if (previous) {
                    page.patchStudent(input.studentId, previous);
                }
                if (!page.pendingPhotoFor(input.studentId)) {
                    page.pendingPhotoSubmissions = [...page.pendingPhotoSubmissions, pending];
                }
            },
        });
        return result !== null;
    }

    async rejectPendingPhoto(input: {
        studentId: string;
        rejectionReason: string;
        successMessage?: string;
    }): Promise<boolean> {
        const page = this.getPage();
        const pending = page.pendingPhotoFor(input.studentId);
        if (!pending) {
            return false;
        }
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.reviewPhoto(input.studentId, pending, input.rejectionReason),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            onSuccess: () => {
                page.pendingPhotoSubmissions = page.pendingPhotoSubmissions.filter(submission => submission.id !== pending.id);
            },
            rollback: () => {
                if (!page.pendingPhotoFor(input.studentId)) {
                    page.pendingPhotoSubmissions = [...page.pendingPhotoSubmissions, pending];
                }
            },
        });
        return result !== null;
    }

    async linkGuardian(input: LinkDraft): Promise<boolean> {
        const page = this.getPage();
        const previousGuardian = this.slice?.guardians.find(guardian => guardian.id === input.guardianId);
        const previousStudent = page.findStudent(input.studentId);
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.link(input),
            successMessage: input.successMessage,
            versionKeys: ['students', 'guardians'],
            apply: () => {
                if (previousGuardian && !previousGuardian.studentIds.includes(input.studentId)) {
                    this.patchGuardian(input.guardianId, {
                        studentIds: [...previousGuardian.studentIds, input.studentId],
                    });
                }
                if (previousStudent && previousGuardian) {
                    page.patchStudent(input.studentId, {
                        guardian: previousGuardian.name,
                    });
                }
            },
            rollback: () => {
                if (previousGuardian) {
                    this.patchGuardian(input.guardianId, {
                        studentIds: previousGuardian.studentIds,
                    });
                }
                if (previousStudent) {
                    page.patchStudent(input.studentId, {
                        guardian: previousStudent.guardian,
                    });
                }
            },
        });
        return result !== null;
    }

    async createNote(input: {
        studentId: string;
        title?: string | null;
        category: StudentNoteCategory;
        body: string;
        visibility?: StudentNoteVisibility;
        successMessage?: string;
    }): Promise<boolean> {
        const id = this.dependencies.service.noteId(input.studentId);
        const now = todayDateInput();
        const optimisticNote: PedagogicalNote = {
            id,
            studentId: input.studentId,
            date: now,
            authorId: this.dependencies.authorId(),
            category: this.dependencies.mapCategory(input.category, input.title),
            content: input.body.trim(),
            title: input.title,
            visibility: input.visibility ?? 'staff',
        };
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.addNote({
                id,
                studentId: input.studentId,
                title: input.title ?? null,
                category: input.category,
                body: input.body.trim(),
                visibility: input.visibility ?? 'staff',
                createdAt: this.dependencies.service.now(),
            }),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            apply: () => {
                this.appendNote(optimisticNote);
            },
            rollback: () => {
                this.removeNote(id);
            },
        });
        return result !== null;
    }

    async updateNote(input: {
        noteId: string;
        studentId: string;
        title?: string | null;
        category: StudentNoteCategory;
        body: string;
        visibility?: StudentNoteVisibility;
        successMessage?: string;
    }): Promise<boolean> {
        const previous = this.slice?.pedagogicalNotes.find(note => note.id === input.noteId);
        const captured = this.identity(input.studentId);
        const current = () => captured === this.identity(input.studentId);
        const result = await this.dependencies.mutate({
            current,
            request: () => this.dependencies.service.editNote({
                noteId: input.noteId,
                title: input.title,
                category: input.category,
                body: input.body.trim(),
                visibility: input.visibility ?? previous?.visibility ?? 'staff',
                updatedAt: this.dependencies.service.now(),
            }),
            successMessage: input.successMessage,
            versionKeys: ['students'],
            apply: () => {
                this.patchNote(input.noteId, {
                    category: this.dependencies.mapCategory(input.category),
                    content: input.body.trim(),
                    title: input.title,
                    visibility: input.visibility,
                });
            },
            rollback: () => {
                if (previous) {
                    this.patchNote(input.noteId, previous);
                }
            },
        });
        return result !== null;
    }
}
export function setStudentProfileTabState(state: StudentProfileTabState) {
    setContext(STUDENT_PROFILE_TAB_KEY, state);
}
export function getStudentProfileTabState() {
    return getContext<StudentProfileTabState>(STUDENT_PROFILE_TAB_KEY);
}
