import type { PageLoad } from './$types';
import { bootstrapSession } from '$lib/auth/bootstrap';
import { redirect } from '@sveltejs/kit';

export async function load({ url }: Parameters<PageLoad>[0], ports = { bootstrapSession }) {
	const tab = url.searchParams.get('tab');
	if (tab === 'support') {
		const { session } = await ports.bootstrapSession();
		const query = new URLSearchParams();
		if (session?.schoolId)
			query.set('schoolId', session.schoolId);
		for (const key of ['case', 'offset']) {
			const value = url.searchParams.get(key);
			if (value)
				query.set(key, value);
		}
		redirect(307, query.size ? `/support?${query}` : '/support');
	}
	const path = tab === 'ownership' ? '/account/school-ownership' : '/configuration/school-preferences';
	const query = new URLSearchParams(url.search);
	for (const key of ['tab', 'case', 'offset', 'schoolId'])
		query.delete(key);
	redirect(307, path + (query.size ? `?${query}` : ''));
}
