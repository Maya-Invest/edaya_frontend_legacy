import type { components } from '$lib/api/schema';
import type { StaffSchoolMembership } from '$lib/auth/types';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { createSchoolAdministration, SchoolView } from './application/service';
import { staffMembershipsFromProfiles } from '$lib/auth/school-membership';
import { resolvePageLoad } from '$lib/queries/page-status';
import { SvelteURL } from 'svelte/reactivity';

type Preferences = components['schemas']['SchoolPreferencesResponse'];
export const channels = ['email', 'whatsapp', 'push'] as const;
type Choice = NonNullable<Preferences['preferences']['notifications']>;
type Transfer = components['schemas']['ListOwnershipTransfersResponse']['items'][number];
type Case = components['schemas']['SchoolSupportCasesResponse']['items'][number];
type Grant = components['schemas']['SchoolSupportGrantsResponse']['items'][number];
export interface AdministrationRoute {
	url: () => URL;
	school: () => string | null | undefined;
	navigate: (href: string) => void;
}

export class SchoolAdministrationState {
	private disposed = false;
	private generation = 0;

	dispose() {
		this.disposed = true;
		this.generation++;
		this.preferences = undefined;
		this.cases = [];
		this.grants = [];
		this.memberships = [];
		this.transfers = [];
		this.membership = undefined;
	}

	constructor(private readonly service: ReturnType<typeof createSchoolAdministration>, private readonly route: AdministrationRoute, readonly view: SchoolView) { }
	preferences = $state<Preferences>();
  channels = $state<Choice>({ enabled: [], preferred: null });
  toggleChannel(channel: Choice['enabled'][number], enabled: boolean) {
    if (channel === 'sms' || !this.preferences?.effective.allowedChannels.includes(channel))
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
	get offset() { return Math.max(0, Number(this.route.url().searchParams.get('offset')) || 0); }
	get detail() { return this.cases.find(row => row.id === this.route.url().searchParams.get('case')); }
	query = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
		waitForShell: this.view !== 'support',
		empty: () => ({}),
		hasItems: () => true,
		load: async (signal) => {
			if (this.disposed)
				return {};
			const current = ++this.generation;
			const school = this.route.school();
			this.isOwner = false;
			this.preferences = undefined;
			this.transfers = [];
			this.cases = [];
			this.grants = [];
			this.error = '';
			this.editing = '';
			let membership: StaffSchoolMembership | undefined;
			if (this.view === 'support') {
				const profiles = await this.service.profiles();
				signal.throwIfAborted();
				if (current !== this.generation || school !== this.route.school())
					return {};
				this.memberships = staffMembershipsFromProfiles(profiles.profiles);
				membership = this.memberships.find(row => row.schoolId === url.searchParams.get('schoolId')) ?? this.memberships[0];
				this.membership = membership;
				if (!membership)
					return {};
			}
			const schoolId = membership?.schoolId ?? school;
			if (!schoolId)
				throw new Error('No school selected');
			const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
			const result = await this.service.load(membership, this.view, offset, signal, schoolId);
			signal.throwIfAborted();
			if (current !== this.generation || school !== this.route.school())
				return {};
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
		const url = new SvelteURL(this.route.url());
		for (const [key, value] of Object.entries(changes)) {
			if (value === undefined)
				url.searchParams.delete(key);
			else
				url.searchParams.set(key, value);
		}
		this.route.navigate(url.pathname + url.search);
	}

	refresh = () => this.navigate({ refresh: this.service.id() });
	private permits(action: typeof this.editing) {
		if (action === 'transfer' || action === 'resend' || action === 'revoke')
			return this.view === 'ownership' && this.isOwner && this.active;
		if (action === 'preferences' || action === 'notifications')
			return this.view === 'preferences' && this.preferences && (action === 'preferences' || this.isOwner);
		return this.view === 'support' && this.membership && action !== '';
	}

	edit(action: typeof this.editing, target?: Transfer | Case | Grant) {
		if (!this.permits(action))
			return;
		this.error = '';
		this.intent = { fingerprint: '', requestId: '' };
		this.editing = action;
    const saved = this.preferences?.preferences.notifications;
    this.channels = saved ? { enabled: saved.enabled.filter(channel => channel !== 'sms'), preferred: saved.preferred === 'sms' ? null : saved.preferred } : { enabled: [...channels], preferred: null };
		this.targetTransfer = target && 'delivery' in target ? target : undefined;
		this.targetCase = target && 'replies' in target ? target : undefined;
		this.targetGrant = target && 'operatorId' in target ? target : undefined;
		this.draft = { email: '', locale: 'fr', retainOutgoingStaff: false, automaticInvitations: this.preferences?.preferences.automaticInvitations == null ? 'inherit' : String(this.preferences.preferences.automaticInvitations), teacherCodes: this.preferences?.preferences.teacherCodes == null ? 'inherit' : String(this.preferences.preferences.teacherCodes), subject: '', description: '', text: '' };
	}

	close = () => {
		if (!this.busy)
			this.editing = '';
	};

	private notificationChoice(preferences: Preferences): Choice {
		// The API locks unavailable channels at their stored value. Inherited membership includes all channels.
		if (!preferences.effective.allowedChannels.includes('sms') && (preferences.preferences.notifications?.enabled.includes('sms') ?? true))
			return { ...this.channels, enabled: [...this.channels.enabled, 'sms'] };
		return this.channels;
	}

	save = async () => {
		if (this.disposed || this.busy || !this.permits(this.editing))
			return;
		const kind = this.editing;
		const input = kind === 'notifications' && this.preferences && this.isOwner
      ? { revision: this.preferences.revision, preferences: { ...this.preferences.preferences, notifications: this.notificationChoice(this.preferences) } }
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
		const schoolId = this.membership?.schoolId ?? this.route.school();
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
			if (!this.disposed && result !== null && schoolId === (this.membership?.schoolId ?? this.route.school())) {
				this.editing = '';
				this.refresh();
			}
		}
		finally {
			this.busy = false;
		}
	};
}
