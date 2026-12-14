import type { components } from '$lib/api/schema';
import type { StaffSchoolMembership } from '$lib/auth/types';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { createSchoolAdministration } from './application/service';
import { page } from '$app/state';
import { staffMembershipsFromProfiles } from '$lib/auth/school-membership';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { resolvePageLoad } from '$lib/queries/page-status';
import { SvelteURL } from 'svelte/reactivity';

type Preferences = components['schemas']['SchoolPreferencesResponse'];
export const channels = ['email', 'sms', 'whatsapp', 'push'] as const;
type Choice = NonNullable<Preferences['preferences']['notifications']>;
type Transfer = components['schemas']['ListOwnershipTransfersResponse']['items'][number];
type Case = components['schemas']['SchoolSupportCasesResponse']['items'][number];
type Grant = components['schemas']['SchoolSupportGrantsResponse']['items'][number];
export class SchoolAdministrationState {
	constructor(private readonly service: ReturnType<typeof createSchoolAdministration>, readonly minimal = false) { }
	preferences = $state<Preferences>();
  channels = $state<Choice>({ enabled: [], preferred: null });
  toggleChannel(channel: Choice['enabled'][number], enabled: boolean) {
    if (!this.preferences?.effective.allowedChannels.includes(channel))
return;
    this.channels.enabled = enabled ? [...this.channels.enabled, channel] : this.channels.enabled.filter(c => c !== channel);
    if (!enabled && this.channels.preferred === channel)
this.channels.preferred = null;
  }

