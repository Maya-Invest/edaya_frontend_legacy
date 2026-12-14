import type { components } from '$lib/api/schema';
import type { EnrollmentDependencies } from '../../src/routes/(app)/school/students/application/enrollment';
import type { ProfilePort } from '../../src/routes/(app)/school/students/application/profile';
import type { StudentDetailHost } from '../../src/routes/(app)/school/students/lib/student-detail-host';
import type { Student } from '$lib/types/school';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createEnrollmentService } from '../../src/routes/(app)/school/students/application/enrollment';
import { createProfileService } from '../../src/routes/(app)/school/students/application/profile';

const { StudentEnrollmentsTabState } = await import('../../src/routes/(app)/school/students/[[id]]/(tabs)/enrollments/student-enrollments-tab.svelte');

const now = '2026-12-13T12:00:00Z';
type Port = Parameters<typeof createEnrollmentService>[0];

test('transfer preview lists only active optional subjects missing from the destination', async () => {
	const ids = ['arts', 'music', 'ended', 'mandatory', 'different', 'removed', 'past'];
	const data: components['schemas']['StudentSubjectEnrollmentsResponse'] = {
		studentId: 'a', periods: [], placements: [],
		offerings: ids.map(id => ({ id, classGroupId: 'one', completedPercentage: 0, chapterCount: 0, ongoingChapterCount: 0, completedChapterCount: 0, participationRevision: 0, isOffered: true, subjectId: id, name: id, isOptional: id !== 'mandatory' })),
		enrollments: ids.map(id => ({
			id, revision: 0, classSubjectId: id, studentClassEnrollmentId: id === 'different' ? 'other' : 'placement',
			enrolledAt: now, createdAt: now, source: 'explicit', periods: [], scope: id === 'past' ? 'periods' : 'annual',
			endedAt: id === 'ended' ? now : undefined, deletedAt: id === 'removed' ? now : undefined,
		})),
	};
	const service = createEnrollmentService(fakePort<Port>({
		now: () => now, participation: async () => data,
		offerings: async () => [{ subjectId: 'music', isOffered: true }, { subjectId: 'arts', isOffered: false }],
	}));
	expect(await service.preview('a', 'placement', 'two')).toEqual([{ subjectId: 'arts', name: 'arts' }]);
});

test('a failed transfer restores the earlier placement and permission loss stops history reads', async () => {
	const saved = deferred<void>();
	const commands: unknown[] = [];
	const service = createEnrollmentService(fakePort<Port>({
		now: () => now, nextId: () => 'request',
		transfer: input => { commands.push(input); return saved.promise; },
	}));
	const student: Student = {
		id: 'a', classId: 'one', enrollmentId: 'placement', name: 'Noa', email: '', initials: 'ND', birthdate: '', guardian: '', average: 0, status: 'active', attendance: null,
	};
	const host = fakePort<StudentDetailHost>({
		findStudent: () => student,
		patchStudent: (_, patch) => { Object.assign(student, patch); },
	});
	const effects: string[] = [];
	let allowed = true;
	const dependencies: EnrollmentDependencies = {
		service, scope: () => ['actor', 'school', allowed], context: { yearId: 'year', years: [] }, canRead: () => allowed,
		mutate: options => executeMutation(options, { bump: key => effects.push(key), success: value => effects.push(value), error: value => effects.push(value), translate: key => key }),
	};
	const state = new StudentEnrollmentsTabState(() => host, dependencies);
	const pending = state.transferClass({ studentId: 'a', enrollmentId: 'placement', nextClassGroupId: 'two', acknowledgedDroppedSubjectIds: ['arts'] });
	expect(student.classId).toBe('two');
	expect(commands).toEqual([{ enrollmentId: 'placement', nextEnrollmentId: 'enr-a-request', nextClassGroupId: 'two', effectiveAt: now, acknowledgedDroppedSubjectIds: ['arts'] }]);
	student.name = 'Updated independently';
	saved.reject(new Error('conflict'));
	expect(await pending).toBe(false);
	expect(student).toMatchObject({ classId: 'one', enrollmentId: 'placement', name: 'Updated independently' });
	expect(effects).toEqual(['conflict']);
	allowed = false;
	expect(state.historyStatusFor('a')).toEqual({ status: 'denied' });
	expect(await state.query()(new URL('https://example.test/school/students/a/enrollments'))).toMatchObject({ status: 'denied' });
	state.clear();
});

test('photo upload does not publish into another school and review sends the displayed revision', async () => {
	let active = true;
	const commands: unknown[] = [];
	const service = createProfileService(fakePort<ProfilePort>({
		upload: async () => { active = false; return { attachmentId: 'asset' }; },
		requestId: (kind, id) => kind + '-' + id,
		review: async input => commands.push(input),
		publish: async input => commands.push(input),
	}));
	await expect(service.publishPhoto('school', 'a', new File([], 'photo.jpg'), () => active)).rejects.toThrow('Context changed');
	await service.reviewPhoto('a', { id: 'submission', version: 3 }, ' blurry ');
	expect(commands).toEqual([{ decision: 'reject', expectedVersion: 3, rejectionReason: 'blurry', requestId: 'review-a', submissionId: 'submission' }]);
});

test('guardian link preserves defaults, relationship overrides and the deterministic link ID', async () => {
	const service = createProfileService(fakePort<ProfilePort>({ now: () => now, link: async input => input }));
	expect(await service.link({ studentId: 'a', guardianId: 'g', relationshipFields: { relationship: 'mother', canPickup: true, isPrimary: false, isBillingContact: false, legalGuardian: false, receivesAcademicReports: true, receivesAttendanceAlerts: true } })).toMatchObject({
		id: 'gl-g-a', studentId: 'a', guardianId: 'g', relationship: 'mother', createdAt: now, canPickup: true,
		isBillingContact: false, legalGuardian: false, receivesAttendanceAlerts: true, receivesAcademicReports: true,
	});
});
