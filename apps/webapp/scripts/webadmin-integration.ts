import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright';
import { waitForUrl } from '../../../tooling/repo/ops/runtime';
import { Services } from '../../../tooling/repo/ops/services';
import { beginExecution } from '../tests/integration/support/execution-metadata';
import scenarios from '../tests/integration/webadmin/scenarios.json';
import { authenticatorCode, exerciseAdministration } from './webadmin-operations';
import { exerciseSchoolInvitation } from './webadmin-school';

/** Check resolved daisyUI colors, including theme mixtures, in the browser. */
async function checkThemeContrast(page: Page) {
	const active = page.getByRole('link', { name: 'Operators', exact: true });
	await active.waitFor();
	await page.getByRole('heading', { level: 1, name: 'Operators' }).waitFor();
	const palette = await active.evaluate(async (link) => {
		await Promise.all(link.getAnimations().map(animation => animation.finished.catch(() => {})));
		const root = getComputedStyle(document.documentElement);
		return {
			dark: root.colorScheme === 'dark',
			canvas: root.backgroundColor,
			heading: getComputedStyle(document.querySelector('h1')!).fontSize,
			rowHeight: link.getBoundingClientRect().height,
			radius: getComputedStyle(document.querySelector('main .btn-primary')!).borderRadius,
			surface: getComputedStyle(link.closest('aside')!).backgroundColor,
			// daisyUI shades aria-current buttons. Verify their source color and the solid brand badge.
			selected: getComputedStyle(link).getPropertyValue('--btn-color').trim(),
			primary: root.getPropertyValue('--color-primary').trim(),
			badge: getComputedStyle(document.querySelector('header .badge-primary')!).backgroundColor,
		};
	});
	assert.equal(palette.selected, palette.primary);
	assert.equal(palette.badge, palette.dark ? 'rgb(96, 165, 250)' : 'rgb(37, 99, 235)');
	assert.equal(palette.surface, palette.dark ? 'rgb(30, 41, 59)' : 'rgb(255, 255, 255)');
	assert.notEqual(palette.canvas, palette.surface);
	assert.equal(palette.canvas, palette.dark ? 'rgb(15, 23, 42)' : 'rgb(240, 247, 255)');
	assert.equal(palette.heading, '28px');
	assert.equal(palette.radius, '22px');
	assert.ok(palette.rowHeight >= 44);

	const ratios = await page.evaluate(() => {
		const style = getComputedStyle(document.documentElement);
		const pixel = document.createElement('canvas').getContext('2d')!;
		function luminance(name: string) {
			const color = style.getPropertyValue(`--color-${name}`).trim();
			if (!color || !CSS.supports('color', color))
				throw new Error(`Invalid theme color: ${name}`);
			pixel.fillStyle = color;
			pixel.fillRect(0, 0, 1, 1);
			const [r, g, b] = Array.from(pixel.getImageData(0, 0, 1, 1).data, (channel) => {
				const c = channel / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		}
		return ['base-100', 'base-200', 'primary', 'secondary', 'accent', 'neutral', 'info', 'success', 'warning', 'error'].map((name) => {
			const foreground = luminance(name.startsWith('base') ? 'base-content' : `${name}-content`);
			const background = luminance(name);
			const ratio = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
			return { name, ratio };
		});
	});
	for (const { name, ratio } of ratios)
		assert(ratio >= 4.5, `${name} contrast is ${ratio.toFixed(2)}:1`);
}

const api = process.env.EDAYA_ADMIN_FIXTURE_API;
if (!api) {
	const ciBackend = resolve(import.meta.dirname, '../../../.ci/edaya_backend');
	const backend = resolve(
		process.env.BACKEND_ROOT
		?? (existsSync(ciBackend) ? ciBackend : resolve(import.meta.dirname, '../../../../edaya_backend')),
	);
	const child = Bun.spawn(['bun', 'test', 'src/browser/admin-fixture.integration.test.ts'], {
		cwd: resolve(backend, 'tooling/integration-tests'),
		env: { ...process.env, EDAYA_ADMIN_RUNNER: import.meta.filename },
		stdout: 'inherit',
		stderr: 'inherit',
	});
	if (await child.exited !== 0)
		throw new Error('Admin browser qualification failed');
}
else {
	const target = new URL(api);
	assert.equal(target.hostname, '127.0.0.1');
	assert.equal(target.protocol, 'http:');
	await run(api);
}
async function run(api: string) {
	const root = resolve(import.meta.dirname, '../../webadmin');
	const out = resolve(import.meta.dirname, '../.webadmin-run');
	mkdirSync(out, { recursive: true });
	const completeExecution = beginExecution(out);
	const services = new Services();
	const base = 'http://127.0.0.1:14176';
	const outcomes: { id: string; status: string }[] = [];
	let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
	const headers = { 'origin': base, 'content-type': 'application/json' };
	async function seed(email: string) {
		const jar = new Map<string, string>();
		const authPost = async (path: string, data: object) => {
			const cookie = [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
			const response = await fetch(`${api}/auth/edaya/${path}`, {
				method: 'POST',
				headers: { ...headers, ...(cookie ? { cookie } : {}) },
				body: JSON.stringify(data),
			});
			for (const header of response.headers.getSetCookie?.() ?? []) {
				const pair = header.split(';')[0] ?? '';
				const eq = pair.indexOf('=');
				if (eq > 0)
					jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
			}
			assert(response.ok, `${path} returned ${response.status}`);
			return response.json();
		};
		const sent = await authPost('otp/start', { kind: 'email', value: email });
		const captured = await authPost('testing/otp', { challenge: sent.challenge });
		const outcome = await authPost('otp/verify', { challenge: sent.challenge, code: captured.otp });
		if (outcome.state === 'registration_required')
			await authPost('registration/complete', { challenge: outcome.challenge, proof: outcome.proof });
		await authPost('sign-out', {});
	}
	async function login(page: Page, email: string, path = '/') {
		await page.goto(`${base}${path}`);
		await page.getByRole('combobox', { name: /^(Language|Langue)$/ }).selectOption('en');
		await page.getByRole('heading', { name: 'Platform sign in' }).waitFor();
		await page.getByLabel('Email address').fill(email);
		const sent = page.waitForResponse(r => r.url().endsWith('/auth/edaya/otp/start'));
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
		const challenge = (await (await sent).json()).challenge;
		assert(challenge, 'OTP challenge required');
		let verifications = 0;
		const watchVerify = (request: import('playwright').Request) => {
			if (request.url().endsWith('/auth/edaya/otp/verify'))
				verifications++;
		};
		page.on('request', watchVerify);
		try {
			await page.getByTestId('auth-test-reveal').click();
			await page.getByTestId('auth-test-entered').waitFor();
			assert.match(await page.getByLabel('Verification code', { exact: true }).inputValue(), /^\d{6}$/);
			assert.equal(verifications, 0, 'Entering the test code must not verify it');
		}
		finally { page.off('request', watchVerify); }
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
	}
	try {
		services.start('webadmin', ['bun', 'x', 'vite', 'dev', '--force', '--host', '127.0.0.1', '--port', '14176', '--strictPort'], root, { ...process.env, NODE_ENV: 'development', PUBLIC_APP_ENV: 'development', API_URL: api, PUBLIC_API_URL: api, PUBLIC_TEST_OTP_ACCESS: 'true' });
		await waitForUrl(base, 120, () => services.assertRunning());
		services.start('schoolapp', ['bun', 'x', 'vite', 'dev', '--force', '--host', '127.0.0.1', '--port', '14177', '--strictPort'], resolve(import.meta.dirname, '..'), { ...process.env, NODE_ENV: 'development', API_URL: api, PUBLIC_API_URL: api });
		await waitForUrl('http://127.0.0.1:14177', 120, () => services.assertRunning());
		browser = await chromium.launch({ headless: true });
		await seed('admin@edaya.test');
		await seed('reader@edaya.test');
		await seed('customer@edaya.test');
		const unsupported = await browser.newContext();
		try {
			await unsupported.route('**/auth/edaya/testing/capabilities', route => route.fulfill({ status: 404, json: { code: 'not_found' } }));
			const page = await unsupported.newPage();
			await page.addInitScript(() => {
				Object.defineProperty(window, 'localStorage', {
					get() { throw new Error('Storage unavailable'); },
				});
			});
			await page.goto(`${base}/login`);
			await page.getByRole('combobox', { name: 'Thème' }).selectOption('default');
			await page.getByRole('combobox', { name: 'Mode de couleur' }).selectOption('dark');
			assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
			assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
			await page.getByRole('combobox', { name: /^(Language|Langue)$/ }).selectOption('en');
			await page.getByLabel('Email address').fill('admin@edaya.test');
			await page.getByRole('button', { name: 'Continue', exact: true }).click();
			await page.getByLabel('Verification code', { exact: true }).waitFor();
			assert.equal(await page.getByTestId('auth-test-reveal').count(), 0, 'Unsupported backends must not expose OTP capture');
			await page.getByRole('button', { name: /API settings/ }).click();
			const server = page.getByRole('combobox', { name: 'API server' });
			assert.equal(await server.inputValue(), 'configured');
			await server.selectOption('rust');
			await page.getByRole('button', { name: 'Switch API' }).click();
			await page.getByRole('alert').filter({ hasText: 'Could not save your choice' }).waitFor();
			assert(await page.getByLabel('Verification code', { exact: true }).isVisible(), 'Failed API switch must preserve the challenge');
		}
		finally { await unsupported.close(); }
		const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await context.newPage();
		page.on('response', async (response) => {
			if (new URL(response.url()).origin !== api)
				return;
			const body = await response.json().catch(() => ({}));
			if (!response.ok())
				console.error('API failure', new URL(response.url()).pathname, response.status(), body.code);
		});
		const errors: string[] = [];
		page.on('pageerror', (error) => {
			errors.push(error.message);
			console.error('Browser error', error.message);
		});
		let schoolProfileCalls = 0;
		page.on('request', (request) => {
			if (request.url().includes('/authorization/profiles'))
				schoolProfileCalls++;
		});
		await login(page, 'admin@edaya.test', '/users?q=admin');
		await page.getByRole('heading', { name: 'Operators', exact: true }).waitFor().catch(async (error) => {
			console.error('Admission failure', new URL(page.url()).pathname, await page.locator('h1').allTextContents(), await page.locator('[role=alert]').allTextContents(), errors);
			throw error;
		});
		await page.getByRole('cell', { name: 'admin@edaya.test', exact: true }).waitFor();
		assert.equal(new URL(page.url()).pathname, '/users');
		assert.equal(new URL(page.url()).searchParams.get('q'), 'admin');
		await page.getByRole('button', { name: 'View admin@edaya.test' }).click();
		await page.getByRole('dialog').waitFor();
		await page.keyboard.press('Escape');
		await page.getByRole('dialog').waitFor({ state: 'hidden' });
		await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'View admin@edaya.test');
		const theme = page.getByRole('combobox', { name: /^(Color mode|Mode de couleur)$/ });
		assert.equal(await theme.inputValue(), 'system');
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.waitForFunction(() => getComputedStyle(document.documentElement).colorScheme === 'dark');
		await theme.selectOption('dark');
		await page.emulateMedia({ colorScheme: 'light' });
		await page.reload();
		await theme.waitFor();
		assert.equal(await theme.inputValue(), 'dark');
		await checkThemeContrast(page);
		assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
		await page.getByRole('cell', { name: 'admin@edaya.test', exact: true }).waitFor();
		await page.screenshot({ animations: 'disabled', path: resolve(out, 'operators-dark-desktop.png') });
		const palette = page.getByRole('combobox', { name: 'Theme', exact: true });
		assert.equal(await palette.inputValue(), 'edaya');
		await palette.selectOption('default');
		await page.reload();
		await palette.waitFor();
		assert.equal(await palette.inputValue(), 'default');
		assert.equal(await theme.inputValue(), 'dark');
		assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
		assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
		await page.getByRole('cell', { name: 'admin@edaya.test', exact: true }).waitFor();
		await page.screenshot({ animations: 'disabled', path: resolve(out, 'operators-default-dark.png') });
		await theme.selectOption('system');
		assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
		await page.emulateMedia({ colorScheme: 'light' });
		await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
		assert.equal(await page.getByRole('button', { name: 'Add operator' }).evaluate(button => getComputedStyle(button).borderRadius), '4px');
		await page.screenshot({ animations: 'disabled', path: resolve(out, 'operators-default-light.png') });
		await palette.selectOption('edaya');
		assert.equal(await theme.inputValue(), 'system');
		await checkThemeContrast(page);
		assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light');
		await page.getByRole('heading', { name: 'Operators', exact: true }).waitFor();
		assert.equal(await page.locator('html').getAttribute('lang'), 'en');
		await page.getByRole('combobox', { name: /^(Language|Langue)$/ }).selectOption('fr');
		await page.getByRole('heading', { name: 'Opérateurs', exact: true }).waitFor();
		await page.getByRole('combobox', { name: /^(Language|Langue)$/ }).selectOption('en');
		outcomes.push({ id: 'bootstrap-login-directory-deep-link-refresh', status: 'passed' });
		await page.getByRole('button', { name: 'Add operator' }).click();
		await page.getByLabel('Verified account email').fill('reader@edaya.test');
		await page.getByLabel('Inspect notification deliveries', { exact: true }).check();
		const createdResponse = page.waitForResponse(r => r.url().endsWith('/core/platform-users') && r.request().method() === 'POST');
		await page.getByRole('button', { name: 'Save access' }).click();
		const created = await createdResponse;
		assert(created.ok(), `Create operator: ${created.status()}`);
		const reader = await created.json();
		await page.getByRole('dialog').waitFor({ state: 'hidden' });
		outcomes.push({ id: 'operator-create-through-admin', status: 'passed' });
		outcomes.push(...await exerciseAdministration(page));
		outcomes.push(...await exerciseSchoolInvitation(browser, page, api, 'http://127.0.0.1:14177'));
		await page.getByRole('link', { name: 'School Activities', exact: true }).click();
		await page.getByRole('cell', { name: 'Browser notification' }).waitFor();
		await page.getByRole('button', { name: 'Inspect', exact: true }).click();
		await page.getByRole('dialog').getByText('Sent · browser-school').waitFor();
		await page.getByRole('button', { name: 'Close', exact: true }).click();
		await page.screenshot({ animations: 'disabled', path: resolve(out, 'operations-desktop.png') });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.getByRole('link', { name: 'Background work', exact: true }).waitFor({ state: 'visible' });
		await page.getByRole('link', { name: 'Accounts · platform-wide', exact: true }).waitFor({ state: 'visible' });
		await page.evaluate(() => {
			document.documentElement.style.fontSize = '200%';
		});
		assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '200% text must not overflow the mobile page');
		await page.screenshot({ animations: 'disabled', path: resolve(out, 'operations-mobile-large-text.png') });
		await page.evaluate(() => {
			document.documentElement.style.fontSize = '';
		});
		await page.setViewportSize({ width: 1440, height: 900 });
		assert.equal(schoolProfileCalls, 0);
		assert.deepEqual(errors, []);
		outcomes.push({ id: 'audited-notification-api-without-school-context', status: 'passed' });
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await page.getByRole('heading', { name: 'Platform sign in' }).waitFor();
		const restricted = await browser.newContext({ viewport: { width: 390, height: 844 } });
		const readerPage = await restricted.newPage();
		readerPage.on('response', async (response) => {
			if (new URL(response.url()).origin === api && !response.ok()) {
				const body = await response.json().catch(() => ({}));
				console.error('Reader API failure', new URL(response.url()).pathname, response.status(), body.code);
			}
		});
		await login(readerPage, 'reader@edaya.test', '/users');
		await readerPage.getByText('You do not have permission to view operators.', { exact: true }).waitFor();
		await readerPage.getByRole('button', { name: 'Navigation', exact: true }).click();
		assert.equal(await readerPage.getByRole('navigation').getByRole('link', { name: 'Operators', exact: true }).count(), 0);
		await readerPage.getByRole('link', { name: 'School Activities', exact: true }).click();
		await readerPage.getByRole('cell', { name: 'Browser notification' }).waitFor();
		const table = readerPage.getByRole('region', { name: 'Notification deliveries' });
		assert(await table.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'Stacked records must fit on mobile');
		await readerPage.getByRole('button', { name: 'Inspect', exact: true }).click();
		await readerPage.getByRole('dialog').getByText('Sent · browser-school').waitFor();
		await readerPage.keyboard.press('Escape');
		await readerPage.getByRole('dialog').waitFor({ state: 'hidden' });
		await readerPage.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Inspect');
		const filters = readerPage.getByRole('button', { name: 'Filters', exact: true });
		await filters.click();
		await readerPage.getByLabel('Recipient ID').waitFor();
		await filters.click();
		await readerPage.getByLabel('Recipient ID').waitFor({ state: 'hidden' });
		await readerPage.screenshot({ animations: 'disabled', path: resolve(out, 'operations-mobile.png') });
		outcomes.push({ id: 'app-granted-operator-mobile-permission-gate', status: 'passed' });
		// A separate operator session verifies backend deactivation without altering the reader's browser.
		await login(page, 'admin@edaya.test');
		await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
		const tokenResponse = await context.request.post(`${api}/auth/edaya/access-token`, {
			headers: { origin: base },
			data: { resource: api },
			maxRetries: 1,
		});
		assert(tokenResponse.ok(), `Access token: ${tokenResponse.status()}`);
		const { accessToken } = await tokenResponse.json();
		const deactivated = await context.request.post(`${api}/core/platform-users/${reader.id}/deactivate`, {
			headers: { 'authorization': `Bearer ${accessToken}`, 'x-actor-kind': 'platform' },
			data: { requestId: crypto.randomUUID(), revision: reader.revision, reason: 'Browser privilege loss qualification' },
		});
		assert(deactivated.ok(), `Deactivate operator: ${deactivated.status()}`);
		await readerPage.reload();
		await readerPage.getByRole('heading', { name: 'Platform access required', exact: true }).waitFor().catch(async (error) => {
			console.error('Deactivation admission', new URL(readerPage.url()).pathname, await readerPage.locator('h1').allTextContents(), await readerPage.locator('[role=alert]').allTextContents());
			throw error;
		});
		outcomes.push({ id: 'deactivated-operator-denied', status: 'passed' });
		const customer = await browser.newContext();
		const customerPage = await customer.newPage();
		await login(customerPage, 'customer@edaya.test');
		await customerPage.getByRole('heading', { name: 'Platform access required', exact: true }).waitFor();
		outcomes.push({ id: 'non-operator-denied', status: 'passed' });
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		const requireMfa = await fetch(`${api}/__fixture/require-mfa`, { method: 'POST' });
		assert(requireMfa.ok);
		await login(page, 'admin@edaya.test');
		await page.getByTestId('one-time-secret').waitFor();
		await page.getByLabel('Verification code', { exact: true }).fill(authenticatorCode((await page.getByTestId('one-time-secret').textContent())!));
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
		await page.getByRole('heading', { name: 'Save your recovery codes' }).waitFor();
		const recovery = await page.locator('li code').first().textContent();
		assert(recovery);
		await page.getByRole('button', { name: 'I saved my codes' }).click();
		await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await login(page, 'admin@edaya.test');
		await page.getByRole('button', { name: 'Use a recovery code' }).click();
		await page.getByLabel('Recovery code', { exact: true }).fill(recovery);
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
		await page.getByTestId('one-time-secret').waitFor();
		await page.getByLabel('Verification code', { exact: true }).fill(authenticatorCode((await page.getByTestId('one-time-secret').textContent())!));
		await page.getByRole('button', { name: 'Continue', exact: true }).click();
		await page.getByRole('button', { name: 'I saved my codes' }).click();
		await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
		outcomes.push({ id: 'required-mfa-enrollment-and-recovery', status: 'passed' });
		await customer.close();
		await restricted.close();
		await context.close();
	}
	finally {
		await browser?.close();
		await services.stop('webadmin-services.json');
		writeFileSync(resolve(out, 'summary.json'), JSON.stringify({ outcomes, limits: ['Spark checkout unavailable.'] }, null, 2));
	}
	assert.deepEqual(outcomes.map(row => row.id), scenarios.map(row => row.id));
	completeExecution();
	console.log(`Webadmin: ${outcomes.length} real backend journeys passed`);
}
