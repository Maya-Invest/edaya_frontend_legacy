import type { PasswordlessPort } from '$lib/application/passwordless';
import type { AuthFailure, AuthOutcome, AuthTerms, OtpStart, PrimaryStatus } from '@edaya/web-auth';
import { contactError, detectIdentifier } from '$lib/auth/detect-identifier';
import { SvelteMap } from 'svelte/reactivity';

/** Only completed sessions are persisted. */
export class PasswordlessPanelState {
	constructor(private readonly ports: PasswordlessPort) {
		this.now = ports.now();
	}

	terms = $state<AuthTerms | null>(null);
	termsAccepted = $state(false);
	renewRegistrationConsent = $state(false);
	termsDialogOpen = $state(false);
	termsLoading = $state(false);
	termsLoadError = $state(false);
	private termsLocale: 'fr' | 'en' = 'fr';
	private termsRequest = 0;
	private identifier = '';

	get termsReady() {
		const loaded = !!this.terms && !this.termsLoading && !this.termsLoadError;
		return loaded && (!this.terms!.enforced || (!!this.terms!.document && this.termsAccepted));
	}

	setIdentity(value: string) {
		const identifier = value.trim().toLowerCase();
		if (identifier !== this.identifier) {
			if (this.registration || this.busy || this.retryRequest)
				this.reset();
			this.cooldownUntil = 0;
			this.identifier = identifier;
			this.termsAccepted = false;
		}
	}

	async loadTerms(locale: 'fr' | 'en') {
		const request = ++this.termsRequest;
		const previous = this.terms?.document;
		if (this.termsLocale !== locale)
			this.termsAccepted = false;
		this.termsLocale = locale;
		this.termsLoading = true;
		this.termsLoadError = false;
		try {
			const { data, error } = await this.ports.account.terms(locale);
			if (request !== this.termsRequest)
				return;
			if (error || !data || typeof data.enforced !== 'boolean' || data.document === undefined || (data.enforced && !data.document) || (data.document && data.document.locale !== locale))
				throw new Error('terms_unavailable');
			if (previous?.version !== data.document?.version || previous?.documentHash !== data.document?.documentHash) {
				this.termsAccepted = false;
				this.termsDialogOpen = false;
			}
			this.terms = data;
		}
		catch {
			if (request === this.termsRequest) {
				this.terms = null;
				this.termsAccepted = false;
				this.termsLoadError = true;
			}
		}
		finally {
			if (request === this.termsRequest)
				this.termsLoading = false;
		}
	}

	async submit(input: { email: string; locale: 'fr' | 'en'; recoveryEligible: boolean; enroll: boolean; link: boolean; onComplete: () => Promise<unknown> }) {
		if (this.state === 'registration_required') {
			const offer = this.registration;
			if (!offer?.eligible || !this.termsReady)
				return;
			if (offer.expiresAt <= this.now + this.clockOffset) {
				this.expireRegistration();
				return;
			}
			const document = this.terms?.document;
			const termsAcceptance = this.terms?.enforced && document
				? { version: document.version, locale: document.locale, accepted: true as const }
				: undefined;
			await this.run(() => this.ports.account.completeRegistration({ challenge: offer.challenge, proof: offer.proof, termsAcceptance }), input.onComplete);
			return;
		}
		if (this.state === 'form' && !input.enroll) {
			const identifier = detectIdentifier(input.email);
			const error = contactError(identifier, this.phoneAvailable);
			if (error || !identifier) {
				this.error = this.ports.translate(error ?? 'auth.invalidContact');
				return;
			}
			const methods = this.eligiblePhoneMethods(identifier.value);
			if ((identifier.kind === 'email' && !this.emailAvailable) || (identifier.kind === 'phone' && this.phoneMethods.length && !methods.length)) {
				this.error = this.ports.translate('notificationTemplates.methodUnavailable');
				return;
			}
			const selected = methods.includes(this.phoneMethod) ? this.phoneMethod : methods[0];
			if (!input.link) {
				this.setIdentity(input.email);
				if (!this.termsReady) {
					this.error = this.ports.translate(this.termsLoadError ? 'auth.termsUnavailable' : 'auth.termsRequired');
					return;
				}
			}
			const document = this.terms?.document;
			const termsAcceptance = !input.link && this.terms?.enforced && document
				? { version: document.version, locale: document.locale, accepted: true as const }
				: undefined;
			await this.begin({ ...identifier, ...(identifier.kind === 'phone' && selected ? { channel: selected } : {}), locale: input.locale, recoveryEligible: input.recoveryEligible, ...(termsAcceptance ? { termsAcceptance } : {}) }, input.link, input.onComplete);
			return;
		}
		await this.run(() => {
			if (this.state === 'form')
				return this.ports.account.enroll();
			if (this.state === 'primary_required')
				return this.ports.account.verifyOtp(this.challenge, this.code);
			if (this.state === 'enrollment_required')
				return this.ports.account.confirmEnrollment(this.challenge, this.code);
			return this.recovery ? this.ports.account.recover(this.challenge, this.code) : this.ports.account.verifyTotp(this.challenge, this.code);
		}, input.onComplete);
	}

