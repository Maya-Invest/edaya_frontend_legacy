import type { AdministrationNavigation } from '../application/navigation';
import { beforeNavigate, goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';

export const navigation: AdministrationNavigation = {
	get url() { return page.url; },
	go: (href, options) => goto(resolve(href as '/'), options),
	before: guard => beforeNavigate(guard),
};
