import type { createAccountClient } from '@edaya/web-auth';

export interface PasswordlessPort {
	account: Pick<ReturnType<typeof createAccountClient>['authClient'], 'completeRegistration' | 'confirmEnrollment' | 'enroll' | 'getSession' | 'linkIdentifier' | 'methods' | 'recover' | 'resendOtp' | 'startOtp' | 'statusOtp' | 'terms' | 'verifyOtp' | 'verifyTotp'>;
	translate: (key: string) => string;
	now: () => number;
	newId: () => string;
}
