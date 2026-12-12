import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { ensurePlaywrightChromium } from '../../scripts/playwright-browsers';

ensurePlaywrightChromium();
const origin = process.env.WEBAPP_URL ?? 'http://127.0.0.1:5173';
const apiOrigin = process.env.API_URL ?? 'http://localhost:9999';
assert(['127.0.0.1', 'localhost'].includes(new URL(apiOrigin).hostname), 'Use an isolated local API origin');
const output = process.env.INTEGRATION_ARTIFACT_DIR ?? resolve('.focused-run/notification-log-ui');
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const requests: { path: string; body: any }[] = [];
  const email = 'secretary@example.test';
  const snapshot = { user: { id: 'login', accountId: 'login', email, phone: null, name: 'Aminata Koné', emailVerified: true }, account: { id: 'login', identifiers: [{ id: 'primary', kind: 'email', value: email, recoveryEligible: true }] }, session: { id: 'fixture-session', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString() } };
  const staff = { id: 'secretary', schoolId: 'school', firstName: 'Aminata', lastName: 'Koné', name: 'Aminata Koné', subjectId: 'login', email };
  let permissions = ['NOTIFICATION_LOG_READ', 'SCHOOL_LIFECYCLE_MANAGE'];
  const at = (minutes: number) => new Date(Date.UTC(2026, 10, 20, 9, minutes)).toISOString();
  const full = {
    id: 'delivery-full', schoolId: 'school', eventKey: 'report_card.published', sourceKey: 'report-card:42', recipientKind: 'guardian', recipientId: 'guardian-1',
    title: 'Report card published', status: 'sent', createdAt: at(0), updatedAt: at(5), detail: 'full',
    channels: [{ channel: 'email', method: 'email', confirmation: 'accepted_only' }, { channel: 'whatsapp', method: 'whatsapp', confirmation: 'read' }],
  };
  const aged = {
    id: 'delivery-aged', schoolId: 'school', eventKey: 'incident.recorded', recipientKind: 'guardian', title: 'Incident recorded', status: 'failed',
    createdAt: at(1), updatedAt: at(1), detail: 'summary_only', channels: [{ channel: 'sms', method: 'sms', confirmation: 'failed', failureCode: 'NOTIFY_ATTEMPTS_EXHAUSTED' }],
  };
  const deliveryOf = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'channels' && key !== 'detail'));
  const fullDelivery = deliveryOf(full);
  const agedDelivery = deliveryOf(aged);
  const inspections: Record<string, unknown> = {
    'delivery-full': {
      delivery: fullDelivery, detail: 'full', contactsMasked: true,
      job: { status: 'completed', createdAt: at(0), updatedAt: at(5) },
      snapshot: {
        language: 'en',
        content: { email: { subject: 'Report card for Awa', body: 'The term report card is ready.' }, push: { title: 'Report card', body: 'Ready to read' }, sms: { body: 'Report card ready' } },
        whatsapp: { parameters: { student: 'Awa' } },
      },
      channels: [
        { channel: 'email', method: 'email', confirmation: 'accepted_only', adapterChannel: 'email', status: 'sent', uncertain: false, destination: 'a***@example.test', providerMessageId: 'ses-1', attempts: [
          { attemptId: 'email-1', method: 'email', status: 'failed', accepted: false, uncertain: false, failureCode: 'EMAIL_DELIVERY_UNCERTAIN', createdAt: at(0), updatedAt: at(0), receipts: [] },
          { attemptId: 'email-2', method: 'email', status: 'sent', accepted: true, uncertain: false, providerMessageId: 'ses-1', createdAt: at(2), updatedAt: at(2), receipts: [] },
        ] },
        { channel: 'whatsapp', method: 'whatsapp', confirmation: 'read', adapterChannel: 'sms', status: 'read', uncertain: false, destination: '+225 ** ** 12', providerMessageId: 'wamid-7', attempts: [
          { attemptId: 'wa-1', method: 'whatsapp', status: 'sent', accepted: true, uncertain: false, providerMessageId: 'wamid-7', createdAt: at(0), updatedAt: at(4), receipts: [
            { status: 'delivered', providerMessageId: 'wamid-7', occurredAt: at(3) },
            { status: 'read', providerMessageId: 'wamid-7', occurredAt: at(4) },
          ] },
        ] },
      ],
    },
    'delivery-aged': {
      delivery: agedDelivery, detail: 'summary_only', contactsMasked: true,
      channels: [{ channel: 'sms', method: 'sms', confirmation: 'failed', failureCode: 'NOTIFY_ATTEMPTS_EXHAUSTED', adapterChannel: 'sms', status: 'failed', uncertain: false, attempts: [] }],
    },
  };
  await page.route(`${apiOrigin}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const input = route.request().postData() ? route.request().postDataJSON() : {};
    requests.push({ path, body: input });
    let response: any = [];
    let status = 200;
    if (path.endsWith('/access-token')) response = { accessToken: 'fixture.payload.signature', expiresAt: new Date(Date.now() + 3600000).toISOString() };
    if (path.endsWith('/session')) response = snapshot;
    if (path.endsWith('/terms')) response = { enforced: false, document: null };
    if (path.endsWith('/methods')) response = { email: true, phone: false };
    if (path.endsWith('/authorization/profiles')) response = { profiles: [{ kind: 'staff', actorId: 'secretary', schoolId: 'school', schoolName: 'Oak School' }] };
    if (path.endsWith('/authorization/effective-grants')) response = { kind: 'staff', actorId: 'secretary', schoolId: 'school', grants: permissions.map(permission => ({ permission, scopes: [{ kind: 'school' }] })) };
    if (path.endsWith('/staff-members/secretary')) response = staff;
    if (path.endsWith('/onboarding/account-status')) response = { wizardCompleted: true, maxReachedStep: 4, schoolStepSubmitted: true, structureStepSubmitted: true };
    if (path.includes('list-conversations')) response = { items: [], total: 0, unreadCount: 0, offset: 0, limit: 25 };
    if (path.includes('get-app-shell-counts')) response = { activeEnrollmentCountsByClass: {}, studentCount: 0, guardianCount: 0, staffCount: 0, teacherCount: 0 };
    if (path.endsWith('/schools/school')) response = { id: 'school', name: 'Oak School', shortName: 'Oak', timeZone: 'UTC' };
    if (path.endsWith('/get-academic-context')) response = { school: { id: 'school', name: 'Oak School', shortName: 'Oak', timeZone: 'UTC' }, years: [], periods: [] };
    if (path.includes('get-school-notification-configuration')) { status = 404; response = { code: 'not_found' }; }
    if (path.includes('list-notification-deliveries')) {
      if (!permissions.includes('NOTIFICATION_LOG_READ')) { status = 403; response = { code: 'forbidden' }; }
      else response = { items: [full, aged].filter(row => !input.channel || row.channels.some(channel => channel.channel === input.channel)) };
    }
    if (path.includes('get-notification-delivery-inspection')) {
      response = inspections[input.deliveryId] ?? { code: 'not_found' };
      if (!inspections[input.deliveryId]) status = 404;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(response) });
  });
  await page.addInitScript(() => { sessionStorage.setItem('edaya:auth-gate', '1'); if (!localStorage.getItem('lang')) localStorage.setItem('lang', 'en'); });
  const listReads = () => requests.filter(row => row.path.endsWith('/list-notification-deliveries'));
  const inspectionReads = () => requests.filter(row => row.path.endsWith('/get-notification-delivery-inspection'));

  console.log('Checking the filtered log and its navigation entry');
  await page.goto(`${origin}/configuration/notification-log?channel=whatsapp`);
  await page.getByTestId('notification-delivery-event').first().waitFor({ timeout: 20000 });
  assert.deepEqual(listReads().at(-1)?.body, { channel: 'whatsapp', limit: 50, offset: 0 }, 'The URL channel filter reaches the server query');
  assert.equal(await page.getByTestId('notification-delivery-event').count(), 1);
  assert(await page.getByRole('link', { name: 'Notification log', exact: true }).first().isVisible(), 'The log appears in configuration navigation');
  const badges = page.getByTestId('notification-confirmation-badge');
  assert.deepEqual(await badges.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-level'))), ['accepted_only', 'read'], 'Rows show one outcome badge per channel');

  console.log('Opening a delivery and reading its attempts');
  await page.getByTestId('notification-delivery-event').first().click();
  const drawer = page.getByTestId('notification-delivery-drawer');
  await drawer.getByTestId('notification-delivery-detail').waitFor();
  assert.equal(new URL(page.url()).pathname, '/configuration/notification-log/delivery-full');
  assert.equal(new URL(page.url()).searchParams.get('channel'), 'whatsapp', 'Opening the drawer keeps the list filters');
  assert.deepEqual(inspectionReads().at(-1)?.body, { deliveryId: 'delivery-full' });
  assert.equal(await drawer.getByTestId('notification-attempt').count(), 3, 'Every attempt is listed');
  const emailChannel = drawer.locator('[data-testid="notification-channel"][data-channel="email"]');
  await emailChannel.getByText('Accepted by provider, no delivery receipt', { exact: true }).waitFor();
  assert.equal(await emailChannel.getByTestId('notification-attempt').count(), 2);
  await emailChannel.getByText('a***@example.test', { exact: true }).waitFor();
  await emailChannel.getByText('ses-1', { exact: true }).waitFor();
  await emailChannel.getByText('The email provider did not confirm whether it accepted the message', { exact: true }).waitFor();
  const whatsapp = drawer.locator('[data-testid="notification-channel"][data-channel="whatsapp"]');
  await whatsapp.getByText('Read by the recipient', { exact: true }).waitFor();
  await whatsapp.getByText('wamid-7', { exact: true }).waitFor();
  assert.equal(await whatsapp.getByTestId('notification-attempt').locator('li').count(), 2, 'Provider receipts are listed under their attempt');
  await drawer.getByText('Report card for Awa', { exact: true }).waitFor();
  assert.equal(await drawer.getByTestId('notification-summary-only').count(), 0);
  await mkdir(output, { recursive: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    // Wait for the slide-in to finish before measuring.
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-testid="notification-delivery-drawer"]');
      return panel !== null && Math.abs(panel.getBoundingClientRect().right - innerWidth) < 1;
    });
    const geometry = await drawer.evaluate((element) => {
      const close = element.querySelector('header button')!.getBoundingClientRect();
      const body = element.querySelector('[data-testid="notification-delivery-detail"]')!.parentElement!;
      return { closeRight: close.right, overflow: body.scrollWidth > body.clientWidth + 1, viewportWidth: innerWidth };
    });
    assert(geometry.closeRight <= geometry.viewportWidth, `Close stays reachable at ${width}px`);
    assert(!geometry.overflow, `Delivery detail reflows at ${width}px`);
    await page.screenshot({ path: resolve(output, `en-${width}-delivery.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 1000 });

  await drawer.getByRole('button', { name: 'Close', exact: true }).first().click();
  await drawer.waitFor({ state: 'hidden' });
  assert.equal(new URL(page.url()).pathname, '/configuration/notification-log');
  assert.equal(new URL(page.url()).searchParams.get('channel'), 'whatsapp', 'Close returns to the filtered log');

  console.log('Checking a direct link to an aged-out delivery');
  await page.goto(`${origin}/configuration/notification-log/delivery-aged`);
  await page.getByTestId('notification-summary-only').waitFor({ timeout: 20000 });
  await page.getByText('Attempt details have expired.', { exact: true }).waitFor();
  await page.getByText('Every retry failed', { exact: true }).waitFor();
  assert.deepEqual(requests.filter(row => row.path.includes('/commands/')), [], 'Inspecting deliveries sends no command');

  console.log('Checking that the entry is hidden without the permission');
  permissions = ['SCHOOL_LIFECYCLE_MANAGE'];
  await page.goto(`${origin}/configuration/notifications`);
  await page.getByRole('link', { name: 'Notification templates', exact: true }).first().waitFor({ timeout: 20000 });
  assert.equal(await page.getByRole('link', { name: 'Notification log', exact: true }).count(), 0, 'No navigation entry without NOTIFICATION_LOG_READ');
  assert.deepEqual(errors, []);
  console.log('PASS: filtered log, per-channel badges, delivery drawer with attempts/receipts/masked contacts, accepted-only wording, summary-only notice, read-only inspection and permission-gated navigation');
}
catch (error) {
  console.error(error);
  for (const page of browser.contexts().flatMap(context => context.pages())) console.error((await page.locator('body').innerText()).slice(-7000));
  throw error;
}
finally { await browser.close(); }
