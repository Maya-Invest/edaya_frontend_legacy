import type { DirectoryColumnsPort } from '$lib/application/directory-columns';
import type { ListEntityTableColumn } from '$lib/list/list-entity-table-types';
import type { PersonKind } from '$lib/people-profile-fields';
import type { PageQueryRequest } from '$lib/queries/page-status';
import { listAllEntityPages, listAllEntityPagesByIds, listAllEntityPagesForIdFilters } from '$lib/api/entity-list-filters';
import { formatDateInput } from '$lib/date/format';
import { resolveTableColumnKeys } from '$lib/list/table-column-preferences';
import { PERSON_PROFILE_FIELDS } from '$lib/people-profile-fields';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';
import { SvelteSet } from 'svelte/reactivity';

interface DirectoryRow {
    id: string;
    classId?: string;
}
type Values = Record<string, Record<string, unknown>>;
const HEALTH_FIELDS = ['bloodType', 'allergies', 'emergencyProtocols'] as const;
const RESTRICTED = Symbol('restricted');
export class DirectoryColumnsState {
    keys = $state<string[]>([]);
    values = $state<Values>({});
    loadedScope = $state('');
    scope() {
        return `${this.ports.authSession.subjectId}:${this.ports.authSession.schoolId}:${this.ports.academicContext.yearId}:${JSON.stringify(this.ports.authSession.grants)}`;
    }

    constructor(private readonly ports: DirectoryColumnsPort, readonly kind: PersonKind) {
    }

    columns(_rows: readonly DirectoryRow[]): ListEntityTableColumn[] {
        const fields = [
            { key: 'firstName', labelKey: 'common.firstName' },
            { key: 'lastName', labelKey: 'common.lastName' },
            ...PERSON_PROFILE_FIELDS[this.kind],
            { key: 'email', labelKey: 'common.email' },
            { key: 'accountState', labelKey: 'profile.accountState' },
        ];
        if (this.kind === 'student')
            fields.push({ key: 'academicYear', labelKey: 'profile.academicYear' }, { key: 'birthdate', labelKey: 'drawer.birthDate' }, { key: 'placementStatusLabel', labelKey: 'profile.placementStatuses' }, { key: 'isRepeating', labelKey: 'profile.repeating' }, { key: 'guardian', labelKey: 'student.guardians' }, { key: 'guardianContacts', labelKey: 'profile.contactMethods' });
        if (this.kind === 'teacher')
            fields.push({ key: 'code', labelKey: 'common.code' }, { key: 'phone', labelKey: 'common.phone' }, { key: 'declaredDisciplines', labelKey: 'profile.academicDisciplines' }, { key: 'declaredHours', labelKey: 'profile.declaredHours' }, { key: 'hoursPeriod', labelKey: 'profile.hoursPeriod' }, { key: 'assignmentSummary', labelKey: 'profile.assignments' }, { key: 'availabilitySummary', labelKey: 'profile.availability' });
        if (this.kind === 'staff')
            fields.push({ key: 'isActive', labelKey: 'common.status' }, { key: 'responsibilitySummary', labelKey: 'profile.responsibilities' }, { key: 'permissionValiditySummary', labelKey: 'profile.permissionValidity' });
        if (this.kind === 'guardian')
            fields.push({ key: 'alternativePhone', labelKey: 'guardian.contacts.alternativePhone' }, { key: 'emailNotificationsEnabled', labelKey: 'account.notifications.email' }, { key: 'smsNotificationsEnabled', labelKey: 'account.notifications.sms' }, { key: 'pushNotificationsEnabled', labelKey: 'account.notifications.push' }, { key: 'hasAccess', labelKey: 'profile.portalAccess' }, { key: 'relationshipSummary', labelKey: 'profile.relationships' });
        const seen = new SvelteSet<string>();
        const columns: ListEntityTableColumn[] = fields.filter(field => !seen.has(field.key) && Boolean(seen.add(field.key))).map(field => ({ key: field.key, label: this.ports.translate(field.labelKey), span: 2, minWidth: 160, defaultVisible: false, group: this.ports.translate(['academicYear', 'placementStatusLabel', 'isRepeating', 'declaredDisciplines', 'declaredHours', 'hoursPeriod', 'assignmentSummary', 'availabilitySummary', 'responsibilitySummary', 'permissionValiditySummary'].includes(field.key) ? 'profile.yearInformation' : ['email', 'phone', 'guardian', 'guardianContacts', 'alternativePhone', 'emailNotificationsEnabled', 'smsNotificationsEnabled', 'pushNotificationsEnabled', 'relationshipSummary'].includes(field.key) ? 'profile.contactsRelationships' : ['accountState', 'hasAccess', 'isActive'].includes(field.key) ? 'profile.accountAccess' : 'profile.identityFields') }));
        if (this.kind === 'student' && this.ports.hasPermission('STUDENT_HEALTH_READ')) {
            columns.push(...HEALTH_FIELDS.map(field => ({ key: `health.${field}`, label: this.ports.translate(`profile.health.${field}`), span: 2, minWidth: 180, defaultVisible: false, group: this.ports.translate('student.health') })));
        }
        return columns.filter(column => !['guardian', 'guardianContacts'].includes(column.key) || this.ports.hasPermission('PARENT_READ')).filter(column => !['placementStatusLabel', 'isRepeating'].includes(column.key) || this.ports.hasPermission('STUDENT_READ')).filter(column => column.key !== 'permissionValiditySummary' || this.ports.hasAnyPermission(['ACCESS_CONTROL_READ'])).filter(column => column.key !== 'availabilitySummary' || this.ports.hasAnyPermission(['STAFF_READ', 'ACCESS_CONTROL_READ']));
    }

