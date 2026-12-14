import type { GradeSubjectOption } from '$lib/api/subjects-data';
import type { ScopeBuilderDataPort } from '$lib/application/scope-builder-data';

export class ScopeBuilderDataState {
	constructor(private readonly ports: ScopeBuilderDataPort) {}

	gradeSubjects = $state<GradeSubjectOption[]>([]);
	loading = $state(false);
	private generation = 0;
	failed = $state(false);

	async load(schoolId: string, yearId: string, signal: AbortSignal) {
		const generation = ++this.generation;
		this.failed = false;
		this.loading = true;
		try {
			const subjects = await this.ports.fetchGradeSubjectOptions(schoolId, yearId || undefined, signal);
			if (generation === this.generation && !signal.aborted)
				this.gradeSubjects = subjects;
		}
		catch {
			if (generation === this.generation && !signal.aborted)
				this.failed = true;
		}
		finally {
			if (generation === this.generation)
				this.loading = false;
		}
	}

	subjectsForGrade(gradeLevelId: string) {
		return this.gradeSubjects.filter(subject => subject.gradeLevelId === gradeLevelId);
	}

	reset() {
		this.generation++;
		this.gradeSubjects = [];
		this.loading = false;
		this.failed = false;
	}
}
