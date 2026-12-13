import { browser, dev } from '$app/environment';
import * as publicEnv from '$env/static/public';
import { createApiTargets } from '@edaya/web-auth/api-targets';

export const apiTargets = createApiTargets(
	publicEnv.PUBLIC_API_URL,
	publicEnv.PUBLIC_APP_ENV,
	dev,
	() => window.localStorage,
	browser ? new URL(window.location.href) : undefined,
);

// Keep account cookies, token audiences, school requests and file checks on one origin.
export const apiBaseUrl = apiTargets.active.url;
