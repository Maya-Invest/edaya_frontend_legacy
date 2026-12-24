import type { PlatformSettingsPort } from '../../lib/application/ports';
import { fakePort } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { mountStore, operator, settle } from '../../../tests/support/store';
import { settingsSections } from './sections';
import { createSettingsState } from './state.svelte';

test('a settings conflict retains the draft until close and a refresh reads the latest revision', async () => {
	const deps = await operator('PLATFORM_SETTINGS_READ', 'PLATFORM_SETTINGS_MANAGE');
	deps.navigation.url.href = 'http://localhost/settings?modal=edit-settings&modalTarget=invitation-delivery';
	const changes: Parameters<PlatformSettingsPort['updateSettings']>[0][] = [];
	let revision = 6;
	const settings = fakePort<PlatformSettingsPort>({
		getSettings: async () => ({
			profilePhotoMaxBytes: 524288,
			accountInvitationsEnabled: true,
			automaticInvitationsDefault: false,
			teacherCodesEnabled: false,
			teacherCodesDefault: false,
			creationInvitationsEnabled: true,
			accountInvitationTtlDays: 7,
			creationInvitationTtlDays: 7,
			ownershipTransferTtlDays: 7,
			sparkEnabled: false,
			sparkDefault: false,
			revision,
			initializedAt: '2026-09-17T12:00:00Z',
		}),
		updateSettings: async (input) => {
			changes.push(input);
			throw Object.assign(new Error('Revision conflict'), { body: { code: 'ADMIN_REVISION_CONFLICT' } });
		},
	});
	let discard = false;
	const { state } = mountStore(() => createSettingsState({ ...deps, settings, confirmDiscard: () => discard }));
	await settle();
	state.draft!.accountInvitationsEnabled = false;
	state.reason = 'Pause invitations';
	await state.save();
	expect(changes[0]).toMatchObject({ revision: 6, reason: 'Pause invitations', settings: { accountInvitationsEnabled: false } });
	expect(state.saveError).toMatch(/Settings changed|paramètres ont changé/);
	expect(state.draft?.accountInvitationsEnabled).toBe(false);
	expect(state.snapshot?.accountInvitationsEnabled).toBe(true);
	state.close();
	await settle();
	expect(deps.navigation.url.searchParams.get('modal')).toBe('edit-settings');
	expect(state.draft?.accountInvitationsEnabled).toBe(false);
	discard = true;
	revision++;
	state.close();
	state.refresh();
	await settle();
	expect(state.draft).toBeUndefined();
	expect(state.saveError).toBe('');
	expect(state.snapshot?.revision).toBe(7);
});

test('operators can configure supported channels only', () => {
	const section = settingsSections.find(section => section.id === 'notifications');
	expect(section?.fields.map(field => field.key)).toEqual(['notifyEmail', 'notifyWhatsapp', 'notifyPush']);
});
