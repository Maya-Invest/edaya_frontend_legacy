import type { components } from '@maya-invest/edaya-api-client/schema';

export type SettingsSnapshot = components['schemas']['GetSettingsResponse'];
export type SettingsTab = 'platform' | 'schools';
type Copy = readonly [english: string, french: string];
type ToggleKey = 'notifyEmail' | 'notifyWhatsapp' | 'notifyPush' | 'accountInvitationsEnabled' | 'creationInvitationsEnabled' | 'automaticInvitationsDefault' | 'teacherCodesEnabled' | 'teacherCodesDefault';
type NumberKey = 'profilePhotoMaxBytes' | 'accountInvitationTtlDays' | 'creationInvitationTtlDays' | 'ownershipTransferTtlDays';
export type SettingsField = { label: Copy; description: Copy } & (
	| { kind: 'toggle'; key: ToggleKey }
	| { kind: 'number'; key: NumberKey; min: number; max: number }
);
export interface SettingsSection {
	id: string;
	tab: SettingsTab;
	title: Copy;
	description: Copy;
	fields: readonly SettingsField[];
}

export const settingsTabs: readonly { id: SettingsTab; title: Copy }[] = [
	{ id: 'platform', title: ['Platform administration', 'Administration de la plateforme'] },
	{ id: 'schools', title: ['School defaults and limits', 'Valeurs par défaut et limites des écoles'] },
];

