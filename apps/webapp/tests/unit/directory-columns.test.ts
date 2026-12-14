import type { DirectoryColumnsPort } from '$lib/application/directory-columns';
import { fakePort } from '@edaya/web-testing';
import { beforeEach, describe, expect, test } from 'bun:test';


const academic = { yearId: 'year-1', year: { label: '2026–2027' }, classes: [] };
const session = { subjectId: 'user', schoolId: 'school', grants: [] as string[] };
const versions = { students: 0, guardians: 0, teachers: 0, staff: 0, subjects: 0, teacherUnavailabilities: 0, enrollments: 0 };
const permissions = new Set<string>();
const restricted = new Set<string>();
const calls: Array<{ entity: string; query: Record<string, unknown> }> = [];
const downloads: Array<readonly (readonly (string | number)[])[]> = [];
const data: Record<string, Record<string, unknown>[]> = {};
let waitForRead: Promise<void> | undefined;
const allowed = (permission: string, ctx?: { studentId?: string }) => permissions.has(permission) && (!ctx?.studentId || !restricted.has(ctx.studentId));
function list(entity: string) {
    return async (query: Record<string, unknown>) => {
    calls.push({ entity, query });
    await waitForRead;
    const ids = (query.studentId as { $in?: string[] } | undefined)?.$in;
    return (data[entity] ?? []).filter(row => !ids || ids.includes(String(row.studentId)));
    };
}

const ports = fakePort<DirectoryColumnsPort>({
    academicContext: academic,
    authSession: session,
    entityVersions: versions,
    hasPermission: allowed,
    hasAnyPermission: keys => keys.some(key => allowed(key)),
    translate: key => key,
    downloadCsv: (_name, rows) => { downloads.push(rows); },
    listStudentAcademicYearProfiles: list('studentAcademicYearProfiles') as DirectoryColumnsPort['listStudentAcademicYearProfiles'],
    listTeacherAcademicYearProfiles: list('teacherAcademicYearProfiles') as DirectoryColumnsPort['listTeacherAcademicYearProfiles'],
    listAcademicDisciplines: list('academicDisciplines') as DirectoryColumnsPort['listAcademicDisciplines'],
    listPlacementStatuses: list('placementStatuses') as DirectoryColumnsPort['listPlacementStatuses'],
    listStudentHealthProfiles: list('studentHealthProfiles') as DirectoryColumnsPort['listStudentHealthProfiles'],
});

