import type { InvitationHistoryEntry } from '$lib/api/invitation-data';
import type { components } from '$lib/api/schema';

type Kind = components['schemas']['SendAccountInvitationCommand']['kind'];
export interface LinkTarget {
	kind: Kind;
	targetId: string;
	subjectId: string | null;
	contactEmail: string;
	contactPhone?: string;
	displayName: string;
}
type Method = 'email' | 'sms' | 'whatsapp';
type Operation = 'send' | 'resend' | 'revoke';
interface Recipient { kind: Kind; targetId: string; successMessage?: string }
interface Destination { contactChannel?: 'email' | 'phone'; phoneMethod?: 'sms' | 'whatsapp'; contactValue?: string }
interface Delivery { invitationId: string; maskedDestination: string }
type Pending = Pick<components['schemas']['AccountInvitation'], 'id' | 'status' | 'contactValue' | 'contactChannel' | 'phoneMethod'>;

export interface AccountLinkPort {
	allowed: () => boolean;
	options: (destination?: string) => Promise<{ email: boolean; methods: ('sms' | 'whatsapp')[] }>;
	cached: (kind: Kind, targetId: string) => string | null;
	pending: (kind: Kind, targetId: string) => Promise<Pending | null>;
	entries: (kind: Kind, targetId: string) => Promise<InvitationHistoryEntry[]>;
	send: (input: Recipient & Destination & { contactValue: string }) => Promise<Delivery | null>;
	resend: (input: Recipient & Destination & { invitationId: string }) => Promise<Delivery | null>;
	revoke: (input: Recipient & { invitationId: string; onRequestError: (message: string) => void }) => Promise<boolean>;
	message: (key: 'invitation.sendSuccess' | 'invitation.resendSuccess' | 'invitation.revokeSuccess' | 'confirmation.failed', name?: string) => string;
}

export function createLinkService(port: AccountLinkPort) {
	return {
		allowed: port.allowed,
		options: port.options,
		cached: port.cached,
		pending: port.pending,
		entries: port.entries,
		failure: () => port.message('confirmation.failed'),
		async submit(action: Operation, target: LinkTarget, invitationId: string | null, draft: { method: Method; address: string } | undefined, onRequestError: (message: string) => void) {
			const base = { kind: target.kind, targetId: target.targetId };
			const delivery: Destination = draft
				? { contactChannel: draft.method === 'email' ? 'email' : 'phone', phoneMethod: draft.method === 'email' ? undefined : draft.method, contactValue: draft.address.trim() || undefined }
				: {};
			if (action === 'send') {
				return port.send({ ...base, ...delivery, contactValue: draft ? draft.address.trim() : target.contactEmail, successMessage: port.message('invitation.sendSuccess', target.displayName) });
			}
			if (!invitationId)
				return null;
			if (action === 'resend')
				return port.resend({ ...base, invitationId, ...delivery, successMessage: port.message('invitation.resendSuccess', target.displayName) });
			return port.revoke({ ...base, invitationId, onRequestError, successMessage: port.message('invitation.revokeSuccess', target.displayName) });
		},
	};
}
