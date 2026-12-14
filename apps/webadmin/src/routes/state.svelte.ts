import type { Administration } from '$lib/composition/context';
import { errorMessage } from '$lib/application/errors';
import { can } from '$lib/auth/platform-session';
import { fromStore } from 'svelte/store';

export function createOverviewState(dependencies: Pick<Administration, 'adminSession' | 'overview'>) {
	const { adminSession, overview: api } = dependencies;
	const admission = fromStore(adminSession);
	const allowed = () => can(admission.current.me, 'PLATFORM_ANALYTICS_READ');
	const attentionAllowed = () => can(admission.current.me, 'PLATFORM_OPERATIONS_READ')
		|| can(admission.current.me, 'PLATFORM_SUPPORT_READ')
		|| can(admission.current.me, 'PLATFORM_SCHOOL_READ');
	const combined = () => import.meta.env.VITE_PLATFORM_OVERVIEW_QUERY === 'true' && allowed() && attentionAllowed();
	// The two resources have the same owner and refresh action. Trend selection is independent.
	const overview = resource(combined, () => api.getPlatformOverview({}));
	const metrics = resource(() => allowed() && !combined(), () => api.getMetrics({}));
	const attention = resource(() => attentionAllowed() && !combined(), () => api.getAttention({}));
	const values = $derived(combined() ? overview.data?.metrics : metrics.data);
	const failure = $derived(combined() ? overview.error : metrics.error);
	const current = {
		get data() { return combined() ? overview.data?.attention : attention.data; },
		get error() { return combined() ? '' : attention.error; },
		refresh: attention.refresh,
	};
	return {
		get admission() { return admission.current; },
		current,
		get metrics() { return values; },
		get loading() { return allowed() && !values && !failure; },
		get error() { return failure; },
		refresh() {
			if (combined())
				overview.refresh();
			else
				metrics.refresh();
		},
	};
}

function resource<T>(enabled: () => boolean, request: () => Promise<T>) {
	let data = $state<T>();
	let error = $state('');
	let generation = $state(0);
	$effect(() => {
		void generation;
		data = undefined;
		error = '';
		if (!enabled())
			return;
		let current = true;
		void request()
			.then((value) => {
				if (current)
					data = value;
			})
			.catch((reason) => {
				if (current)
					error = errorMessage(reason);
			});
		return () => {
			current = false;
		};
	});
	return {
		get data() {
			return data;
		},
		get error() {
			return error;
		},
		refresh() {
			generation++;
		},
	};
}

export function operationalInsights(dependencies: Pick<Administration, 'adminSession' | 'overview'>) {
	const { adminSession, overview: api } = dependencies;
	const session = fromStore(adminSession);
	let days = $state<7 | 30>(7);
	const trend = resource(
		() => can(session.current.me, 'PLATFORM_NOTIFICATION_LOG_READ'),
		() => api.getDeliveryTrend({ days }),
	);
	return {
		trend,
		get days() {
			return days;
		},
		set days(n: 7 | 30) {
			days = n;
		},
	};
}
