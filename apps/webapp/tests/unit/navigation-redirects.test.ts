import { isRedirect } from '@sveltejs/kit';
import { expect, test } from 'bun:test';

for (const [id, route, destination] of [
	['web.scenario.0088', 'classes/[classId]', '/classes/6a/students?q=math'],
	// The current index opens Fees. The original matrix label still says Billing.
	['web.scenario.0125', 'finance', '/finance/fees'],
	['web.scenario.0293', 'classes/[classId]/timetable/[id]', '/classes/6a/timetable/session/details?q=math'],
	['web.scenario.0407', 'configuration', '/configuration/structure/details'],
]) {
	test(`destination ${id}`, async () => {
		const { load } = await import(`../../src/routes/(app)/${route}/+page.ts`);
		const url = new URL(`https://school.test/${route.replace('[classId]', '6a').replace('[id]', 'session')}?q=math`);
		try {
			await load({ params: { id: 'session', classId: '6a' }, url });
		}
		catch (error) {
			if (!isRedirect(error))
				throw error;
			expect(error.status).toBe(307);
			expect(error.location).toBe(destination);
			return;
		}
		throw new Error(`Expected redirect from ${route}`);
	});
}
