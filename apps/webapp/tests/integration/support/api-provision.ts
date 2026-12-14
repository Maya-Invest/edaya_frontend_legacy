import process from 'node:process';
/**
 * API provisioning for integration tests.
 *
 * Account auth on the unified API (`API_URL`, default http://localhost:9999):
 *   1. POST /auth/edaya/otp/start — primary challenge
 *   2. Local-only OTP peek fixture
 *   3. POST /auth/edaya/otp/verify — verified Account and session cookie
 *   4. POST /auth/edaya/access-token — school Bearer JWT
 *
 * School operations on the same API:
 *   5. POST /core/onboarding/register-school — school (only data entity)
 *   6. POST /core/onboarding/complete-wizard — wizard flag (no data)
 *
 * Identity cookies never go to `/core`. School requests use Bearer only.
 */
import { isIdentityPath, resolveApiUrl, resolveAuthUrl } from './integration-hosts';

import { recipientInvitationLink } from './invitation-mailbox';
import { peekOtp } from './passwordless';

export interface SecondaryAccountCredentials {
	email: string;
	password: string;
	entityId: string;
}

export interface SecondaryAccounts {
	teacher?: SecondaryAccountCredentials;
	educator?: SecondaryAccountCredentials;
}

export interface ProvisionedTenant {
	email: string;
	password: string;
	name: string;
	subjectId: string;
	schoolId: string;
	schoolName: string;
	apiUrl: string;
	authUrl: string;
	wizardCompleted: boolean;
	createdAt: string;
	secondaryAccounts?: SecondaryAccounts;
}

export interface ProvisionTenantOptions {
	apiUrl?: string;
	authUrl?: string;
	appOrigin?: string;
	schoolName?: string;
}

interface AuthUserResponse {
	state?: string;
	proof?: string;
	user?: {
		id?: string;
		email?: string;
	};
}

interface SchoolResponse {
	id?: string;
	name?: string;
}

interface OnboardingAccountStatusResponse {
	wizardCompleted?: boolean;
}

function parseSetCookie(setCookie: string): { name: string; value: string } | null {
	const [pair] = setCookie.split(';');
	if (!pair) {
		return null;
	}

	const separatorIndex = pair.indexOf('=');
	if (separatorIndex <= 0) {
		return null;
	}

	return {
		name: pair.slice(0, separatorIndex).trim(),
		value: pair.slice(separatorIndex + 1).trim(),
	};
}

class ProvisionHttpClient {
	private readonly apiUrl: string;
	private readonly authUrl: string;
	private readonly appOrigin?: string;
	private readonly cookies = new Map<string, string>();
	private accessToken?: { value: string; expiresAt: number };
	private exchange?: Promise<string | undefined>;

	constructor(apiUrl: string, appOrigin?: string, authUrl?: string) {
		this.apiUrl = resolveApiUrl(apiUrl);
		this.authUrl = resolveAuthUrl(authUrl);
		this.appOrigin = appOrigin?.replace(/\/+$/, '');
	}

	private cookieHeader(): string | undefined {
		if (this.cookies.size === 0) {
			return undefined;
		}

		return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
	}

	private absorbCookies(response: Response): void {
		const headers = response.headers as Headers & { getSetCookie?: () => string[] };
		const setCookies = typeof headers.getSetCookie === 'function'
			? headers.getSetCookie()
			: (() => {
					const single = response.headers.get('set-cookie');
					return single ? [single] : [];
				})();

		for (const setCookie of setCookies) {
			const parsed = parseSetCookie(setCookie);
			if (parsed) {
				this.cookies.set(parsed.name, parsed.value);
			}
		}
	}

	private isApiRequest(url: string): boolean {
		try {
			return new URL(url).origin === new URL(this.apiUrl).origin;
		}
		catch {
			return false;
		}
	}

