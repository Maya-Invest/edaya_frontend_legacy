import { restoreAccount } from '$lib/auth/client';
import { completeAuthSignIn } from '$lib/auth/complete-sign-in';
import { openAnonymousLogin } from '$lib/auth/login-discovery';
import { appGoto, appPath } from '$lib/navigation/app-navigation';

type AuthSnapshot = NonNullable<Awaited<ReturnType<typeof restoreAccount>>['data']>;

export const entry = {
	restore: restoreAccount,
	login: () => openAnonymousLogin(() => appGoto(appPath('/login'), { replaceState: true })),
	complete: (data: AuthSnapshot) => completeAuthSignIn(undefined, { replaceState: true }, undefined, data),
};