export const settingsSections: readonly SettingsSection[] = [
	{
		id: 'invitation-delivery',
		tab: 'platform',
		title: ['Invitation delivery', 'Envoi des invitations'],
		description: ['Applies across the platform to account, school creation and ownership-transfer invitations.', 'S’applique aux invitations de compte, de création d’école et de transfert de propriété sur toute la plateforme.'],
		fields: [{ kind: 'toggle', key: 'accountInvitationsEnabled', label: ['Allow invitation sending', 'Autoriser l’envoi des invitations'], description: ['Disabling pauses all invitation sending. Existing valid invitation links remain usable.', 'La désactivation suspend tous les envois d’invitations. Les liens déjà émis et encore valides restent utilisables.'] }],
	},
	{
		id: 'school-creation',
		tab: 'platform',
		title: ['School creation', 'Création d’école'],
		description: ['Platform operators invite recipients by email to create a school through the school app.', 'Les opérateurs invitent les destinataires par courriel à créer une école dans l’application école.'],
		fields: [
			{ kind: 'toggle', key: 'creationInvitationsEnabled', label: ['Allow school creation invitations', 'Autoriser les invitations de création d’école'], description: ['Invitation sending must also be allowed above.', 'L’envoi des invitations doit également être autorisé ci-dessus.'] },
			{ kind: 'number', key: 'creationInvitationTtlDays', min: 1, max: 30, label: ['School creation invitation validity (days)', 'Validité des invitations de création d’école (jours)'], description: ['Applies to newly issued or resent invitations. Existing links keep their expiry.', 'S’applique aux nouvelles invitations et aux renvois. Les liens existants conservent leur échéance.'] },
		],
	},
	{
		id: 'portraits',
		tab: 'schools',
		title: ['Portraits', 'Portraits'],
		description: ['A platform limit for uploads in every school. Schools cannot override it.', 'Une limite de la plateforme pour les téléversements de toutes les écoles. Les écoles ne peuvent pas la modifier.'],
		fields: [{ kind: 'number', key: 'profilePhotoMaxBytes', min: 262144, max: 8388608, label: ['Portrait size limit (bytes)', 'Taille maximale des portraits (octets)'], description: ['256 KiB–8 MiB. Existing portraits remain valid when the limit is lowered.', '256 Kio–8 Mio. Les portraits existants restent valides si la limite est réduite.'] }],
	},
	{
		id: 'account-invitations',
		tab: 'schools',
		title: ['Account invitations', 'Invitations de compte'],
		description: ['Controls invitations for school members. The platform invitation-delivery restriction always applies.', 'Règles des invitations des membres des écoles. La restriction d’envoi de la plateforme s’applique toujours.'],
		fields: [
			{ kind: 'toggle', key: 'automaticInvitationsDefault', label: ['Automatic invitations by default', 'Invitations automatiques par défaut'], description: ['Affects all schools using the platform default, including existing schools. Each school can choose its preference in the school app.', 'Concerne toutes les écoles qui héritent de cette valeur, y compris les écoles existantes. Chaque école peut choisir sa préférence dans l’application école.'] },
			{ kind: 'number', key: 'accountInvitationTtlDays', min: 1, max: 30, label: ['Account invitation validity (days)', 'Validité des invitations de compte (jours)'], description: ['Applies to newly issued account invitation links across all schools.', 'S’applique aux nouveaux liens d’invitation de compte de toutes les écoles.'] },
		],
	},
	{
		id: 'teacher-codes',
		tab: 'schools',
		title: ['Teacher sign-in codes', 'Codes de connexion enseignant'],
		description: ['Set platform availability separately from the default used by schools.', 'Définissez séparément la disponibilité sur la plateforme et la valeur par défaut des écoles.'],
		fields: [
			{ kind: 'toggle', key: 'teacherCodesEnabled', label: ['Allow teacher sign-in codes', 'Autoriser les codes de connexion enseignant'], description: ['Disabling blocks teacher-code access in every school, regardless of its preference.', 'La désactivation bloque l’accès par code enseignant dans toutes les écoles, quelle que soit leur préférence.'] },
			{ kind: 'toggle', key: 'teacherCodesDefault', label: ['Teacher codes enabled by default', 'Codes enseignant activés par défaut'], description: ['Affects schools using the platform default. A school can enable codes only while the platform allows them.', 'Concerne les écoles qui héritent de cette valeur. Une école ne peut activer les codes que si la plateforme les autorise.'] },
		],
	},
	{
		id: 'notifications',
		tab: 'schools',
		title: ['Notification channels', 'Canaux de notification'],
		description: ['Allow schools to use these channels for messages and alerts. The inbox, sign-in codes and invitations are unaffected.', 'Autorisez ces canaux pour les messages et alertes des écoles. La boîte de réception, les codes de connexion et les invitations restent inchangés.'],
		fields: ([
			['notifyEmail', 'Email', 'Courriel'],
			['notifyWhatsapp', 'WhatsApp', 'WhatsApp'],
			['notifyPush', 'Push', 'Push'],
		] as const).map(([key, en, fr]) => ({ kind: 'toggle', key, label: [en, fr], description: ['Disabling pauses this channel even for queued school messages.', 'La désactivation bloque aussi les messages scolaires en attente.'] })),
	},
	{
		id: 'ownership-transfers',
		tab: 'schools',
		title: ['Ownership transfers', 'Transferts de propriété'],
		description: ['School owners initiate transfers in the school app. This validity limit applies to every school.', 'Les propriétaires lancent les transferts dans l’application école. Cette durée de validité s’applique à toutes les écoles.'],
		fields: [{ kind: 'number', key: 'ownershipTransferTtlDays', min: 1, max: 30, label: ['Ownership transfer validity (days)', 'Validité des transferts de propriété (jours)'], description: ['Applies to new or resent transfer invitations. Existing links keep their expiry; invitation sending must be allowed.', 'S’applique aux nouvelles invitations de transfert et aux renvois. Les liens existants conservent leur échéance ; l’envoi des invitations doit être autorisé.'] }],
	},
];

/** The API updates one revisioned snapshot; an editor may change only its own fields. */
export function sectionSettings(snapshot: SettingsSnapshot, draft: SettingsSnapshot, section: SettingsSection) {
	const { revision: _revision, initializedAt: _initializedAt, ...settings } = snapshot;
	for (const field of section.fields) {
		if (field.kind === 'toggle')
			settings[field.key] = draft[field.key] ?? true;
		else
			settings[field.key] = draft[field.key];
	}
	return settings;
}
