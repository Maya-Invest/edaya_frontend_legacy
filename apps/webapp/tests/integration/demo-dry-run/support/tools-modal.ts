import type { DemoContext } from './types';

export async function openTimetablePage(ctx: DemoContext): Promise<boolean> {
	const tool = ctx.page.getByTestId('timetable-planning-tool');
	if (!(await tool.isVisible({ timeout: 15_000 }).catch(() => false))) {
		return false;
	}
	const action = ctx.page.getByTestId('timetable-planning-action');
	if (!(await action.isVisible({ timeout: 5_000 }).catch(() => false))) {
		return false;
	}
	await action.click();
	return ctx.page
		.getByTestId('timetable-page')
		.waitFor({ state: 'visible', timeout: 15_000 })
		.then(() => true)
		.catch(() => false);
}

export async function returnToTools(ctx: DemoContext): Promise<boolean> {
	await ctx.page.goto(ctx.base + '/configuration/tools');
	return ctx.page.getByTestId('timetable-planning-action').waitFor({ state: 'visible' }).then(() => true).catch(() => false);
}
