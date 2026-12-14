import type { InboxDelivery, InboxFilters, InboxRecipient } from '$lib/api/notifications-inbox-data';
import type { InboxPageSlice } from '../lib/inbox-helpers';
import { emptyInboxSlice, inboxDeliveryIdFromUrl, inboxFiltersFromUrl } from '../lib/inbox-helpers';

export const PAGE_SIZE = 25;

type Collection = Pick<InboxPageSlice, 'deliveries' | 'total'>;
export interface InboxPort {
	identity: () => string;
	recipient: () => InboxRecipient | null;
	page: (recipient: InboxRecipient, filters: InboxFilters, limit: number) => Promise<Collection>;
	more: (recipient: InboxRecipient, filters: InboxFilters, offset: number) => Promise<InboxDelivery[]>;
	find: (id: string) => Promise<InboxDelivery | undefined>;
	enrich: (row: InboxDelivery) => Promise<InboxDelivery | undefined>;
	denied: () => Error;
	read: (id: string, current: () => boolean, apply: (row: InboxDelivery) => Promise<void>) => Promise<boolean>;
}

export function personalInbox(port: InboxPort) {
	return {
		identity: port.identity,
		read: port.read,
		async more(url: URL, offset: number) {
			const recipient = port.recipient();
			return recipient ? port.more(recipient, inboxFiltersFromUrl(url), offset) : [];
		},
		async load(url: URL, existing?: Collection, limit = PAGE_SIZE): Promise<InboxPageSlice> {
			const recipient = port.recipient();
			if (!recipient)
				return emptyInboxSlice();
			const identity = port.identity();
			const check = () => {
				if (identity !== port.identity()) {
					const error = new Error('Inbox profile changed');
					error.name = 'AbortError';
					throw error;
				}
			};
			const result = existing ?? await port.page(recipient, inboxFiltersFromUrl(url), limit);
			check();
			const id = inboxDeliveryIdFromUrl(url);
			let selectedDelivery = result.deliveries.find(row => row.id === id);
			if (id && !selectedDelivery) {
				selectedDelivery = await port.find(id);
				check();
			}
			if (selectedDelivery && (selectedDelivery.subjectId !== recipient.subjectId || selectedDelivery.recipientKind !== recipient.recipientKind || selectedDelivery.recipientId !== recipient.recipientId))
				throw port.denied();
			if (selectedDelivery?.announcementId && selectedDelivery.announcementAvailable === undefined && selectedDelivery.senderState === undefined) {
				selectedDelivery = await port.enrich(selectedDelivery);
				check();
			}
			return { ...result, subjectId: recipient.subjectId, selectedDelivery, senderName: selectedDelivery?.senderName, senderState: selectedDelivery?.senderState, announcementAvailable: selectedDelivery?.announcementAvailable };
		},
	};
}

export type PersonalInbox = ReturnType<typeof personalInbox>;
