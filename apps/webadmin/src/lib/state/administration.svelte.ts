import type { PlatformPermission } from '$lib/auth/platform-session';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { adminSession, errorMessage } from '$lib/api/client';
import { can } from '$lib/auth/platform-session';
import { navigationReady } from '@edaya/web-auth/performance';
import { SvelteURL, SvelteURLSearchParams } from 'svelte/reactivity';
import { fromStore, get } from 'svelte/store';

// Opening a detail must preserve the list DOM and its keyboard focus target.
export function listQuery() {
	const filters = Array.from(page.url.searchParams).filter(([key]) => key !== 'detail' && key !== 'delivery');
	return new SvelteURLSearchParams(filters).toString();
}

export function createAdministrationList<T extends {
	id: string;
}>(permission: PlatformPermission, load: (input: { offset: number; limit: number; search?: string }, params: URLSearchParams) => Promise<{
	items: T[];
	total?: number;
}>, active: () => boolean = () => true) {
	const admission = fromStore(adminSession);
	let rows = $state<T[]>([]);
	let total = $state<number>();
	let loading = $state(false);
	let error = $state('');
	let generation = $state(0);
	const search = $derived(page.url.searchParams.get('q') ?? '');
	const offset = $derived(Math.max(0, Number(page.url.searchParams.get('offset')) || 0));
	const query = $derived(listQuery());
	const selected = $derived(rows.find(row => row.id === page.url.searchParams.get('detail')));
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
		const url = new SvelteURL(page.url);
		for (const [key, value] of Object.entries(changes)) {
			if (value === undefined)
				url.searchParams.delete(key);
			else
				url.searchParams.set(key, value);
		}
		void goto(resolve((url.pathname + url.search) as '/'), { noScroll: true, keepFocus: true });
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
export function createAdministrationMutation(refresh: () => void) {
	let saving = $state(false);
	let error = $state('');
	let succeeded = $state(false);
	let intent = { fingerprint: '', requestId: '' };
	return {
		get saving() { return saving; },
		get error() { return error; },
		get succeeded() { return succeeded; },
		reset() {
			error = '';
			succeeded = false;
			intent = { fingerprint: '', requestId: '' };
		},
		async run<T, R>(action: string, body: T, command: (input: T & {
			requestId: string;
		}) => Promise<R>): Promise<R | undefined> {
			if (saving)
				return;
			const authority = get(adminSession).me;
			const fingerprint = JSON.stringify([authority?.actorId, action, body]);
			if (intent.fingerprint !== fingerprint)
				intent = { fingerprint, requestId: crypto.randomUUID() };
			saving = true;
			error = '';
			succeeded = false;
			try {
				const result = await command({ ...body, requestId: intent.requestId });
				if (get(adminSession).me !== authority)
					return undefined;
				succeeded = true;
				refresh();
				return result;
			}
			catch (reason) {
				if (get(adminSession).me === authority)
					error = errorMessage(reason);
				return undefined;
			}
			finally {
				saving = false;
			}
		},
	};
}