    identity(rows: readonly DirectoryRow[]) {
        return `${this.scope()}:${this.ports.entityVersions.students}:${this.ports.entityVersions.guardians}:${this.ports.entityVersions.teachers}:${this.ports.entityVersions.staff}:${this.ports.entityVersions.subjects}:${this.ports.entityVersions.teacherUnavailabilities}:${this.ports.entityVersions.enrollments}:${this.kind}:${rows.map(row => `${row.id}:${row.classId ?? ''}`).join(',')}:${this.keys.join(',')}`;
    }

    async load(rows: readonly DirectoryRow[], signal?: AbortSignal, overrideKeys?: readonly string[]) {
        const identity = this.identity(rows);
        const activeKeys = overrideKeys ?? this.keys;
        const schoolId = this.ports.authSession.schoolId;
        const academicYearId = this.ports.academicContext.yearId;
        const ids = rows.map(row => row.id);
        const values: Values = Object.fromEntries(ids.map(id => [id, {}]));
        if (!schoolId || !ids.length) {
            if (!overrideKeys) {
                this.values = values;
                this.loadedScope = this.scope();
            }
            return values;
        }
        const has = (...keys: string[]) => keys.some(key => activeKeys.includes(key));
        const requests: Promise<void>[] = [];
        if (this.kind === 'student' && academicYearId && has('placementStatusLabel', 'isRepeating')) {
            requests.push((async () => {
                const allowedIds = rows.filter(row => this.ports.hasPermission('STUDENT_READ', { classId: row.classId, studentId: row.id })).map(row => row.id);
                for (const row of rows) {
                    if (!allowedIds.includes(row.id))
                        Object.assign(values[row.id]!, { placementStatusLabel: RESTRICTED, isRepeating: RESTRICTED });
                }
                if (!allowedIds.length)
                    return;
                const [profiles, statuses] = await Promise.all([listAllEntityPagesForIdFilters(query => this.ports.listStudentAcademicYearProfiles(query), [{ field: 'studentId', ids: allowedIds }], { extraQuery: { schoolId, academicYearId } }), listAllEntityPages(query => this.ports.listPlacementStatuses(query), { baseQuery: { schoolId } })]);
                for (const profile of profiles)
                    Object.assign(values[profile.studentId] ??= {}, { placementStatusLabel: statuses.find(status => status.id === profile.placementStatusId)?.name, isRepeating: profile.isRepeating });
            })());
        }
        if (this.kind === 'student' && has('guardianContacts')) {
            requests.push((async () => {
                const allowedIds = rows.filter(row => this.ports.hasPermission('PARENT_READ', { classId: row.classId, studentId: row.id })).map(row => row.id);
                for (const row of rows) {
                    if (!allowedIds.includes(row.id))
                        values[row.id]!.guardianContacts = RESTRICTED;
                }
                if (!allowedIds.length)
                    return;
                const links = await listAllEntityPagesForIdFilters(query => this.ports.listGuardianLinks(query), [{ field: 'studentId', ids: allowedIds }]);
                const guardians = await listAllEntityPagesByIds(query => this.ports.listGuardians(query), [...new SvelteSet(links.map(link => link.guardianId))]);
                for (const id of allowedIds) {
                    values[id]!.guardianContacts = links.filter(link => link.studentId === id).map((link) => {
                        const guardian = guardians.find(row => row.id === link.guardianId);
                        return guardian ? `${guardian.firstName} ${guardian.lastName}: ${[guardian.phone, guardian.alternativePhone, guardian.email].filter(Boolean).join(', ')}` : this.ports.translate('profile.restricted');
                    }).filter(Boolean);
                }
            })());
        }
        if (this.kind === 'student' && activeKeys.some(key => key.startsWith('health.'))) {
            requests.push((async () => {
                const allowed = rows.filter(row => this.ports.hasPermission('STUDENT_HEALTH_READ', { classId: row.classId, studentId: row.id })).map(row => row.id);
                for (const row of rows) {
                    if (!allowed.includes(row.id)) {
                        for (const field of HEALTH_FIELDS)
                            values[row.id]![`health.${field}`] = RESTRICTED;
                    }
                }
                if (!allowed.length)
                    return;
                const profiles = await listAllEntityPagesForIdFilters(query => this.ports.listStudentHealthProfiles(query), [{ field: 'studentId', ids: allowed }]);
                for (const profile of profiles) {
                    for (const field of HEALTH_FIELDS)
                        values[profile.studentId]![`health.${field}`] = profile[field];
                }
            })());
        }
        if (this.kind === 'teacher' && academicYearId && has('declaredDisciplines', 'declaredHours', 'hoursPeriod')) {
            requests.push((async () => {
                const [profiles, disciplines] = await Promise.all([listAllEntityPagesForIdFilters(query => this.ports.listTeacherAcademicYearProfiles(query), [{ field: 'teacherId', ids }], { extraQuery: { schoolId, academicYearId } }), listAllEntityPages(query => this.ports.listAcademicDisciplines(query), { baseQuery: { schoolId } })]);
                for (const profile of profiles)
                    Object.assign(values[profile.teacherId] ??= {}, { declaredDisciplines: profile.disciplineIds.map(id => disciplines.find(discipline => discipline.id === id)?.name ?? id), declaredHours: profile.declaredHours, hoursPeriod: `${this.ports.translate(`profile.period.${profile.hoursPeriod}`)} ${profile.hoursPeriodLabel ?? ''}`.trim() });
            })());
        }
        if (this.kind === 'teacher' && academicYearId && has('assignmentSummary')) {
            requests.push((async () => {
                const entries = await listAllEntityPagesForIdFilters(query => this.ports.listTeacherAssignments(query), [{ field: 'teacherId', ids }], { extraQuery: { academicYearId } });
                for (const id of ids)
                    values[id]!.assignmentSummary = entries.filter(entry => entry.teacherId === id).map(entry => `${this.ports.translate(`teacher.assignmentKind.${entry.kind}`)} · ${this.ports.academicContext.classes.find(row => row.id === entry.classGroupId)?.name ?? this.ports.translate('profile.restricted')} · ${entry.responsibility ?? ''} · ${this.ports.translate(entry.status === 'ended' ? 'profile.assignmentEnded' : 'teacher.statusActive')} · ${entry.startsAt ?? '—'} – ${entry.endsAt ?? '—'}`);
            })());
        }
        if (this.kind === 'teacher' && academicYearId && has('availabilitySummary') && this.ports.hasAnyPermission(['STAFF_READ', 'ACCESS_CONTROL_READ'])) {
            requests.push((async () => {
                const entries = await listAllEntityPagesForIdFilters(query => this.ports.listTeacherUnavailabilities(query), [{ field: 'teacherId', ids }], { extraQuery: { academicYearId } });
                for (const id of ids)
                    values[id]!.availabilitySummary = entries.filter(entry => entry.teacherId === id).map(entry => `${entry.dayOfWeek ?? ''} ${entry.startTime ?? entry.startsAt ?? ''} – ${entry.endTime ?? entry.endsAt ?? ''} ${entry.reason ?? ''}`.trim());
            })());
        }
        if (this.kind === 'staff' && academicYearId && has('permissionValiditySummary') && this.ports.hasAnyPermission(['ACCESS_CONTROL_READ'])) {
            requests.push((async () => {
                const entries = await listAllEntityPagesForIdFilters(query => this.ports.listStaffManualPermissionAssignments(query), [{ field: 'staffId', ids }], { extraQuery: { academicYearId } });
                for (const id of ids)
                    values[id]!.permissionValiditySummary = entries.filter(entry => entry.staffId === id).map(entry => `${this.ports.translate(`permission.${entry.permission}`)} · ${this.ports.translate(`profile.assignmentStatus.${entry.status}`)} · ${entry.startsAt ?? '—'} – ${entry.endsAt ?? '—'}`);
            })());
        }
        if (this.kind === 'staff' && academicYearId && has('responsibilitySummary')) {
            requests.push((async () => {
                const entries = await listAllEntityPagesForIdFilters(query => this.ports.listStaffAssignments(query), [{ field: 'staffId', ids }], { extraQuery: { academicYearId } });
                for (const id of ids)
                    values[id]!.responsibilitySummary = entries.filter(entry => entry.staffId === id).map(entry => entry.responsibility);
            })());
        }
        await Promise.all(requests);
        signal?.throwIfAborted();
        if (!overrideKeys && identity === this.identity(rows)) {
            this.values = values;
            this.loadedScope = this.scope();
        }
        return values;
    }

