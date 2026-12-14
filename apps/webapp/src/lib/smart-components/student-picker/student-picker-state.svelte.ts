import type { StudentPickerPort } from '$lib/application/people-picker';
import type { Student } from '$lib/types/school';
import { PeoplePickerState } from '$lib/people-picker.svelte';

export class StudentPickerState extends PeoplePickerState<Student> {
	constructor(ports: StudentPickerPort) {
		super(ports, false);
	}

	get students() {
		return this.options;
	}
}
