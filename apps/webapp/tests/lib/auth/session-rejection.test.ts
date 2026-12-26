import { clearAuthGate, hasAuthGatePassed, markAuthGatePassed } from '$lib/auth/auth-gate';
import { identity } from '$lib/composition/identity';
import { clearPendingPreferences } from '$lib/preferences/storage';
import { deferred } from '@edaya/web-testing';
import { ApiError } from '@maya-invest/edaya-api-client';
import { afterEach, expect, spyOn, test } from 'bun:test';

const { academicContext } = await import('$lib/academic/context.svelte');
const { bootstrapAuthOnly, resetBootstrapSession } = await import('$lib/auth/bootstrap');
const { authClient } = await import('$lib/auth/client');
const { checkLoginSession } = await import('$lib/auth/login-discovery');

afterEach(() => {
	resetBootstrapSession();
	clearAuthGate();
	clearPendingPreferences();
	academicContext.reset();
});

test('a late anonymous 401 cannot clear the school selected after a new sign-in', async () => {
	const pending = deferred<never>();
	const request = spyOn(identity.transport, 'request').mockImplementation(() => pending.promise);
	try {
		const probe = bootstrapAuthOnly();
		resetBootstrapSession();
		markAuthGatePassed();
		academicContext.setSchoolScope('new-school');
		pending.reject(new ApiError(401, { message: 'Unauthorized' }));
		await probe;
		expect(hasAuthGatePassed()).toBe(true);
		expect(academicContext.schoolScopeId).toBe('new-school');
	}
	finally {
		request.mockRestore();
	}
});

test('a direct check rejects only the credentials it started with', async () => {
	const pending = deferred<never>();
	const request = spyOn(identity.transport, 'request').mockImplementation(() => pending.promise);
	try {
		const oldProbe = authClient.getSession();
		identity.tokens.clear();
		markAuthGatePassed();
		academicContext.setSchoolScope('current-school');
		pending.reject(new ApiError(401, { message: 'Unauthorized' }));
		await oldProbe;
		expect(hasAuthGatePassed()).toBe(true);
		expect(academicContext.schoolScopeId).toBe('current-school');

		await authClient.getSession();
		expect(hasAuthGatePassed()).toBe(false);
		expect(academicContext.schoolScopeId).toBe('');
	}
	finally {
		request.mockRestore();
	}
});

test('a rejected saved-session check cannot clear a newer login after navigation', async () => {
	const pending = deferred<never>();
	const request = spyOn(identity.transport, 'request').mockImplementation(() => pending.promise);
	try {
		let current = true;
		const probe = checkLoginSession(() => current);
		current = false;
		markAuthGatePassed();
		academicContext.setSchoolScope('new-school');
		pending.reject(new ApiError(401, { message: 'Unauthorized' }));
		await probe;
		expect(hasAuthGatePassed()).toBe(true);
		expect(academicContext.schoolScopeId).toBe('new-school');
	}
	finally {
		request.mockRestore();
	}
});
