import type { SubjectMatterDrawerRow } from '$lib/api/mutations/subject-matter.mutations';
import type { PageQueryRequest } from '$lib/queries/page-status';
import type { Subject } from '$lib/types/school';
import type { SubjectProgressionPort } from './application/subject-progression';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { VersionedRouteQuery } from '$lib/navigation/versioned-route-query';
import { resolvePageLoad } from '$lib/queries/page-status';
import { getContext, setContext } from 'svelte';

const SUBJECT_PROGRESSION_TAB_KEY = Symbol('config-subject-progression-tab');

export interface SubjectProgressionTabSlice {
  subjectKey: string;
  classSubjectId: string;
  catalogSubjectId: string;
  subjectId?: string;
  classGroupId: string;
  rows: SubjectMatterDrawerRow[];
  isCatalogSubject: boolean;
}

export class SubjectProgressionTabState {
	constructor(private readonly ports: SubjectProgressionPort) {}

  private readonly versionedQuery = new VersionedRouteQuery(new RouteVersionSnapshot(['subjects', 'planning']));
  invalidateIfStale = () => this.versionedQuery.invalidateIfStale();

  performSaveSubjectMatter = (...args: Parameters<SubjectProgressionPort['saveSubjectMatterMutation']>) => this.ports.saveSubjectMatterMutation(...args);

  performDeleteSubjectMatter = (...args: Parameters<SubjectProgressionPort['deleteSubjectMatterMutation']>) => this.ports.deleteSubjectMatterMutation(...args);

  slice = $state<SubjectProgressionTabSlice | null>(null);

  clear() {
    this.versionedQuery.clear();
    this.slice = null;
  }

  rowsFor(subjectKey: string): SubjectMatterDrawerRow[] {
    if (this.slice?.subjectKey !== subjectKey) {
      return [];
    }
    return this.slice.rows;
  }

  matterContextFor(subjectKey: string) {
    if (this.slice?.subjectKey !== subjectKey) {
      return null;
    }
    return {
      catalogSubjectId: this.slice.catalogSubjectId,
      subjectId: this.slice.subjectId,
      classGroupId: this.slice.classGroupId,
      classSubjectId: this.slice.classSubjectId,
    };
  }

  upsertRow(row: SubjectMatterDrawerRow) {
    if (!this.slice) {
      return;
    }
    const index = this.slice.rows.findIndex(entry => entry.id === row.id);
    this.slice = {
      ...this.slice,
      rows: index >= 0
        ? this.slice.rows.map(entry => (entry.id === row.id ? row : entry))
        : [...this.slice.rows, row].sort((left, right) => left.sequenceOrder - right.sequenceOrder),
    };
  }

  removeRow(id: string) {
    if (!this.slice) {
      return;
    }
    this.slice = {
      ...this.slice,
      rows: this.slice.rows.filter(entry => entry.id !== id),
    };
  }

  query(subject: Subject) {
    const subjectKey = subject.id;
    const isCatalogSubject = Boolean(subject.gradeLevelId);

    return this.versionedQuery.track((url: URL, request?: PageQueryRequest) => resolvePageLoad(url, {
      empty: () => ({}),
      load: async (signal) => {
        if (isCatalogSubject) {
          const loaded = await this.ports.loadCatalogSubjectMatterRows(subjectKey);
          signal.throwIfAborted();
          this.slice = {
            subjectKey,
            classSubjectId: loaded.classSubjectId,
            catalogSubjectId: loaded.catalogSubjectId,
            subjectId: loaded.subjectId,
            classGroupId: loaded.classGroupId,
            rows: loaded.rows,
            isCatalogSubject: true,
          };
          return {};
        }

        const loaded = await this.ports.loadSubjectMatterDrawerRows(subjectKey);
        signal.throwIfAborted();
        this.slice = {
          subjectKey,
          classSubjectId: subjectKey,
          catalogSubjectId: loaded.catalogSubjectId,
          subjectId: loaded.subjectId,
          classGroupId: loaded.classGroupId,
          rows: loaded.rows,
          isCatalogSubject: false,
        };
        return {};
      },
      hasItems: () => true,
      errorMessage: 'Unable to load subject progression data.',
    }, request));
  }
}

export function setSubjectProgressionTabState(state: SubjectProgressionTabState) {
  setContext(SUBJECT_PROGRESSION_TAB_KEY, state);
}

export function getSubjectProgressionTabState(): SubjectProgressionTabState {
  return getContext<SubjectProgressionTabState>(SUBJECT_PROGRESSION_TAB_KEY);
}