	transfers = $state<Transfer[]>([]);
	cases = $state<Case[]>([]);
	grants = $state<Grant[]>([]);
	memberships = $state<StaffSchoolMembership[]>([]);
	membership = $state<StaffSchoolMembership>();
	isOwner = $state(false);
	active = $state(true);
	busy = $state(false);
	error = $state('');
	editing = $state<'' | 'preferences' | 'notifications' | 'transfer' | 'resend' | 'revoke' | 'case' | 'reply' | 'approve-access' | 'revoke-access'>('');
	targetTransfer = $state<Transfer>();
	targetCase = $state<Case>();
	targetGrant = $state<Grant>();
	draft = $state({ email: '', locale: 'fr' as 'fr' | 'en', retainOutgoingStaff: false, automaticInvitations: 'inherit', teacherCodes: 'inherit', subject: '', description: '', text: '' });
	private intent = { fingerprint: '', requestId: '' };
	get tab() { return this.minimal ? 'support' : page.url.searchParams.get('tab') ?? 'preferences'; }
	get offset() { return Math.max(0, Number(page.url.searchParams.get('offset')) || 0); }
	get detail() { return this.cases.find(row => row.id === page.url.searchParams.get('case')); }
	query = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		waitForShell: !this.minimal,
		empty: () => ({}),
		hasItems: () => true,
		load: async (signal) => {
			this.preferences = undefined;
			this.transfers = [];
			this.cases = [];
			this.grants = [];
			this.error = '';
			this.editing = '';
			let membership: StaffSchoolMembership | undefined;
			if (this.minimal) {
				const profiles = await this.service.profiles();
				signal.throwIfAborted();
				this.memberships = staffMembershipsFromProfiles(profiles.profiles);
				membership = this.memberships.find(row => row.schoolId === url.searchParams.get('schoolId')) ?? this.memberships[0];
				this.membership = membership;
				if (!membership)
					return {};
			}
			const tab = this.minimal ? 'support' : url.searchParams.get('tab') ?? 'preferences';
			const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
			const result = await this.service.load(membership, tab, offset, signal);
			signal.throwIfAborted();
			this.isOwner = result.context.isOwner;
			this.active = result.context.active;
			this.preferences = result.preferences;
			this.transfers = result.transfers ?? [];
			this.cases = result.cases ?? [];
			this.grants = result.grants ?? [];
			return {};
		},
	}, request);

	navigate(changes: Record<string, string | undefined>) {
		const url = new SvelteURL(page.url);
		for (const [key, value] of Object.entries(changes)) {
			if (value === undefined)
				url.searchParams.delete(key);
			else
				url.searchParams.set(key, value);
		}
		void appGoto(url.pathname + url.search, { noScroll: true, keepFocus: true });
	}

	refresh = () => this.navigate({ refresh: this.service.id() });
	edit(action: typeof this.editing, target?: Transfer | Case | Grant) {
		this.error = '';
		this.intent = { fingerprint: '', requestId: '' };
		this.editing = action;
    const saved = this.preferences?.preferences.notifications;
    this.channels = saved ? { enabled: [...saved.enabled], preferred: saved.preferred } : { enabled: [...channels], preferred: null };
		this.targetTransfer = target && 'delivery' in target ? target : undefined;
		this.targetCase = target && 'replies' in target ? target : undefined;
		this.targetGrant = target && 'operatorId' in target ? target : undefined;
		this.draft = { email: '', locale: 'fr', retainOutgoingStaff: false, automaticInvitations: this.preferences?.preferences.automaticInvitations == null ? 'inherit' : String(this.preferences.preferences.automaticInvitations), teacherCodes: this.preferences?.preferences.teacherCodes == null ? 'inherit' : String(this.preferences.preferences.teacherCodes), subject: '', description: '', text: '' };
	}

	close = () => {
		if (!this.busy)
			this.editing = '';
	};

	save = async () => {
		if (this.busy)
			return;
		const kind = this.editing;
		const input = kind === 'notifications' && this.preferences && this.isOwner
      ? { revision: this.preferences.revision, preferences: { ...this.preferences.preferences, notifications: this.channels } }
      : kind === 'preferences' && this.preferences
			? { revision: this.preferences.revision, preferences: { automaticInvitations: this.draft.automaticInvitations === 'inherit' ? null : this.draft.automaticInvitations === 'true', teacherCodes: this.draft.teacherCodes === 'inherit' ? null : this.draft.teacherCodes === 'true' } }
			: kind === 'transfer'
				? { email: this.draft.email, locale: this.draft.locale, retainOutgoingStaff: this.draft.retainOutgoingStaff }
				: (kind === 'resend' || kind === 'revoke') && this.targetTransfer
					? { id: this.targetTransfer.id, revision: this.targetTransfer.revision, action: kind }
					: kind === 'case'
						? { subject: this.draft.subject, description: this.draft.description }
						: kind === 'reply' && this.targetCase
							? { id: this.targetCase.id, revision: this.targetCase.revision, text: this.draft.text }
							: this.targetGrant ? { id: this.targetGrant.id, revision: this.targetGrant.revision, decision: kind === 'approve-access' ? 'approve' : 'revoke' } : undefined;
		if (!input)
			return;
		const fingerprint = JSON.stringify([kind, input]);
		if (this.intent.fingerprint !== fingerprint)
			this.intent = { fingerprint, requestId: this.service.id() };
		const body = { ...input, requestId: this.intent.requestId };
		const schoolId = this.membership?.schoolId ?? authSession.schoolId;
		this.busy = true;
		this.error = '';
		try {
			const result = await this.service.save(this.membership, async (client) => {
					// Discriminated form branches preserve each generated contract at the command boundary.
					if (kind === 'preferences' || kind === 'notifications')
						return client.updateSchoolPreferences(body as components['schemas']['UpdateSchoolPreferencesRequest']);
					if (kind === 'transfer')
						return client.startOwnershipTransfer(body as components['schemas']['StartOwnershipTransferRequest']);
					if (kind === 'resend' || kind === 'revoke')
						return client.actOwnershipTransfer(body as components['schemas']['ActOwnershipTransferRequest']);
					if (kind === 'case')
						return client.createSchoolSupportCase(body as components['schemas']['CreateSchoolSupportCaseRequest']);
					if (kind === 'reply')
						return client.replySchoolSupportCase(body as components['schemas']['ReplySchoolSupportCaseRequest']);
					return client.decideSchoolSupportGrant(body as components['schemas']['DecideSchoolSupportGrantRequest']);
				});
			if (result !== null && schoolId === (this.membership?.schoolId ?? authSession.schoolId)) {
				this.editing = '';
				this.refresh();
			}
		}
		finally {
			this.busy = false;
		}
	};
}
