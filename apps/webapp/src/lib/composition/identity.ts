import { apiBaseUrl } from '$lib/env/api-target';
import { createIdentityAPI } from '@edaya/web-api';

export const identity = createIdentityAPI(apiBaseUrl);
