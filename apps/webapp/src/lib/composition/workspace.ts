import type { InvitationClaimPort } from '../application/invitation';
import { createInvitationAdapter } from '@edaya/web-api';
import { createContext, onDestroy } from 'svelte';
import { academicContext } from '../academic/context.svelte';
import { createClaimService } from '../application/invitation';
import { entityVersions } from '../entity-versions.svelte';
import { clearPendingPreferences } from '../preferences/storage';
import { invalidatePageQueryCache } from '../queries/page-query-cache';
import { shellContext } from '../shell/context.svelte';
import { toast } from '../toast.svelte';
import { identity } from './identity';
import { authSession } from './session';
import { resetAppShellBootstrap } from './shell-bootstrap';

export function createWorkspace(claims: InvitationClaimPort, nextId: () => string) {
	return { invitations: createClaimService(claims, nextId) };
}

export const [workspace, provideWorkspace] = createContext<ReturnType<typeof createWorkspace>>();
export function installWorkspace() {
	academicContext.connect();
	shellContext.restore();
	onDestroy(() => {
		resetAppShellBootstrap();
		authSession.dispose();
		academicContext.dispose();
		toast.dispose();
		invalidatePageQueryCache();
		entityVersions.reset();
		clearPendingPreferences();
	});
	return provideWorkspace(createWorkspace(createInvitationAdapter(identity.transport), () => crypto.randomUUID()));
}
