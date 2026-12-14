import type { PermissionResolutionPreviewPort } from '$lib/application/permission-resolution-preview';
import { getBrowserSchoolClient } from '$lib/api/school-client';

export function composePermissionResolutionPreview(): PermissionResolutionPreviewPort {
	return {
		scopeRender: (...args) => getBrowserSchoolClient().authorization.scopeRender(...args),
	};
}
