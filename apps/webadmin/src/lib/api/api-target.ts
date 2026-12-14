import { dev } from '$app/environment';
import * as env from '$env/static/public';
import { createApiTargets } from '@edaya/web-auth/api-targets';

export const apiTargets = createApiTargets(
	env.PUBLIC_API_URL,
	env.PUBLIC_APP_ENV,
	dev,
	() => window.localStorage,
);

export const apiBaseUrl = apiTargets.active.url;
