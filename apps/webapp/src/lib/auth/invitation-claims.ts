import { resetBootstrapSession } from './bootstrap';
import { authClient } from './client';

export async function switchInvitationAccount() {
	const response = await authClient.signOut();
	if (response.error)
		throw new Error('sign_out_failed');
	resetBootstrapSession();
}
