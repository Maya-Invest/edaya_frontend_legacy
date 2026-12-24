import type { SchoolNotificationSettings } from '$lib/api/notification-templates-data';

type Policy = NonNullable<SchoolNotificationSettings['phonePolicy']>;
type Purpose = keyof Policy;
type Method = Policy[Purpose]['allowed'][number];

export function savedPhonePolicy(settings: Pick<SchoolNotificationSettings, 'phonePolicy' | 'invitationSmsEnabled'>): Policy {
	// Rust reads these defaults for schools that predate explicit phone policies.
	return settings.phonePolicy ?? {
		business: { allowed: ['sms'], default: 'sms' },
		invitation: settings.invitationSmsEnabled ? { allowed: ['sms'], default: 'sms' } : { allowed: [], default: null },
	};
}

export function editPhonePolicy(policy: Policy, purpose: Purpose, enabled: boolean, available: Method[]): Policy {
	if (enabled && !available.includes('whatsapp'))
		return policy;
	const next: Policy[Purpose] = enabled ? { allowed: ['whatsapp'], default: 'whatsapp' } : { allowed: [], default: null };
	return { ...policy, [purpose]: next };
}
