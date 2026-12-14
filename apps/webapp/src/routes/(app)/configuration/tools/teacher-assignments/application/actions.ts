import type { components } from '$lib/api/schema';

type TeacherAssignment = components['schemas']['TeacherAssignment'];

interface AssignmentList {
	assignments: TeacherAssignment[];
	upsertAssignment: (row: TeacherAssignment) => void;
	removeAssignment: (id: string) => void;
}

interface AssignmentCommands {
	assign: (row: TeacherAssignment) => Promise<unknown>;
	remove: (id: string) => Promise<unknown>;
	mutate: (options: {
		request: () => Promise<unknown>;
		apply: () => void;
		rollback: () => void;
		successMessage?: string;
		versionKeys: ['teachers'];
	}) => Promise<unknown>;
}

export function createTeacherAssignmentActions(port: AssignmentCommands) {
	async function saveTeacherAssignmentOnHub(
		state: AssignmentList,
		input: {
			assignment: TeacherAssignment;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.assignments.find(row => row.id === input.assignment.id);

		const result = await port.mutate({
			request: () => port.assign(input.assignment),
			apply: () => state.upsertAssignment(input.assignment),
			rollback: () => {
				if (previous) {
					state.upsertAssignment(previous);
				}
				else {
					state.removeAssignment(input.assignment.id);
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	async function deleteTeacherAssignmentOnHub(
		state: AssignmentList,
		input: {
			id: string;
			successMessage?: string;
		},
	): Promise<boolean> {
		const previous = state.assignments.find(row => row.id === input.id);

		const result = await port.mutate({
			request: () => port.remove(input.id),
			apply: () => state.removeAssignment(input.id),
			rollback: () => {
				if (previous) {
					state.upsertAssignment(previous);
				}
			},
			successMessage: input.successMessage,
			versionKeys: ['teachers'],
		});

		return result !== null;
	}

	return { saveTeacherAssignmentOnHub, deleteTeacherAssignmentOnHub };
}