	registration = $state<Extract<AuthOutcome, { state: 'registration_required' }> | null>(null);
	cooldownUntil = $state(0);
	private generation = 0;

	expireRegistration() {
		this.reset();
		this.error = this.ports.translate('auth.registrationExpired');
	}

	state = $state<'registration_required' | 'form' | 'primary_required' | 'totp_required' | 'enrollment_required' | 'recovery_codes'>('form');
	challenge = $state('');
	code = $state('');
	secret = $state('');
	recovery = $state(false);
	recoveryCodes = $state<string[]>([]);
	busy = $state(false);
	error = $state('');
	reauthenticationRequired = $state(false);
	phoneAvailable = $state(false);
	emailAvailable = $state(true);
	private methodPrefixes = $state<Record<string, string[]>>({});
	eligiblePhoneMethods(value: string) {
		const normalized = value.trim().replace(/[ ().-]/g, '');
		return this.phoneMethods.filter(method => !this.methodPrefixes[method] || this.methodPrefixes[method]?.some(prefix => normalized.startsWith(prefix)));
	}

	phoneMethods = $state<('whatsapp' | 'sms')[]>([]);
	phoneMethod = $state<'whatsapp' | 'sms'>('whatsapp');
	primary = $state<PrimaryStatus | null>(null);
	now = $state(0);
	clockOffset = $state(0);
	retryRequest = $state<(() => ReturnType<PasswordlessPort['account']['startOtp']>) | null>(null);
	private polling = false;
	private pendingRequests = new SvelteMap<string, string>();
	private complete: (() => Promise<unknown>) | undefined;
	get secondsRemaining() {
		return Math.max(0, Math.ceil(((this.primary?.nextResendAt ?? this.cooldownUntil) - this.now - this.clockOffset) / 1000));
	}

	get canResend() {
		return this.primary?.actions.resend === true && this.secondsRemaining === 0 && !this.busy;
	}

	get canSms() {
		return this.canSwitch('sms');
	}

	canSwitch(method: 'sms' | 'whatsapp') {
		return !this.busy && this.secondsRemaining === 0 && (this.primary?.alternatives?.includes(method) ?? (method === 'sms' && !!this.primary?.actions.sms));
	}

	async loadMethods(discover = this.ports.account.methods) {
		try {
			const { data } = await discover();
			const phone = data?.methods.find(method => method.kind === 'phone' && method.available === true);
			this.emailAvailable = data?.methods.find(method => method.kind === 'email')?.available !== false;
			this.methodPrefixes = phone?.methodPrefixes ?? {};
			this.phoneAvailable = !!phone;
			this.phoneMethods = (phone?.channels ?? []).filter(method => method === 'sms' || method === 'whatsapp');
			const preferred = phone?.defaultChannel;
			this.phoneMethod = this.phoneMethods.find(method => method === preferred) ?? this.phoneMethods[0] ?? 'whatsapp';
		}
		catch {
			this.phoneAvailable = false;
		}
	}

