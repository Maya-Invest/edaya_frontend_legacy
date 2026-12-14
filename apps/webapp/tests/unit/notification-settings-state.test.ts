import type { NotificationsPort } from '../../src/routes/(app)/configuration/notifications/application/notifications';
import { fakePort } from '@edaya/web-testing';
import { beforeEach, describe, expect, test } from 'bun:test';
import { createRecordingSchoolClient } from '$tests/support/recording-school-client';


const session = { schoolId: 'school' as string | null, userId: 'staff' };
let recording: ReturnType<typeof createRecordingSchoolClient>;
const { NotificationsPageState } = await import('../../src/routes/(app)/configuration/notifications/notifications-page.svelte');

const switches = { enable_email: true, enable_push: true, enable_sms: false };
const settings = { schoolId: 'school', defaultLocale: 'fr', invitationSmsEnabled: false, updatedAt: '2026-11-01T00:00:00.000Z', incidentRecorded: switches, accountInvitation: {} };

function loaded() {
	const state = new NotificationsPageState(fakePort<NotificationsPort>({
		authSession: session,
		hasAnyPermission: () => true,
		updateSchoolNotificationConfiguration: (...args) => recording.client.commands.updateSchoolNotificationConfiguration(...args),
		async runNotificationsRouteMutation(options) {
			options.apply?.();
			try {
				const result = await options.request();
				await options.onSuccess?.(result);
				return result;
			}
			catch {
				options.rollback?.();
				return null;
			}
		},
	}));
	state.applySlice({ schoolId: 'school', settings: structuredClone(settings) as never, availability: null });
	return state;
}

beforeEach(() => {
	session.schoolId = 'school';
});

describe('notification settings page state', () => {
	test('a save sends only settings, with the opening timestamp, and applies the result', async () => {
		recording = createRecordingSchoolClient([{ ...settings, incidentRecorded: { ...switches, enable_sms: true }, createdAt: 'x', updatedAt: '2026-11-02T00:00:00.000Z' }]);
		const state = loaded();

		const saved = await state.updateSettings({ events: { 'incident.recorded': { phone: true } }, expectedUpdatedAt: settings.updatedAt });

		expect(recording.requests).toHaveLength(1);
		expect(recording.requests[0]).toMatchObject({ method: 'POST', path: '/core/commands/update-school-notification-configuration' });
		expect(recording.requests[0]?.body).toEqual({ schoolId: 'school', events: { 'incident.recorded': { phone: true } }, expectedUpdatedAt: settings.updatedAt });
		expect(saved?.updatedAt).toBe('2026-11-02T00:00:00.000Z');
		expect(state.settings?.incidentRecorded.enable_sms).toBe(true);
		expect('createdAt' in (state.settings ?? {})).toBe(false);
	});

	test('a rejected or stale save keeps the previous settings', async () => {
		recording = createRecordingSchoolClient([]);
		const state = loaded();

		expect(await state.updateSettings({ defaultLocale: 'en', expectedUpdatedAt: 'stale' })).toBeNull();
		expect(state.settings?.defaultLocale).toBe('fr');
	});

	test('nothing is sent for another school', async () => {
		recording = createRecordingSchoolClient([]);
		const state = loaded();
		session.schoolId = 'other';

		await expect(state.readPreview({ event: 'incident.recorded', channel: 'email', locale: 'en' })).rejects.toThrow();
		expect(recording.requests).toHaveLength(0);
	});
});
