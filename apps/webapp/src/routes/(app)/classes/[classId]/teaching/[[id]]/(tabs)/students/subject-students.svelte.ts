import type { components } from '$lib/api/schema';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { EnrollmentEditorContext } from '$lib/subjects/enrollment-editor';
import type { SubjectStudentsPort } from './application/subject-students';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { resolvePageLoad } from '$lib/queries/page-status';
import { subjectRosterCandidates } from './application/subject-students';

export class SubjectStudentsState {
	constructor(private readonly ports: SubjectStudentsPort) {}

	loadCandidates = (context: EnrollmentEditorContext) => subjectRosterCandidates(this.ports, context);
	private readonly versioned = new VersionedRouteQuery(new RouteVersionSnapshot(['subjectEnrollments', 'enrollments', 'subjects']));
	invalidateIfStale = () => this.versioned.invalidateIfStale();
	roster = $state<components['schemas']['ClassSubjectRosterResponse'] | null>(null);

	query(classSubjectId: string) {
		return this.versioned.track((url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const at = url.searchParams.get('rosterAt') ?? this.ports.now();
				const roster = await this.ports.getClassSubjectRoster({ classSubjectId, at });
				signal.throwIfAborted();
				this.roster = roster;
				return {};
			},
			hasItems: () => true,
		}, request));
	}
}
