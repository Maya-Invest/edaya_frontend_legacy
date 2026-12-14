import type { ReferenceCatalogPort } from '$lib/application/reference-catalog';
import type { PageQueryRequest } from '$lib/queries/page-status';
import { listAllEntityPages } from '$lib/api/entity-list-filters';
import { listPageHasItems, resolvePageLoad } from '$lib/queries/page-status';

export type ReferenceCatalogueKind = 'academicDisciplines' | 'placementStatuses' | 'staffRoles';
export interface ReferenceOption {
    id: string;
    schoolId: string;
    shortName?: string;
    label: string;
    isActive: boolean;
}
export class ReferenceCatalogState {
    rows = $state<ReferenceOption[]>([]);
    busy = $state(false);
    constructor(private readonly ports: ReferenceCatalogPort, readonly kind: ReferenceCatalogueKind) {
    }

    async load(signal?: AbortSignal) {
        const schoolId = this.ports.authSession.schoolId;
        if (!schoolId) {
            this.rows = [];
            return [];
        }
        const rows = this.kind === 'academicDisciplines'
            ? (await listAllEntityPages(query => this.ports.listAcademicDisciplines(query), { baseQuery: { schoolId } })).map(row => ({ ...row, label: row.name }))
            : this.kind === 'placementStatuses'
                ? (await listAllEntityPages(query => this.ports.listPlacementStatuses(query), { baseQuery: { schoolId } })).map(row => ({ ...row, label: row.name }))
                : (await listAllEntityPages(query => this.ports.listStaffRoles(query), { baseQuery: { schoolId } })).map(row => ({ ...row, label: row.name }));
        signal?.throwIfAborted();
        if (schoolId !== this.ports.authSession.schoolId)
            return [];
        this.rows = rows;
        return rows;
    }

    query = (url: URL, request?: PageQueryRequest) => resolvePageLoad(url, { empty: () => ({ rows: [] }), hasItems: listPageHasItems, load: async signal => ({ rows: await this.load(signal) }) }, request);
    async save(input: {
        id?: string;
        shortName?: string;
        label: string;
        isActive: boolean;
    }) {
        this.busy = true;
        try {
            const id = input.id ?? this.ports.newId();
            const value = await this.ports.runMutation<unknown>(() => this.kind === 'academicDisciplines'
                ? this.ports.configureAcademicDiscipline({ id, shortName: input.shortName, name: input.label, isActive: input.isActive })
                : this.kind === 'placementStatuses'
                    ? this.ports.configurePlacementStatus({ id, shortName: input.shortName, name: input.label, isActive: input.isActive })
                    : this.ports.configureStaffRole({ id, shortName: input.shortName, name: input.label, isActive: input.isActive }), { versionKeys: ['subjects', 'teachers', 'students', 'staff'] });
            if (value === null)
                return false;
            await this.load();
            return true;
        }
        finally {
            this.busy = false;
        }
    }

    async remove(id: string) {
        this.busy = true;
        try {
            const value = await this.ports.runMutation<unknown>(() => this.kind === 'academicDisciplines'
                ? this.ports.deleteAcademicDisciplines({ id })
                : this.kind === 'placementStatuses'
                    ? this.ports.deletePlacementStatuses({ id })
                    : this.ports.deleteStaffRoles({ id }), { versionKeys: ['subjects', 'students', 'teachers', 'staff'] });
            if (value === null)
                return false;
            await this.load();
            return true;
        }
        finally {
            this.busy = false;
        }
    }
}
