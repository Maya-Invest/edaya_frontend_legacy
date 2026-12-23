import type { Administration } from '$lib/composition/context';
import type { AuthOutcome, AuthTerms, PrimaryStatus } from '@edaya/web-auth';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { safeReturnPath } from '$lib/auth/platform-session';
import { ui } from '$lib/ui.svelte';
import { onMount } from 'svelte';
import { fromStore } from 'svelte/store';

export function createLoginState(dependencies: Pick<Administration, 'navigation' | 'adminSession' | 'authClient' | 'now' | 'every' | 'id'>) {
	const { adminSession, authClient } = dependencies;
	const admission = fromStore(adminSession);
	let value = $state('');
	let kind = $state<'email' | 'phone'>('email');
	let code = $state('');
	let outcome = $state<AuthOutcome | null>(null);
	let methods = $state<components['schemas']['AuthMethods'] | null>(null);
	let terms = $state<AuthTerms | null>(null);
	let accepted = $state(false);
	let busy = $state(false);
	let error = $state('');
	let recovery = $state(false);
	let recoveryCodes = $state<string[]>([]);
	let loaded = $state(false);
	let revision = $state(0);
	let alive = true;
	let generation = 0;
	let now = $state(dependencies.now());
	let receivedAt = $state(dependencies.now());
	const primary = $derived(outcome?.state === 'primary_required' ? outcome : null);
	const resendAllowed = $derived.by(() => {
		if (!primary || primary.lifecycle !== 'pending') {
			return false;
		}
		if (primary.delivery === 'pending' || primary.delivery === 'uncertain') {
			return false;
		}
		return now - receivedAt >= primary.nextResendAt - primary.serverNow;
	});
	onMount(() => {
		const cancel = dependencies.every(() => (now = dependencies.now()), 1000);
		return () => {
			alive = false;
			generation++;
			cancel();
		};
	});
	$effect(() => {
		void revision;
		error = '';
		const locale = ui.locale;
		const current = ++generation;
		loaded = false;
		accepted = false;
		void Promise.all([authClient.methods(), authClient.terms(locale)]).then(([m, policy]) => {
			if (!alive || current !== generation) {
				return;
			}
			if (m.error || policy.error) {
				error = m.error?.message ?? policy.error?.message ?? '';
				return;
			}
			methods = m.data && {
				...m.data,
				methods: m.data.methods.filter(method => method.kind !== 'phone' || !method.channels || method.channels.includes('whatsapp')),
			};
			terms = policy.data;
			loaded = true;
			if (!methods?.methods.some(m => m.kind === kind && m.available !== false)) {
				kind
					= methods?.methods.find(m => m.available !== false)?.kind
						?? 'email';
			}
		});
	});
	async function complete() {
		await adminSession.restore();
		if (alive) {
			await dependencies.navigation.go(safeReturnPath(dependencies.navigation.url.searchParams.get('returnTo')), { replaceState: true });
		}
	}
	async function apply(next: AuthOutcome) {
		outcome = next;
		code = '';
		receivedAt = dependencies.now();
		recovery = false;
		if (next.state === 'complete') {
			recoveryCodes = next.recoveryCodes ?? [];
			if (!recoveryCodes.length) {
				await complete();
			}
		}
		if (next.state === 'enrollment_required' && !next.secret) {
			const enrolled = await authClient.enroll(next.challenge);
			if (!alive) {
				return;
			}
			if (enrolled.error) {
				error = enrolled.error.message;
			}
			else {
				outcome = enrolled.data;
			}
		}
	}
	async function run(task: () => Promise<{
		data: AuthOutcome | null;
		error: {
			message: string;
		} | null;
	}>) {
		if (busy) {
			return;
		}
		busy = true;
		error = '';
		try {
			const result = await task();
			if (!alive) {
				return;
			}
			if (result.error) {
				error = result.error.message;
			}
			else if (result.data) {
				await apply(result.data);
			}
		}
		finally {
			busy = false;
		}
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		await run(() => {
			if (!outcome) {
				return authClient.startOtp({
					kind,
					...(kind === 'phone' ? { channel: 'whatsapp' as const } : {}),
					value: value.trim(),
					locale: ui.locale,
					requestId: dependencies.id(),
					...(terms?.enforced && terms.document
						? {
							termsAcceptance: {
								version: terms.document.version,
								locale: terms.document.locale,
								accepted: true,
							},
						}
						: {}),
				});
			}
			if (outcome.state === 'primary_required') {
				return authClient.verifyOtp(outcome.challenge, code);
			}
			if (outcome.state === 'registration_required') {
				if (!outcome.eligible) {
					return Promise.resolve({
						data: null,
						error: {
							message: 'Account creation is unavailable / Création de compte indisponible',
						},
					});
				}
				return authClient.completeRegistration({
					challenge: outcome.challenge,
					proof: outcome.proof,
					...(terms?.enforced && terms.document
						? {
							termsAcceptance: {
								version: terms.document.version,
								locale: terms.document.locale,
								accepted: true as const,
							},
						}
						: {}),
				});
			}
			if (outcome.state === 'enrollment_required') {
				return authClient.confirmEnrollment(outcome.challenge, code);
			}
			if (outcome.state === 'totp_required') {
				return recovery
					? authClient.recover(outcome.challenge, code)
					: authClient.verifyTotp(outcome.challenge, code);
			}
			return Promise.resolve({
				data: null,
				error: {
					message: 'Authentication unavailable / Authentification indisponible',
				},
			});
		});
	}
	async function updateStatus() {
		if (!primary || busy) {
			return;
		}
		const challenge = primary.challenge;
		busy = true;
		try {
			const result = await authClient.statusOtp(challenge);
			if (!alive || primary?.challenge !== challenge) {
				return;
			}
			if (result.error) {
				error = result.error.message;
			}
			else {
				outcome = result.data as PrimaryStatus;
				receivedAt = dependencies.now();
			}
		}
		finally {
			busy = false;
		}
	}
	function finishRecovery() {
		recoveryCodes = [];
		void complete();
	}
	function toggleRecovery() {
		recovery = !recovery;
		code = '';
	}
	function restart() {
		outcome = null;
		code = '';
		error = '';
	}
	return {
		retry: () => revision++,
		resend: () => primary
			? run(() => authClient.resendOtp(primary!.challenge, 'resend', dependencies.id()))
			: Promise.resolve(),
		get admission() {
			return admission.current;
		},
		get value() {
			return value;
		},
		set value(next: typeof value) {
			value = next;
		},
		get kind() {
			return kind;
		},
		set kind(next: typeof kind) {
			kind = next;
		},
		get code() {
			return code;
		},
		set code(next: typeof code) {
			code = next;
		},
		get outcome() {
			return outcome;
		},
		set outcome(next: typeof outcome) {
			outcome = next;
		},
		get methods() {
			return methods;
		},
		get terms() {
			return terms;
		},
		get accepted() {
			return accepted;
		},
		set accepted(next: typeof accepted) {
			accepted = next;
		},
		get busy() {
			return busy;
		},
		get error() {
			return error;
		},
		get recovery() {
			return recovery;
		},
		get recoveryCodes() {
			return recoveryCodes;
		},
		get loaded() {
			return loaded;
		},
		get now() {
			return now;
		},
		get primary() {
			return primary;
		},
		get resendAllowed() {
			return resendAllowed;
		},
		submit,
		run,
		updateStatus,
		complete,
		finishRecovery,
		toggleRecovery,
		restart,
	};
}
