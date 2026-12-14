import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { createAdministrationMutation } from '$lib/state/administration.svelte';

type Organization = components['schemas']['ListOrganizationsResponse']['items'][number];
export function createOrganizationsState(dependencies: Pick<Administration, 'adminSession' | 'directory' | 'id'>, refresh: () => void) {
  const { id: nextId, directory: api } = dependencies;
  const mutation = createAdministrationMutation(dependencies, refresh);
	let draft = $state({ id: '', revision: 0, name: '', email: '', phone: '', address: '', archived: false });
	let editing = $state(false);
	return { mutation, get draft() {
			return draft;
		}, get editing() {
			return editing;
		}, edit(row?: Organization) {
			mutation.reset();
			draft = row ? { ...row, email: row.email ?? '', phone: row.phone ?? '', address: row.address ?? '' } : { id: nextId(), revision: 0, name: '', email: '', phone: '', address: '', archived: false };
			editing = true;
		}, close() {
			if (!mutation.saving)
				editing = false;
		}, async save() {
			const result = await mutation.run('organization', { id: draft.id, revision: draft.revision, organization: { name: draft.name, email: draft.email || null, phone: draft.phone || null, address: draft.address || null, archived: draft.archived } }, input => api.saveOrganization(input));
			if (result)
				editing = false;
		} };
}
