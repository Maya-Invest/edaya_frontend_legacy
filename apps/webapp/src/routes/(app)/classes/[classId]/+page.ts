import { redirect } from '@sveltejs/kit';

export function load({ params, url }) {
	redirect(307, `/classes/${params.classId}/students${url.search}`);
}
