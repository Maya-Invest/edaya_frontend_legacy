import type { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import type { ClassAttendanceMode, PlanningEvent, SchoolYearEvent } from '$lib/types/school';
import type { TimetablePageSlice } from '../lib/timetable-helpers';
import type { PlanningSurfacePermission } from '../planning-surface';

interface Range { startDate: string; endDate: string }
export interface TimetablePort {
	members: (classId: string, signal: AbortSignal) => Promise<{ studentIds: string[] }>;
	identity: () => string;
	ready: () => boolean;
	yearRange: () => Range;
	periodRange: () => Range;
	versions: () => Pick<RouteVersionSnapshot, 'capture' | 'markLoaded' | 'hasLoaded' | 'isStale'>;
	load: (classId: string, signal?: AbortSignal) => Promise<TimetablePageSlice>;
	calendar: (fallback: SchoolYearEvent[], signal: AbortSignal) => Promise<SchoolYearEvent[]>;
	cancel: (event: Pick<PlanningEvent, 'id' | 'kind' | 'title'>, options?: {
		successMessage?: string;
		current?: () => boolean;
		apply?: () => void;
		rollback?: () => void;
		onSuccess?: () => void | Promise<void>;
	}) => Promise<boolean>;
}

export interface PlanningAccess {
	navigate: (href: string, options: { replaceState?: boolean; keepFocus: boolean; noScroll: boolean }) => void;
	attendancePath: (classId: string) => string;
	replace: (href: string) => void;
	open: (href: string, parent: string) => void;
	currentHref: (url: URL) => string;
	ready: () => boolean;
	mode: (classId: string) => ClassAttendanceMode | undefined;
	allowed: (permission: PlanningSurfacePermission | 'ATTENDANCE_RECORD', classId: string) => boolean;
	issue: (request: { templateKey: 'class-timetable.v1'; sourceId: string; classGroupId: string; successMessage: string }) => Promise<unknown>;
}
