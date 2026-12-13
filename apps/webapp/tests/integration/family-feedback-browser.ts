import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ensurePlaywrightChromium } from '../../scripts/playwright-browsers';

ensurePlaywrightChromium();
const origin = process.env.WEBAPP_URL ?? 'http://127.0.0.1:5179';
const apiOrigin = process.env.API_URL ?? 'http://127.0.0.1:19999';
assert([origin, apiOrigin].every(value => ['localhost', '127.0.0.1'].includes(new URL(value).hostname)));
const browser = await chromium.launch({ headless: true });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
	const pageErrors: string[] = [];
	page.on('pageerror', error => pageErrors.push(error.message));

	const defaultTemplate: {
		id: string;
		title: string;
		description?: string;
		questions: Array<{ id: string; label: string; description?: string; order: number }>;
		allowComment: boolean;
		isDefault: boolean;
		createdAt: string;
		updatedAt: string;
	} = {
		id: 'tpl-1',
		title: 'Standard Family Feedback',
		description: 'School-defined rating questionnaire',
		questions: [
			{ id: 'q-1', label: 'Clarity of teaching', order: 1 },
			{ id: 'q-2', label: 'Support for students', order: 2 },
		],
		allowComment: true,
		isDefault: true,
		createdAt: '2026-09-01T08:00:00Z',
		updatedAt: '2026-09-01T08:00:00Z',
	};
	let templates = [defaultTemplate];

	let campaign = {
		id: 'campaign',
		title: 'Term 1 Feedback',
		status: 'draft',
		academicYearId: 'year',
		academicPeriodId: 'period',
		templateId: 'tpl-1',
		templateTitle: 'Standard Family Feedback',
		allowComment: true,
		classGroupIds: [] as string[],
		classCount: 0,
		targetCount: 0,
		eligibleSlotCount: 0,
		completedSlotCount: 0,
		template: defaultTemplate,
		targets: [
			{
				id: 'target-1',
				campaignId: 'campaign',
				classGroupId: 'cls-1',
				classSubjectId: 'cs-1',
				teacherAssignmentId: 'ta-1',
				teacherId: 'teacher-1',
				subjectId: 'sub-1',
				classNameSnapshot: '6e A',
				subjectNameSnapshot: 'Mathematics',
				teacherNameSnapshot: 'Ms. Ada',
				eligibleSlotCount: 20,
				completedSlotCount: 12,
				commentCount: 1,
				hasSnapshot: true,
				canModerate: true,
				themeDraft: undefined as string | undefined,
			},
			{
				id: 'target-2',
				campaignId: 'campaign',
				classGroupId: 'cls-1',
				classSubjectId: 'cs-2',
				teacherAssignmentId: 'ta-2',
				teacherId: 'teacher-self',
				subjectId: 'sub-2',
				classNameSnapshot: '6e A',
				subjectNameSnapshot: 'Physics',
				teacherNameSnapshot: 'Test Staff',
				eligibleSlotCount: 20,
				completedSlotCount: 12,
				commentCount: 0,
				hasSnapshot: true,
				canModerate: false,
			},
		],
		createdAt: '2026-09-10T08:00:00Z',
		updatedAt: '2026-09-10T08:00:00Z',
	};

	let rejection = 'FAMILY_FEEDBACK_NO_TARGETS';
	let requests = 0;
	let unavailable = false;
	let listReads = 0;
	let missingReads = 0;
	const historyRows = Array.from({ length: 61 }, (_, i) => ({
		id: i === 0 ? 'campaign' : `history-${i}`,
		title: i === 0 ? 'Term 1 Feedback' : `Topic ${String(i).padStart(3, '0')}`,
		templateTitle: 'Standard Family Feedback',
		allowComment: true,
		status: 'draft',
		academicYearId: 'year',
		academicPeriodId: 'period',
		classCount: 2,
		targetCount: 4,
		eligibleSlotCount: 40,
		completedSlotCount: 12,
		opensAt: null,
		closesAt: null,
		publishedAt: null,
	}));
	let exportCount = 0;
	let holdHistory = false;
	let releaseHistory!: () => void;
	const heldHistory = new Promise<void>((resolve) => { releaseHistory = resolve; });
	const optionQueries: string[] = [];
	const grants = ['FAMILY_FEEDBACK_CAMPAIGN_READ', 'FAMILY_FEEDBACK_CAMPAIGN_MANAGE', 'FAMILY_FEEDBACK_MODERATE', 'FAMILY_FEEDBACK_PUBLISH'].map(permission => ({ permission, scopes: [{ kind: 'school' }] }));

	// All API requests are intercepted: this harness cannot send notifications or mutate live campaigns.
	await page.route(`${apiOrigin}/**`, async (route) => {
		const path = new URL(route.request().url()).pathname;
		let body: unknown = [];
		let status = 200;
		if (path.endsWith('/access-token'))
			body = { accessToken: 'test.header.signature', expiresAt: new Date(Date.now() + 3600000).toISOString() };
		if (path.endsWith('/session'))
			body = { user: { id: 'login', email: 'staff@example.test' }, session: { id: 'test-session' }, account: { id: 'login', identifiers: [] } };
		if (path.endsWith('/authorization/profiles'))
			body = { profiles: [{ kind: 'staff', actorId: 'staff', schoolId: 'school', schoolName: 'Test School' }] };
		if (path.endsWith('/authorization/effective-grants'))
			body = { kind: 'staff', actorId: 'staff', schoolId: 'school', grants };
		if (path.endsWith('/staff-members/staff'))
			body = { id: 'staff', schoolId: 'school', firstName: 'Test', lastName: 'Staff', subjectId: 'login' };
		if (path.endsWith('/onboarding/account-status'))
			body = { wizardCompleted: true, maxReachedStep: 4, schoolStepSubmitted: true, structureStepSubmitted: true };
		if (path.endsWith('/schools/school'))
			body = { id: 'school', name: 'Test School', shortName: 'Test', timeZone: 'UTC' };
		if (path.endsWith('/get-academic-context')) body = { school: { id: 'school', name: 'Test School', shortName: 'Test', timeZone: 'UTC' }, years: [{ id: 'year', schoolId: 'school', name: '2026–2027', startDate: '2026-09-01', endDate: '2027-06-30', status: 'published' }], periods: [] };
		if (path.endsWith('/academic-years/list'))
			body = [{ id: 'year', schoolId: 'school', name: '2026–2027', startDate: '2026-09-01', endDate: '2027-06-30', status: 'published' }];
		if (path.includes('get-app-shell-counts'))
			body = { activeEnrollmentCountsByClass: {}, studentCount: 0, guardianCount: 0, staffCount: 0, teacherCount: 0 };
		if (path.endsWith('/staff/feedback/history') || path.endsWith('/staff/feedback/history/export')) {
			const params = new URL(route.request().url()).searchParams;
			const q = params.get('q')?.toLowerCase() ?? '';
			const statusFilter = params.get('status');
			const matches = historyRows.map(r => r.id === campaign.id ? { ...r, status: campaign.status } : r).filter(r =>
				(!statusFilter || r.status === statusFilter) && (r.title.toLowerCase().includes(q) || r.status.includes(q)));
			if (path.endsWith('/export')) {
				exportCount++;
				body = { items: matches };
			}
			else {
				listReads++;
				if (holdHistory) await heldHistory;
				const start = Number(params.get('cursor') ?? 0);
				body = { items: matches.slice(start, start + 30), total: matches.length, nextCursor: start + 30 < matches.length ? String(start + 30) : null };
			}
		}
		if (path.endsWith('/list-family-feedback-templates')) {
			body = templates;
		}
		if (path.endsWith('/create-family-feedback-template')) {
			const payload = route.request().postDataJSON() as Record<string, unknown>;
			const created = {
				...defaultTemplate,
				id: String(payload.id ?? 'tpl-new'),
				title: String(payload.title ?? 'New Template'),
				description: typeof payload.description === 'string' ? payload.description : undefined,
				questions: Array.isArray(payload.questions) ? payload.questions : defaultTemplate.questions,
				allowComment: Boolean(payload.allowComment),
				isDefault: Boolean(payload.isDefault),
			};
			templates = [created, ...templates];
			body = created;
		}
		if (path.endsWith('/get-family-feedback-campaign')) {
			const payload = route.request().postDataJSON() as { id?: string };
			if (payload?.id === 'missing') {
				missingReads++;
				status = unavailable ? 404 : 503;
				body = unavailable ? { code: 'FAMILY_FEEDBACK_NOT_FOUND', error: 'Not found' } : { error: 'Temporarily unavailable' };
			}
			else {
				body = campaign;
			}
		}
		if (path.endsWith('/preview-family-feedback-audience')) {
			body = {
				campaignId: 'campaign',
				classCount: 2,
				targetCount: 2,
				eligibleStudentCount: 30,
				eligibleSlotCount: 40,
				completedSlotCount: 12,
				warnings: [{ code: 'UNASSIGNED_CLASS_SUBJECT', classGroupId: 'cls-2', className: '5e B', classSubjectId: 'cs-unassigned', subjectName: 'Music' }],
				blockers: [],
			};
		}
		if (path.endsWith('/staff/feedback/options')) {
			const params = new URL(route.request().url()).searchParams;
			assert.equal(params.get('academicYearId'), 'year');
			optionQueries.push(params.get('q') ?? '');
			body = {
				templates: templates.map(tpl => ({
					id: tpl.id,
					title: tpl.title,
					description: tpl.description ?? null,
					questionCount: tpl.questions.length,
					allowComment: tpl.allowComment,
					isDefault: tpl.isDefault,
				})),
				classGroups: [
					{ id: 'cls-1', name: '6e A', gradeLevelId: 'gl-6', subjectTeacherCount: 4, activeStudentCount: 20 },
					{ id: 'cls-2', name: '5e B', gradeLevelId: 'gl-5', subjectTeacherCount: 3, activeStudentCount: 18 },
				],
			};
		}
		if (path.endsWith('/list-family-feedback-comments')) {
			body = {
				campaignId: 'campaign',
				targetId: 'target-1',
				comments: [{ id: 'c-1', comment: 'Very supportive teacher.', createdAt: '2026-09-20T10:00:00Z' }],
			};
		}
		if (path.endsWith('/get-family-feedback-aggregate-review')) {
			body = {
				campaignId: 'campaign',
				status: campaign.status,
				allowComment: true,
				targets: [
					{
						targetId: 'target-1',
						classGroupId: 'cls-1',
						classSubjectId: 'cs-1',
						teacherId: 'teacher-1',
						subjectId: 'sub-1',
						className: '6e A',
						subjectName: 'Mathematics',
						teacherName: 'Ms. Ada',
						eligibleSlotCount: 20,
						completedSlotCount: 12,
						responseRate: 0.6,
						overallSuppressed: false,
						questions: [
							{
								questionId: 'q-1',
								questionLabel: 'Clarity of teaching',
								suppressed: false,
								nScored: 12,
								nCannotAssess: 0,
								distribution: { 1: 0, 2: 1, 3: 2, 4: 4, 5: 5 },
							},
						],
						themes: 'Strong clarity and communication.',
					},
				],
			};
		}
		if (path.endsWith('/open-family-feedback-campaign')) {
			requests++;
			status = 409;
			body = { code: rejection, error: 'Business rule rejected' };
			if (rejection === 'FAMILY_FEEDBACK_LIFECYCLE_INVALID')
				campaign = { ...campaign, status: 'closed' };
		}
		await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
	});

	await page.addInitScript(() => { sessionStorage.setItem('edaya:auth-gate', '1'); localStorage.setItem('lang', 'en'); });
	await page.goto(`${origin}/school/family-feedback/campaign/setup`);
	const open = page.getByRole('button', { name: 'Open', exact: true });
	await open.waitFor();
	assert(await open.isDisabled());
	assert(await page.getByRole('button', { name: 'Schedule', exact: true }).isDisabled());
	await page.getByText('Select at least one class before opening or scheduling this campaign.', { exact: true }).waitFor();
	assert.equal(requests, 0);

	const output = process.env.EDAYA_FEEDBACK_CAPTURES;
	if (output) {
		await mkdir(output, { recursive: true });
		await page.waitForTimeout(300);
		await page.screenshot({ path: `${output}/missing-classes.png` });
	}

	await page.goto(`${origin}/school/family-feedback/campaign/setup?modal=open`);
	const modal = page.getByTestId('confirm-modal');
	await modal.waitFor();
	assert(await modal.getByRole('button', { name: 'Open', exact: true }).isDisabled());
	assert.equal(requests, 0);

	campaign = { ...campaign, classGroupIds: ['cls-1'], classCount: 1, targetCount: 2 };
	await page.goto(`${origin}/school/family-feedback/campaign/setup`);
	await open.waitFor();
	await open.click();
	await modal.getByRole('button', { name: 'Open', exact: true }).click();
	await page.getByText('No active subject-teacher assignments were found for the selected classes.', { exact: true }).waitFor();
	assert.equal(requests, 1);
	assert(await modal.isVisible());

	rejection = 'FAMILY_FEEDBACK_LIFECYCLE_INVALID';
	await modal.getByRole('button', { name: 'Open', exact: true }).click();
	await modal.getByText('This action is unavailable for the current campaign status or dates. Review the campaign before trying again.', { exact: true }).waitFor();
	assert(await modal.getByRole('button', { name: 'Open', exact: true }).isDisabled());
	assert.equal(requests, 2);
	await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
	await page.getByRole('button', { name: 'Publish', exact: true }).waitFor();
	assert.equal(await open.count(), 0);

	// Moderation tab displays selectable vs restricted self-target and audited comments.
	await page.goto(`${origin}/school/family-feedback/campaign/moderation`);
	await page.locator('[data-moderation-target-id="target-1"]').waitFor();
	await page.locator('[data-moderation-target-restricted="target-2"]').waitFor();
	await page.getByText('Very supportive teacher.', { exact: true }).waitFor();

	// Results tab displays dynamic question labels.
	await page.goto(`${origin}/school/family-feedback/campaign/results`);
	await page.getByText('Clarity of teaching', { exact: true }).waitFor();

	await page.goto(`${origin}/school/family-feedback/missing/setup`);
	const retry = page.getByRole('button', { name: 'Try again', exact: true });
	await retry.waitFor();
	const beforeRetry = { listReads, missingReads };
	unavailable = true;
	await retry.click();
	await page.getByText('Unavailable', { exact: true }).waitFor();
	assert.equal(listReads, beforeRetry.listReads);
	assert.equal(missingReads, beforeRetry.missingReads + 1);
	assert.equal(new URL(page.url()).pathname, '/school/family-feedback/missing/setup');

	// Create campaign modal: template select + multi-class select all + live audience preview.
	await page.goto(`${origin}/school/family-feedback?modal=create`);
	await page.locator('#ff-campaign-title').fill('End-of-term campaign');
	await page.getByRole('button', { name: 'Select all classes', exact: true }).click();
	await page.getByTestId('audience-preview-card').waitFor();
	await page.getByText('5e B · Music', { exact: true }).waitFor();
	assert(await page.getByTestId('form-modal-submit').isEnabled());
	assert(optionQueries.length >= 1);

	// Dedicated configuration page for templates: list + create template modal.
	await page.goto(`${origin}/configuration/family-feedback-templates`);
	await page.locator('[data-template-id="tpl-1"]').waitFor();
	await page.getByTestId('collection-menu').click();
	await page.getByRole('menuitem', { name: 'New template' }).click();
	await page.locator('#ff-template-title').fill('Mid-year Check-in');
	await page.locator('[data-question-index="0"] input').first().fill('Communication clarity');
	await page.getByTestId('form-modal-submit').click();
	await page.getByText('Mid-year Check-in', { exact: true }).waitFor();

	await page.goto(`${origin}/school/family-feedback`);
	const rows = page.locator('button[data-campaign-id]');
	await rows.first().waitFor();
	assert.equal(await rows.count(), 30);
	await page.getByText('61 campaigns', { exact: true }).waitFor();

	// Open drawer from list, close via X button, verify list remains interactive, reopen & close via Escape.
	await page.locator('button[data-campaign-id="campaign"]').click();
	await page.getByRole('heading', { name: 'Term 1 Feedback', exact: true }).waitFor();
	await page.getByRole('button', { name: 'Close', exact: true }).click();
	await page.waitForURL(url => url.pathname === '/school/family-feedback');
	await page.waitForTimeout(350);
	const bodyStyleAfterClose = await page.evaluate(() => document.body.getAttribute('style') ?? '');
	assert(!bodyStyleAfterClose.includes('pointer-events: none'), `Body stayed locked after closing drawer: ${bodyStyleAfterClose}`);
	await page.locator('button[data-campaign-id="campaign"]').click({ timeout: 3000 });
	await page.getByRole('heading', { name: 'Term 1 Feedback', exact: true }).waitFor();
	await page.keyboard.press('Escape');
	await page.waitForURL(url => url.pathname === '/school/family-feedback');
	await page.waitForTimeout(350);
	const bodyStyleAfterEscape = await page.evaluate(() => document.body.getAttribute('style') ?? '');
	assert(!bodyStyleAfterEscape.includes('pointer-events: none'), `Body stayed locked after Escape close: ${bodyStyleAfterEscape}`);
	await page.getByTestId('collection-menu').click();
	const exported = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: 'Export', exact: true }).click();
	const stream = await (await exported).createReadStream();
	const csv = [];
	for await (const chunk of stream!) csv.push(chunk);
	assert.equal(Buffer.concat(csv).toString().split('\n').length, 62);
	assert.equal(exportCount, 1);
	await page.getByTestId('list-load-more-sentinel').scrollIntoViewIfNeeded();
	await page.locator('[data-campaign-id="history-30"]').waitFor();

	holdHistory = true;
	await page.goto(`${origin}/school/family-feedback/campaign/setup?q=Topic%20060`, { waitUntil: 'domcontentloaded' });
	await page.getByRole('heading', { name: 'Term 1 Feedback', exact: true }).waitFor();
	assert.equal(await rows.count(), 0);
	holdHistory = false;
	releaseHistory();
	await page.locator('[data-campaign-id="history-60"]').waitFor();
	assert.equal(await rows.count(), 1);
	assert.deepEqual(pageErrors, []);
	console.log('Family feedback UI passed templates, multi-class campaigns, per-target moderation/results, CSV export, and scrolling workflows.');
}
finally {
	await browser.close();
}