	private async getAccessToken(): Promise<string | undefined> {
		if (this.accessToken && this.accessToken.expiresAt > Date.now() + 30_000) {
			return this.accessToken.value;
		}
		if (!this.cookieHeader()) {
			return undefined;
		}

		this.exchange ??= (async () => {
			const renewal = this.cookieHeader();
			const response = await this.request('/auth/edaya/access-token', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ resource: new URL(this.apiUrl).origin }),
			});
			if (response.status === 401) {
				return undefined;
			}
			if (!response.ok) {
				throw new Error(`Provision access-token exchange failed: HTTP ${response.status}`);
			}
			const token = await response.json() as { accessToken: string; expiresAt: string };
			if (
				typeof token.accessToken !== 'string'
				|| token.accessToken.length === 0
				|| !Number.isFinite(Date.parse(token.expiresAt))
			) {
				throw new Error('Invalid provision access-token response');
			}
			if (renewal !== this.cookieHeader()) {
				return undefined;
			}
			this.accessToken = { value: token.accessToken, expiresAt: Date.parse(token.expiresAt) };
			return token.accessToken;
		})().finally(() => {
			this.exchange = undefined;
		});
		return this.exchange;
	}

	async request(path: string, init: RequestInit = {}): Promise<Response> {
		const normalizedPath = path.startsWith('/') ? path : `/${path}`;
		const identityPath = isIdentityPath(normalizedPath);
		const url = path.startsWith('http')
			? path
			: `${identityPath ? this.authUrl : this.apiUrl}${normalizedPath}`;
		const headers = new Headers(init.headers);
		const cookieHeader = this.cookieHeader();
		const hasBearerAuth = headers.get('authorization')?.toLowerCase().startsWith('bearer ') ?? false;

		if (identityPath) {
			if (cookieHeader && !headers.has('cookie') && !hasBearerAuth) {
				headers.set('cookie', cookieHeader);
			}
			if (!headers.has('origin')) {
				headers.set('origin', this.appOrigin ?? new URL(this.authUrl).origin);
			}
		}
		else if (this.isApiRequest(url)) {
			headers.delete('cookie');
			if (!headers.has('authorization')) {
				const accessToken = await this.getAccessToken();
				if (accessToken) {
					headers.set('authorization', `Bearer ${accessToken}`);
				}
			}
			if (!headers.has('origin')) {
				headers.set('origin', this.appOrigin ?? new URL(this.apiUrl).origin);
			}
		}

		const response = await fetch(url, { ...init, headers });
		if (identityPath) {
			this.absorbCookies(response);
		}
		return response;
	}

	async jsonRequest<T>(path: string, init: RequestInit = {}): Promise<{ response: Response; body: T | null }> {
		const response = await this.request(path, init);
		const text = await response.text();
		if (!text.trim()) {
			return { response, body: null };
		}

		return {
			response,
			body: JSON.parse(text) as T,
		};
	}
}

function generateEmail(prefix = 'e2e'): string {
	const suffix = crypto.randomUUID().slice(0, 8);
	return `${prefix}-${Date.now()}-${suffix}@integration.edaya.test`;
}

function generatePassword(): string {
	const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
	return `E2e!${suffix}`;
}

export function createSecondaryEmail(role: 'teacher' | 'educator'): string {
	return generateEmail(`e2e-${role}`);
}

export function createSecondaryPassword(): string {
	return generatePassword();
}

export async function signUpAccount(
	apiUrl: string,
	appOrigin: string,
	email: string,
	password: string,
	name: string,
): Promise<{ client: ProvisionHttpClient; subjectId: string }> {
	const client = new ProvisionHttpClient(apiUrl, appOrigin);
	const subjectId = await signUp(client, email, password, name);
	return { client, subjectId };
}

export async function signInAccount(
	apiUrl: string,
	appOrigin: string,
	email: string,
	password: string,
): Promise<ProvisionHttpClient> {
	const client = new ProvisionHttpClient(apiUrl, appOrigin);
	await signIn(client, email, password);
	return client;
}

export interface AcceptInvitationResult {
	ok: boolean;
	detail?: string;
}

export interface AcceptInvitationTokenOptions {
	refreshToken?: () => Promise<string | null>;
}

