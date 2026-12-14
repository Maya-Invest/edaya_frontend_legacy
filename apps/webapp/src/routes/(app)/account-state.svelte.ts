import type { AccountPort } from '$lib/application/account';
import { getContext, setContext } from 'svelte';

const KEY = Symbol('account-state');

/** Shell-owned account actions shared by the mounted workspace. */
export class AccountState {
	constructor(private readonly ports: AccountPort) {}

	async logout() {
		this.ports.resetAppShellBootstrap();
		await this.ports.authSession.logout();
		await this.ports.appGoto(this.ports.appPath('/login'), { replaceState: true });
	}

	performUpdateStaffProfilePhoto = (...args: Parameters<AccountPort['updateStaffProfilePhotoMutation']>) => this.ports.updateStaffProfilePhotoMutation(...args);
}

export function setAccountState(state: AccountState) {
	setContext(KEY, state);
}
export function getAccountState(): AccountState {
	return getContext<AccountState>(KEY);
}
