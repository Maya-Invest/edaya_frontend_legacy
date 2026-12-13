import type { PageLoad } from './$types';
import { invitationBackend } from '@edaya/web-auth/api-targets';
import { redirect } from '@sveltejs/kit';

export const prerender = false;

/**
 * WhatsApp invitation buttons are approved by Meta as `/account_linking/{{1}}`, with
 * `{{1}}` = `{role}/{token}`. Hosting redirects these server-side (`static/_redirects`);
 * this keeps the same behavior where that file does not apply, such as local dev.
 */
export const load: PageLoad = ({ params, url }) => {
	const backend = invitationBackend(url);
	const query = backend ? `?b=${backend}` : '';
	redirect(307, `/invite/${encodeURIComponent(params.role)}/${encodeURIComponent(params.token)}${query}`);
};
