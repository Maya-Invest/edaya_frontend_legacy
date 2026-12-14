import type { ClassAttendanceMode } from '$lib/types/school';
import { academicContext } from '$lib/academic/context.svelte';
import { runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { authSession } from '$lib/auth/session.svelte';
import { toCanonicalCatalogText } from '$lib/i18n/catalog-label';
import { navigateToListAfterEntityDelete } from '$lib/navigation/navigate-after-delete';
import {
	cleanupClassGroupDependencies,
} from '$lib/school/delete-class-group-cleanup';

function schoolId(): string {
	const sid = authSession.schoolId;
	if (!sid) {
		throw new Error('Missing school session');
	}
	return sid;
}

export interface ClassGroupProfilePatch {
	name?: string;
	capacity?: number | null;
	attendanceMode?: ClassAttendanceMode;
	homeroomStaffId?: string | null;
}

export async function createClassGroupMutation(
	name: string,
	gradeLevelId: string,
	options?: {
		successMessage?: string;
		attendanceMode?: ClassAttendanceMode;
		homeroomStaffId?: string | null;
		capacity?: number | null;
	},
): Promise<boolean> {
	const client = getBrowserSchoolClient();
	const academicYearId = academicContext.resolveAcademicYearIdForApi();
	if (!academicYearId) {
		return false;
	}
	const id = crypto.randomUUID();
	const result = await runMutation(() => client.commands.createClassGroup({
		id,
		schoolId: schoolId(),
		academicYearId,
		gradeLevelId,
		name: toCanonicalCatalogText(name.trim()),
		capacity: options?.capacity ?? null,
		attendanceMode: options?.attendanceMode ?? 'session',
		homeroomStaffId: options?.homeroomStaffId ?? null,
	}), {
		successMessage: options?.successMessage,
		refresh: true,
	});
	return result !== null;
}

export async function updateClassGroupMutation(
	classGroupId: string,
	patch: ClassGroupProfilePatch,
	options?: { successMessage?: string },
): Promise<boolean> {
	const current = academicContext.classes.find(entry => entry.id === classGroupId);
	const client = getBrowserSchoolClient();
	const result = await runMutation(() => client.commands.updateClassGroupConfiguration({
		classGroupId,
		name: toCanonicalCatalogText(patch.name ?? current?.name ?? ''),
		capacity: patch.capacity !== undefined ? patch.capacity : (current?.capacity ?? null),
		attendanceMode: patch.attendanceMode ?? current?.attendanceMode ?? 'session',
		homeroomStaffId: patch.homeroomStaffId !== undefined
			? patch.homeroomStaffId
			: (current?.homeroomStaffId ?? null),
	}), {
		successMessage: options?.successMessage,
		refresh: true,
	});
	return result !== null;
}

export async function deleteClassGroupMutation(
	classGroupId: string,
	options?: { successMessage?: string; errorMessage?: string },
): Promise<boolean> {
	const client = getBrowserSchoolClient();
	const result = await runMutation(
		async () => {
			await cleanupClassGroupDependencies(client, classGroupId);
			await client.commands.removeClassGroup({ classGroupId });
		},
		{
			successMessage: options?.successMessage,
			errorMessage: options?.errorMessage,
			refresh: false,
			onSuccess: navigateToListAfterEntityDelete,
		},
	);

	return result !== null;
}
