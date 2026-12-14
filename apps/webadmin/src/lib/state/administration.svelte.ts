import type { PlatformPermission } from '$lib/auth/platform-session';
import type { Administration } from '$lib/composition/context';
import { errorMessage } from '$lib/application/errors';
import { createMutation } from '$lib/application/mutation';
import { can } from '$lib/auth/platform-session';
import { navigationReady } from '@edaya/web-auth/performance';
import { onDestroy } from 'svelte';
import { SvelteURL, SvelteURLSearchParams } from 'svelte/reactivity';
import { fromStore, get } from 'svelte/store';

// Opening a detail must preserve the list DOM and its keyboard focus target.
export function listQuery(url: URL) {
	const filters = Array.from(url.searchParams).filter(([key]) => key !== 'detail' && key !== 'delivery');
	return new SvelteURLSearchParams(filters).toString();
}

export function createAdministrationList<T extends {
	id: string;
}>(dependencies: Pick<Administration, 'navigation' | 'adminSession'>, permission: PlatformPermission, load: (input: { offset: number; limit: number; search?: string }, params: URLSearchParams) => Promise<{
	items: T[];
	total?: number;
}>, active: () => boolean = () => true) {
	const { adminSession } = dependencies;
	const admission = fromStore(adminSession);
	let rows = $state<T[]>([]);
	let total = $state<number>();
	let loading = $state(false);
	let error = $state('');
	let generation = $state(0);
	const search = $derived(dependencies.navigation.url.searchParams.get('q') ?? '');
	const offset = $derived(Math.max(0, Number(dependencies.navigation.url.searchParams.get('offset')) || 0));
	const query = $derived(listQuery(dependencies.navigation.url));
	const selected = $derived(rows.find(row => row.id === dependencies.navigation.url.searchParams.get('detail')));
	$effect(() => {
		const me = admission.current.me;
		const input = { offset, limit: 25, ...(search ? { search } : {}) };
		void generation;
		let current = true;
		rows = [];
		total = undefined;
		error = '';
		const allowed = can(me, permission) && active();
		loading = allowed;
		if (allowed) {
			void load(input, new SvelteURLSearchParams(query)).then((result) => {
				if (current) {
					rows = result.items;
					total = result.total;
					if (permission === 'PLATFORM_SCHOOL_READ' || permission === 'PLATFORM_INVITATION_READ')
						navigationReady();
				}
			}).catch((reason) => {
				if (current)
					error = errorMessage(reason);
			}).finally(() => {
				if (current)
					loading = false;
			});
		}
		return () => {
			current = false;
		};
	});
	function navigate(changes: Record<string, string | undefined>) {
		const url = new SvelteURL(dependencies.navigation.url);
		for (const [key, value] of Object.entries(changes)) {
			if (value === undefined)
				url.searchParams.delete(key);
			else
				url.searchParams.set(key, value);
		}
		void dependencies.navigation.go(url.pathname + url.search, { noScroll: true, keepFocus: true });
	}
	return {
		get admission() { return admission.current; },
		get allowed() { return can(admission.current.me, permission); },
		get rows() { return rows; },
		get total() { return total; },
		get loading() { return loading; },
		get error() { return error; },
		get search() { return search; },
		get offset() { return offset; },
		get selected() { return selected; },
		select: (id?: string) => navigate({ detail: id }),
		paginate: (delta: number) => navigate({ offset: String(Math.max(0, offset + delta * 25)), detail: undefined }),
		refresh: () => { generation++; },
	};
}
export function createAdministrationMutation(dependencies: Pick<Administration, 'adminSession' | 'id'>, refresh: () => void) {
	const { adminSession, id } = dependencies;
	const state = $state({ saving: false, error: '', succeeded: false });
	const mutation = createMutation(state, { actor: () => get(adminSession).me, describe: errorMessage, refresh, id });
	onDestroy(mutation.dispose);
	return {
		get saving() { return state.saving; },
		get error() { return state.error; },
		get succeeded() { return state.succeeded; },
		run: mutation.run,
		reset: mutation.reset,
	};
}
