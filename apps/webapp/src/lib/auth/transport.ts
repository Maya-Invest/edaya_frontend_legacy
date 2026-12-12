import { apiBaseUrl } from '$lib/env/api-target';
import { createAccountTransport } from '@edaya/web-auth';
/** Account transport never calls the school token manager. */
export const authTransport = createAccountTransport(apiBaseUrl);
