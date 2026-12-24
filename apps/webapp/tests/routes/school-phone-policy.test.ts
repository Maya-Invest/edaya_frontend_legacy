import { expect, test } from 'bun:test';
import { editPhonePolicy, savedPhonePolicy } from '../../src/routes/(app)/configuration/notifications/lib/phone-policy';

test('changing invitation delivery preserves the exact saved business methods and default', () => {
	const saved = savedPhonePolicy({
		invitationSmsEnabled: false,
		phonePolicy: {
			business: { allowed: ['whatsapp', 'sms'], default: 'sms' },
			invitation: { allowed: [], default: null },
		},
	});
	expect(editPhonePolicy(saved, 'invitation', true, ['whatsapp'])).toEqual({
		business: { allowed: ['whatsapp', 'sms'], default: 'sms' },
		invitation: { allowed: ['whatsapp'], default: 'whatsapp' },
	});
	expect(saved.invitation.allowed).toEqual([]);
});

test('schools without an explicit policy retain their previous SMS settings until replacement', () => {
	expect(savedPhonePolicy({ invitationSmsEnabled: false })).toEqual({
		business: { allowed: ['sms'], default: 'sms' },
		invitation: { allowed: [], default: null },
	});
	expect(savedPhonePolicy({ invitationSmsEnabled: true }).invitation).toEqual({ allowed: ['sms'], default: 'sms' });
});

test('SMS can only be replaced with available WhatsApp or explicitly turned off', () => {
	const saved = savedPhonePolicy({ invitationSmsEnabled: true });
	expect(editPhonePolicy(saved, 'business', true, ['sms'])).toEqual(saved);
	const updated = editPhonePolicy(saved, 'business', true, ['whatsapp']);
	expect(updated).toEqual({
		business: { allowed: ['whatsapp'], default: 'whatsapp' },
		invitation: { allowed: ['sms'], default: 'sms' },
	});
	expect(editPhonePolicy(updated, 'invitation', false, [])).toEqual({
		business: { allowed: ['whatsapp'], default: 'whatsapp' },
		invitation: { allowed: [], default: null },
	});
});
