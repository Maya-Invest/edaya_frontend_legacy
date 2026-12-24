import type { components } from '$lib/api/schema';
import { ApiError } from '$lib/api/http';

export interface QuickLoginPort {
	scope: () => number;
	hidden: () => boolean;
	now: () => number;
	schedule: (callback: () => void, delay: number) => () => void;
	id: () => string;
	options: (teacherId: string) => Promise<Options>;
	issue: (teacherId: string, input: { identifierId: string; expiry: Expiry; requestId: string }) => Promise<{ status: string }>;
	capabilities?: () => Promise<boolean>;
	reveal?: (teacherId: string) => Promise<{ code: string }>;
}

type Options = components['schemas']['TeacherQuickCodeOptions'];
type Expiry = components['schemas']['TeacherQuickCodeIssue']['expiry'];

export class TeacherQuickLoginState {
	options = $state<Options>();
	identifierId = $state('');
	expiry = $state<Expiry>('week');
	open = $state(false);
	busy = $state(false);
	hidden = $state(false);
	notice = $state('');
	canReveal = $state(false);
	code = $state('');
	private generation = 0;
	private disposed = false;
	private scope: number;
	private request: { id: string; selection: string } | undefined;
	private cancelExpiry?: () => void;
	constructor(private teacherId: string, private readonly port: QuickLoginPort) {
		this.scope = port.scope();
	}

	private get current() {
		return !this.disposed && this.scope === this.port.scope();
	}

	clear = () => {
		this.generation++;
		this.cancelExpiry?.();
		this.cancelExpiry = undefined;
		this.code = '';
	};

	show = () => {
		this.expiry = 'week';
		this.open = true;
		this.clear();
	};

	private load = async () => {
		const options = await this.port.options(this.teacherId);
		if (!this.current)
			return;
		const contacts = options.contacts.filter(contact => contact.channel !== 'sms');
		this.options = { ...options, contacts };
		if (!contacts.some(i => i.id === this.identifierId))
			this.identifierId = contacts[0]?.id ?? '';
	};

	start = () => {
		void this.load().catch((error) => {
			if (!this.current)
				return;
			if (error instanceof ApiError && error.status === 404)
				this.hidden = true;
			else this.notice = 'quick.unavailable';
		});
		if (this.port.capabilities) {
			void this.port.capabilities()
				.then((canReveal) => {
					if (this.current) {
						this.canReveal = canReveal;
					}
				})
				.catch(() => {});
		}
	};

	issue = async () => {
		if (this.busy || !this.current || !this.options?.contacts.some(contact => contact.id === this.identifierId))
			return;
		this.clear();
		this.busy = true;
		const selection = `${this.identifierId}/${this.expiry}`;
		if (this.request?.selection !== selection)
			this.request = { id: this.port.id(), selection };
		try {
			const result = await this.port.issue(this.teacherId, { identifierId: this.identifierId, expiry: this.expiry, requestId: this.request.id });
			if (!this.current)
				return;
			this.notice = result.status === 'active' ? 'quick.sent' : result.status === 'failed' ? 'quick.failed' : 'quick.unconfirmed';
			this.open = false;
			this.request = undefined;
			await this.load();
		}
		catch {
			if (this.current) {
				this.notice = 'quick.unavailable';
			}
		}
		finally { this.busy = false; }
	};

	reveal = async () => {
		if (!this.port.reveal || !this.canReveal || !this.current)
			return;
		this.clear();
		const generation = this.generation;
		try {
			const result = await this.port.reveal(this.teacherId);
			if (!this.current || generation !== this.generation || this.port.hidden())
				return;
			this.code = result.code;
			this.cancelExpiry = this.port.schedule(this.clear, Math.max(0, Math.min(60000, (this.options?.active?.expiry ?? Infinity) - this.port.now())));
		}
		catch {
			if (this.current && generation === this.generation) {
				this.notice = 'quick.refreshNeeded';
			}
		}
	};

	dispose = () => {
		this.disposed = true;
		this.clear();
	};
}
