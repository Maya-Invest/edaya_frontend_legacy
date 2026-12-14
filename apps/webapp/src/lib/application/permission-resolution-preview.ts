import type { SchoolAuthorization } from '$lib/application/school-operations';

export interface PermissionResolutionPreviewPort {
	scopeRender: SchoolAuthorization<'scopeRender'>;
}
