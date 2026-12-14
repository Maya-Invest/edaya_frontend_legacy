import type { StaffPermissionFormData } from '$lib/api/staff-permission-profiles-data';

export class StaffPermissionFormDataState {
	data = $state<StaffPermissionFormData | null>(null);
	loading = $state(false);
	error = $state(false);
	private version = 0;

	constructor(private readonly loader: (schoolId: string) => Promise<StaffPermissionFormData>, private readonly identity?: () => string) {}

	reset() {
		this.version += 1;
		this.data = null;
		this.error = false;
		this.loading = false;
	}

	async load(schoolId: string) {
		this.reset();
		if (!schoolId)
			return;
		const version = this.version;
		const scope = this.identity?.();
		this.loading = true;
		try {
			const data = await this.loader(schoolId);
			if (version === this.version && scope === this.identity?.())
				this.data = data;
		}
		catch {
			if (version === this.version && scope === this.identity?.())
				this.error = true;
		}
		finally {
			if (version === this.version)
				this.loading = false;
		}
	}
}
