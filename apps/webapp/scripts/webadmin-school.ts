import type { Browser, Page } from 'playwright';
import assert from 'node:assert/strict';
import { clickContinue, clickCreateSchoolAndWaitForProvision, fillSchoolIdentity, openDashboardButton, selectCollegeAndOneClass } from '../tests/integration/onboarding/support/wizard';
import { exerciseOwnerSupport } from './webadmin-school-support';

export async function exerciseSchoolInvitation(browser: Browser, admin: Page, api: string, base: string) {
	await admin.getByRole('link', { name: 'Schools & Organizations', exact: true }).click();
	await admin.getByRole('button', { name: 'Invite by email' }).click();
	const email = 'invited-school-owner@edaya.test';
	await admin.getByLabel('Recipient email').fill(email);
	const issued = admin.waitForResponse(r => r.url().endsWith('/core/platform/creation-invitations/issue'));
	await admin.getByRole('button', { name: 'Send email', exact: true }).click();
	assert((await issued).ok());
	await admin.getByRole('dialog').waitFor({ state: 'hidden' });
	const mail = await admin.context().request.post(`${api}/__fixture/invitation-mail`, { data: { email } });
	const captured = await mail.json();
	assert(captured?.token, 'Disposable mailbox must receive creation email');
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	try {
		const page = await context.newPage();
		page.on('pageerror', error => console.error('School browser error', error.message));
		page.on('response', async (response) => {
			if (response.url().startsWith(api) && !response.ok())
				console.error('School API', new URL(response.url()).pathname, response.status(), (await response.json().catch(() => ({}))).code);
		});
		await page.goto(`${base}/invite/school-creation/link?b=1#token=${encodeURIComponent(captured.token)}`);
		await page.getByRole('checkbox').first().waitFor({ timeout: 30000 }).catch(async () => {
			throw new Error(`Invitation review unavailable: ${await page.locator('main').textContent()}`);
		});
		await page.getByRole('checkbox').first().check();
		await page.getByRole('button', { name: /create account and accept|créer.*compte.*accepter/i }).click();
		await page.waitForURL(/\/onboarding/, { timeout: 30000 });
		await fillSchoolIdentity(page, 'Invited browser school', 'Abidjan');
		await clickContinue(page);
		await selectCollegeAndOneClass(page);
		await clickContinue(page);
		await clickContinue(page);
		await clickCreateSchoolAndWaitForProvision(page);
		await openDashboardButton(page).click();
		await page.waitForURL(/\/dashboard/, { timeout: 30000 });
		await admin.getByRole('link', { name: 'Integrations', exact: true }).click();
		const managedSpark = admin.getByRole('row').filter({ hasText: 'edaya-spark' });
		await managedSpark.waitFor();
		assert.equal(await managedSpark.getByRole('button').count(), 1);
		await managedSpark.getByRole('button', { name: 'View', exact: true }).click();
		await admin.getByText('Credential changes and policy controls are blocked', { exact: false }).waitFor();
		await admin.keyboard.press('Escape');
		await admin.getByRole('dialog').waitFor({ state: 'hidden' });
		await page.goto(`${base}/school/administration`);
		await page.getByRole('heading', { name: /School preferences|Préférences de l’école/i }).waitFor();
		await page.setViewportSize({ width: 390, height: 844 });
		await page.getByRole('button', { name: /Edit channels|Modifier les canaux/ }).click();
		assert.equal(await page.getByRole('dialog').getByRole('checkbox', { name: /SMS/ }).count(), 0);
		assert(await page.getByRole('dialog').getByRole('checkbox', { name: /WhatsApp/ }).isDisabled());
		await page.getByRole('dialog').locator('select').selectOption('push');
		await page.getByRole('dialog').getByRole('button', { name: /save|enregistrer/i }).click();
		await page.getByRole('dialog').waitFor({ state: 'hidden' });
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.getByRole('button', { name: /Edit preferences|Modifier les préférences/i }).click();
		await page.getByRole('dialog').locator('select').first().selectOption('false');
		await page.getByRole('dialog').getByRole('button', { name: /save|enregistrer/i }).click();
		await page.getByRole('dialog').waitFor({ state: 'hidden' });
		await page.getByTestId('user-menu').click();
		await page.getByTestId('user-menu-ownership').click();
		await page.getByRole('button', { name: /Invite a new owner|Inviter un nouveau propriétaire/i }).click();
		await page.getByLabel(/New owner email|Courriel du nouveau propriétaire/).fill('next-owner@edaya.test');
		await page.getByRole('dialog').getByRole('button', { name: /save|enregistrer/i }).click();
		await page.getByRole('dialog').waitFor({ state: 'hidden' });
		const transfer = await (await admin.context().request.post(`${api}/__fixture/invitation-mail`, { data: { email: 'next-owner@edaya.test' } })).json();
		assert(transfer?.token);
		const recipient = await browser.newContext();
		let supportOutcomes: { id: string; status: string }[] = [];
		try {
			const accepted = await recipient.newPage();
			await accepted.goto(`${base}/invite/school-ownership/link?b=0&b=1#token=${encodeURIComponent(transfer.token)}`);
			await accepted.getByRole('checkbox').first().check();
			await accepted.getByRole('button', { name: /create account and accept|créer.*compte.*accepter/i }).click();
			await accepted.waitForURL(/\/dashboard/, { timeout: 30000 });
			await accepted.goto(`${base}/school/administration?tab=ownership`);
			await accepted.getByRole('button', { name: /Invite a new owner|Inviter un nouveau propriétaire/i }).waitFor();
			supportOutcomes = await exerciseOwnerSupport(accepted, admin, base);
		}
		finally { await recipient.close(); }
		return [{ id: 'invited-school-onboarding-preferences-accepted-transfer', status: 'passed' }, ...supportOutcomes];
	}
	finally { await context.close(); }
}