	private updatePrimary(data: PrimaryStatus) {
		this.primary = data;
		this.clockOffset = data.serverNow - this.ports.now();
		this.now = this.ports.now();
	}

	async poll() {
		if (this.polling || this.busy || this.state !== 'primary_required' || !this.challenge)
			return;
		const challenge = this.challenge;
		this.polling = true;
		try {
			const { data } = await this.ports.account.statusOtp(challenge);
			if (data && this.challenge === challenge && this.state === 'primary_required' && !this.busy)
				this.updatePrimary(data);
		}
		finally {
			this.polling = false;
		}
	}

	private async sendRequest(key: string, action: (requestId: string) => ReturnType<PasswordlessPort['account']['startOtp']>) {
		const requestId = this.pendingRequests.get(key) ?? this.ports.newId();
		this.pendingRequests.set(key, requestId);
		const generation = this.generation;
		const response = await action(requestId);
		if (generation !== this.generation)
			return response;
		if (response.error && response.error.code !== 'delivery_unavailable' && (response.error.code === 'network_error' || (response.error.status ?? 0) >= 500)) {
			this.retryRequest = () => this.sendRequest(key, action);
		}
		else {
			this.retryRequest = null;
			this.pendingRequests.delete(key);
		}
		return response;
	}

	async retry(onComplete: () => Promise<unknown>) {
		if (this.retryRequest)
			await this.run(this.retryRequest, onComplete);
	}

	async begin(input: OtpStart & { recoveryEligible: boolean }, link: boolean, onComplete: () => Promise<unknown>) {
		await this.run(() => this.sendRequest(JSON.stringify([link, input]), requestId => link ? this.ports.account.linkIdentifier({ ...input, requestId }) : this.ports.account.startOtp({ ...input, requestId })), onComplete);
	}

	async resend(action: 'resend' | 'sms' | 'whatsapp', onComplete: () => Promise<unknown>) {
		if (action === 'resend' ? !this.canResend : !this.canSwitch(action))
			return;
		const challenge = this.challenge;
		await this.run(() => this.sendRequest(`${challenge}:${action}`, requestId => this.ports.account.resendOtp(challenge, action, requestId)), onComplete);
	}

	async run(action: () => Promise<{ data: AuthOutcome | null; error: AuthFailure | null }>, onComplete: () => Promise<unknown>) {
		if (this.busy)
			return;
		const generation = this.generation;
		this.busy = true;
		this.error = '';
		try {
			const { data, error } = await action();
			if (generation !== this.generation)
				return;
			if (error || !data) {
				if (error?.code === 'delivery_unavailable') {
					this.reset();
					this.cooldownUntil = error.nextResendAt ?? 0;
					this.clockOffset = (error.serverNow ?? this.ports.now()) - this.ports.now();
					this.now = this.ports.now();
					this.error = this.ports.translate('auth.emailSendFailed');
					return;
				}
				if (this.registration) {
					if (error?.code === 'registration_expired') {
						this.expireRegistration();
						return;
					}
					if (error?.code === 'registration_unavailable') {
						this.registration.eligible = false;
						return;
					}
					if (error?.code === 'network_error' || (error?.status ?? 0) >= 500) {
						const { data: session } = await this.ports.account.getSession();
						if (generation !== this.generation)
							return;
						const verifiedEmail = this.identifier;
						this.reset();
						if (session?.account.identifiers.some(id => id.kind === 'email' && id.value === verifiedEmail))
							await onComplete();
						else
							this.error = this.ports.translate('auth.restartVerification');
						return;
					}
				}
				if (this.retryRequest) {
					this.error = this.ports.translate('auth.sendUnconfirmed');
					return;
				}
				this.reauthenticationRequired = error?.code === 'reauthentication_required';
				this.error = this.formatAuthError(error);
				if (error?.code === 'terms_version_changed' || error?.code === 'terms_acceptance_required') {
					this.renewRegistrationConsent = !!this.registration;
					this.termsAccepted = false;
					await this.loadTerms(this.termsLocale);
				}
				if (error?.nextResendAt && this.primary)
					this.updatePrimary({ ...this.primary, nextResendAt: error.nextResendAt, serverNow: error.serverNow ?? this.ports.now() });
				return;
			}
			await this.apply(data, onComplete);
		}
		finally {
			this.busy = false;
		}
	}

