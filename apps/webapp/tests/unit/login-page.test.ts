import type { AfterNavigate } from '@sveltejs/kit';
import type { LoginPort } from '../../src/routes/login/login-page.svelte';
import { deferred, fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { LoginPageState } from '../../src/routes/login/login-page.svelte';

function login(overrides: Partial<LoginPort>) {
	const destinations: string[] = [];
	let url = new URL('https://staff.example/login');
	const page = new LoginPageState(() => url, fakePort<LoginPort>({
		goto: async (href) => { destinations.push(href); },
		classEntry: async () => undefined,
		...overrides,
	}));
	const visit = (path = '/login') => {
		url = new URL(path, url);
		const navigation: AfterNavigate = {
			type: 'goto',
			from: null,
			to: { params: {}, route: { id: '/login' }, url, scroll: null },
			willUnload: false,
			complete: Promise.resolve(),
		};
		return page.enter(navigation);
	};
	return { page, visit, destinations };
}

test('leaving the login gate stops the next session check and canonical redirect', async () => {
	const gate = deferred<undefined>();
	let checks = 0;
	const { page, visit, destinations } = login({
		classEntry: () => gate.promise,
		check: async () => { checks++; return undefined; },
	});
	const first = visit();
	page.dispose();
	gate.resolve(undefined);
	await first;
	expect(checks).toBe(0);
	expect(destinations).toEqual([]);
});

test.each(['success', 'failure'])('a late %s cannot publish or canonicalize the login after teardown', async (outcome) => {
	const pending = deferred<boolean>();
	const started = deferred<AbortSignal>();
	const { page, visit, destinations } = login({
		complete: async (account, { signal }) => {
			expect(account).toBeUndefined();
			started.resolve(signal);
			return pending.promise;
		},
	});
	const first = visit('/login?verified=1');
	const signal = await started.promise;
	page.dispose();
	expect(signal.aborted).toBe(true);
	if (outcome === 'failure')
		pending.reject(new Error('offline'));
	else
		pending.resolve(true);
	await first;
	expect(destinations).toEqual([]);
});

test('a second login navigation owns the form even if the old saved-session check fails', async () => {
	const pending = deferred<undefined>();
	const started = deferred<() => boolean>();
	const { page, visit, destinations } = login({
		check: (current) => {
			started.resolve(current);
			return pending.promise;
		},
	});
	const first = visit();
	const current = await started.promise;
	await visit('/login?method=phone-otp');
	expect(current()).toBe(false);
	pending.reject(new Error('offline'));
	await first;
	expect(page.checkingSavedSession).toBe(false);
	expect(page.urlState.method).toBe('phone-otp');
	expect(destinations).toEqual(['/login?method=phone-otp&panel=signin&stage=form']);
});
