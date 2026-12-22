<script lang="ts">
	import type { ImportTypeKey } from '$lib/import/catalog/types';
	import { t } from '$lib/i18n';
	import { BriefcaseBusiness, ChevronRight, GraduationCap, Library, Link2, NotebookTabs, School, UserRound } from '$lib/icons';
	import { IMPORT_TYPE_BY_KEY } from '$lib/import/catalog/import-types';

	const { allowed, select, resumed, busy, query }: {
		query: string;
		allowed: ImportTypeKey[];
		select: (key: ImportTypeKey, fresh?: boolean) => void;
		resumed: (key: ImportTypeKey) => boolean;
		busy: boolean;
	} = $props();
	const groups = [
		['students', 'guardians', 'guardian_relationships'],
		['teachers', 'staff', 'teacher_assignments'],
		['classes', 'academic_disciplines', 'placement_statuses', 'subjects', 'class_offerings', 'chapters'],
		['billing', 'payments'],
	] satisfies ImportTypeKey[][];
	const icons = { students: GraduationCap, guardian_relationships: Link2, teachers: UserRound, staff: BriefcaseBusiness, classes: School, academic_disciplines: Library, class_offerings: NotebookTabs };
	const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
	const visible = $derived(groups.map((keys, i) => keys.filter(key => allowed.includes(key)
		&& normalize([$t(`guided.group${i}`), $t(IMPORT_TYPE_BY_KEY[key].labelKey), $t(`guided.${key}`)].join(' ')).includes(normalize(query)))));
</script>

<p class="choose">{$t('guided.choose')}</p>
<div class="catalog">
	{#each visible as keys, index (index)}
		{#if keys.length}
			<section class={`card typeGroup g${index}`}>
				<h2>{$t(`guided.group${index}`)}</h2>
				{#each keys as key (key)}
					{@const definition = IMPORT_TYPE_BY_KEY[key]}
					{@const Icon = icons[key as keyof typeof icons] ?? definition.icon}
					<div class="typeLine">
						<button type="button" data-testid={`import-type-${key}`} disabled={busy} onclick={() => select(key)} class="typeRow">
							<span class="tileIcon"><Icon aria-hidden="true" size={20} /></span>
							<span><strong>{$t(key === 'teacher_assignments' ? 'guided.assignments' : definition.labelKey)}</strong><small>{$t(`guided.${key}`)}</small></span>
							{#if resumed(key)}<span class="pill">{$t('guided.resume')}</span>{/if}
							<ChevronRight size={17} aria-hidden="true" />
						</button>
						{#if resumed(key)}
							<button type="button" class="link fresh" disabled={busy} onclick={() => select(key, true)}>{$t('guided.new')} · {$t(key === 'teacher_assignments' ? 'guided.assignments' : definition.labelKey)}</button>
						{/if}
					</div>
				{/each}
			</section>
		{/if}
	{/each}
</div>
{#if !visible.some(group => group.length)}<p role="status">{$t('guided.noType')}</p>{/if}
