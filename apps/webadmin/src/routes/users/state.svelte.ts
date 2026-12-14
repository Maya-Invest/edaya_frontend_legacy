import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { errorMessage } from '$lib/application/errors';
import { can } from '$lib/auth/platform-session';
import { createAdministrationMutation } from '$lib/state/administration.svelte';
import { SvelteURL } from 'svelte/reactivity';
import { fromStore } from 'svelte/store';

export function createUsersState(dependencies: Pick<Administration, 'adminSession' | 'id' | 'operators'>) {
	const { adminSession, operators: api } = dependencies;
	const admission = fromStore(adminSession);
	let rows = $state<components['schemas']['PlatformUserResponse'][]>([]);
	let loading = $state(false);
	let error = $state('');
	let revision = $state(0);
	const mutation = createAdministrationMutation(dependencies, () => {
		revision++;
	});
	let editing = $state(false);
	let draft = $state({ id: '', revision: 0, email: '', active: true, permissions: [] as components['schemas']['PlatformUserResponse']['permissions'], reason: '' });
	const search = $derived(page.url.searchParams.get('q') ?? '');
	const selected = $derived(rows.find(row => row.id === page.url.searchParams.get('operator')));
	const filtered = $derived(rows.filter(row => row.email.toLowerCase().includes(search.toLowerCase())));
	$effect(() => {
		const actor = admission.current.me;
		void revision;
		let active = true;
		rows = [];
		error = '';
		if (!can(actor, 'PLATFORM_USER_READ')) {
			loading = false;
			return;
		}
		loading = true;
		void api.list()
			.then((data) => {
			if (active) {
				rows = data;
			}
		})
			.catch((e) => {
			if (active) {
				error = errorMessage(e);
			}
		})
			.finally(() => {
			if (active) {
				loading = false;
			}
		});
		return () => {
			active = false;
		};
	});
	function select(id: string | undefined = undefined) {
		const url = new SvelteURL(page.url);
		if (id) {
			url.searchParams.set('operator', id);
		}
		else {
			url.searchParams.delete('operator');
		}
		void goto(resolve((url.pathname + url.search) as '/'), {
			noScroll: true,
			keepFocus: true,
		});
	}
	return {
		get admission() {
			return admission.current;
		},
		get rows() {
			return rows;
		},
		get loading() {
			return loading;
		},
		get error() {
			return error;
		},
		get revision() {
			return revision;
		},
		set revision(next: typeof revision) {
			revision = next;
		},
		get search() {
			return search;
		},
		get selected() {
			return selected;
		},
		get filtered() {
			return filtered;
		},
		select,
		mutation,
		get editing() { return editing; },
		get draft() { return draft; },
		edit(row?: components['schemas']['PlatformUserResponse']) {
			mutation.reset();
			draft = row ? { id: row.id, revision: row.revision, email: row.email, active: row.isActive, permissions: [...row.permissions], reason: '' } : { id: '', revision: 0, email: '', active: true, permissions: [], reason: '' };
			editing = true;
		},
		close() {
			if (!mutation.saving)
				editing = false;
		},
		async save() {
			const result = draft.id
				? await mutation.run('operator.update', { id: draft.id, revision: draft.revision, active: draft.active, permissions: draft.permissions, reason: draft.reason }, input => api.updateOperator(input))
				: await mutation.run('operator.create', { email: draft.email, permissions: draft.permissions }, input => api.create(input));
			if (result)
				editing = false;
		},
	};
}
