import type { SubjectEnrollmentPort } from '../../src/lib/application/subject-enrollment';
import type { EnrollmentEditorContext, EnrollmentOperation, ParticipationData } from '../../src/lib/subjects/enrollment-editor';
import type { SubjectStudentsPort } from '../../src/routes/(app)/classes/[classId]/teaching/[[id]]/(tabs)/students/application/subject-students';
import { fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { subjectEnrollmentService } from '../../src/lib/application/subject-enrollment';
import { subjectRosterCandidates } from '../../src/routes/(app)/classes/[classId]/teaching/[[id]]/(tabs)/students/application/subject-students';

const context: EnrollmentEditorContext = {
	schoolId: 'school',
	academicYearId: 'year',
	classGroupId: 'class',
	className: 'Class',
	yearName: 'Year',
	zone: 'UTC',
	students: [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }],
};

function setup(input: Partial<SubjectEnrollmentPort>) {
	const clock = testClock();
	return subjectEnrollmentService(fakePort<SubjectEnrollmentPort>({
		translate: key => key,
		describe: String,
		now: () => new Date(clock.now()).toISOString(),
		requestId: clock.id,
		identity: () => 'staff',
		allowed: () => true,
		...input,
	}));
}

test('subject validation rejects duplicate students before any reads and detects differing revisions', async () => {
	const requests: string[] = [];
	const service = setup({
		load: async (id, year) => {
			requests.push(id);
			return {
				studentId: id,
				placements: [{ id, classGroupId: 'class', status: 'active', academicYearId: year }],
				offerings: [{ id: 'music', classGroupId: 'class', isOptional: true, isOffered: true, participationRevision: id === 'one' ? 1 : 2 }],
				enrollments: [],
				periods: [],
			} as unknown as ParticipationData;
		},
	});
	await expect(service.load({ ...context, students: [...context.students, ...context.students] }, () => true, [])).rejects.toThrow('participation.reselect');
	expect(requests).toEqual([]);
	await expect(service.load(context, () => true, [])).rejects.toThrow('participation.reloadReview');
	expect(requests).toEqual(['one', 'two']);
});

test('subject service commits only an active batch of one to 500 operations with the affected revisions', async () => {
	const submissions: Parameters<SubjectEnrollmentPort['submit']>[0][] = [];
	const service = setup({
		commit: options => options.request(),
		submit: async (input) => {
			submissions.push(input);
			return { enrollmentIds: [], revisions: {} };
		},
	});
	const operations: EnrollmentOperation[] = Array.from({ length: 501 }, (_, i) => ({
		studentClassEnrollmentId: String(i),
		classSubjectId: 'music',
		selection: { scope: 'annual' },
	}));
	const offerings = [{ id: 'art', participationRevision: 2 }, { id: 'music', participationRevision: 7 }] as ParticipationData['offerings'];
	const submit = (count: number, current = true) => service.save(operations.slice(0, count), offerings, () => current, async () => {});
	expect(await submit(0)).toBe(false);
	expect(await submit(501)).toBe(false);
	expect(await submit(1, false)).toBe(false);
	expect(submissions).toHaveLength(0);
	expect(await submit(500)).toBe(true);
	expect(submissions).toHaveLength(1);
	expect(submissions[0]?.expectedRevisions).toEqual({ music: 7 });
	expect(submissions[0]?.operations).toEqual(operations.slice(0, 500));
});

test('teaching candidates use active placements at the cutoff and preserve placement order and unknown names', async () => {
	const cutoff = '2026-09-17T12:00:00Z';
	const ports = fakePort<SubjectStudentsPort>({
		now: () => cutoff,
		listEnrollments: async (query) => {
			expect(query).toMatchObject({ academicYearId: 'year', classGroupId: 'class', status: 'active' });
			return [
				{ id: 'expired', studentId: 'three', endedAt: cutoff },
				{ id: 'current', studentId: 'two', endedAt: null },
				{ id: 'future', studentId: 'one', endedAt: '2026-10-01T00:00:00Z' },
			] as Awaited<ReturnType<SubjectStudentsPort['listEnrollments']>>;
		},
		listStudents: async (query) => {
			expect(query).toMatchObject({ id: { $in: ['two', 'one'] } });
			return [{ id: 'one', firstName: 'Jo', lastName: 'Doe' }] as Awaited<ReturnType<SubjectStudentsPort['listStudents']>>;
		},
	});
	expect(await subjectRosterCandidates(ports, context)).toEqual([
		{ id: 'two', enrollmentId: 'current', name: 'two' },
		{ id: 'one', enrollmentId: 'future', name: 'Doe Jo' },
	]);
});

test('an empty roster avoids the directory and failed reads propagate for retry', async () => {
	let attempts = 0;
	const ports = fakePort<SubjectStudentsPort>({
		now: () => '2026-09-17T12:00:00Z',
		listEnrollments: async () => {
			if (++attempts === 1)
				throw new Error('roster unavailable');
			return [];
		},
	});
	await expect(subjectRosterCandidates(ports, context)).rejects.toThrow('roster unavailable');
	expect(await subjectRosterCandidates(ports, context)).toEqual([]);
});
