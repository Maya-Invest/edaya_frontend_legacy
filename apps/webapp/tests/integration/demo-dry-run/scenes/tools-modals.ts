import {
	returnToTools,
	openTimetablePage,
} from '../support/tools-modal';
import type { DemoContext } from '../support/types';
import { visit } from '../support/visit';

/** Check embedded setup and URL-backed panels without generating live sessions. */
export async function runToolsModalsScene(ctx: DemoContext): Promise<void> {
	const scene = 'DT';
	const { base, reporter, shot, page } = ctx;

	if (!(await visit(ctx, `${base}/configuration/tools`, scene, '1 Tools hub', {
		pathPrefix: '/configuration/tools',
		selector: '[data-testid="timetable-planning-tool"]',
	}))) {
		return;
	}

	if (await openTimetablePage(ctx)) {
		if (new URL(page.url()).searchParams.get('task') === 'generate-timetable') {
			reporter.log(scene, '2 Generation page visible and URL-backed', 'pass');
		}
		else {
			reporter.log(scene, '2 Generation page visible and URL-backed', 'fail', page.url());
		}
	}
	else {
		reporter.log(scene, '2 Generation page visible', 'fail', 'timetable-page not found');
		await shot('DT-2-generation-modal');
		return;
	}

	const generateBtn = page.getByRole('button', { name: /generate|génér/i });
	if (await generateBtn.isVisible({ timeout: 10_000 }).catch(() => false)) {
		reporter.log(scene, '3 Generation setup UI', 'pass');
	}
	else {
		reporter.log(scene, '3 Generation setup UI', 'fail', 'Generate button not visible');
		await shot('DT-3-setup');
	}

	const periodsTab = page.getByRole('tab').nth(1);
	if (await periodsTab.isVisible({ timeout: 5_000 }).catch(() => false)) {
		await periodsTab.click();
		await page.waitForTimeout(300);
		const url = new URL(page.url());
		if (url.searchParams.get('taskPanel') === 'periods') {
			reporter.log(scene, '3a Generation panel is URL-backed', 'pass');
		}
		else {
			reporter.log(scene, '3a Generation panel is URL-backed', 'fail', page.url());
		}
	}

	if (await returnToTools(ctx)) {
		reporter.log(scene, '4 Return to Tools', 'pass');
	}
	else {
		reporter.log(scene, '4 Return to Tools', 'fail', page.url());
		await shot('DT-4-tools');
	}
}
