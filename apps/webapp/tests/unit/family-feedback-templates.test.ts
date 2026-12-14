import type { FamilyFeedbackTemplate } from '../../src/lib/api/family-feedback-types';
import type { TemplatePort } from '../../src/routes/(app)/configuration/family-feedback-templates/application/templates';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { templateService } from '../../src/routes/(app)/configuration/family-feedback-templates/application/templates';

const { FamilyFeedbackTemplatesPageState } = await import('../../src/routes/(app)/configuration/family-feedback-templates/family-feedback-templates-page.svelte');

const data = { title: 'Term review', allowComment: true, isDefault: true, questions: [{ id: 'q', label: 'Examples', order: 0 }] };
const original: FamilyFeedbackTemplate = { ...data, id: 'original', createdAt: '2026-12-13', updatedAt: '2026-12-13' };

function setup(overrides: Partial<TemplatePort>) {
	const port = fakePort<TemplatePort>({
		identity: () => 'school:year:staff',
		denied: error => error === 'forbidden',
		async commit({ request, current, onSuccess }) {
			const result = await request();
			if (!current())
				return null;
			await onSuccess(result);
			return result;
		},
		...overrides,
	});
	return new FamilyFeedbackTemplatesPageState(() => new URL('http://localhost/configuration/family-feedback-templates'), {
		...templateService(port),
		versions: { hasLoaded: () => false, isStale: () => false, markLoaded() {} },
	});
}

test('a newly selected default clears the old one, edits preserve the selection and archived rows follow the filter', async () => {
	const state = setup({
		create: async (input) => {
			expect(input).toEqual(data);
			return { ...original, ...input, id: 'new' };
		},
		update: async input => ({ ...original, ...input, description: input.description ?? undefined }),
		archive: async id => ({ ...original, id, isDefault: false, archivedAt: '2026-12-14' }),
	});
	state.applyTemplates([original]);
	expect(await state.createTemplate({ ...data, successMessage: 'Saved' })).toBe('new');
	expect(state.templateFor('original')?.isDefault).toBe(false);
	await state.updateTemplate({ ...data, id: 'new', description: null, title: 'Edited' });
	expect(state.templateFor('new')?.title).toBe('Edited');
	await state.archiveTemplate('original');
	expect(state.templates.map(item => item.id)).toEqual(['new']);
	state.includeArchived = true;
	await state.archiveTemplate('new');
	expect(state.templateFor('new')?.archivedAt).toBe('2026-12-14');
	state.dispose();
});

test('an older template filter cannot replace a newer list, and denial clears the retained data', async () => {
	const held = deferred<FamilyFeedbackTemplate[]>();
	let denied = false;
	const state = setup({
		list: async (archived) => {
			if (denied)
				throw 'forbidden';
			return archived ? [original] : held.promise;
		},
	});
	const first = state.loadTemplates(false);
	expect(state.reloading).toBe(true);
	await state.loadTemplates(true);
	held.resolve([]);
	await first;
	expect(state.templates).toEqual([original]);
	denied = true;
	await state.refreshSlice();
	expect(state.denied).toBe(true);
	expect(state.templates).toEqual([]);
	expect(state.reloading).toBe(false);
	state.dispose();
});

test('actor change and teardown invalidate delayed template writes and reads', async () => {
	let identity = 'staff';
	const state = setup({ identity: () => identity, create: async () => original, list: async () => [original] });
	state.applyTemplates([original]);
	const create = state.createTemplate(data);
	identity = 'replacement';
	expect(await create).toBeNull();
	expect(state.templates).toEqual([]);
	const load = state.loadTemplates();
	state.dispose();
	await load;
	expect(state.templates).toEqual([]);
});
