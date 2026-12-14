import type { components } from '$lib/api/schema';
import type { PermissionCatalogEntry } from '$lib/api/staff-permission-assignments-data';
import type { StaffPermissionFormModalPort } from '$lib/application/staff-permission-form-modal';

export class StaffPermissionFormModalState {
	constructor(private readonly ports: StaffPermissionFormModalPort) {}

  previewAssignment(input: components['schemas']['StaffPermissionAssignmentConfigCommand']) {
    return this.ports.runMutation(() => this.ports.assignStaffPermission({ ...input, previewOnly: true }));
  }

	createStaffPermissionAssignmentPayload = (...args: Parameters<StaffPermissionFormModalPort['createStaffPermissionAssignmentPayload']>) => this.ports.createStaffPermissionAssignmentPayload(...args);
	saveStaffPermissionAssignmentMutation = (...args: Parameters<StaffPermissionFormModalPort['saveStaffPermissionAssignmentMutation']>) => this.ports.saveStaffPermissionAssignmentMutation(...args);

	catalog = $state<PermissionCatalogEntry[]>([]);
	loading = $state(false);
	loaded = $state(false);

	private loadVersion = 0;

	async ensureLoaded(): Promise<void> {
		if (this.loaded || this.loading) {
			return;
		}

		const version = ++this.loadVersion;
		this.loading = true;
		try {
			const entries = await this.ports.loadPermissionCatalog();
			if (version !== this.loadVersion) {
				return;
			}
			this.catalog = entries;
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
		this.catalog = [];
		this.loading = false;
		this.loaded = false;
	}
}
