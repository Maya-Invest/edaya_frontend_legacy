import type { components } from '$lib/api/schema';
import { formatDateInput } from '$lib/date/format';
import { academicYearLabelFromDates } from '$lib/onboarding/school-step-defaults';

type Schema = components['schemas'];
type Year = Schema['AcademicYear'];
type Period = Schema['AcademicPeriod'];
interface CommitOptions {
	current: () => boolean;
	successMessage?: string;
	onSuccess: () => Promise<void>;
}

export interface CalendarPort {
	identity: () => string;
	schoolId: () => string | null | undefined;
	id: () => string;
	commit: <T>(request: () => Promise<T>, options: CommitOptions) => Promise<T | null>;
	refresh: () => Promise<void>;
	readYear: (id: string) => Promise<Year>;
	readPeriod: (id: string) => Promise<Period>;
	saveYear: (year: Year) => Promise<unknown>;
	savePeriod: (period: Period) => Promise<unknown>;
	createYear: (input: Schema['CreateAcademicYearCommand']) => Promise<unknown>;
	createPeriod: (input: Schema['CreateAcademicPeriodCommand']) => Promise<unknown>;
	deleteYear: (id: string) => Promise<unknown>;
	deletePeriod: (id: string) => Promise<unknown>;
	publishYear: (id: string) => Promise<unknown>;
	publishPeriod: (id: string) => Promise<unknown>;
	archiveYear: (id: string) => Promise<unknown>;
}

export interface CalendarMutationOptions {
	successMessage?: string;
	onRefreshed?: () => void | Promise<void>;
	onRefreshFailed?: () => void;
}

export interface AcademicCalendarFields {
	shortName?: string;
	name: string;
	startDate: string;
	endDate: string;
}

export interface AcademicPeriodFields extends AcademicCalendarFields {
	type?: 'trimester' | 'semester' | 'other';
}

export function trimestersForYear(startDate: string, endDate: string, id: () => string) {
	const startYear = Number.parseInt(startDate.slice(0, 4), 10);
	const endYear = Number.parseInt(endDate.slice(0, 4), 10);
	const standard = [
		{
			id: id(),
			name: 'Trimestre 1',
			startDate,
			endDate: `${startYear}-12-19`,
		},
		{
			id: id(),
			name: 'Trimestre 2',
			startDate: `${endYear}-01-05`,
			endDate: `${endYear}-04-03`,
		},
		{
			id: id(),
			name: 'Trimestre 3',
			startDate: `${endYear}-04-20`,
			endDate,
		},
	];
	if (standard.every((period, index) => period.startDate >= startDate && period.endDate <= endDate && period.startDate <= period.endDate && (index === 0 || period.startDate > standard[index - 1]!.endDate))) {
		return standard;
	}
	const start = Date.parse(`${startDate}T00:00:00Z`);
	const days = Math.round((Date.parse(`${endDate}T00:00:00Z`) - start) / 86400000) + 1;
	const count = Math.min(3, days);
	return Array.from({ length: count }, (_, index) => ({
		id: id(),
		name: `Trimestre ${index + 1}`,
		startDate: new Date(start + Math.floor(index * days / count) * 86400000).toISOString().slice(0, 10),
		endDate: new Date(start + (Math.floor((index + 1) * days / count) - 1) * 86400000).toISOString().slice(0, 10),
	}));
}

function editedDates(current: Period | Year, fields: AcademicCalendarFields) {
	return {
		name: fields.name.trim(),
		shortName: fields.shortName ?? current.shortName,
		startDate: fields.startDate === formatDateInput(current.startDate) ? current.startDate : fields.startDate,
		endDate: fields.endDate === formatDateInput(current.endDate) ? current.endDate : fields.endDate,
	};
}

export function calendarService(port: CalendarPort) {
	function schoolId() {
		const id = port.schoolId();
		if (!id)
			throw new Error('Missing school session');
		return id;
	}

	function commit<T>(request: (guard: () => void) => Promise<T>, options?: CalendarMutationOptions) {
		const identity = port.identity();
		const current = () => identity === port.identity();
		const guard = () => {
			if (!current())
				throw new Error('Academic context changed');
		};
		return port.commit(() => request(guard), {
			current,
			successMessage: options?.successMessage,
			async onSuccess() {
				try {
					await port.refresh();
					if (current())
						await options?.onRefreshed?.();
				}
				catch (error) {
					if (current())
						options?.onRefreshFailed?.();
					throw error;
				}
			},
		});
	}

	function action(write: (id: string) => Promise<unknown>) {
		return async (id: string, options?: CalendarMutationOptions) => await commit(() => write(id), options) !== null;
	}

	return {
		refresh: port.refresh,
		createYear(startDate: string, endDate: string, options?: CalendarMutationOptions & { name?: string; shortName?: string }) {
			const id = port.id();
			const name = options?.name?.trim() || academicYearLabelFromDates(startDate, endDate);
			return commit(async (guard) => {
				const school = schoolId();
				await port.createYear({ id, schoolId: school, name, shortName: options?.shortName, startDate, endDate });
				for (const period of trimestersForYear(startDate, endDate, port.id)) {
					guard();
					await port.createPeriod({
						id: period.id,
						schoolId: school,
						academicYearId: id,
						name: period.name,
						type: 'trimester',
						startDate: period.startDate,
						endDate: period.endDate,
						isPublished: false,
					});
				}
				return id;
			}, options);
		},
		async updateYear(id: string, fields: AcademicCalendarFields, options?: CalendarMutationOptions) {
			return await commit(async (guard) => {
				const current = await port.readYear(id);
				guard();
				return port.saveYear({ ...current, ...editedDates(current, fields) });
			}, options) !== null;
		},
		async createPeriod(academicYearId: string, fields: AcademicPeriodFields, options?: CalendarMutationOptions) {
			return await commit(() => port.createPeriod({
				id: port.id(),
				schoolId: schoolId(),
				academicYearId,
				name: fields.name.trim(),
				shortName: fields.shortName,
				type: fields.type,
				startDate: fields.startDate,
				endDate: fields.endDate,
				isPublished: false,
			}), options) !== null;
		},
		async updatePeriod(id: string, fields: AcademicPeriodFields, options?: CalendarMutationOptions) {
			return await commit(async (guard) => {
				const current = await port.readPeriod(id);
				guard();
				return port.savePeriod({ ...current, ...editedDates(current, fields), type: fields.type });
			}, options) !== null;
		},
		deleteYear: action(port.deleteYear),
		deletePeriod: action(port.deletePeriod),
		publishYear: action(port.publishYear),
		publishPeriod: action(port.publishPeriod),
		archiveYear: action(port.archiveYear),
	};
}
