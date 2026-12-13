import { apiBaseUrl } from '$lib/env/api-target';
import { resolveApiUrl } from './http';
import { exportProfilePhotoJpeg, ProfilePhotoTooLargeError, PROFILE_PHOTO_FILE_NAME, PROFILE_PHOTO_JPEG_MIME } from './profile-photo-normalize';
import {
	persistStoredId,
	profilePhotoAttachmentStorageKey,
	readStoredId,
} from './profile-photo-request';
import { getBrowserSchoolClient } from './school-client';

export type ProfilePhotoOwnerKind = 'staff' | 'student' | 'guardian' | 'teacher';

export function profilePhotoContentPath(attachmentId: string): string {
	return `/core/files/${attachmentId}/content`;
}

export function buildProfilePhotoContentUrl(attachmentId: string): string {
	return resolveApiUrl(apiBaseUrl, profilePhotoContentPath(attachmentId));
}

export function withPhotoCacheBust(photoUrl: string): string {
	const separator = photoUrl.includes('?') ? '&' : '?';
	return `${photoUrl}${separator}v=${Date.now()}`;
}

export function displayProfilePhotoUrl(attachmentId: string): string {
	return withPhotoCacheBust(buildProfilePhotoContentUrl(attachmentId));
}

export async function uploadProfilePhoto(input: {
	ownerKind: ProfilePhotoOwnerKind;
	ownerId: string;
	file: File;
	schoolId: string;
}): Promise<{ attachmentId: string; photoUrl: string }> {
	const client = getBrowserSchoolClient();
	const policy = await client.authorization.schoolCapabilities({});
	if (!policy.active || policy.schoolId !== input.schoolId)
		throw new Error('PROFILE_PHOTO_POLICY_UNAVAILABLE');
	const jpeg = input.file.type === PROFILE_PHOTO_JPEG_MIME && input.file.name === PROFILE_PHOTO_FILE_NAME
		? input.file
		: await exportProfilePhotoJpeg({ source: input.file, maxBytes: policy.profilePhotoMaxBytes });
	if (jpeg.size > policy.profilePhotoMaxBytes)
		throw new ProfilePhotoTooLargeError();
	const storageKey = profilePhotoAttachmentStorageKey(input.ownerKind, input.ownerId);
	const storedAttachmentId = readStoredId(storageKey);
	const intent = await client.commands.createProfilePhotoUpload({
		ownerKind: input.ownerKind,
		ownerId: input.ownerId,
		fileName: PROFILE_PHOTO_FILE_NAME,
		mimeType: PROFILE_PHOTO_JPEG_MIME,
		sizeBytes: jpeg.size,
		...(storedAttachmentId ? { attachmentId: storedAttachmentId } : {}),
	});

	persistStoredId(storageKey, intent.attachmentId);

	const uploadResponse = await fetch(intent.uploadUrl, {
		method: 'PUT',
		headers: intent.headers ?? { 'Content-Type': PROFILE_PHOTO_JPEG_MIME },
		body: jpeg,
	});
	if (!uploadResponse.ok) {
		throw new Error(`Profile photo upload failed (${uploadResponse.status})`);
	}

	await client.commands.completeProfilePhotoUpload({
		id: intent.attachmentId,
		schoolId: input.schoolId,
		ownerKind: input.ownerKind,
		ownerId: input.ownerId,
		fileName: PROFILE_PHOTO_FILE_NAME,
		storageKey: intent.storageKey,
		status: 'ready',
		mimeType: PROFILE_PHOTO_JPEG_MIME,
		sizeBytes: jpeg.size,
	});

	return {
		attachmentId: intent.attachmentId,
		photoUrl: profilePhotoContentPath(intent.attachmentId),
	};
}
