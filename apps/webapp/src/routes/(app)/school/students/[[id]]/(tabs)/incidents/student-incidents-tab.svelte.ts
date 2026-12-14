import type { DocumentActions } from '$lib/application/document-issuance';
import type { incidentService } from '$lib/application/incidents';
import type { Incident } from '$lib/types/school';
import type { PageQueryRequest } from '../../../lib/student-page-status';
import { studentDetailIdFromPathname } from '$lib/api/student-detail-url';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { getContext, setContext } from 'svelte';
import { resolveStudentPageLoad } from '../../../lib/student-page-status';
import { summarizeStudentIncidents } from './student-incidents-tab.selectors';

export { summarizeStudentIncidents };

const STUDENT_INCIDENTS_TAB_KEY = Symbol('student-incidents-tab');

type IncidentKind = 'positive' | 'minor_infraction' | 'major_infraction' | 'emergency';

export interface StudentIncidentsTabSlice {
	studentId: string;
	incidents: Incident[];
}

export type StudentIncidentsTabSeed = Partial<Omit<StudentIncidentsTabSlice, 'studentId'>>;

function emptySlice(studentId: string): StudentIncidentsTabSlice {
	return { studentId, incidents: [] };
}

export class StudentIncidentsTabState {
	private readonly versionedQuery = new VersionedRouteQuery(new RouteVersionSnapshot(['incidents', 'students']));
	invalidateIfStale = () => this.versionedQuery.invalidateIfStale();

	slice = $state<StudentIncidentsTabSlice | null>(null);

	private generation = 0;

	constructor(readonly performRequestDocumentIssuance: DocumentActions['issue'], private readonly service: ReturnType<typeof incidentService>) {}

	clear() {
		this.generation++;
		this.versionedQuery.clear();
		this.slice = null;
	}

	seed(studentId: string, data: StudentIncidentsTabSeed) {
		this.generation++;
		if (!this.slice || this.slice.studentId !== studentId) {
			this.slice = { ...emptySlice(studentId), ...data, studentId };
			return;
		}
		this.slice = { ...this.slice, ...data, studentId };
	}

	private forStudent(studentId: string) {
		return this.slice?.studentId === studentId ? this.slice : null;
	}

	incidentsSummaryFor(studentId: string) {
		const incidents = (this.forStudent(studentId)?.incidents ?? [])
			.filter(incident => incident.involvedStudentIds.includes(studentId));
		return summarizeStudentIncidents(incidents);
	}

	appendIncident(incident: Incident) {
		if (!this.slice) {
			return;
		}
		this.slice = {
			...this.slice,
			incidents: [...this.slice.incidents, incident],
		};
	}

	removeIncident(id: string) {
		if (!this.slice) {
			return;
		}
		this.slice = {
			...this.slice,
			incidents: this.slice.incidents.filter(incident => incident.id !== id),
		};
	}

	query() {
		return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolveStudentPageLoad(url, {
			empty: () => ({}),
			load: async (signal) => {
				const studentId = studentDetailIdFromPathname(url.pathname);
				if (!studentId) {
					return {};
				}

				const generation = ++this.generation;
				const scope = this.service.identity();
				const { incidents } = await this.service.list();
				signal.throwIfAborted();
				if (generation !== this.generation || scope !== this.service.identity())
					return {};
				this.seed(studentId, {
					incidents: incidents.filter(incident =>
						incident.involvedStudentIds.includes(studentId) || incident.studentId === studentId,
					),
				});
				return {};
			},
			hasItems: () => true,
		}, request));
	}

	async recordIncident(input: {
		schoolId: string;
		studentId: string;
		classGroupId?: string;
		title: string;
		description: string;
		kind: IncidentKind;
		successMessage?: string;
	}): Promise<boolean> {
		return await this.service.create(this, input) !== null;
	}
}

export function setStudentIncidentsTabState(state: StudentIncidentsTabState) {
	setContext(STUDENT_INCIDENTS_TAB_KEY, state);
}

export function getStudentIncidentsTabState() {
	return getContext<StudentIncidentsTabState>(STUDENT_INCIDENTS_TAB_KEY);
}
