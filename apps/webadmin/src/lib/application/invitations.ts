import type { InvitationPort } from './ports';

type Invitation = Awaited<ReturnType<InvitationPort['listCreationInvitations']>>['items'][number];

export function createInvitations(port: InvitationPort) {
	return {
		list: port.listCreationInvitations,
		issue: (email: string, locale: 'fr' | 'en') => ({
			action: 'invitation.issue',
			body: { email, locale },
			send: port.issueCreationInvitation,
		}),
		change: ({ id, revision }: Invitation, action: 'resend' | 'revoke') => ({
			action: `invitation.${action}`,
			body: { id, revision, action },
			send: port.actCreationInvitation,
		}),
	};
}
