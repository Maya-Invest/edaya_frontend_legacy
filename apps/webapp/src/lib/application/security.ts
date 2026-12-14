import type { AuthSnapshot, AuthFailure, createAccountClient } from '@edaya/web-auth';

export interface SecurityPort {
	account: Pick<ReturnType<typeof createAccountClient>['authClient'], 'security' | 'selectMessagingPrimary' | 'signOut' | 'unlinkIdentifier'> & {
		getSession: () => Promise<{ data: AuthSnapshot | null; error: AuthFailure | null }>;
	};
	session: { readonly authUserId: string | null };
	translate: (key: string) => string;
	navigate: (href: string) => void;
}
