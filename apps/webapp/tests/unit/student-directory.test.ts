import type { Student } from '$lib/types/school';
import type { StudentDirectory } from '../../src/routes/(app)/school/students/application/directory';
import type { StudentDraft, StudentRegistrationPort } from '../../src/routes/(app)/school/students/application/registration';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createRegistration } from '../../src/routes/(app)/school/students/application/registration';

const { StudentDirectoryState } = await import('../../src/routes/(app)/school/students/lib/student-directory-state.svelte');

const draft = (): StudentDraft => ({ firstName: ' Noa ', lastName: ' Diop ', profile: { identifier: 'school-123' }, classGroupId: 'class', birthDate: '2007-09-17' });
function row(id: string): Student {
	return { id, name: 'Noa', classId: 'class', initials: 'ND', birthdate: '', email: '', status: 'active', guardian: '', attendance: null, average: 0 };
}

function registration(changes: Partial<StudentRegistrationPort> = {}) {
	const clock = testClock();
	const calls: unknown[] = [];
	const port: StudentRegistrationPort = {
		creation: (profile = {}) => {
			const id = profile._creationId ||= clock.id();
			return { id, requestId: id, identifier: profile.identifier };
		},
		identity: () => ({ nationality: 'SN' }),
		now: () => new Date(clock.now()).toISOString(),
		date: value => value + 'T00:00:00.000Z',
		register: async command => calls.push(command),
		enroll: async command => calls.push(command),
		...changes,
	};
	return { port, calls };
}

for (const source of ['school', 'class'] as const) {
	test(source + ' registration preserves its own identity fields, placement key and request order', async () => {
		const { port, calls } = registration();
		const create = createRegistration(port, source);
		const id = await create(draft(), 'school', () => true);
		expect(id).toBeTruthy();
		expect(calls).toEqual([
			{ id, requestId: id, identifier: 'school-123', schoolId: 'school', firstName: 'Noa', lastName: 'Diop',
				birthDate: '2007-09-17T00:00:00.000Z', ...(source === 'school' ? { nationality: 'SN' } : {}) },
			{ id: 'enr-' + id, studentId: id, classGroupId: 'class', createdAt: '2026-09-17T12:00:00.000Z' },
		]);
	});
}

test('a rejected enrollment can be retried with the same two IDs', async () => {
	let attempt = 0;
	const ids: string[] = [];
	const { port, calls } = registration({ enroll: async (command) => {
		ids.push(command.id);
		if (++attempt === 1) throw new Error('Enrollment unavailable');
	} });
	const create = createRegistration(port, 'school');
	const input = draft();
	await expect(create(input, 'one', () => true)).rejects.toThrow('Enrollment unavailable');
	const id = await create(input, 'one', () => true);
	expect(calls[0]).toEqual(calls[1]);
	expect(ids).toEqual(['enr-' + id, 'enr-' + id]);
});

function setup(methods: Partial<StudentDirectory>) {
	let school = 'one';
	let year = '2026';
	const directory = fakePort<StudentDirectory>({
		scope: () => [school, year], schoolId: () => school, denied: error => error === 'denied', ...methods,
	});
	class Directory extends StudentDirectoryState {
		get selectedId() { return 'a'; }
		protected requestFor(url: URL) { return { q: url.searchParams.get('q') || undefined }; }
	}
	const url = new URL('https://example.test/school/students');
	const state = new Directory(() => url, 2, directory);
	return { state, url, switchSchool: (next: string) => { school = next; }, switchYear: () => { year = '2027'; } };
}

test('double-submit, logout and teardown cannot cause a second or cross-school placement', async () => {
	const submitted = deferred<void>();
	const { port, calls } = registration({ register: () => submitted.promise });
	const { state, switchSchool } = setup({ create: createRegistration(port, 'school') });
	const original = state.createStudent(draft());
	expect(await state.createStudent(draft())).toBeNull();
	switchSchool('');
	submitted.resolve();
	expect(await original).toBeNull();
	expect(await state.createStudent(draft())).toBeNull();
	switchSchool('two');
	state.dispose();
	expect(await state.createStudent(draft())).toBeNull();
	expect(calls).toEqual([]);
});

test('only a completed registration refreshes student detail and failure releases the form', async () => {
	const { port } = registration();
	const create = createRegistration(port, 'class');
	const selected: string[] = [];
	let first = true;
	const { state } = setup({
		create: async (...args) => {
			if (first) {
				first = false;
				return null;
			}
			return create(...args);
		},
		student: async (id) => { selected.push(id); return row(id); },
	});
	expect(await state.createStudent(draft())).toBeNull();
	const id = await state.createStudent(draft());
	expect(selected).toEqual([id!]);
	expect(state.findStudent(id!)?.name).toBe('Noa');
	state.dispose();
});

test('pagination retries the same offset, merges overlapping rows, resets on filter and clears denied data', async () => {
	const queries: unknown[] = [];
	const { state, url } = setup({
		page: async (query, offset) => {
			queries.push([query.q, offset]);
			switch (queries.length) {
				case 1: return { students: [row('a'), row('b')], total: 4 };
				case 2: throw new Error('offline');
				case 3: return { students: [row('b'), row('c')], total: 4 };
				case 4: throw 'denied';
				default: return { students: [], total: 0 };
			}
		},
	});
	await state.loadFirstPage();
	expect(state.hasMore).toBe(true);
	await expect(state.loadMore()).rejects.toThrow('offline');
	expect(state.listLoadingMore).toBe(false);
	await state.loadMore();
	expect(state.students.map(student => student.id)).toEqual(['a', 'b', 'c']);
	expect(state.hasMore).toBe(false);
	state.selection.toggleSelected('a', true);
	await expect(state.refreshList()).rejects.toBe('denied');
	expect(state.selection.selectedIds).toEqual([]);
	expect(state.students).toEqual([]);
	url.searchParams.set('q', 'new');
	await state.refreshList();
	expect(state.totalStudents).toBe(0);
	expect(queries).toEqual([[undefined, 0], [undefined, 2], [undefined, 2], [undefined, 0], ['new', 0]]);
	state.dispose();
});

test('overlapping reads, year changes and disposal reject stale detail and list responses', async () => {
	const slow = deferred<{ students: Student[]; total: number }>();
	const detail = deferred<Student>();
	const signals: AbortSignal[] = [];
	const { state, switchYear } = setup({
		page: async (_, _offset, _limit, signal) => {
			signals.push(signal);
			return signals.length === 1 ? slow.promise : { students: [row('current')], total: 1 };
		},
		student: async () => detail.promise,
	});
	const first = state.loadFirstPage();
	expect(state.listLoading).toBe(true);
	await state.loadFirstPage();
	expect(signals[0]?.aborted).toBe(true);
	slow.resolve({ students: [row('old')], total: 1 });
	await first;
	expect(state.students[0]?.id).toBe('current');
	const pending = state.ensureSelectedStudent('a');
	switchYear();
	detail.resolve(row('a'));
	expect(await pending).toBe(false);
	expect(state.selected).toBeUndefined();
	expect(state.findStudent('current')).toBeUndefined();
	state.dispose();
	expect(signals[1]?.aborted).toBe(true);
});
