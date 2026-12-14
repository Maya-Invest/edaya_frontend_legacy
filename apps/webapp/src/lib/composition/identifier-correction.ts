import type { IdentifierCorrectionPort } from '$lib/application/identifier-correction';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { t } from '$lib/i18n';
import { get } from 'svelte/store';

export function composeIdentifierCorrection(): IdentifierCorrectionPort {
	return {
		correctHumanIdentifier: (...args) => getBrowserSchoolClient().commands.correctHumanIdentifier(...args),
		newId: () => crypto.randomUUID(),
		translate: (key, vars) => get(t)(key, vars),
		caller: () => `${authSession.authUserId}:${authSession.userId}`,
		runMutation,
		authSession,
	};
}