    query = (rows: readonly DirectoryRow[], url: URL, request?: PageQueryRequest) => resolvePageLoad(url, { empty: () => ({}), hasItems: listPageHasItems, load: async (signal) => {
            await this.load(rows, signal);
            return {};
        } }, request);

    value(row: DirectoryRow, key: string, extra: Values = this.loadedScope === this.scope() ? this.values : {}): string {
        const data = Object.fromEntries(Object.entries(row));
        let value: unknown = extra[row.id]?.[key] ?? data[key];
        if (['birthdate', 'enrollmentDate'].includes(key))
            value = formatDateInput(value);
        if (key === 'academicYear')
            value = this.ports.academicContext.year?.label;
        if (key === 'accountState')
            value = data.subjectId ? this.ports.translate('profile.accountLinked') : this.ports.translate('profile.notLinked');
        if (this.kind === 'student' && ['guardian', 'guardianContacts'].includes(key) && !this.ports.hasPermission('PARENT_READ', { classId: row.classId, studentId: row.id }))
            return this.ports.translate('profile.restricted');
        if (this.kind === 'student' && ['placementStatusLabel', 'isRepeating'].includes(key) && !this.ports.hasPermission('STUDENT_READ', { classId: row.classId, studentId: row.id }))
            return this.ports.translate('profile.restricted');
        if (key.startsWith('health.') && !this.ports.hasPermission('STUDENT_HEALTH_READ', { classId: row.classId, studentId: row.id }))
            return this.ports.translate('profile.restricted');
        if (key === 'relation') {
            value = (data.links as {
                studentId: string;
                relationship: string;
            }[] | undefined)?.map(link => `${(data.studentNames as Record<string, string> | undefined)?.[link.studentId] ?? this.ports.translate('profile.restricted')}: ${link.relationship}`);
        }
        if (key === 'relationshipSummary') {
            value = (data.links as {
                studentId: string;
                relationship: string;
                isPrimary: boolean;
                legalGuardian: boolean;
                canPickup: boolean;
                isBillingContact: boolean;
                emergencyContactPriority?: number;
                receivesAcademicReports: boolean;
                receivesAttendanceAlerts: boolean;
                contactRestrictions?: string;
                notes?: string;
            }[] | undefined)?.map(link => `${(data.studentNames as Record<string, string> | undefined)?.[link.studentId] ?? this.ports.translate('profile.restricted')}: ${link.relationship} · ${this.ports.translate('profile.isPrimary')}: ${this.format(link.isPrimary)} · ${this.ports.translate('profile.legalGuardian')}: ${this.format(link.legalGuardian)} · ${this.ports.translate('profile.canPickup')}: ${this.format(link.canPickup)} · ${this.ports.translate('profile.isBillingContact')}: ${this.format(link.isBillingContact)} · ${this.ports.translate('profile.emergencyPriority')}: ${link.emergencyContactPriority ?? '—'} · ${this.ports.translate('profile.receivesAcademicReports')}: ${this.format(link.receivesAcademicReports)} · ${this.ports.translate('profile.receivesAttendanceAlerts')}: ${this.format(link.receivesAttendanceAlerts)} ${link.contactRestrictions ?? ''} ${link.notes ?? ''}`);
        }
        return this.format(value);
    }

    async exportCsv<T extends DirectoryRow>(filename: string, rows: readonly T[], columns: readonly ListEntityTableColumn[], value?: (row: T, key: string) => string | number | undefined) {
        const scope = this.scope();
        const selected = columns.filter(column => column.key !== 'actions' && !column.key.startsWith('health.') && resolveTableColumnKeys(columns, this.keys.length ? this.keys : null).includes(column.key));
        const extra = await this.load(rows, undefined, selected.map(column => column.key));
        if (scope !== this.scope())
            return;
        this.ports.downloadCsv(filename, [selected.map(column => column.label), ...rows.map(row => selected.map(column => value?.(row, column.key) ?? this.value(row, column.key, extra)))]);
    }

    format(value: unknown): string {
        if (value === RESTRICTED)
            return this.ports.translate('profile.restricted');
        if (value == null || value === '' || (Array.isArray(value) && !value.length))
            return this.ports.translate('profile.notProvided');
        if (typeof value === 'boolean')
            return this.ports.translate(value ? 'common.yes' : 'common.no');
        if (Array.isArray(value))
            return value.map(entry => this.format(entry)).join('; ');
        return typeof value === 'object' ? this.ports.translate('profile.notProvided') : String(value);
    }
}
