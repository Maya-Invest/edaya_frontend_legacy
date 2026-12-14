import type { SchoolRaw } from '$lib/api/school-data';
import type { School } from '$lib/types/school';
import type { SchoolPageSlice } from '../lib/school-helpers';

export type SchoolIssuanceAssetPurpose
	= | 'school.logo'
		| 'school.crest'
		| 'school.stamp'
		| 'school.signature';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BYTES = 1_048_576;

function storageKey(purpose: SchoolIssuanceAssetPurpose): string {
	return `edaya.school-issuance-asset.${purpose}`;
}

export type SchoolSettings = Partial<Pick<SchoolRaw, | 'name'
	| 'shortName'
	| 'timeZone'
	| 'financeCurrency'
	| 'city'
	| 'country'
	| 'issuingName'
	| 'postalAddress'
	| 'phone'
	| 'email'
	| 'schoolCode'
	| 'publicBrandingPurposes'
	| 'enforceScheduleConflicts'
	| 'timetableEnforceWorkloadFulfillment'
	| 'timetableExcludeBreakSlots'
	| 'timetableMinDayGapSameSubject'
	| 'timetablePreferredPeriodDefinitionIds'
	| 'timetableAllowUnassignedTeacherPlacements'
	| 'timetableUseHomeroomTeacherFallback'
	| 'timetableGenerationMode'
	| 'timetableMinPeriodSpan'
	| 'timetableMaxPeriodSpan'>> & { successMessage?: string };
interface Asset { purpose: SchoolIssuanceAssetPurpose; successMessage?: string }
interface Intent {
	attachmentId: string;
	storageKey: string;
	uploadUrl: string;
	headers?: Record<string, string>;
}
interface Metadata {
	purpose: SchoolIssuanceAssetPurpose;
	fileName: string;
	mimeType: string;
	sizeBytes: number;
}
interface Complete extends Metadata {
	id: string;
	schoolId: string;
	ownerKind: 'school';
	ownerId: string;
	storageKey: string;
	status: 'ready';
}

export interface SchoolSettingsPort {
	identity: () => string;
	schoolId: () => string | null;
	read: () => Promise<SchoolPageSlice>;
	periods: (schoolId: string) => Promise<{ id: string; name: string; startTime: string; endTime: string }[]>;
	save: (schoolId: string, patch: Record<string, unknown>) => Promise<{ raw: SchoolRaw; school: School }>;
	publish: (school: School) => void;
	stored: (key: string) => string | undefined;
	persist: (key: string, value: string) => void;
	intent: (input: Metadata & { attachmentId?: string }) => Promise<Intent>;
	put: (url: string, headers: Record<string, string>, file: File) => Promise<void>;
	complete: (input: Complete) => Promise<unknown>;
	remove: (purpose: SchoolIssuanceAssetPurpose) => Promise<unknown>;
	commit: <T>(options: {
		request: () => Promise<T>;
		current: () => boolean;
		successMessage?: string;
		onSuccess: (result: T) => void;
	}) => Promise<T | null>;
	asset: (request: () => Promise<unknown>, current: () => boolean, successMessage?: string) => Promise<unknown | null>;
}

export function schoolSettings(port: SchoolSettingsPort) {
	let disposed = false;
	function capture() {
		const scope = port.identity();
		return () => !disposed && scope === port.identity();
	}
	return {
		capture,
		dispose() { disposed = true; },
		read: () => port.read(),
		async periods(id: string) {
			const rows = await port.periods(id);
			return rows.map(row => ({ id: row.id, label: `${row.name} · ${row.startTime}–${row.endTime}` }));
		},
		async save(id: string, input: SchoolSettings, apply: (data: SchoolPageSlice) => void) {
			const { successMessage, ...fields } = input;
			const patch = Object.fromEntries(Object.entries(fields)
				.filter(([, value]) => value !== undefined)
				.map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
			const result = await port.commit({
				current: capture(),
				request: () => port.save(id, patch),
				successMessage,
				onSuccess: (saved) => {
					port.publish(saved.school);
					apply(saved);
				},
			});
			return result !== null;
		},
		async upload({ purpose, file, successMessage }: Asset & { file: File }) {
			if (!ALLOWED_TYPES.has(file.type))
				throw new Error('Unsupported image type');
			if (file.size > MAX_BYTES)
				throw new Error('Image is larger than 1 MiB');
			const schoolId = port.schoolId();
			if (!schoolId)
				return false;
			const current = capture();
			const result = await port.asset(async () => {
				const key = storageKey(purpose);
				const stored = port.stored(key);
				const metadata = { purpose, fileName: file.name, mimeType: file.type, sizeBytes: file.size };
				const intent = await port.intent({ ...metadata, ...(stored ? { attachmentId: stored } : {}) });
				if (!current())
					return null;
				port.persist(key, intent.attachmentId);
				await port.put(intent.uploadUrl, intent.headers ?? { 'Content-Type': file.type }, file);
				if (!current())
					return null;
				await port.complete({
					id: intent.attachmentId,
					schoolId,
					ownerKind: 'school',
					ownerId: schoolId,
					storageKey: intent.storageKey,
					status: 'ready',
					...metadata,
				});
				return intent.attachmentId;
			}, current, successMessage);
			return result !== null;
		},
		async remove({ purpose, successMessage }: Asset) {
			return await port.asset(() => port.remove(purpose), capture(), successMessage) !== null;
		},
	};
}
export type SchoolSettingsService = ReturnType<typeof schoolSettings>;
