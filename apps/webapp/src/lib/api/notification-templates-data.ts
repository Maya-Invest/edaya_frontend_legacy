import type { components } from '$lib/api/schema';
import type { SchoolQuery } from '$lib/application/school-operations';

/** School notification settings: language, per-event channel switches and phone policy. EDaya owns the wording. */
export type SchoolNotificationSettings = components['schemas']['SchoolNotificationSettings'];
export type NotificationAvailability = components['schemas']['NotificationAvailability'];
export type SchoolNotificationConfiguration = components['schemas']['SchoolNotificationConfiguration'];
type UpdatedSettings = components['schemas']['SchoolNotificationTemplates'];

export async function fetchSchoolNotificationConfiguration(read: SchoolQuery<'getSchoolNotificationConfiguration'>): Promise<SchoolNotificationConfiguration> {
	return read({});
}

/** The update command returns the stored record; keep only the settings fields the page reads. */
export function settingsFromUpdate(result: UpdatedSettings, previous: SchoolNotificationSettings): SchoolNotificationSettings {
	const { createdAt: _createdAt, ...settings } = result as UpdatedSettings & { createdAt?: unknown };
	return { ...previous, ...settings, schoolId: previous.schoolId } as SchoolNotificationSettings;
}
