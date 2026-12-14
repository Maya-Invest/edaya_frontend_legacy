import { expect, mock, test } from 'bun:test';


const correct = mock(async (input: { entityId: string; identifier: string }) => ({ id: input.entityId, identifier: input.identifier }));
const { mapTeacher } = await import('../../src/lib/api/teachers-data');
const { personFieldDraft } = await import('../../src/lib/people-profile-fields');
const { IdentifierCorrectionState } = await import('../../src/lib/smart-components/human-identifier/identifier-correction-state.svelte');

test('a teacher with no identifier can be assigned their first one from the profile editor', async () => {
	const teacher = mapTeacher({ id: 'internal-teacher-id', schoolId: 'school', firstName: 'Ada', lastName: 'Jones', isActive: true });
	const draft = personFieldDraft('teacher', teacher);
	const correction = new IdentifierCorrectionState({
		authSession: { schoolId: 'school' },
		caller: () => 'owner:staff',
		newId: () => 'request-id',
		runMutation: write => write(),
		correctHumanIdentifier: input => correct({ ...input, identifier: input.identifier ?? '' }),
		translate: key => key,
	}, () => ({
		kind: 'teacher', entityId: teacher.id, identifier: draft.identifier ?? '', onCorrected: value => { draft.identifier = value; },
	}));

	correction.begin();
	expect(correction.expected).toBe('');
	correction.proposed = '  tc-001 ';
	expect(correction.valid).toBe(true);
	await correction.submit();

	expect(correct.mock.calls[0]?.[0]).toMatchObject({ group: 'teachers', entityId: teacher.id, expectedIdentifier: null, identifier: 'TC-001' });
	expect(draft.identifier).toBe('TC-001');
});