	private formatAuthError(error: AuthFailure | null): string {
		const translate = this.ports.translate;
		const code = error?.code;
		if (code === 'terms_version_changed')
			return translate('auth.termsChanged');
		if (code === 'terms_acceptance_required')
			return translate('auth.termsRequired');
		if (code?.startsWith('terms_'))
			return translate('auth.termsUnavailable');
		if (code === 'invalid_code')
			return translate('auth.error.invalidCode');
		if (code === 'challenge_expired' || code === 'invalid_challenge')
			return translate('auth.error.challengeExpired');
		if (code === 'invalid_identifier' || code === 'invalid_channel')
			return translate('auth.error.invalidIdentifier');
		if (code === 'phone_country_unsupported')
			return translate('auth.error.phoneCountryUnsupported');
		if (code === 'rate_limited')
			return translate('auth.error.rateLimited');
		if (code === 'attempts_exhausted')
			return translate('auth.error.attemptsExhausted');
		if (code === 'phone_auth_unavailable')
			return translate('auth.error.phoneServiceUnavailable');
		if (code === 'method_unavailable' || code === 'unsupported_channel')
			return translate('auth.error.methodUnavailable');
		if (code === 'network_error' || (error?.status ?? 0) >= 500)
			return translate('auth.error.systemUnavailable');
		return error?.message ?? translate('auth.error.systemUnavailable');
	}

	private async apply(data: AuthOutcome, onComplete: () => Promise<unknown>) {
		this.code = '';
		this.registration = data.state === 'registration_required' ? data : null;
		if (data.state === 'linked') {
			this.reset();
			await onComplete();
			return;
		}
		if (data.state === 'complete') {
			this.challenge = '';
			this.secret = '';
			this.primary = null;
			if (data.recoveryCodes) {
				this.recoveryCodes = data.recoveryCodes;
				this.state = 'recovery_codes';
				this.complete = onComplete;
			}
			else {
				await onComplete();
			}
			return;
		}
		this.state = data.state;
		this.challenge = data.challenge;
		if (data.state === 'primary_required') {
			this.updatePrimary(data);
			return;
		}
		this.primary = null;
		if (data.state === 'enrollment_required') {
			if (data.secret) {
				this.secret = data.secret;
			}
			else {
				const enrollment = await this.ports.account.enroll(data.challenge);
				if (enrollment.error)
					this.error = enrollment.error.message;
				else if (enrollment.data?.state === 'enrollment_required')
					this.secret = enrollment.data.secret ?? '';
			}
		}
	}

	async finish() {
		this.recoveryCodes = [];
		await this.complete?.();
	}

	reset() {
		this.generation++;
		this.registration = null;
		this.renewRegistrationConsent = false;
		this.cooldownUntil = 0;
		this.termsAccepted = false;
		this.termsDialogOpen = false;
		this.state = 'form';
		this.challenge = '';
		this.code = '';
		this.secret = '';
		this.primary = null;
		this.recovery = false;
		this.recoveryCodes = [];
		this.complete = undefined;
		this.error = '';
		this.reauthenticationRequired = false;
		this.pendingRequests.clear();
		this.retryRequest = null;
	}
}
