import type { PickerPort } from '$lib/application/people-picker';

/** A picker retains its options only while the caller and academic scope match. */
export class PeoplePickerState<T> {
	private rows = $state<T[]>([]);
	private identity = $state('');
	private generation = 0;
	loading = $state(false);
	loaded = $state(false);

	constructor(private readonly port: PickerPort<T>, private readonly needsYear: boolean) {}

	get options() {
		return this.identity === this.port.scope().identity ? this.rows : [];
	}

	async ensureLoaded(): Promise<void> {
		const scope = this.port.scope();
		if (scope.identity !== this.identity) {
			this.reset();
			this.identity = scope.identity;
		}
		if (!scope.schoolId || (this.needsYear && !scope.academicYearId) || this.loaded || this.loading)
			return;

		const generation = ++this.generation;
		this.loading = true;
		try {
			const rows = await this.port.read(scope);
			if (generation === this.generation && scope.identity === this.port.scope().identity) {
				this.rows = rows;
				this.loaded = true;
			}
		}
		finally {
			if (generation === this.generation)
				this.loading = false;
		}
	}

	reset() {
		this.generation++;
		this.rows = [];
		this.loading = false;
		this.loaded = false;
	}
}
