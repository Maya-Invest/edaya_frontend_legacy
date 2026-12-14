import { academicContext } from '$lib/academic/context.svelte';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';

export const catalogNavigation = {
	schoolId: () => authSession.schoolId ?? academicContext.schools[0]?.id ?? '',
	navigate: (href: string) => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
};