export async function acceptInvitationCodeWithRetry(
	apiUrl: string,
	origin: string,
	email: string,
	password: string,
	_name: string,
	code: string,
	options: AcceptInvitationTokenOptions = {},
): Promise<AcceptInvitationResult> {
	let client = new ProvisionHttpClient(apiUrl, origin, apiUrl);
	const post = <T>(path: string, input: unknown) => client.jsonRequest<T>(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(input),
	});
	// The invitation link token identifies the claim; the contact is not sent.
	const verify = (value: string) => post<{ claim: string; action: string }>('/public/invitation-claims/verify', { token: value });
	let review = await verify(code);
	if (!review.response.ok && options.refreshToken) {
		const replacement = await options.refreshToken();
		if (replacement)
			review = await verify(replacement);
	}
	if (!review.response.ok || !review.body?.claim)
		return { ok: false, detail: `Invitation verification failed (HTTP ${review.response.status})` };
	let termsAcceptance;
	if (review.body.action === 'sign_in') {
		client = await signInAccount(apiUrl, origin, email, password);
	}
	else if (review.body.action === 'register') {
		const terms = await client.jsonRequest<{ enforced: boolean; document?: { version: string; locale: string } }>('/auth/edaya/terms?locale=en');
		if (terms.body?.enforced && terms.body.document)
			termsAcceptance = { version: terms.body.document.version, locale: terms.body.document.locale, accepted: true };
	}
	const completed = await post<{ state: string }>('/public/invitation-claims/complete', { claim: review.body.claim, requestId: crypto.randomUUID(), termsAcceptance });
	return { ok: completed.body?.state === 'accepted', detail: completed.response.ok ? undefined : `Invitation completion HTTP ${completed.response.status}` };
}

export async function ensureSecondaryAuthAccount(
	apiUrl: string,
	appOrigin: string,
	email: string,
	password: string,
	name: string,
): Promise<{ client: ProvisionHttpClient; subjectId: string } | AcceptInvitationResult> {
	try {
		return await signUpAccount(apiUrl, appOrigin, email, password, name);
	}
	catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (!/already exists|USER_ALREADY_EXISTS/i.test(message)) {
			return { ok: false, detail: `sign-up: ${message}` };
		}
	}

	try {
		const client = await signInAccount(apiUrl, appOrigin, email, password);
		const { response, body } = await client.jsonRequest<{ user?: { id?: string } }>('/auth/edaya/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
		const subjectId = response.ok ? body?.user?.id : undefined;
		if (!subjectId) {
			return { ok: false, detail: 'sign-in succeeded but session has no user.id' };
		}
		return { client, subjectId };
	}
	catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return { ok: false, detail: `sign-in: ${message}` };
	}
}

export async function activateTeacherSecondaryAccount(
	apiUrl: string,
	appOrigin: string,
	email: string,
	password: string,
	name: string,
	token: string | null,
): Promise<AcceptInvitationResult> {
	if (!token) {
		return { ok: false, detail: 'no invitation token' };
	}

	return acceptInvitationCodeWithRetry(apiUrl, appOrigin, email, password, name, token);
}

async function authenticateAccount(client: ProvisionHttpClient, email: string): Promise<string> {
	const sent = await client.jsonRequest<{ challenge: string }>('/auth/edaya/otp/start', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ kind: 'email', value: email, channel: 'email' }),
	});
	if (!sent.response.ok || !sent.body?.challenge)
		throw new Error('OTP delivery failed');
	let verified = await client.jsonRequest<AuthUserResponse>('/auth/edaya/otp/verify', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ challenge: sent.body.challenge, code: await peekOtp(email, 'email', sent.body.challenge) }),
	});
	if (verified.body?.state === 'registration_required') {
		verified = await client.jsonRequest<AuthUserResponse>('/auth/edaya/registration/complete', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ challenge: sent.body.challenge, proof: verified.body.proof }),
		});
	}
	if (!verified.response.ok || !verified.body?.user?.id)
		throw new Error('Completed Account authentication required');
	return verified.body.user.id;
}

async function signUp(client: ProvisionHttpClient, email: string, _password: string, _name: string): Promise<string> {
	return authenticateAccount(client, email);
}

