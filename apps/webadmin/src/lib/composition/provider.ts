import { onDestroy } from 'svelte';
import { apiBaseUrl } from '../api/api-target';
import { disposeLocale } from '../ui.svelte';
import { createAdministration } from './administration';
import { provideAdministration } from './context';

export function installAdministration() {
	const app = createAdministration(apiBaseUrl);
	onDestroy(app.adminSession.dispose);
	onDestroy(disposeLocale);
	return provideAdministration(app);
}
