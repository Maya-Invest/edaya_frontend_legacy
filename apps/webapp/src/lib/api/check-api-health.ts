import { apiBaseUrl } from '$lib/env/api-target';
import { resolveApiUrl } from './http';

export async function checkBrowserApiHealth(): Promise<{ connected: true; message: string } | { connected: false }> {
	try {
		const response = await fetch(resolveApiUrl(apiBaseUrl, '/reference'), { credentials: 'omit' });
		return response.ok ? { connected: true, message: 'EDaya API' } : { connected: false };
	}
	catch { return { connected: false }; }
}
