import type { components } from '$lib/api/schema';
import type { GradeScale } from '$lib/types/report-cards';

type Command = components['schemas']['ConfigureGradeScaleCommand'];
type Saved = components['schemas']['GradeScale'];
export type ConfigureScale = Omit<Command, 'requestId'>;

export interface GradeScalePort {
	schoolId: () => string;
	id: () => string;
	list: (schoolId: string) => Promise<GradeScale[]>;
	denied: (error: unknown) => boolean;
	configure: (command: Command) => Promise<Saved>;
	map: (row: Saved) => GradeScale;
	commit: (request: () => Promise<Saved>, current: () => boolean, updated: (result: Saved) => void) => Promise<Saved | null>;
}

export function gradeScaleService(port: GradeScalePort) {
	return {
		async load() {
			const school = port.schoolId();
			if (!school)
				return { scales: [] };
			try {
				return { scales: await port.list(school) };
			}
			catch (error) {
				if (port.denied(error))
					return { scales: [] };
				throw error;
			}
		},
		async configure(input: ConfigureScale, current: () => boolean, apply: (saved: GradeScale | null) => void) {
			const saved = await port.commit(
				() => port.configure({ ...input, requestId: port.id() }),
				current,
				(row) => {
					if (current())
						apply(input.action === 'delete' ? null : port.map(row));
				},
			);
			return current() && saved !== null;
		},
	};
}
