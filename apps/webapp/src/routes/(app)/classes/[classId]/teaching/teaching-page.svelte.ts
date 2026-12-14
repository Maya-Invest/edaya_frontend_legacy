import type { EntityVersionKey } from '$lib/entity-versions.svelte';
import type { Subject } from '$lib/types/school';
import type { TeachingDirectory } from './application/teaching';
import type { TeachingPageSlice } from './lib/teaching-helpers';
import { RouteVersionSnapshot } from '$lib/navigation/route-version-snapshot';
import { getContext, setContext } from 'svelte';
import { subjectOfferings } from './application/teaching';
import {
  emptyTeachingSlice,
  overallClassProgress,
  subjectProgress,
  teachingClassIdFromUrl,
  teachingDetailIdFromUrl,
} from './lib/teaching-helpers';
import { loadTeachingSlice, queryTeachingListPage } from './lib/teaching-queries';

const TEACHING_VERSION_FAMILIES = ['subjects', 'planning', 'teachers', 'staff'] as const satisfies readonly EntityVersionKey[];

const TEACHING_PAGE_STATE_KEY = Symbol('teaching-page-state');

export type { TeachingPageSlice };

export class TeachingPageState {
  private generation = 0;
  private refreshVersion = 0;
  private readonly performSetClassSubjectOffered;
  readonly onLoadParticipationRevisions;
  readonly onLoadCategories;
  readonly performUpdateSubject;
  readonly performCreateSubjectForClass;
  readonly performCreateSchedule;
  readonly performRequestDocumentIssuance;

  slice = $state<TeachingPageSlice | null>(null);

  private readonly versions = new RouteVersionSnapshot(TEACHING_VERSION_FAMILIES);

  constructor(private readonly getUrl: () => URL, private readonly directory: TeachingDirectory) {
    this.performSetClassSubjectOffered = subjectOfferings(directory, () => this.identity());
    this.onLoadParticipationRevisions = directory.revisions;
    this.onLoadCategories = directory.categories;
    this.performUpdateSubject = directory.update;
    this.performCreateSubjectForClass = directory.create;
    this.performCreateSchedule = directory.schedule;
    this.performRequestDocumentIssuance = directory.document;
  }

  private identity() {
    return JSON.stringify([this.generation, this.directory.identity(), teachingClassIdFromUrl(this.getUrl())]);
  }

  applySlice(classId: string, data: Partial<Omit<TeachingPageSlice, 'classId'>>) {
    this.slice = { ...emptyTeachingSlice(classId), ...data, classId };
    this.versions.markLoaded();
  }

  seed(classId: string, data: Partial<Omit<TeachingPageSlice, 'classId'>>) {
    this.applySlice(classId, data);
  }

  clear() {
    this.generation++;
    this.slice = null;
  }

  get selectedId() {
    return teachingDetailIdFromUrl(this.getUrl());
  }

  get selected() {
    const classId = teachingClassIdFromUrl(this.getUrl());
    if (!classId) {
      return undefined;
    }
    return this.selectedSubject(classId, this.selectedId);
  }

  subjectsFor(classId: string) {
    return this.slice?.classId === classId ? this.slice.subjects : [];
  }

  subjectProgress(subject: Subject) {
    if (this.slice?.classId !== subject.classId) {
      return 0;
    }
    return subjectProgress(subject);
  }

  overallProgress(classId: string) {
    if (this.slice?.classId !== classId) {
      return 0;
    }
    return overallClassProgress(this.slice.subjects);
  }

  selectedSubject(classId: string, subjectId?: string) {
    if (!subjectId || this.slice?.classId !== classId) {
      return undefined;
    }
    return this.slice.subjects.find(subject => subject.id === subjectId);
  }

  appendSubject(subject: Subject) {
    if (!this.slice || this.slice.classId !== subject.classId) {
      return;
    }
    this.slice = {
      ...this.slice,
      subjects: [...this.slice.subjects, subject].sort((left, right) =>
        left.name.localeCompare(right.name, 'fr'),
      ),
    };
  }

  async toggleOffering(subject: Subject, successMessage: string, classId?: string) {
    const isOffered = !(subject.isOffered ?? true);
    const expectedParticipationRevision = subject.participationRevision ?? 0;
    const ok = await this.performSetClassSubjectOffered({
      classSubjectId: subject.id,
isOffered,
expectedParticipationRevision,
successMessage,
    });
    if (!ok)
      return;
    this.patchSubject(subject.id, { isOffered, participationRevision: expectedParticipationRevision + 1 });
    if (classId)
      await this.refreshSlice(classId);
  }

  patchSubject(id: string, patch: Partial<Subject>) {
    if (!this.slice) {
      return;
    }
    this.slice = {
      ...this.slice,
      subjects: this.slice.subjects.map(subject =>
        subject.id === id ? { ...subject, ...patch } : subject,
      ),
    };
  }

  removeSubject(id: string) {
    if (!this.slice) {
      return;
    }
    this.slice = {
      ...this.slice,
      subjects: this.slice.subjects.filter(subject => subject.id !== id),
    };
  }

  queryListPage() {
    return queryTeachingListPage(this.directory);
  }

  async refreshSlice(classId: string) {
    const scope = this.identity();
    const version = ++this.refreshVersion;
    const data = await loadTeachingSlice(this.directory, classId);
    if (scope === this.identity() && version === this.refreshVersion && teachingClassIdFromUrl(this.getUrl()) === classId)
      this.applySlice(classId, data);
  }

  async invalidateIfStale() {
    if (!this.versions.hasLoaded() || !this.versions.isStale()) {
      return;
    }
    const classId = this.slice?.classId ?? teachingClassIdFromUrl(this.getUrl());
    if (!classId) {
      return;
    }
    await this.refreshSlice(classId);
  }

  async deleteSubject(input: {
    classSubjectId: string;
    successMessage?: string;
  }): Promise<boolean> {
    const scope = this.identity();
    const previous = this.slice?.subjects.find(subject => subject.id === input.classSubjectId);
    const result = await this.directory.mutate({
      current: () => this.identity() === scope,
      request: () => this.directory.remove(input.classSubjectId),
      successMessage: input.successMessage,
      versionKeys: ['subjects', 'planning', 'teachers', 'staff'],
      apply: () => {
        this.removeSubject(input.classSubjectId);
      },
      rollback: () => {
        if (previous && !this.slice?.subjects.some(subject => subject.id === previous.id)) {
          this.appendSubject(previous);
        }
      },
    });
    return result !== null;
  }
}

export function setTeachingPageState(state: TeachingPageState) {
  setContext(TEACHING_PAGE_STATE_KEY, state);
}

export function getTeachingPageState() {
  return getContext<TeachingPageState>(TEACHING_PAGE_STATE_KEY);
}
