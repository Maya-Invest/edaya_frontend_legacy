import { observeScenarioPage, captureScenarioPage } from '../../support/scenario-artifacts';
import type { Browser, Page } from 'playwright';

import {
	GUARDIAN_PORTAL_GATE_BANNER_TEST_ID,
} from '$lib/auth/guardian-portal-gate';
import {
	TEACHER_PORTAL_GATE_BANNER_TEST_ID,
} from '$lib/auth/teacher-portal-gate';
import {
	fillPersonCreateDialogWithInvite,
	openDialogButton,
	waitForPageQuery,
} from '../../../../scripts/qa-harness-ui';
import { recipientInvitationCode } from '../../support/invitation-mailbox';
import { sendOtpThroughUi, verifyOtpThroughUi } from '../../support/passwordless';
import {
	expectAppDashboard,
	waitForEnabled,
} from './auth';
import { invitePath, stripTrailingSlash } from './paths';

const RESEND_INVITATION = /resend|renvoyer/i;
const ADD_STAFF = /add staff member|ajouter un membre/i;
const ADD_TEACHER = /add teacher|ajouter un enseignant/i;
const ADD_GUARDIAN = /add guardian|ajouter un tuteur/i;
const TEACHER_LINKED = /teacher account linked|compte enseignant relié/i;
const GUARDIAN_LINKED = /guardian account linked|compte tuteur relié/i;

export type InviteAcceptKind = 'staff' | 'teacher' | 'guardian';

async function openInviteLink(page: Page, base: string, role: InviteAcceptKind, token: string) {
	await page.goto(invitePath(base, role, token));
}

export async function assertInvalidInvitePage(page: Page, base: string) {
	await openInviteLink(page, base, 'staff', 'invalid-invitation-token-1234567890');
	await page.getByRole('alert').waitFor();
}

export async function assertExpiredInvitePage(page: Page, base: string) {
	const verify = '**/public/invitation-claims/verify';
	await page.route(verify, route => route.fulfill({ status: 400, json: { code: 'invalid_invitation' } }));
	try { await assertInvalidInvitePage(page, base); }
	finally { await page.unroute(verify); }
}

export async function resendInvitationFromProfile(page: Page, contact: string, previousToken?: string) {
	const since = Date.now();
	await page.getByRole('button', { name: RESEND_INVITATION }).first().click();
	// Resending asks how to send (channel and optional new contact) before it sends.
	const dialog = page.getByRole('dialog', { name: /envoyer l.invitation|send (the )?invitation/i });
	await dialog.waitFor({ state: 'visible', timeout: 10_000 });
	const [resent] = await Promise.all([
		page.waitForResponse(
			response => response.request().method() === 'POST'
				&& response.url().includes('/core/commands/resend-account-invitation'),
			{ timeout: 25_000 },
		),
		dialog.getByTestId('form-modal-submit').click(),
	]);
	if (!resent.ok())
		throw new Error(`resend-account-invitation failed: HTTP ${resent.status()}`);
	return { token: await recipientInvitationCode(contact, since, previousToken) };
}

async function invitePersonFromOwnerPage(
	page: Page,
	base: string,
	options: {
		listPath: string;
		idPattern: RegExp;
		openPattern: RegExp;
		email: string;
		firstName: string;
		lastName: string;
	},
): Promise<string> {
	await page.goto(`${stripTrailingSlash(base)}${options.listPath}`, { waitUntil: 'domcontentloaded' });
	await page.locator('aside#app-sidebar').waitFor({ state: 'visible', timeout: 30_000 });
	await waitForPageQuery(page);

	const opened = await openDialogButton(page, options.openPattern, 20_000);
	if (!opened) {
		throw new Error(`Could not open create dialog on ${options.listPath}`);
	}

	const commands: Record<string, string> = {
		'/school/staff': 'register-staff',
		'/school/teachers': 'register-teacher',
		'/school/guardians': 'register-guardian',
	};
	const command = commands[options.listPath];
	if (!command)
		throw new Error(`Unregistered invitation fixture: ${options.listPath}`);
	// The Rust mailbox can still contain this recipient's school creation or first school invite.
	const since = Date.now();
	const [created] = await Promise.all([
		page.waitForResponse(response => response.request().method() === 'POST'
			&& response.url().includes(`/core/commands/${command}`), { timeout: 25000 }),
		fillPersonCreateDialogWithInvite(page, {
			email: options.email,
			firstName: options.firstName,
			lastName: options.lastName,
		}),
	]);
	if (!created.ok())
		throw new Error(`${command} failed: HTTP ${created.status()}`);
	await page.waitForURL(options.idPattern, { timeout: 30000 });
	await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 15000 });
	return recipientInvitationCode(options.email, since);
}

