import type { subjectEnrollmentService } from '$lib/application/subject-enrollment';
import type { EnrollmentEditorContext, ParticipationData, SubjectDraft } from '$lib/subjects/enrollment-editor';
import type { SubjectSelection } from '$lib/subjects/subject-selection';
import { isoToZonedDateAndTime } from '$lib/date/format';
import { editorCommonSelection, editorEnrollment, editorOperations, SUBJECT_ENROLLMENT_OPERATION_LIMIT } from '$lib/subjects/enrollment-editor';
import { SvelteSet } from 'svelte/reactivity';

export type LoadEnrollmentCandidates = (context: EnrollmentEditorContext) => Promise<EnrollmentEditorContext['students']>;

/** The single editor/save workflow used by student, teaching and collection entry points. */
export class SubjectEnrollmentState {
	context = $state<EnrollmentEditorContext | null>(null);
	data = $state<ParticipationData[]>([]);
	selectedIds = $state<string[]>([]);
	drafts = $state<Record<string, SubjectDraft>>({});
	loading = $state(false);
	busy = $state(false);
	error = $state('');
	loadError = $state('');
	private touched = $state(false);
	private generation = 0;
	private loadCandidates?: LoadEnrollmentCandidates;
	private identity = '';
	constructor(private readonly service: ReturnType<typeof subjectEnrollmentService>) {}

	get allowed() { return Boolean(this.context && this.identity === this.service.identity() && this.service.allowed(this.context)); }
	get offerings() {
		const context = this.context;
		return this.data[0]?.offerings.filter(row => row.classGroupId === context?.classGroupId && row.isOptional && row.isOffered
			&& (!context.classSubjectId || row.id === context.classSubjectId)) ?? [];
	}

	get periods() { return this.data[0]?.periods.filter(row => row.academicYearId === this.context?.academicYearId) ?? []; }
	get operations() {
		if (!this.context || this.loading || this.loadError || !this.allowed)
			return [];
		try {
			return editorOperations(this.data, this.context, this.selectedIds, this.drafts, this.service.now(), isoToZonedDateAndTime(this.service.now(), this.context.zone).date);
		}
		catch { return []; }
	}

	get affectedCount() { return new SvelteSet(this.operations.map(row => row.studentClassEnrollmentId)).size; }
	get withdrawalCount() { return this.operations.filter(row => row.selection.scope === 'none').length; }
	get overLimit() { return this.operations.length > SUBJECT_ENROLLMENT_OPERATION_LIMIT; }
	get dirty() { return this.touched && this.operations.length > 0; }
	get canSave() { return this.allowed && !this.busy && !this.loading && !this.loadError && this.operations.length > 0 && !this.overLimit; }
	common(subjectId: string) {
		return this.context ? editorCommonSelection(this.data, this.context, this.selectedIds, subjectId, this.service.now()) : null;
	}

	completedPeriodIds(subjectId: string) {
		const context = this.context;
		if (!context)
			return [];
		return [...new SvelteSet(this.data.filter(row => this.selectedIds.includes(row.studentId)).flatMap(row => editorEnrollment(row, context, subjectId, this.service.now())?.periods.map(period => period.periodId) ?? []))];
	}

	async open(context: EnrollmentEditorContext, loadCandidates?: LoadEnrollmentCandidates) {
		this.close();
		this.loadCandidates = loadCandidates;
		this.identity = this.service.identity();
		this.context = { ...context, students: [...context.students] };
		this.selectedIds = context.chooseStudents ? [] : context.students.map(row => row.id);
		await this.reload();
	}

	close() {
		++this.generation;
		this.context = null;
		this.loadCandidates = undefined;
		this.data = [];
		this.selectedIds = [];
		this.drafts = {};
		this.loading = false;
		this.busy = false;
		this.error = '';
		this.loadError = '';
		this.touched = false;
		this.service.reset();
	}

	private initializeDrafts() {
		this.drafts = Object.fromEntries(this.offerings.map((offering) => {
			const common = this.common(offering.id);
			return [offering.id, {
				enabled: Boolean(this.context?.classSubjectId),
				explicit: common !== null,
				selection: common === null ? { scope: 'none' } : common.scope === 'none' ? { scope: 'annual' } : common,
			} satisfies SubjectDraft];
		}));
	}

	toggleStudent(id: string, checked: boolean) {
		if (this.busy || !this.context?.chooseStudents || !this.context.students.some(row => row.id === id))
			return;
		this.selectedIds = checked ? [...new SvelteSet([...this.selectedIds, id])] : this.selectedIds.filter(value => value !== id);
		this.initializeDrafts();
		this.touched = true;
		this.error = '';
	}

	editSubject(id: string, enabled: boolean) {
		if (this.busy || !this.drafts[id])
			return;
		this.drafts[id].enabled = enabled;
		this.touched = true;
	}

	choose(id: string, selection: SubjectSelection) {
		if (this.busy || !this.drafts[id])
			return;
		this.drafts[id] = { enabled: true, explicit: true, selection };
		this.touched = true;
	}

	async reload(preserveDrafts = false) {
		const context = this.context;
		if (!context)
			return;
		const generation = ++this.generation;
		this.loading = true;
		this.loadError = '';
		try {
			if (!this.allowed)
				throw new Error(this.service.translate('participation.permission'));
			if (this.loadCandidates) {
				const candidates = await this.loadCandidates(context);
				if (generation !== this.generation || !this.allowed)
					return;
				context.students = candidates;
				const eligible = new SvelteSet(candidates.map(row => row.id));
				if (this.selectedIds.some(id => !eligible.has(id)))
					throw new Error(this.service.translate('participation.reselect'));
			}
			const retained = preserveDrafts ? Object.entries(this.drafts).filter(([, draft]) => draft.enabled).map(([id]) => id) : [];
			const data = await this.service.load(context, () => generation === this.generation && this.allowed, retained);
			if (!data || generation !== this.generation || !this.allowed)
				return;
			this.data = data;
			if (!preserveDrafts || !Object.keys(this.drafts).length)
				this.initializeDrafts();
		}
		catch (error) {
			if (generation === this.generation) {
				this.loadError = this.service.describe(error);
				this.loading = false;
				++this.generation;
			}
		}
		finally {
			if (generation === this.generation)
				this.loading = false;
		}
	}

	async save(): Promise<boolean> {
		if (!this.canSave)
			return false;
		const context = this.context!;
		const identity = this.identity;
		const operations = $state.snapshot(this.operations);
		const current = () => this.context === context && this.identity === identity && this.allowed;
		this.busy = true;
		this.error = '';
		try {
			const saved = await this.service.save(operations, this.offerings, current, async (message, conflict) => {
				this.error = message;
				if (conflict) {
					await this.reload(true);
					if (current())
						this.error = this.service.translate('participation.reloadReview');
				}
			});
			if (!saved || !current())
				return false;
			this.drafts = {};
			return true;
		}
		finally {
			if (this.context === context && this.identity === identity)
				this.busy = false;
		}
	}

	refreshAfterSave(refresh?: () => void | Promise<void>) {
		return this.service.refreshAfterSave(refresh);
	}
}
