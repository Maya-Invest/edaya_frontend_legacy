import type { GuardianPickerPort } from '$lib/application/guardian-links';
import type { Guardian } from '$lib/types/school';

export class GuardianPickerState {
	guardians = $state<Guardian[]>([]);
	loading = $state(false);
	loaded = $state(false);

	private loadVersion = 0;
	private scope = '';

	constructor(private readonly port: GuardianPickerPort) {}

	async ensureLoaded(): Promise<void> {
		const scope = this.port.scope();
		if (this.scope !== scope) {
			this.reset();
			this.scope = scope;
		}
		if (this.loaded || this.loading) {
			return;
		}

		const version = ++this.loadVersion;
		this.loading = true;
		try {
			const schoolId = this.port.schoolId();
			if (!schoolId) {
				return;
			}
			const guardians = await this.port.list(schoolId);
			if (version !== this.loadVersion || scope !== this.port.scope()) {
				return;
			}
			this.guardians = guardians;
			this.loaded = true;
		}
		finally {
			if (version === this.loadVersion) {
				this.loading = false;
			}
		}
	}

	reset() {
		this.loadVersion += 1;
		this.guardians = [];
		this.loading = false;
		this.loaded = false;
	}
}
