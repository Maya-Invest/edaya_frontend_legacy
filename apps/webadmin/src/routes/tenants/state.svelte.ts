import type { components } from '@maya-invest/edaya-api-client/schema';
import { page } from '$app/state';
import { adminSession, errorMessage, platform } from '$lib/api/client';
import { can } from '$lib/auth/platform-session';
import { createAdministrationList, createAdministrationMutation } from '$lib/state/administration.svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { fromStore } from 'svelte/store';

type School = components['schemas']['ListSchoolsResponse']['items'][number];
type Invitation = components['schemas']['ListCreationInvitationsResponse']['items'][number];
export function createSchoolsState() {
	const organization = $derived(page.url.searchParams.get('organization'));
	const access = $derived(page.url.searchParams.get('access'));
	const admission = fromStore(adminSession);
	const tab = $derived(can(admission.current.me, 'PLATFORM_INVITATION_READ')
		&& (page.url.searchParams.get('tab') === 'invitations'
			|| (!can(admission.current.me, 'PLATFORM_SCHOOL_READ') && !can(admission.current.me, 'PLATFORM_ORGANIZATION_READ')))
		? 'invitations'
		: 'schools');
	type Row = School & { organization?: components['schemas']['ListOrganizationsResponse']['items'][number] | null };
	const schools = createAdministrationList<Row>('PLATFORM_SCHOOL_READ', (input) => {
		const filter = {
			...input,
			...(organization !== null ? { organizationId: organization || null } : {}),
			...(access === 'active' || access === 'suspended' ? { active: access === 'active' } : {}),
		};
		if (import.meta.env.VITE_TENANT_LABELS_QUERY === 'true' && can(admission.current.me, 'PLATFORM_ORGANIZATION_READ'))
			return platform.platformUsers.listSchoolsWithOrganizations(filter);
		return platform.platformUsers.listSchools(filter);
	}, () => tab === 'schools');
	const invitations = createAdministrationList('PLATFORM_INVITATION_READ', input => platform.platformUsers.listCreationInvitations(input), () => tab === 'invitations');
	const mutation = createAdministrationMutation(() => {
		schools.refresh();
		invitations.refresh();
	});
	let editing = $state<'school' | 'invite' | 'resend' | 'revoke' | ''>('');
	let draft = $state({ schoolId: '', revision: 0, active: true, organizationId: null as string | null, reason: '' });
	let email = $state('');
	let locale = $state<'en' | 'fr'>('fr');
	let target = $state<Invitation>();
	type Organizations = components['schemas']['ListOrganizationsResponse']['items'];
	let organizations = $state<Organizations>([]);
	let labels = $state<Organizations>([]);
	let organizationsLoading = $state(false);
	let organizationsError = $state('');
	let labelError = $state('');
	let organizationRefresh = $state(0);
	let query = $state('');
	let search = $state('');
	let offset = $state(0);
	let next = $state(false);
	const pageSize = 25;
	const allowed = $derived(tab === 'schools' && can(admission.current.me, 'PLATFORM_ORGANIZATION_READ'));
	const pageLabels = $derived(schools.rows.flatMap(row => row.organization ? [row.organization] : []));
	const listed = $derived(allowed
		? Array.from(new SvelteMap([...pageLabels, ...labels, ...organizations].map(row => [row.id, row])).values())
		: []);
	$effect(() => {
		const value = query.trim();
		const commit = () => {
search = value;
offset = 0;
};
		if (!value) {
			commit();
			return;
		}
		const timer = setTimeout(commit, 300);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		void admission.current.me;
		void organizationRefresh;
		let current = true;
		organizations = [];
		next = false;
		organizationsError = '';
		organizationsLoading = allowed;
		if (allowed) {
			void platform.platformUsers.listOrganizations({ limit: pageSize + 1, offset, ...(search ? { search } : {}) }).then(({ items }) => {
				if (current) {
					next = items.length > pageSize;
					organizations = items.slice(0, pageSize);
				}
			}).catch((error) => {
				if (current)
					organizationsError = errorMessage(error);
			}).finally(() => {
				if (current)
					organizationsLoading = false;
			});
		}
		return () => {
current = false;
};
	});
	$effect(() => {
		void admission.current.me;
		void organizationRefresh;
		let current = true;
		labels = [];
		labelError = '';
		if (allowed && !organizationsLoading) {
			const references = [...schools.rows.map(row => row.policy.organizationId), organization, editing === 'school' && draft.organizationId];
			const ids = Array.from(new SvelteSet(references.filter((id): id is string => !!id && !organizations.some(row => row.id === id) && !pageLabels.some(row => row.id === id))));
			if (ids.length) {
				void platform.platformUsers.listOrganizations({ ids, limit: ids.length, offset: 0 }).then(({ items }) => {
					if (current)
						labels = items;
				}).catch((error) => {
					if (current)
						labelError = errorMessage(error);
				});
			}
		}
		return () => {
current = false;
};
	});
	return { schools, invitations, mutation, get organizationsLoading() {
return organizationsLoading;
}, get organizationsError() {
return organizationsError || labelError;
}, refreshOrganizations() {
organizationRefresh++;
}, get organizationQuery() {
return query;
}, set organizationQuery(value: string) {
query = value;
}, get organizationOffset() {
return offset;
}, get organizationNext() {
return next;
}, moveOrganizations(direction: 1 | -1) {
offset = Math.max(0, offset + direction * pageSize);
}, get organizationPage() {
return organizations;
}, get organizationOptions() {
return listed.filter(row => !row.archived && (row.id === draft.organizationId || organizations.some(item => item.id === row.id)));
}, get tab() {
return tab;
}, get editing() {
		return editing;
	}, get draft() {
		return draft;
	}, get organizations() {
		return listed;
	}, get target() {
		return target;
	}, get email() {
		return email;
	}, set email(value: string) {
		email = value;
	}, get locale() {
		return locale;
	}, set locale(value: 'en' | 'fr') {
		locale = value;
	}, edit(row: School) {
		draft = { schoolId: row.id, revision: row.revision, active: row.policy.active, organizationId: row.policy.organizationId, reason: '' };
		editing = 'school';
		mutation.reset();
	}, invite() {
		email = '';
		locale = 'fr';
		editing = 'invite';
		mutation.reset();
	}, act(row: Invitation, action: 'resend' | 'revoke') {
		target = row;
		editing = action;
		mutation.reset();
	}, close() {
		if (!mutation.saving)
			editing = '';
	}, async save() {
		let result: unknown;
		if (editing === 'school')
			result = await mutation.run('school.update', draft, input => platform.platformUsers.updateSchool(input));
		else if (editing === 'invite')
			result = await mutation.run('invitation.issue', { email, locale }, input => platform.platformUsers.issueCreationInvitation(input));
		else if (target && (editing === 'resend' || editing === 'revoke'))
			result = await mutation.run(`invitation.${editing}`, { id: target.id, revision: target.revision, action: editing }, input => platform.platformUsers.actCreationInvitation(input));
		if (result)
			editing = '';
	} };
}
