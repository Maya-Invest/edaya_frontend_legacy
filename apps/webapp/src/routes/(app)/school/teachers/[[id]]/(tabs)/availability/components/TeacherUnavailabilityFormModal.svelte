<script lang="ts">
	import type { Teacher } from '$lib/types/school';
	import type { TeacherUnavailability } from '../../../../teachers-page.svelte';
	import { academicContext } from '$lib/academic/context.svelte';
	import Button from '$lib/components/ui/button/button.svelte';
	import DateInput from '$lib/components/ui/DateInput.svelte';
	import FilterSelect from '$lib/components/ui/filter-select.svelte';
	import FormModal from '$lib/components/ui/FormModal.svelte';
	import Input from '$lib/components/ui/input/input.svelte';
	import Label from '$lib/components/ui/label/label.svelte';
	import { t } from '$lib/i18n';
	import { untrack } from 'svelte';
	import { get } from 'svelte/store';
	import { buildTeacherUnavailabilityPayload, utcWallClockDateTimeInput, utcWallClockInstantFromDateTimeInput } from '../../../../lib/teacher-unavailability';
	import { getTeachersPageState } from '../../../../teachers-page.svelte';

	let {
		open = $bindable(false),
		teacher,
		rule,
		onSaved,
	}: {
		open?: boolean;
		teacher: Teacher;
		rule?: TeacherUnavailability;
		onSaved?: () => void;
	} = $props();

	const teachersPage = getTeachersPageState();
	let busy = $state(false);
	let recurrence = $state<'weekly' | 'one_off'>('weekly');
	let dayOfWeek = $state<NonNullable<TeacherUnavailability['dayOfWeek']>>('monday');
	let startTime = $state('08:00');
	let endTime = $state('09:00');
	let effectiveFrom = $state('');
	let effectiveUntil = $state('');
	let oneOffStartDate = $state('');
	let oneOffStartTime = $state('08:00');
	let oneOffEndDate = $state('');
	let oneOffEndTime = $state('09:00');
	let reason = $state('');

	function dateInput(value: unknown): string {
		if (!value)
			return '';
		const str = String(value);
		if (/^\d{4}-\d{2}-\d{2}/.test(str))
			return str.slice(0, 10);
		const parsed = new Date(str);
		return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
	}

	function splitDateTime(value: unknown, fallbackDate: string, fallbackTime: string): { date: string; time: string } {
		const dt = utcWallClockDateTimeInput(value);
		if (dt && dt.includes('T')) {
			const [datePart, timePart] = dt.split('T');
			return { date: datePart || fallbackDate, time: timePart?.slice(0, 5) || fallbackTime };
		}
		return { date: fallbackDate, time: fallbackTime };
	}

	function defaultOneOffDate(yearStart: string, yearEnd: string): string {
		const today = new Date().toISOString().slice(0, 10);
		if (yearStart && today < yearStart)
			return yearStart;
		if (yearEnd && today > yearEnd)
			return yearEnd;
		return today;
	}

	const yearStart = $derived(dateInput(academicContext.year?.startDate));
	const yearEnd = $derived(dateInput(academicContext.year?.endDate));

	let initializedKey = '';
	$effect(() => {
		if (!open) {
			initializedKey = '';
			return;
		}
		const key = `${rule?.id ?? 'new'}:${teacher.id}`;
		if (initializedKey !== key) {
			initializedKey = key;
			const currentRule = untrack(() => rule);
			const defaultDate = defaultOneOffDate(yearStart, yearEnd);
			recurrence = currentRule?.recurrence ?? 'weekly';
			dayOfWeek = currentRule?.dayOfWeek ?? 'monday';
			startTime = currentRule?.startTime ?? '08:00';
			endTime = currentRule?.endTime ?? '09:00';
			effectiveFrom = dateInput(currentRule?.effectiveFrom) || yearStart;
			effectiveUntil = dateInput(currentRule?.effectiveUntil) || yearEnd;
			const startParts = splitDateTime(currentRule?.startsAt, defaultDate, '08:00');
			const endParts = splitDateTime(currentRule?.endsAt, startParts.date, '09:00');
			oneOffStartDate = startParts.date;
			oneOffStartTime = startParts.time;
			oneOffEndDate = endParts.date;
			oneOffEndTime = endParts.time;
			reason = currentRule?.reason ?? '';
		}
	});

	$effect(() => {
		if (!open || rule)
			return;
		if (!effectiveFrom && yearStart)
			effectiveFrom = yearStart;
		if (!effectiveUntil && yearEnd)
			effectiveUntil = yearEnd;
		if (!oneOffStartDate && (yearStart || yearEnd)) {
			const fallback = defaultOneOffDate(yearStart, yearEnd);
			oneOffStartDate = fallback;
			if (!oneOffEndDate)
				oneOffEndDate = fallback;
		}
	});

	const startsAt = $derived(oneOffStartDate && oneOffStartTime ? `${oneOffStartDate}T${oneOffStartTime}` : '');
	const endsAt = $derived(oneOffEndDate && oneOffEndTime ? `${oneOffEndDate}T${oneOffEndTime}` : '');

	const validationError = $derived.by(() => {
		if (recurrence === 'weekly') {
			if (!dayOfWeek || !startTime || !endTime || !effectiveFrom || !effectiveUntil)
				return '';
			if (startTime >= endTime)
				return $t('teacher.availabilityInvalidTimeRange');
			if (effectiveFrom > effectiveUntil)
				return $t('teacher.availabilityInvalidDateRange');
			if ((yearEnd && effectiveFrom > yearEnd) || (yearStart && effectiveUntil < yearStart))
				return $t('teacher.availabilityOutsideYear');
			return '';
		}
		if (!oneOffStartDate || !oneOffStartTime || !oneOffEndDate || !oneOffEndTime)
			return '';
		if (startsAt >= endsAt)
			return $t('teacher.availabilityInvalidTimeRange');
		if ((yearEnd && oneOffStartDate > yearEnd) || (yearStart && oneOffEndDate < yearStart))
			return $t('teacher.availabilityOutsideYear');
		return '';
	});

	const canSubmit = $derived.by(() => {
		if (validationError)
			return false;
		if (recurrence === 'weekly') {
			return Boolean(dayOfWeek && startTime && endTime && effectiveFrom && effectiveUntil);
		}
		return Boolean(startsAt && endsAt);
	});

	async function submit() {
		if (!canSubmit)
			return;
		busy = true;
		const payload = buildTeacherUnavailabilityPayload({
			academicYearId: teachersPage.teacherScope().academicYearId,
			id: rule?.id ?? teachersPage.directory.nextId('tu'),
			teacherId: teacher.id,
			recurrence,
			dayOfWeek: dayOfWeek as TeacherUnavailability['dayOfWeek'],
			startTime,
			endTime,
			effectiveFrom: effectiveFrom ? `${effectiveFrom}T00:00:00.000Z` : undefined,
			effectiveUntil: effectiveUntil ? `${effectiveUntil}T00:00:00.000Z` : undefined,
			startsAt: utcWallClockInstantFromDateTimeInput(startsAt),
			endsAt: utcWallClockInstantFromDateTimeInput(endsAt),
			reason,
			isActive: rule?.isActive ?? true,
		});
		const ok = await teachersPage.saveUnavailability({
			rule: payload,
			successMessage: get(t)('teacher.availabilitySaved'),
		});
		busy = false;
		if (ok) {
			onSaved?.();
			open = false;
		}
	}
