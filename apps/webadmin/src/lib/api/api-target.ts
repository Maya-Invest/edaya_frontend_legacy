import * as env from '$env/static/public';
import { configuredApi } from '@edaya/web-auth/api-targets';

export const apiBaseUrl = configuredApi(env.PUBLIC_API_URL, () => globalThis.localStorage);