export async function inviteStaffFromOwnerPage(
	page: Page,
	base: string,
	email: string,
): Promise<string> {
	return invitePersonFromOwnerPage(page, base, {
		listPath: '/school/staff',
		idPattern: /\/school\/staff\/[^/?]+/,
		openPattern: ADD_STAFF,
		email,
		firstName: 'Invited',
		lastName: 'Staff',
	});
}

export async function inviteTeacherFromOwnerPage(
	page: Page,
	base: string,
	email: string,
): Promise<string> {
	return invitePersonFromOwnerPage(page, base, {
		listPath: '/school/teachers',
		idPattern: /\/school\/teachers\/[^/?]+/,
		openPattern: ADD_TEACHER,
		email,
		firstName: 'Invited',
		lastName: 'Teacher',
	});
}

export async function inviteGuardianFromOwnerPage(
	page: Page,
	base: string,
	email: string,
): Promise<string> {
	return invitePersonFromOwnerPage(page, base, {
		listPath: '/school/guardians',
		idPattern: /\/school\/guardians\/[^/?]+/,
		openPattern: ADD_GUARDIAN,
		email,
		firstName: 'Invited',
		lastName: 'Guardian',
	});
}

async function openStaffProfileByEmail(page: Page, base: string, email: string): Promise<void> {
	await page.goto(`${stripTrailingSlash(base)}/school/staff`, { waitUntil: 'domcontentloaded' });
	await page.locator('aside#app-sidebar').waitFor({ state: 'visible', timeout: 30_000 });
	await waitForPageQuery(page);
	// Email is searchable even when it is not among the visible directory columns.
	await page.getByTestId('list-search').fill(email);
	await page.waitForURL(url => url.searchParams.get('q') === email);
	await waitForPageQuery(page);
	await page.waitForFunction(() => document.querySelectorAll('main tbody tr[data-entity-id]').length === 1);
	await page.locator('main tbody tr[data-entity-id] [data-column="name"]').getByRole('button').click();
	await page.waitForURL(/\/school\/staff\/[^/?]+/, { timeout: 30_000 });
	await waitForPageQuery(page);
	await page.getByRole('dialog').getByText(email, { exact: true }).first().waitFor();
}

export async function readStaffInviteTokenFromList(
	page: Page,
	base: string,
	email: string,
): Promise<string> {
	await openStaffProfileByEmail(page, base, email);
	return recipientInvitationCode(email);
}

export async function assertWizardStaffInviteSent(
	page: Page,
	base: string,
	email: string,
	provisionedInviteCount: number,
): Promise<void> {
	if (provisionedInviteCount < 1) {
		throw new Error('Wizard provisioning did not report a staff invitation');
	}
	await openStaffProfileByEmail(page, base, email);
	await page.getByRole('button', { name: /resend|renvoyer/i }).waitFor();
}

async function expectStaffLanding(page: Page): Promise<void> {
	if (page.url().includes('/onboarding')) {
		throw new Error(`Invited staff landed on onboarding: ${page.url()}`);
	}
	await expectAppDashboard(page);
}

async function expectTeacherLanding(page: Page): Promise<void> {
	if (page.url().includes('/dashboard') || page.url().includes('/onboarding')) {
		throw new Error(`Teacher invite should not enter the staff app: ${page.url()}`);
	}
	const linked = page.getByRole('heading', { name: TEACHER_LINKED }).first();
	const banner = page.getByTestId(TEACHER_PORTAL_GATE_BANNER_TEST_ID);
	const linkedVisible = await linked.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false);
	if (linkedVisible) {
		return;
	}
	await banner.waitFor({ state: 'visible', timeout: 15_000 });
	if (!page.url().includes('portal=teacher')) {
		throw new Error(`Expected teacher portal gate, got ${page.url()}`);
	}
}

