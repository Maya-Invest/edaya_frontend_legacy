import type { CorrectionCommands } from '../../../../../src/routes/(app)/school/corrections/application/service';
import { fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createCorrections } from '../../../../../src/routes/(app)/school/corrections/application/service';

function service(commands: Partial<CorrectionCommands>) {
	return createCorrections({
		id: testClock().id,
		commands: () => fakePort<CorrectionCommands>(commands),
		async list() { throw new Error('Unexpected list'); },
		async get() { throw new Error('Unexpected detail'); },
	});
}

test('grade rejection preserves revision, trims the reason and sends no confirmation field', async () => {
	const inputs: unknown[] = [];
	const app = service({ rejectAssessmentMarksCorrection: async input => inputs.push(input) });
	await app.decide({ id: 'grade', version: 4, workflow: 'grades' }, 'reject', '  check mark  ', true);
	expect(inputs).toEqual([{ correctionId: 'grade', expectedVersion: 4, reason: 'check mark', requestId: testClock().id() }]);
});

test('teacher decisions preserve confirmation policy and create a new request ID per action', async () => {
	const inputs: unknown[] = [];
	const app = service({
		rejectTeacherCorrection: async input => inputs.push(input),
		approveTeacherCorrection: async input => inputs.push(input),
	});
	const detail = { id: 'roll', version: 8, workflow: 'attendance' } as const;
	await app.decide(detail, 'reject', '  check attendance  ', true);
	await app.decide(detail, 'approve', '', true);
	const ids = testClock();
	const base = { correctionId: 'roll', expectedVersion: 8 };
	expect(inputs).toEqual([
		{ ...base, requestId: ids.id(), confirmConsequences: false, reason: 'check attendance' },
		{ ...base, requestId: ids.id(), confirmConsequences: true },
	]);
});
