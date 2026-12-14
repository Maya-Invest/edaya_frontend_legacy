import type { components } from '$lib/api/schema';
import type { SchoolYearEvent } from '$lib/types/school';

type ApiCalendarEvent = components['schemas']['CalendarEvent'];
type ApiKind = ApiCalendarEvent['kind'];
type ApiScopeKind = ApiCalendarEvent['scopeKind'];

export const UI_TO_API_KIND: Record<SchoolYearEvent['type'], ApiKind> = {
	holiday: 'holiday',
	vacation: 'break',
	closure: 'other',
	ceremony: 'event',
};

export function defaultBlocksTimetable(type: SchoolYearEvent['type']): boolean {
	return type !== 'ceremony';
}

export function resolveIsNonSchoolDay(type: SchoolYearEvent['type'], blocksTimetable: boolean): boolean {
	if (type === 'ceremony') {
		return false;
	}
	return blocksTimetable;
}

function scopeFromUi(scope: SchoolYearEvent['scope']): { scopeKind: ApiScopeKind; scopeId?: string | null } {
	if (scope === 'all') {
		return { scopeKind: 'school', scopeId: null };
	}
	const classGroupId = scope[0];
	return { scopeKind: 'class_group', scopeId: classGroupId ?? null };
}

export function calendarSavePayload(
	existing: ApiCalendarEvent,
	updates: {
		title: string;
		description: string;
		startDate: string;
		endDate: string;
		startTime?: string | null;
		endTime?: string | null;
		location?: string | null;
		type: SchoolYearEvent['type'];
		scope: SchoolYearEvent['scope'];
		blocksTimetable: boolean;
	},
): ApiCalendarEvent {
	const { scopeKind, scopeId } = scopeFromUi(updates.scope);
	return {
		id: existing.id,
		schoolId: existing.schoolId,
		academicYearId: existing.academicYearId,
		title: updates.title,
		description: updates.description,
		startDate: updates.startDate,
		endDate: updates.endDate,
		startTime: updates.startTime || null,
		endTime: updates.endTime || null,
		location: updates.location || null,
		kind: UI_TO_API_KIND[updates.type],
		isNonSchoolDay: resolveIsNonSchoolDay(updates.type, updates.blocksTimetable),
		scopeKind,
		scopeId: scopeKind === 'school' ? null : scopeId,
		createdAt: existing.createdAt,
	};
}
