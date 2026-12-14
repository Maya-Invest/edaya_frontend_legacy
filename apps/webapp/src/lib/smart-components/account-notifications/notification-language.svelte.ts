import type { NotificationLanguagePort } from '$lib/application/notification-language';
import type { AuthFailure, NotificationLanguage } from '@edaya/web-auth';

/**
 * Account-wide notification language, stored in Identity. It applies in every school and role;
 * `null` follows each sending school's default. Works without a selected school.
 */
export class NotificationLanguageState {
	constructor(private readonly ports: NotificationLanguagePort) {}

	saved = $state<NotificationLanguage>(null);
	draft = $state<NotificationLanguage>(null);
	loaded = $state(false);
	busy = $state(false);
	needsAuthentication = $state(false);
	error = $state('');
	private generation = 0;
	private disposed = false;

	get dirty() {
		return this.loaded && this.draft !== this.saved;
	}

	dispose() {
		this.generation++;
		this.disposed = true;
	}

	private isCurrent(generation: number, accountId: string | null) {
		return !this.disposed && generation === this.generation && accountId === this.ports.session.authUserId;
	}

	private failure(error: AuthFailure, fallback: string) {
		if (error.code === 'reauthentication_required' || error.status === 401)
			this.needsAuthentication = true;
		else
			this.error = error.message || fallback;
	}

	async load(fallbackError = ''): Promise<boolean> {
		if (this.disposed)
			return false;
		const generation = ++this.generation;
		const accountId = this.ports.session.authUserId;
		this.error = '';
		this.needsAuthentication = false;
		const { data, error } = await this.ports.account.notificationLanguage();
		if (!this.isCurrent(generation, accountId))
			return false;
		if (error || !data) {
			this.failure(error ?? { message: fallbackError }, fallbackError);
			return false;
		}
		this.saved = data.locale;
		this.draft = data.locale;
		this.loaded = true;
		return true;
	}

	async save(fallbackError = ''): Promise<boolean> {
		if (this.busy || !this.dirty || this.disposed)
			return false;
		const generation = ++this.generation;
		const accountId = this.ports.session.authUserId;
		const locale = this.draft;
		this.busy = true;
		this.error = '';
		try {
			const { data, error } = await this.ports.account.selectNotificationLanguage(locale);
			if (!this.isCurrent(generation, accountId))
				return false;
			if (error || !data) {
				this.failure(error ?? { message: fallbackError }, fallbackError);
				return false;
			}
			this.saved = data.locale;
			this.draft = data.locale;
			return true;
		}
		finally {
			this.busy = false;
		}
	}
}
