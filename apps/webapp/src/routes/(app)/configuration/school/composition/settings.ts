import { academicContext } from '$lib/academic/context.svelte';
import { documentCommand } from '$lib/adapters/documents-client';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { persistStoredId, readStoredId } from '$lib/api/profile-photo-request';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { mapSchoolFromApi } from '$lib/api/school-data';
import { fetchCurrentSchoolProfile } from '$lib/api/school-profile-data';
import { authSession } from '$lib/auth/session.svelte';
import { schoolScopeIdentity } from '$lib/composition/school-scope';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { schoolSettings } from '../application/settings';
import { runSchoolRouteMutation } from '../lib/school-route-mutation';

export function createSchoolSettings() {
	return {
		versions: new RouteVersionSnapshot(['school', 'documents']),
		...schoolSettings({
			identity: schoolScopeIdentity,
			schoolId: () => authSession.schoolId,
			read: () => fetchCurrentSchoolProfile(getBrowserSchoolClient()),
			periods: schoolId => listAllEntityPages(query => getBrowserSchoolClient().entities.periodDefinitions.list(query), { baseQuery: { schoolId } }),
			async save(schoolId, patch) {
				const raw = await getBrowserSchoolClient().commands.updateSchoolConfiguration({ schoolId, ...patch });
				return { school: mapSchoolFromApi(raw), raw };
			},
			publish: school => academicContext.updateSchool(school),
			stored: readStoredId,
			persist: persistStoredId,
			intent: input => documentCommand(getBrowserSchoolClient(), 'createSchoolIssuanceAssetUpload', 'create-school-issuance-asset-upload', input),
			async put(url, headers, file) {
				const response = await fetch(url, { method: 'PUT', headers, body: file });
				if (!response.ok)
					throw new Error(`Issuance asset upload failed (${response.status})`);
			},
			complete: input => documentCommand(getBrowserSchoolClient(), 'completeSchoolIssuanceAssetUpload', 'complete-school-issuance-asset-upload', input),
			remove: purpose => documentCommand(getBrowserSchoolClient(), 'clearSchoolIssuanceAsset', 'clear-school-issuance-asset', { purpose }),
			commit: runSchoolRouteMutation,
			asset: (request, current, successMessage) => runMutation(request, { current, successMessage, versionKeys: ['documents'], refresh: true }),
		}),
	};
}
