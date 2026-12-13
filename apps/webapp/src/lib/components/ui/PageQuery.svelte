<script lang="ts" generics="T extends PageLoadMeta">
	import type { PageLoadMeta } from '$lib/page/load-state';
	import type { PageQueryFn } from '$lib/queries/page-query-runtime';
	import type { Snippet } from 'svelte';
	import { page } from '$app/stores';
	import { academicContext } from '$lib/academic/context.svelte';
	import { listRouteCacheKey } from '$lib/detail-route-patterns';
	import { t } from '$lib/i18n';
	import { LoaderCircle } from '$lib/icons';
	import {
		getPageQueryCache,
		invalidatePageQueryCache,
		setPageQueryCache,
	} from '$lib/queries/page-query-cache';
	import {
		bindPageQuery,
		composePageQueryIdentity,
		isPageQueryAbortError,
	} from '$lib/queries/page-query-runtime';
	import { pageQueryStatus } from '$lib/queries/page-query-status.svelte';
	import { PAGE_QUERY_RETRY } from '$lib/queries/retry-context';
	import { navigationReady } from '@edaya/web-auth/performance';
	import { onDestroy, untrack, setContext } from 'svelte';

	const {
		query,
		cacheKey = listRouteCacheKey,
		cache = true,
		preserveWhileLoading = false,
		compactLoading = false,
		backgroundLoading = false,
		loadingSurfaceKey = (url: URL) => url.pathname,
		loadingTitle,
		children,
	}: {
		query: PageQueryFn<T>;
		cacheKey?: (url: URL) => string;
		cache?: boolean;
		/** Keep mounted forms during a refresh of the same route and account scope. */
		preserveWhileLoading?: boolean;
		compactLoading?: boolean;
		/** Supplementary reads keep the primary table in place. */
		backgroundLoading?: boolean;
		/** Shared list/detail owners can preserve their collection while selection changes. */
		loadingSurfaceKey?: (url: URL) => string;
		loadingTitle?: string;
		children: Snippet<[T]>;
	} = $props();

	let result = $state<T | null>(null);
	let loadedKey = $state<string | null>(null);
	let instanceCacheKey: string | null = null;
	let loadVersion = 0;
	let loadedSurface: string | null = null;
	setContext(PAGE_QUERY_RETRY, () => {
		if (instanceCacheKey)
			invalidatePageQueryCache(instanceCacheKey);
		loadedKey = null;
	});

	// Detail drawer URLs share the list's request identity, including while a read is pending.
	const queryKey = $derived(cacheKey($page.url));
	const querySurface = $derived(loadingSurfaceKey($page.url));
	$effect(() => {
		const url = untrack(() => $page.url);
		const generation = academicContext.scopeGeneration;
		const key = queryKey;
		const identity = composePageQueryIdentity(key, generation);
		const surface = `${querySurface}|${generation}`;
		instanceCacheKey = key;

		const controller = new AbortController();
		const version = ++loadVersion;

		if (identity === loadedKey && result !== null) {
			return () => {
				controller.abort();
			};
		}

		const cached = cache ? getPageQueryCache<T>(key) : undefined;
		if (cached) {
			result = cached;
			loadedKey = identity;
			loadedSurface = surface;
			untrack(() => pageQueryStatus.markReady(key));
			if (!backgroundLoading && (cached.status === 'ready' || cached.status === 'empty'))
				navigationReady();
			return () => {
				controller.abort();
			};
		}

		if (identity !== loadedKey && (!preserveWhileLoading || loadedSurface !== surface)) {
			result = null;
		}
		// Publishing status must not subscribe this load to sibling queries.
		untrack(() => pageQueryStatus.markPending(key));

		const runQuery = untrack(() => bindPageQuery(query));
		void untrack(() => runQuery(url, { signal: controller.signal }))
			.then((data) => {
				if (version !== loadVersion || controller.signal.aborted) {
					return;
				}
				result = data;
				loadedKey = identity;
				loadedSurface = surface;
				if (cache) {
					setPageQueryCache(key, data);
				}
				pageQueryStatus.markReady(key);
				if (!backgroundLoading && (data.status === 'ready' || data.status === 'empty'))
					navigationReady();
			})
			.catch((error: unknown) => {
				if (
					version !== loadVersion
					|| controller.signal.aborted
					|| isPageQueryAbortError(error)
				) {
					return;
				}
				const fallback = {
					status: 'error',
					errorMessage: 'Unable to load this page.',
				} as T;
				result = fallback;
				loadedKey = identity;
				pageQueryStatus.markReady(key);
			});

		return () => {
			controller.abort();
		};
	});

	onDestroy(() => {
		loadVersion += 1;
		if (cache && instanceCacheKey) {
			invalidatePageQueryCache(instanceCacheKey);
		}
	});
</script>

{#if result}
	{@render children(result)}
{:else if backgroundLoading}
	<span class="sr-only" role="status">{loadingTitle ?? $t('dataState.loading')}</span>
{:else}
	<div
		class={compactLoading ? 'flex items-center gap-3 py-4' : 'flex min-h-[40vh] flex-col items-center justify-center gap-4 p-8 animate-fade-in'}
		role="status"
		aria-live="polite"
	>
		<LoaderCircle class="h-8 w-8 animate-spin text-primary" />
		<p class="text-sm text-muted-foreground">{loadingTitle ?? $t('dataState.loading')}</p>
	</div>
{/if}