async function expectGuardianLanding(page: Page): Promise<void> {
	if (page.url().includes('/dashboard') || page.url().includes('/onboarding')) {
		throw new Error(`Guardian invite should not enter the staff app: ${page.url()}`);
	}
	const linked = page.getByRole('heading', { name: GUARDIAN_LINKED }).first();
	const banner = page.getByTestId(GUARDIAN_PORTAL_GATE_BANNER_TEST_ID);
	const linkedVisible = await linked.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false);
	if (linkedVisible) {
		return;
	}
	await banner.waitFor({ state: 'visible', timeout: 15_000 });
	if (!page.url().includes('portal=guardian')) {
		throw new Error(`Expected guardian portal gate, got ${page.url()}`);
	}
}

async function expectInviteLanding(page: Page, kind: InviteAcceptKind): Promise<void> {
	if (kind === 'teacher') {
		await expectTeacherLanding(page);
		return;
	}
	if (kind === 'guardian') {
		await expectGuardianLanding(page);
		return;
	}
	await expectStaffLanding(page);
}

export async function withIsolatedPage<T>(
	browser: Browser,
	run: (page: Page) => Promise<T>,
): Promise<T> {
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	const page = await context.newPage();
	observeScenarioPage(page);
	try {
		return await run(page);
	}
	catch (error) {
		await captureScenarioPage(page);
		throw error;
	}
	finally {
		await context.close();
	}
}

export async function acceptInviteThroughUi(
	page: Page,
	base: string,
	options: {
		token: string;
		name: string;
		email: string;
		password: string;
		kind: InviteAcceptKind;
		mode?: 'signUp' | 'signIn';
		verifyInNewPage?: boolean;
	},
): Promise<void> {
	if (options.kind === 'staff' && options.mode === 'signIn')
		await page.goto(`${invitePath(base, options.kind, options.token)}?b=0`);
	else
		await openInviteLink(page, base, options.kind, options.token);
	if (options.kind !== 'staff') {
		// Portal invitations show which mobile app completes them.
		await page.getByRole('heading', { level: 2, name: options.kind === 'teacher' ? /EDaya Prof/i : /EDaya/i }).first().waitFor();
		return;
	}
	if (options.mode === 'signIn') {
		await page.getByRole('button', { name: /^(Sign in|Se connecter)$/i }).click();
		await sendOtpThroughUi(page, options.email);
		await verifyOtpThroughUi(page, options.email);
	}
	const confirmContact = page.locator('form input[type=checkbox]').first();
	const terms = page.getByTestId('auth-terms-accept');
	const accept = page.getByRole('button', { name: /créer.*accepter|create.*accept|accepter l['’]invitation|accept invitation/i });
	await accept.waitFor();
	if (await confirmContact.isVisible() && !(await confirmContact.isChecked()))
		await confirmContact.check();
	if (await page.getByTestId('auth-terms').isVisible())
		await page.getByTestId('auth-terms').getByRole('status').waitFor({ state: 'hidden' });
	if (await terms.isVisible()) await terms.check();
	await waitForEnabled(accept);
	await accept.click();
	await expectInviteLanding(page, options.kind);
}

export async function acceptStaffInviteThroughUi(
	page: Page,
	base: string,
	options: { token: string; name: string; email: string; password: string; mode?: 'signUp' | 'signIn' },
): Promise<void> {
	await acceptInviteThroughUi(page, base, {
		...options,
		kind: 'staff',
		verifyInNewPage: true,
	});
}

export async function assertWrongAccountInvite(page: Page, base: string, token: string, _contact: string) {
	await openInviteLink(page, base, 'staff', token);
	await page.getByRole('alert').waitFor();
	await page.getByRole('button', { name: /close current session|fermer la session|switch account|changer de compte/i }).waitFor();
}

export async function assertRevokedInvite(page: Page, base: string, token: string, _contact: string) {
	await openInviteLink(page, base, 'staff', token);
	await page.getByRole('alert').waitFor();
}

export const assertAlreadyAcceptedInvite = assertRevokedInvite;
