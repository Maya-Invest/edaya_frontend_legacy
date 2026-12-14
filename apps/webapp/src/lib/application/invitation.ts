import type { components } from '$lib/api/schema';

type Schema = components['schemas'];
type Review = Schema['InvitationClaimReview'];
type Result = Schema['InvitationClaimResult'];
type Acceptance = Schema['AuthTermsAcceptance'];

export interface InvitationClaimPort {
	verifyInvitationClaim: (input: Schema['VerifyInvitationClaim']) => Promise<Review>;
	completeInvitationClaim: (input: Schema['CompleteInvitationClaim']) => Promise<Result>;
}

export function creationToResume(result: Omit<Result, 'schoolId'> & { schoolId?: string | null }) {
	return result.kind === 'school-creation' && !result.schoolId ? result.creationInvitationId : undefined;
}

/** Keep the same idempotency key through enrollment and retries of this review. */
export function createClaimService(port: InvitationClaimPort, nextId: () => string) {
	return {
		async verify(token: string) {
			const review = await port.verifyInvitationClaim({ token });
			const requestId = nextId();
			return {
				review,
				complete(action: Review['action'], terms?: Pick<Acceptance, 'version' | 'locale'>, authenticatorCode?: string) {
					return port.completeInvitationClaim({
						claim: review.claim,
						requestId,
						...(action === 'register' && terms ? { termsAcceptance: { accepted: true, version: terms.version, locale: terms.locale } } : {}),
						...(authenticatorCode !== undefined ? { authenticatorCode } : {}),
					});
				},
			};
		},
	};
}

interface WorkspaceAdmission {
	prepare: (invitationId: string) => Promise<void>;
	resetOnboarding: () => void;
	resetSession: () => void;
	signIn: (schoolId?: string) => Promise<boolean>;
}

export async function openInvitationWorkspace(result: Result, admission: WorkspaceAdmission, current: () => boolean) {
	const creationId = creationToResume(result);
	if (creationId) {
		await admission.prepare(creationId);
		if (!current())
			return false;
		admission.resetOnboarding();
	}
	if (!current())
		return false;
	admission.resetSession();
	return admission.signIn(result.schoolId);
}