async function signIn(client: ProvisionHttpClient, email: string, _password: string): Promise<void> {
	await authenticateAccount(client, email);
}

async function registerSchool(
	client: ProvisionHttpClient,
	schoolName: string,
	creationInvitationId: string,
): Promise<string> {
	const id = crypto.randomUUID();
	const { response, body } = await client.jsonRequest<SchoolResponse>('/core/onboarding/register-school', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			id,
			name: schoolName,
			creationInvitationId,
			timeZone: 'Europe/Paris',
			financeCurrency: 'XOF',
			city: 'Abidjan',
			country: 'Côte d\'Ivoire',
		}),
	});

	if (!response.ok) {
		const detail = body ? JSON.stringify(body) : await response.text();
		throw new Error(`register-school failed: ${response.status} ${detail}`);
	}

	const schoolId = body?.id;
	if (!schoolId) {
		throw new Error('register-school succeeded but no school id in response');
	}

	return schoolId;
}

async function completeWizard(client: ProvisionHttpClient): Promise<boolean> {
	const { response, body } = await client.jsonRequest<OnboardingAccountStatusResponse>(
		'/core/onboarding/complete-wizard',
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({}),
		},
	);

	if (!response.ok) {
		const detail = body ? JSON.stringify(body) : await response.text();
		throw new Error(`complete-wizard failed: ${response.status} ${detail}`);
	}

	return body?.wizardCompleted !== false;
}

export async function provisionTenant(options: ProvisionTenantOptions = {}): Promise<ProvisionedTenant> {
	const apiUrl = resolveApiUrl(options.apiUrl);
	const authUrl = resolveAuthUrl(options.authUrl);
	const appOrigin = options.appOrigin ?? process.env.WEBAPP_URL ?? 'http://localhost:5173';
	const email = generateEmail();
	const password = generatePassword();
	const name = 'E2E Owner';
	const schoolName = options.schoolName ?? `E2E School ${Date.now()}`;
	const client = new ProvisionHttpClient(apiUrl, appOrigin, authUrl);

	const subjectId = await signUp(client, email, password, name);
	const invitation = await requestSchoolCreationInvitation(apiUrl, appOrigin, email);
	const claimed = await acceptInvitationCodeWithRetry(apiUrl, appOrigin, email, password, name, invitation.token);
	if (!claimed.ok)
		throw new Error(claimed.detail ?? 'Creation invitation acceptance failed');
	const schoolId = await registerSchool(client, schoolName, invitation.id);
	const wizardCompleted = await completeWizard(client);

	return {
		email,
		password,
		name,
		subjectId,
		schoolId,
		schoolName,
		apiUrl,
		authUrl,
		wizardCompleted,
		createdAt: new Date().toISOString(),
	};
}

/** Uses a reviewed fixture bootstrap identity and the recipient's private mailbox; no admission bypass. */
export async function requestSchoolCreationInvitation(apiUrl: string, appOrigin: string, email: string) {
	const operatorEmail = process.env.EDAYA_FIXTURE_PLATFORM_EMAIL;
	if (!operatorEmail || !process.env.EDAYA_TEST_OTP_FILE)
		throw new Error('School provisioning requires the owned backend fixture and its platform email');
	const operator = await signInAccount(apiUrl, appOrigin, operatorEmail, '');
	const headers = { 'content-type': 'application/json', 'x-actor-kind': 'platform' };
	const admission = await operator.request('/core/platform/me', { headers });
	if (!admission.ok)
		throw new Error(`Fixture platform admission HTTP ${admission.status}`);
	const since = Date.now();
	const issued = await operator.jsonRequest<{ id: string }>('/core/platform/creation-invitations/issue', {
		method: 'POST',
		headers,
		body: JSON.stringify({ requestId: crypto.randomUUID(), email, locale: 'en' }),
	});
	if (!issued.response.ok || !issued.body?.id)
		throw new Error(`Fixture creation invitation HTTP ${issued.response.status}`);
	const mail = await recipientInvitationLink(email, since);
	return { id: issued.body.id, token: mail.token, inviteUrl: mail.inviteUrl };
}
