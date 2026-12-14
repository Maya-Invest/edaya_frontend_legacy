<script lang="ts">
	import type { Subject } from '$lib/types/school';
	import { page } from '$app/stores';
	import SubjectFormModal from '$lib/components/school/academics/SubjectFormModal.svelte';
	import DrawerEntityHeader from '$lib/components/school/shared/DrawerEntityHeader.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import RowActionMenuItem from '$lib/components/ui/RowActionMenuItem.svelte';
	import { lang, t } from '$lib/i18n';
	import { catalogSubjectName } from '$lib/i18n/catalog-label';
	import { setDrawerUrlModals } from '$lib/modal/drawer-url-modals.svelte';
	import { bindUrlModal, createUrlSyncedModals } from '$lib/modal/modal-state.svelte';
	import { get } from 'svelte/store';
	import { getTeachingPageState } from '../../teaching-page.svelte';

	const {
		subject,
		onDeleted,
	}: {
		subject: Subject;
		onDeleted?: () => void;
	} = $props();

	type SubjectDrawerModal = 'edit-subject' | 'delete';

	const teachingPage = getTeachingPageState();
	const modals = createUrlSyncedModals<SubjectDrawerModal>({
		allowed: ['edit-subject', 'delete'],
		getUrl: () => $page.url,
	});
	setDrawerUrlModals(modals);
	$effect(() => {
		modals.hydrate();
	});
	const editSubjectOpen = bindUrlModal(modals, 'edit-subject');
	const deleteOpen = bindUrlModal(modals, 'delete');

	let deleteBusy = $state(false);
	let offeringBusy = $state(false);
	const localizedName = $derived(catalogSubjectName(subject.name, $lang, subject.shortName));
	const isOffered = $derived(subject.isOffered ?? true);

	const teacherInitials = $derived(
		subject.teacher
			.split(/\s+/)
			.map(part => part[0])
			.filter(Boolean)
			.slice(0, 2)
			.join('')
			.toUpperCase(),
	);

	async function toggleOffered() {
		if (offeringBusy)
			return;
		offeringBusy = true;
		try {
			await teachingPage.toggleOffering(subject, get(t)('subjects.offeredUpdated'), subject.classId);
		}
		finally {
			offeringBusy = false;
		}
	}

	async function confirmDeleteSubject() {
		deleteBusy = true;
		try {
			const ok = await teachingPage.deleteSubject({
				classSubjectId: subject.id,
				successMessage: get(t)('subjects.toastDeleted', { name: subject.name }),
			});
			if (ok) {
				deleteOpen.open = false;
				onDeleted?.();
			}
		}
		finally {
			deleteBusy = false;
		}
	}
</script>

<DrawerEntityHeader name={localizedName} summary={subject.description}>
	{#snippet chips()}
		{#if subject.hoursPerWeek !== null}
			<span class="rounded-full bg-secondary px-2 py-0.5 font-sans text-xs tabular-nums text-foreground/80">
				{$t('subjects.hoursPerWeek', { h: subject.hoursPerWeek })}
			</span>
		{/if}
		<span class={subject.isOptional ? 'rounded-full bg-highlight-soft px-2 py-0.5 text-xs font-medium text-highlight' : 'rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary'}>
			{$t(subject.isOptional ? 'onboarding.dataset.optional' : 'onboarding.dataset.required')}
		</span>
		{#if subject.teacher}
			<span class="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-foreground/80">
				{subject.teacher}
			</span>
		{/if}
	{/snippet}
	{#snippet avatar()}
		<span
			class="flex h-14 w-14 items-center justify-center rounded-collection bg-primary font-display text-sm font-semibold text-primary-foreground"
		>
			{teacherInitials}
		</span>
	{/snippet}
	{#snippet actions()}
		<Button variant="outline" size="sm" onclick={() => modals.open('edit-subject')}>
			{$t('common.edit')}
		</Button>
	{/snippet}
	{#snippet overflow()}
		<RowActionMenuItem disabled={offeringBusy} onclick={() => void toggleOffered()}>
			{$t(isOffered ? 'subjects.disableForClass' : 'subjects.enableForClass')}
		</RowActionMenuItem>
	{/snippet}
</DrawerEntityHeader>

<SubjectFormModal onLoadParticipationRevisions={teachingPage.onLoadParticipationRevisions} onLoadCategories={teachingPage.onLoadCategories} onCreateSchedule={teachingPage.performCreateSchedule} onCreateSubjectForClass={teachingPage.performCreateSubjectForClass} onUpdateSubject={teachingPage.performUpdateSubject} subject={subject} bind:open={editSubjectOpen.open} showTrigger={false} />

<ConfirmModal
	bind:open={deleteOpen.open}
	title={$t('common.deleteConfirmTitle')}
	description={$t('subjects.deleteConfirm', { name: localizedName })}
	confirmLabel={$t('common.delete')}
	cancelLabel={$t('common.cancel')}
	busy={deleteBusy}
	onConfirm={confirmDeleteSubject}
/>
