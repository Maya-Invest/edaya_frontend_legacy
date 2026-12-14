import type { BrowserContext } from 'playwright';
import process from 'node:process';
import { peekOtp } from '../tests/integration/support/passwordless';

type Cookies = Parameters<BrowserContext['addCookies']>[0];

// Sign in once, outside the measured contexts. Bun's HTTP shim gives Playwright
// a relative response URL when parsing Set-Cookie, so use native fetch here.
export async function rustPerformanceSession(origin: string, api: string): Promise<Cookies> {
	if (new URL(api).hostname !== '127.0.0.1' || process.env.API_URL !== api || !process.env.EDAYA_TEST_OTP_FILE)
		throw new Error('Rust budgets require the local Worker and its private mailbox');
	if (process.env.EDAYA_PERF_PROFILES !== 'local' || process.env.EDAYA_PERF_ALTERNATE_SQL === '1' || process.env.EDAYA_PERF_SIZE === 'large')
		throw new Error('Rust performance requires the local demo profile');

	async function post(path: string, data: object) {
		const response = await fetch(`${api}/auth/edaya/otp/${path}`, {
			method: 'POST',
			headers: { 'origin': origin, 'content-type': 'application/json' },
			body: JSON.stringify(data),
			redirect: 'error',
		});
		if (!response.ok)
			throw new Error(`Rust demo authentication failed at ${path} (${response.status})`);
		return response;
	}

	const email = 'a.kone@ecole-ci.edaya.dev';
	const sent = await post('start', { kind: 'email', value: email, channel: 'email' });
	const { challenge } = await sent.json() as { challenge: string };
	const result = await post('verify', { challenge, code: await peekOtp(email, 'email', challenge) });
	const cookies = result.headers.getSetCookie();
	if ((await result.json() as { state: string }).state !== 'complete' || !cookies.length)
		throw new Error('Rust demo session is missing');
	return cookies.map((line) => {
		const cookie = Bun.Cookie.parse(line);
		return {
			name: cookie.name,
			value: cookie.value,
			domain: '127.0.0.1',
			path: cookie.path ?? '/',
			httpOnly: cookie.httpOnly,
			secure: cookie.secure,
			sameSite: cookie.sameSite === 'strict' ? 'Strict' : cookie.sameSite === 'none' ? 'None' : 'Lax',
		};
	});
}
