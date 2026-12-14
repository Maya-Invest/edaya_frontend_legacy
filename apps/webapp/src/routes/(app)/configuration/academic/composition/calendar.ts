import type { CalendarDependencies } from '../academic-page.svelte';
import { academicContext } from '$lib/academic/context.svelte';
import { refreshAppShellData, runMutation } from '$lib/api/mutations/run-mutation';
import { getBrowserSchoolClient } from '$lib/api/school-client';
import { bootstrapAppShell } from '$lib/auth/bootstrap-app';
import { authSession } from '$lib/auth/session.svelte';
import { appGoto } from '$lib/navigation/app-navigation';
import { calendarService } from '../application/calendar';

export function composeCalendar(): CalendarDependencies {
	return {
		years: () => academicContext.years.map(year => year.id),
		year: () => academicContext.yearId,
		replace: (href: string) => appGoto(href, { replaceState: true, keepFocus: true, noScroll: true }),
		load: async () => {
			await bootstrapAppShell();
			return { yearCount: academicContext.years.length };
		},
		calendar: calendarService({
			identity: () => JSON.stringify([authSession.authUserId, authSession.userId, authSession.subjectId, authSession.schoolId, academicContext.yearId, authSession.grants]),
			schoolId: () => authSession.schoolId,
			id: () => crypto.randomUUID(),
			commit: (request, options) => runMutation(request, { ...options, versionKeys: ['school', 'subjectEnrollments', 'planning', 'evaluations', 'reportCards'] }),
			refresh: refreshAppShellData,
			readYear: id => getBrowserSchoolClient().entities.academicYears.get(id),
			readPeriod: id => getBrowserSchoolClient().entities.academicPeriods.get(id),
			saveYear: data => getBrowserSchoolClient().entities.academicYears.save(data),
			savePeriod: data => getBrowserSchoolClient().entities.academicPeriods.save(data),
			createYear: data => getBrowserSchoolClient().commands.createAcademicYear(data),
			createPeriod: data => getBrowserSchoolClient().commands.createAcademicPeriod(data),
			deleteYear: id => getBrowserSchoolClient().entities.academicYears.delete({ id }),
			deletePeriod: id => getBrowserSchoolClient().entities.academicPeriods.delete({ id }),
			publishYear: academicYearId => getBrowserSchoolClient().commands.publishAcademicYear({ academicYearId }),
			publishPeriod: academicPeriodId => getBrowserSchoolClient().commands.publishAcademicPeriod({ academicPeriodId }),
			archiveYear: academicYearId => getBrowserSchoolClient().commands.archiveAcademicYear({ academicYearId }),
		}),
	};
}