</script>

<FormModal
	bind:open
	title={rule ? $t('teacher.availabilityEdit') : $t('teacher.availabilityAdd')}
	description={$t('teacher.availabilityFormHint')}
	submitLabel={$t('common.save')}
	{busy}
	onSubmit={submit}
>
	<div class="grid grid-cols-2 gap-1 rounded-md border border-border bg-secondary/30 p-1">
		<Button type="button" size="sm" variant={recurrence === 'weekly' ? 'default' : 'ghost'} onclick={() => (recurrence = 'weekly')}>
			{$t('teacher.availabilityWeekly')}
		</Button>
		<Button type="button" size="sm" variant={recurrence === 'one_off' ? 'default' : 'ghost'} onclick={() => (recurrence = 'one_off')}>
			{$t('teacher.availabilityOneOff')}
		</Button>
	</div>

	{#if recurrence === 'weekly'}
		<div class="space-y-1.5">
			<Label required for="teacher-unavail-day" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('teacher.availabilityDay')}</Label>
			<FilterSelect bind:value={dayOfWeek} options={[
				{ value: 'monday', label: $t('day.full.Mon') },
				{ value: 'tuesday', label: $t('day.full.Tue') },
				{ value: 'wednesday', label: $t('day.full.Wed') },
				{ value: 'thursday', label: $t('day.full.Thu') },
				{ value: 'friday', label: $t('day.full.Fri') },
			]} />
		</div>
		<div class="grid grid-cols-2 gap-3">
			<div class="space-y-1.5"><Label required for="teacher-unavail-start" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.start')}</Label><Input id="teacher-unavail-start" type="time" bind:value={startTime} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-end" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.end')}</Label><Input id="teacher-unavail-end" type="time" bind:value={endTime} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-from" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.startDate')}</Label><DateInput id="teacher-unavail-from" bind:value={effectiveFrom} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-until" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.endDate')}</Label><DateInput id="teacher-unavail-until" bind:value={effectiveUntil} required /></div>
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-3">
			<div class="space-y-1.5"><Label required for="teacher-unavail-oneoff-start-date" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.startDate')}</Label><DateInput id="teacher-unavail-oneoff-start-date" bind:value={oneOffStartDate} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-oneoff-start-time" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.start')}</Label><Input id="teacher-unavail-oneoff-start-time" type="time" bind:value={oneOffStartTime} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-oneoff-end-date" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.endDate')}</Label><DateInput id="teacher-unavail-oneoff-end-date" bind:value={oneOffEndDate} required /></div>
			<div class="space-y-1.5"><Label required for="teacher-unavail-oneoff-end-time" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('common.end')}</Label><Input id="teacher-unavail-oneoff-end-time" type="time" bind:value={oneOffEndTime} required /></div>
		</div>
	{/if}
	{#if validationError}
		<p role="alert" class="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{validationError}</p>
	{/if}
	<div class="space-y-1.5">
		<Label for="teacher-unavail-reason" class="text-xs font-medium uppercase tracking-wider text-muted-foreground">{$t('teacher.availabilityReason')}</Label>
		<Input id="teacher-unavail-reason" bind:value={reason} placeholder={$t('teacher.availabilityReasonPlaceholder')} />
	</div>
</FormModal>
