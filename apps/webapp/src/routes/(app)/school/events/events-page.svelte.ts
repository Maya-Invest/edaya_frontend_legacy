import type { EventPort, eventService, NewIncident } from '$lib/application/incidents';
import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { Incident, Student } from '$lib/types/school';
import { ListFiltersState } from '$lib/list/list-filters-state.svelte';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { incidentDetailIdFromUrl } from './lib/event-selectors';
import { readEventsListFilters, writeEventsListFilters } from './lib/events-list-filters';
import { querySchoolEventsPage } from './lib/events-queries';

export interface EventsDependencies {
    service: ReturnType<typeof eventService>;
    replace: (href: string) => void;
}

const EVENTS_VERSION_FAMILIES = ['incidents', 'students'] as const satisfies readonly EntityVersionKey[];
const EVENTS_PAGE_STATE_KEY = Symbol('events-page-state');
export class EventsPageState {
    private get service() { return this.dependencies.service; }
    get lessonScope() { return this.service.identity(); }
    private generation = 0;
    private refreshGeneration = 0;

    loadIncidentLessons(input: Parameters<EventPort['lessons']>[0], signal: AbortSignal) {
        return this.service.lessons(input, signal);
    }

    involvements = $state<Awaited<ReturnType<EventPort['involvements']>>>([]);
    sanctions = $state<Awaited<ReturnType<EventPort['sanctions']>>>([]);
    detailLoading = $state(false);
    private detailGeneration = 0;
    async refreshDetail(incidentId: string) {
        const generation = ++this.detailGeneration;
        this.detailLoading = true;
        const scope = this.lessonScope;
        const names = new SvelteMap(this.students.map(student => [student.id, student.name]));
        try {
            const { involvements, sanctions } = await this.service.detail(incidentId, names);
            if (generation === this.detailGeneration && incidentId === this.selectedId && scope === this.lessonScope) {
                this.involvements = involvements;
                this.sanctions = sanctions;
            }
        }
        finally {
            if (generation === this.detailGeneration)
                this.detailLoading = false;
        }
    }

    queryDetail = (url: URL) => resolvePageLoad(url, {
        empty: () => ({}),
        load: async () => {
            const id = incidentDetailIdFromUrl(url);
            if (id) {
                const generation = this.generation;
                const scope = this.lessonScope;
                await this.ensureDrawerSelection(id);
                if (generation === this.generation && scope === this.lessonScope && this.selectedId === id)
                    await this.refreshDetail(id);
            }
            return {};
        },
        hasItems: () => true,
    });

    loadIncidentResolution = (id: string) => this.service.resolution(id);

    takeOverIncident(incidentId: string) {
        return this.service.takeOver(incidentId, () => this.refreshSlice());
    }

    incidents = $state<Incident[]>([]);
    students = $state<Student[]>([]);
    readonly filters: ListFiltersState<{
        q: string;
        class: string;
        category: string;
        severity: string;
        status: string;
    }>;

    private readonly versions = new RouteVersionSnapshot(EVENTS_VERSION_FAMILIES);
    constructor(private readonly getUrl: () => URL, private readonly dependencies: EventsDependencies) {
        this.filters = new ListFiltersState({
            getUrl,
            write: writeEventsListFilters,
            goto: dependencies.replace,
            manualDisposal: true,
        }, () => readEventsListFilters(getUrl()));
    }

    dispose() {
        this.generation++;
        this.detailGeneration++;
        this.refreshGeneration++;
        this.filters.dispose();
        this.incidents = [];
        this.students = [];
        this.involvements = [];
        this.sanctions = [];
        this.detailLoading = false;
    }

    get selectedId() {
        return incidentDetailIdFromUrl(this.getUrl());
    }

    get selected() {
        const id = this.selectedId;
        if (!id) {
            return undefined;
        }
        return this.findIncident(id);
    }

    findIncident(id: string): Incident | undefined {
        return this.incidents.find(incident => incident.id === id);
    }

    seed(data: {
        incidents: Incident[];
        students: Student[];
    }) {
        this.refreshGeneration++;
        this.incidents = data.incidents;
        this.students = data.students;
        this.versions.markLoaded();
    }

    appendIncident(incident: Incident) {
        this.incidents = [incident, ...this.incidents.filter(entry => entry.id !== incident.id)];
    }

    removeIncident(id: string) {
        this.incidents = this.incidents.filter(incident => incident.id !== id);
    }

    restoreIncident(previous: Incident) {
        this.incidents = this.incidents.map(incident => incident.id === previous.id ? previous : incident);
    }

    patchIncident(id: string, patch: Partial<Incident>) {
        this.incidents = this.incidents.map(incident => incident.id === id ? { ...incident, ...patch } : incident);
    }

    async refreshSlice(signal?: AbortSignal) {
        const generation = ++this.refreshGeneration;
        const scope = this.lessonScope;
        const data = await this.service.list();
        signal?.throwIfAborted();
        if (generation === this.refreshGeneration && scope === this.lessonScope)
            this.seed(data);
    }

    async invalidateIfStale() {
        if (!this.versions.hasLoaded() || !this.versions.isStale()) {
            return;
        }
        await this.refreshSlice();
    }

    queryListPage() {
        return querySchoolEventsPage(this);
    }

    async ensureDrawerSelection(incidentId: string) {
        if (this.findIncident(incidentId))
            return true;
        const generation = this.generation;
        const scope = this.lessonScope;
        const incident = await this.service.read(incidentId);
        if (!incident || generation !== this.generation || scope !== this.lessonScope)
            return false;
        this.appendIncident(incident);
        return true;
    }

    createIncident(input: NewIncident) {
        return this.service.create(this, input);
    }

    updateIncident(input: Parameters<EventsDependencies['service']['update']>[1]) {
        return this.service.update(this, input);
    }

    resolveIncidentWithOutcomes(input: Parameters<EventsDependencies['service']['resolve']>[1]) {
        return this.service.resolve(this, input);
    }

    deleteIncident(id: string, options?: { successMessage?: string }) {
        return this.service.remove(this, id, options);
    }
}
export function setEventsPageState(state: EventsPageState) {
    setContext(EVENTS_PAGE_STATE_KEY, state);
}
export function getEventsPageState(): EventsPageState {
    return getContext<EventsPageState>(EVENTS_PAGE_STATE_KEY);
}
