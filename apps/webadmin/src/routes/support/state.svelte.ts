import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { page } from '$app/state';
import { can } from '$lib/auth/platform-session';
import { createAdministrationList, createAdministrationMutation } from '$lib/state/administration.svelte';

type Case = components['schemas']['ListSupportCasesResponse']['items'][number];
type Grant = components['schemas']['ListSupportGrantsResponse']['items'][number];
export const readActions = ['school.summary', 'school.structure', 'school.onboarding'] as const;
export function createSupportState(dependencies: Pick<Administration, 'adminSession' | 'id' | 'support'>) {
	const { support: api } = dependencies;
	const cases = createAdministrationList(dependencies, 'PLATFORM_SUPPORT_READ', (input, params) => api.listSupportCases({ ...input, unresolved: params.get('unresolved') === 'true' }));
	const grants = createAdministrationList(dependencies, 'PLATFORM_SUPPORT_READ', input => api.listSupportGrants(input));
	const mutation = createAdministrationMutation(dependencies, () => {
		cases.refresh();
		grants.refresh();
	});
	let editing = $state<'' | 'create' | 'update' | 'reply' | 'request' | 'revoke'>('');
	let target = $state<Case>();
	let grant = $state<Grant>();
	let draft = $state({ schoolId: '', subject: '', description: '', assigneeId: '', priority: 'normal' as Case['priority'], status: 'open' as Case['status'], text: '', internal: false, actions: [...readActions] as Grant['actions'], minutes: 30 });
	let projection = $state<components['schemas']['ReadSupportResponse']>();
	let reading = $state(false);
	let readError = $state('');
	const readMutation = createAdministrationMutation(dependencies, () => { });
	$effect(() => {
		void cases.rows;
		void grants.rows;
		if (!can(cases.admission.me, 'PLATFORM_SUPPORT_ACCESS'))
			projection = undefined;
	});
	return { cases, grants, mutation, readMutation, get tab() {
			return page.url.searchParams.get('tab') === 'access' ? 'access' : 'cases';
		}, get editing() {
			return editing;
		}, get draft() {
			return draft;
		}, get target() {
			return target;
		}, get grant() {
			return grant;
		}, get projection() {
			return projection;
		}, get reading() {
			return reading;
		}, get readError() {
			return readError;
		}, edit(action: typeof editing, row?: Case, access?: Grant) {
			mutation.reset();
			editing = action;
			target = row;
			grant = access;
			projection = undefined;
			draft = { schoolId: row?.schoolId ?? '', subject: row?.subject ?? '', description: row?.description ?? '', assigneeId: row?.assigneeId ?? '', priority: row?.priority ?? 'normal', status: row?.status ?? 'open', text: '', internal: false, actions: [...readActions], minutes: 30 };
		}, close() {
			if (!mutation.saving)
				editing = '';
		}, clearProjection() { projection = undefined; }, async read(row: Grant, action: Grant['actions'][number]) {
			if (reading)
				return;
			reading = true;
			projection = undefined;
			readError = '';
			readMutation.reset();
			const result = await readMutation.run('support.read', { grantId: row.id, action }, input => api.readSupport(input));
			if (result && can(cases.admission.me, 'PLATFORM_SUPPORT_ACCESS'))
				projection = result;
			readError = readMutation.error;
			reading = false;
		}, async save() {
			let result: unknown;
			if (editing === 'create')
				result = await mutation.run('case.create', { schoolId: draft.schoolId, subject: draft.subject, description: draft.description }, input => api.createSupportCase(input));
			else if (target && editing === 'update')
				result = await mutation.run('case.update', { id: target.id, revision: target.revision, assigneeId: draft.assigneeId || null, priority: draft.priority, status: draft.status }, input => api.updateSupportCase(input));
			else if (target && editing === 'reply')
				result = await mutation.run('case.reply', { id: target.id, revision: target.revision, text: draft.text, internal: draft.internal }, input => api.replySupportCase(input));
			else if (target && editing === 'request')
				result = await mutation.run('support.request', { caseId: target.id, actions: draft.actions, minutes: draft.minutes }, input => api.requestSupportGrant(input));
			else if (grant && editing === 'revoke')
				result = await mutation.run('support.revoke', { id: grant.id, revision: grant.revision, decision: 'revoke' as const }, input => api.decideSupportGrant(input));
			if (result)
				editing = '';
		} };
}
