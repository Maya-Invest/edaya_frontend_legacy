import type { components } from '$lib/api/schema';
import type { ProvisionAttemptIdentity } from '$lib/onboarding/provision-attempt';

type Request = components['schemas']['OnboardingProvisionRequest'];
type Response = components['schemas']['OnboardingProvisionResponse'];

export interface ProvisionPort {
	provision: (request: Request) => Promise<Response>;
	submitted: (account: string, attempt: ProvisionAttemptIdentity) => void;
	committed: (account: string, schoolId: string) => void;
}

export function createProvisionService(port: ProvisionPort) {
	const pending = new Map<string, Promise<Response>>();
	return function provision(account: string, attempt: ProvisionAttemptIdentity, payload: Omit<Request, 'schoolId' | 'requestId'>) {
		const key = JSON.stringify([account, attempt.schoolId, attempt.requestId]);
		const current = pending.get(key);
		if (current)
			return current;
		const send = async () => {
			port.submitted(account, { ...attempt, submitted: true });
			const result = await port.provision({ ...payload, schoolId: attempt.schoolId, requestId: attempt.requestId });
			port.committed(account, result.schoolId);
			return result;
		};
		const result = send().finally(() => pending.delete(key));
		pending.set(key, result);
		return result;
	};
}
