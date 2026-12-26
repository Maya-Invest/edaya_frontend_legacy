import type { PageLoad } from './$types';
import { redirect } from '@sveltejs/kit';

export const load: PageLoad = ({ params, url }) => {
	redirect(307, `/classes/${params.classId}/students${url.search}`);
};
