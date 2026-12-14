import { academicContext } from '$lib/academic/context.svelte';
import { runRouteMutation } from '$lib/api/mutations/route-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { toast } from '$lib/toast.svelte';
import { createCorrections } from './application/service';
import { CorrectionsPageState } from './corrections-page.svelte';

export function createCorrectionsPage() {
	const service = createCorrections({
		list: query => getBrowserSchoolClient().queries.listTeacherCorrections(query),
		get: query => getBrowserSchoolClient().queries.getTeacherCorrection(query),
		commands: () => getBrowserSchoolClient().commands,
		id: () => crypto.randomUUID(),
	});
	return new CorrectionsPageState({
		service,
		scope: academicContext,
		error: message => toast.error(message),
		retry: request => runRouteMutation({ request, versionKeys: ['documents', 'reportCards'] }),
		mutate: options => runRouteMutation({
			...options,
			versionKeys: ['evaluations', 'attendance', 'reportCards', 'planning', 'subjects', 'incidents', 'documents', 'inbox'],
		}),
	});
}
