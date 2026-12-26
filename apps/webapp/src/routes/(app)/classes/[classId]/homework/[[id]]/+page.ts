import type { PageLoad } from './$types';
import { redirect } from '@sveltejs/kit';

/** Legacy route — homework assessments live on the evaluations screen. */
export const load: PageLoad = ({ params, url }) => {
	const classId = params.classId;
	const id = params.id;
	if (id) {
		throw redirect(301, `/classes/${classId}/evaluations/${id}${url.search}`);
	}
	throw redirect(301, `/classes/${classId}/evaluations${url.search}`);
};
