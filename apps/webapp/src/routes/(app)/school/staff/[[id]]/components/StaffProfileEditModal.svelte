<script lang="ts">
	import type { StaffProfileRole, StaffRoleOption } from '$lib/staff/staff-profile-roles';
	import type { StaffMember } from '$lib/types/school';
	import PersonProfileFields from '$lib/components/school/shared/PersonProfileFields.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import FormModal from '$lib/components/ui/FormModal.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import * as Select from '$lib/components/ui/select';
	import { t } from '$lib/i18n';
	import { personFieldDraft } from '$lib/people-profile-fields';
	import {
		DEFAULT_STAFF_PROFILE_ROLE,
		formatStaffRoleLabel,
		SELECTABLE_STAFF_PROFILE_ROLES,
	} from '$lib/staff/staff-profile-roles';
	import { get } from 'svelte/store';
	import { getStaffPageState } from '../../staff-page.svelte';

	let { s, disabled = false, title, open = $bindable(false) }: {
		s: StaffMember;
		disabled?: boolean;
		title?: string;
		open?: boolean;
	} = $props();
	let busy = $state(false);
	let wasOpen = $state(false);
	let additional = $state<Record<string, string>>({});
	let firstName = $state('');
	let lastName = $state('');
	let email = $state('');
	let profileRole = $state<StaffProfileRole>(DEFAULT_STAFF_PROFILE_ROLE);
	let roleOptions = $state<StaffRoleOption[]>([]);
	const effectiveRoleOptions = $derived.by<StaffRoleOption[]>(() => {
		const base = roleOptions.length > 0
			? roleOptions
			: SELECTABLE_STAFF_PROFILE_ROLES.map(entry => ({ value: entry.value, label: $t(entry.labelKey) }));
		if (profileRole && !base.some(option => option.value === profileRole)) {
			return [...base, { value: profileRole, label: formatStaffRoleLabel(profileRole, $t) }];
		}
		return base;
	});
	const staffPage = getStaffPageState();
	const schoolId = $derived(staffPage.staffScope().schoolId);
	function resetForm() {
		additional = personFieldDraft('staff', s);
		firstName = s.firstName ?? '';
		lastName = s.lastName ?? '';
		email = s.email;
		profileRole = s.role && s.role !== 'owner' && s.role !== 'staff' ? s.role : DEFAULT_STAFF_PROFILE_ROLE;
	}
	$effect(() => {
		if (open && !wasOpen) {
			resetForm();
			void staffPage.directory.roles(schoolId, get(t)).then((options) => {
				roleOptions = options;
			});
		}
		wasOpen = open;
	});
	const canSubmit = $derived(firstName.trim().length > 0 && lastName.trim().length > 0 && Boolean(profileRole));
	async function submit() {
		if (!canSubmit)
			return;
		busy = true;
		const ok = await staffPage.updateProfile({
			staffId: s.id,
			profile: additional,
			firstName,
			lastName,
			email,
			profileRole,
			successMessage: get(t)('staff.updateSuccess', {
				name: `${firstName.trim()} ${lastName.trim()}`,
			}),
		});
		busy = false;
		if (ok) {
			open = false;
		}
	}
</script>

<Button variant="outline" size="sm" {disabled} {title} onclick={() => (open = true)}>
	{$t('staff.editProfile')}
</Button>

<FormModal contentClass="max-w-3xl"
	bind:open
	title={$t('staff.editProfileTitle', { name: s.name })}
	description={$t('staff.editProfileDescription')}
	submitLabel={$t('common.save')}
	busy={busy}
	submitDisabled={!canSubmit}
	onCancel={resetForm}
	onSubmit={submit}
>
	<div class="grid gap-3 sm:grid-cols-2">
		<div class="space-y-1.5">
			<Label class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
				{$t('common.firstName')}
			</Label>
			<Input bind:value={firstName} autocomplete="given-name" aria-label={$t('common.firstName')} />
		</div>
		<div class="space-y-1.5">
			<Label class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
				{$t('common.lastName')}
			</Label>
			<Input bind:value={lastName} autocomplete="family-name" aria-label={$t('common.lastName')} />
		</div>
	</div>
	<div class="space-y-1.5">
		<Label class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
			{$t('common.email')}
		</Label>
		<Input type="email" bind:value={email} autocomplete="email" aria-label={$t('common.email')} />
	</div>
	<div class="space-y-1.5">
		<Label class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
			{$t('people.role')}
		</Label>
		<Select.Root
			type="single"
			value={profileRole}
			onValueChange={(value) => {
				if (value?.trim()) {
					profileRole = value;
				}
			}}
		>
			<Select.Trigger class="w-full">
				<Select.Value>
					{formatStaffRoleLabel(profileRole, $t, effectiveRoleOptions)}
				</Select.Value>
			</Select.Trigger>
			<Select.Content class="z-[100]">
				{#each effectiveRoleOptions as profile (profile.value)}
					<Select.Item value={profile.value} label={profile.label}>
						{profile.label}
					</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	</div>
	<PersonProfileFields kind="staff" entityId={s.id} bind:values={additional} />
</FormModal>
