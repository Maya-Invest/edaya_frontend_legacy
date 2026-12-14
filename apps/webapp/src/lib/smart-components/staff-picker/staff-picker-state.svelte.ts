import type { StaffPickerPort } from '$lib/application/people-picker';
import type { StaffMember } from '$lib/types/school';
import { PeoplePickerState } from '$lib/people-picker.svelte';

export class StaffPickerState extends PeoplePickerState<StaffMember> {
	constructor(ports: StaffPickerPort) {
		super(ports, true);
	}

	get staff() {
		return this.options;
	}
}
