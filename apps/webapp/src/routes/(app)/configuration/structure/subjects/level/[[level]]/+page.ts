import type { PageLoad } from './$types';
import { academicContext } from '$lib/academic/context.svelte';
import { bootstrapSession } from '$lib/auth/bootstrap';
import { bootstrapAppShell } from '$lib/auth/bootstrap-app';
import { redirect } from '@sveltejs/kit';
import { subjectLevelCompatibilityHref } from '../../lib/subject-level-redirect';

const dependencies = {
	bootstrapSession,
	bootstrapAppShell,
	gradeLevels: () => academicContext.gradeLevels,
};

export async function load({ params, url }: Parameters<PageLoad>[0], ports = dependencies) {
	const { session } = await ports.bootstrapSession();
	if (!session) {
		redirect(307, '/login');
	}
	await ports.bootstrapAppShell();
	redirect(
		307,
		subjectLevelCompatibilityHref(url, params.level, ports.gradeLevels()),
	);
}