const { DirectoryColumnsState } = await import('../../src/lib/smart-components/directory-columns/directory-columns-state.svelte');
const rows = [{ id: 'allowed', classId: 'class-a', firstName: 'Aminata' }, { id: 'restricted', classId: 'class-b', firstName: 'Issa' }, { id: 'empty', classId: 'class-a', firstName: 'Fatou' }];
beforeEach(() => {
    permissions.clear(); restricted.clear(); calls.length = 0; downloads.length = 0;
    for (const key of Object.keys(data)) delete data[key];
    session.subjectId = 'user'; session.schoolId = 'school'; session.grants = [];
    academic.yearId = 'year-1'; waitForRead = undefined;
});
describe('authorized directory columns and exports', () => {
    test('emergency info is lazy, narrowed to 3 fields, batch-loaded only for eligible people, and distinguishes missing from restricted', async () => {
        permissions.add('STUDENT_HEALTH_READ'); restricted.add('restricted');
        data.studentHealthProfiles = [{ studentId: 'allowed', bloodType: 'O+', allergies: 'Peanuts', emergencyProtocols: 'Use EpiPen immediately' }];
        const state = new DirectoryColumnsState(ports, 'student');
        expect(state.columns(rows).filter(column => column.key.startsWith('health.')).map(column => column.key)).toEqual(['health.bloodType', 'health.allergies', 'health.emergencyProtocols']);
        state.keys = ['firstName']; await state.load(rows);
        expect(calls).toHaveLength(0);
        state.keys = ['firstName', 'health.emergencyProtocols']; await state.load(rows);
        expect(calls).toHaveLength(1);
        expect(calls[0]?.query.studentId).toEqual({ $in: ['allowed', 'empty'] });
        expect(state.value(rows[0]!, 'health.emergencyProtocols')).toBe('Use EpiPen immediately');
        expect(state.value(rows[1]!, 'health.emergencyProtocols')).toBe('profile.restricted');
        expect(state.value(rows[2]!, 'health.emergencyProtocols')).toBe('profile.notProvided');
        academic.yearId = '';
        await state.load(rows);
        expect(state.value(rows[0]!, 'health.emergencyProtocols')).toBe('Use EpiPen immediately');
        expect(state.identity(rows)).not.toBe(state.identity(rows.map(row => ({ ...row, classId: 'transferred' }))));
        permissions.clear();
        expect(state.columns(rows).some(column => column.key.startsWith('health.'))).toBe(false);
        expect(state.value(rows[0]!, 'health.emergencyProtocols')).toBe('profile.restricted');
    });
    test('annual requests use the selected year and retain false and zero distinctly from missing', async () => {
        permissions.add('STUDENT_READ');
        data.studentAcademicYearProfiles = [{ studentId: 'allowed', isRepeating: false }];
        const student = new DirectoryColumnsState(ports, 'student'); student.keys = ['isRepeating'];
        await student.load(rows);
        expect(calls[0]?.query.academicYearId).toBe('year-1');
        const beforeSave = student.identity(rows); versions.students++;
        expect(student.identity(rows)).not.toBe(beforeSave);
        expect(student.value(rows[0]!, 'isRepeating')).toBe('common.no');
        expect(student.value(rows[2]!, 'isRepeating')).toBe('profile.notProvided');
        data.teacherAcademicYearProfiles = [{ teacherId: 'allowed', disciplineIds: [], declaredHours: 0, hoursPeriod: 'week' }];
        const teacher = new DirectoryColumnsState(ports, 'teacher'); teacher.keys = ['declaredHours']; await teacher.load(rows);
        expect(teacher.value(rows[0]!, 'declaredHours')).toBe('0');
        academic.yearId = 'year-2';
        expect(teacher.value(rows[0]!, 'declaredHours')).toBe('profile.notProvided');
    });
    test('late data and exports cannot cross a user, school, year or grant change', async () => {
        permissions.add('STUDENT_HEALTH_READ');
        permissions.add('STUDENT_READ');
        data.studentHealthProfiles = [{ studentId: 'allowed', allergies: 'Private synthetic text' }];
        data.studentAcademicYearProfiles = [{ studentId: 'allowed', isRepeating: false }];
        let release!: () => void; waitForRead = new Promise<void>(done => { release = done; });
        const state = new DirectoryColumnsState(ports, 'student'); state.keys = ['health.allergies', 'isRepeating'];
        const loading = state.load(rows); session.schoolId = 'another-school'; release(); await loading;
        expect(state.value(rows[0]!, 'health.allergies')).toBe('profile.notProvided');
        waitForRead = new Promise<void>(done => { release = done; });
        const exporting = state.exportCsv('people.csv', rows, state.columns(rows));
        session.grants = ['revoked']; release(); await exporting;
        expect(downloads).toHaveLength(0);
    });
    test('guardian relationship summaries keep differing rights attached to each child', () => {
        const state = new DirectoryColumnsState(ports, 'guardian');
        const row = { id: 'guardian', studentNames: { a: 'Aminata', b: 'Issa' }, links: [
            { studentId: 'a', relationship: 'mother', legalGuardian: true, canPickup: false },
            { studentId: 'b', relationship: 'aunt', legalGuardian: false, canPickup: true },
        ] };
        const summary = state.value(row, 'relationshipSummary');
        expect(summary).toContain('Aminata: mother');
        expect(summary).toContain('Issa: aunt');
        expect(summary).toContain('profile.legalGuardian: common.yes');
        expect(summary).toContain('profile.legalGuardian: common.no');
    });
    test('CSV keeps selected authorized header/cell order, excludes emergency info even when permitted, and emits one row per person', async () => {
        permissions.add('STUDENT_HEALTH_READ');
        data.studentHealthProfiles = [{ studentId: 'allowed', bloodType: 'O+', allergies: 'Peanuts', emergencyProtocols: 'Call emergency' }];
        const state = new DirectoryColumnsState(ports, 'student'); state.keys = ['firstName', 'obsolete', 'health.bloodType', 'health.allergies', 'health.emergencyProtocols'];
        const columns = [{ key: 'name', label: 'Name', span: 3 }, ...state.columns(rows), { key: 'actions', label: '', span: 1 }];
        await state.exportCsv('people.csv', rows, columns);
        expect(calls).toHaveLength(0);
        expect(downloads[0]?.[0]).toEqual(['Name', 'common.firstName']);
        expect(downloads[0]).toHaveLength(rows.length + 1);
        expect(downloads[0]?.slice(1).map(row => row.length)).toEqual([2, 2, 2]);
        expect(downloads[0]?.[1]?.[1]).toBe('Aminata');
    });
});
