import type { AppShellData } from '$lib/api/shell-data';
import type { Lang } from '$lib/i18n/dictionaries';
import type { AcademicPeriod, AcademicYear, ClassNode, GradeLevel, PeriodDefinition, School } from '$lib/types/school';
import type { Readable } from 'svelte/store';
import { academicScopeIdentity, nextAcademicScopeGeneration } from '$lib/academic/academic-scope';
import { buildClassHierarchy } from '$lib/academic/hierarchy';
import { resolveAcademicPeriodId, selectableAcademicPeriods } from '$lib/academic/period-selection';
import { toCanonicalCatalogText } from '$lib/i18n/catalog-label';
import {
	localizeAcademicPeriod,
	localizeClassNode,
	localizeGradeLevel,
	localizePeriodDefinition,
} from '$lib/i18n/catalog-view';

const STORAGE_YEAR = 'edaya:yearId';
const STORAGE_PERIOD = 'edaya:periodId';

function clone<T>(value: T): T {
	return structuredClone(value);
}

interface AcademicEffects {
	browser: boolean;
	lang: Readable<Lang>;
	readPreference: (kind: 'session', key: string) => string | null;
	writePreference: (kind: 'session', key: string, value: string | null) => void;
	invalidate: () => void;
}

export class AcademicContext {
	private unsubscribe?: () => void;
	connect() {
		if (this.unsubscribe) {
			return;
		}
		if (this.effects.browser) {
			this.hydrateSelection();
		}
		this.unsubscribe = this.effects.lang.subscribe((value) => {
			this.uiLang = value;
		});
	}

	dispose() {
		if (!this.unsubscribe) {
			return;
		}
		this.unsubscribe();
		this.unsubscribe = undefined;
		const previous = this.scopeIdentity();
		this.dropCatalog();
		this.yearId = '';
		this.periodId = '';
		this.schoolScopeId = '';
		this.notifyScopeChange(previous);
	}

	years = $state<AcademicYear[]>([]);
	uiLang = $state<Lang>('fr');
	canonicalPeriods = $state<AcademicPeriod[]>([]);
	canonicalClasses = $state<ClassNode[]>([]);
	canonicalGradeLevels = $state<GradeLevel[]>([]);
	canonicalPeriodDefinitions = $state<PeriodDefinition[]>([]);
	schools = $state<School[]>([]);
	studentCount = $state(0);
	guardianCount = $state(0);
	staffCount = $state(0);
	teacherCount = $state(0);
	academicReady = $state(false);
	shellReady = $state(false);
	shellFailed = $state(false);
	shellSections = $state<Partial<Record<import('$lib/api/shell-data').ShellSection, 'loading' | 'ready' | 'error'>>>({});
	yearId = $state('');
	periodId = $state('');
	schoolScopeId = $state('');
	/** Bumped when school/year/period identity changes so PageQuery cannot reuse loadedKey. */
	scopeGeneration = $state(0);

	periods = $derived(this.canonicalPeriods.map(period => localizeAcademicPeriod(period, this.uiLang)));
	classes = $derived(this.canonicalClasses.map(node => localizeClassNode(node, this.uiLang)));
	gradeLevels = $derived(this.canonicalGradeLevels.map(level => localizeGradeLevel(level, this.uiLang)));
	periodDefinitions = $derived(
		this.canonicalPeriodDefinitions.map(definition => localizePeriodDefinition(definition, this.uiLang)),
	);

	constructor(private readonly effects: AcademicEffects) {
		this.connect();
	}

	private hydrateSelection() {
		const storedYear = this.effects.readPreference('session', this.yearStorageKey())
			?? (this.schoolScopeId ? this.effects.readPreference('session', STORAGE_YEAR) : null);
		const storedPeriod = this.effects.readPreference('session', this.periodStorageKey())
			?? (this.schoolScopeId ? this.effects.readPreference('session', STORAGE_PERIOD) : null);
		if (storedYear) {
			this.yearId = storedYear;
		}
		if (storedPeriod) {
			this.periodId = storedPeriod;
		}
	}

	private persistSelection() {
		if (!this.effects.browser) {
			return;
		}
		this.effects.writePreference('session', this.yearStorageKey(), this.yearId);
		this.effects.writePreference('session', this.periodStorageKey(), this.periodId);
	}

	savedSchoolYear(schoolId: string) {
		return this.effects.readPreference('session', this.yearStorageKey(schoolId));
	}

	private yearStorageKey(schoolId = this.schoolScopeId): string {
		return schoolId ? `${STORAGE_YEAR}:${schoolId}` : STORAGE_YEAR;
	}

	private periodStorageKey(): string {
		return this.schoolScopeId ? `${STORAGE_PERIOD}:${this.schoolScopeId}` : STORAGE_PERIOD;
	}

	setSchoolScope(schoolId: string) {
		if (!schoolId || this.schoolScopeId === schoolId) {
			return;
		}
		const previous = this.scopeIdentity();
		this.schoolScopeId = schoolId;
		this.yearId = '';
		this.periodId = '';
		if (this.effects.browser) {
			this.hydrateSelection();
		}
		this.notifyScopeChange(previous);
	}

	hierarchy = $derived(buildClassHierarchy(this.classes, this.gradeLevels));

	publishedYears = $derived(this.years.filter(y => y.status === 'published'));

	publishedPeriods = $derived(this.periods.filter(p => p.status === 'published'));

	year = $derived(this.years.find(y => y.id === this.yearId) ?? this.years[0]);

	periodsForYear = $derived(this.periods.filter(p => p.academicYearId === this.yearId));

	selectablePeriodsForYear = $derived(selectableAcademicPeriods(this.periods, this.yearId));

	period = $derived(this.selectablePeriodsForYear.find(p => p.id === this.periodId));

	publishedPeriodsForYear = $derived(
		this.publishedPeriods.filter(p => p.academicYearId === this.yearId),
	);

	gradeLevelById(id: string): GradeLevel | undefined {
		return this.gradeLevels.find(g => g.id === id);
	}

	periodDefinitionById(id: string): PeriodDefinition | undefined {
		return this.periodDefinitions.find(p => p.id === id);
	}

	periodDefinitionsForYear(yearId: string): PeriodDefinition[] {
		const dayOrder: Record<PeriodDefinition['dayOfWeek'], number> = {
			monday: 0,
			tuesday: 1,
			wednesday: 2,
			thursday: 3,
			friday: 4,
			saturday: 5,
			sunday: 6,
		};
		return this.periodDefinitions
			.filter(p => p.academicYearId === yearId)
			.sort((a, b) => {
				const byDay = dayOrder[a.dayOfWeek] - dayOrder[b.dayOfWeek];
				return byDay !== 0 ? byDay : a.order - b.order;
			});
	}

	upsertPeriodDefinition(def: PeriodDefinition) {
		const canonical = { ...clone(def), label: toCanonicalCatalogText(def.label) };
		const index = this.canonicalPeriodDefinitions.findIndex(entry => entry.id === canonical.id);
		if (index === -1) {
			this.canonicalPeriodDefinitions = [...this.canonicalPeriodDefinitions, canonical];
			return;
		}
		const next = [...this.canonicalPeriodDefinitions];
		next[index] = canonical;
		this.canonicalPeriodDefinitions = next;
	}

	removePeriodDefinition(id: string) {
		this.canonicalPeriodDefinitions = this.canonicalPeriodDefinitions.filter(entry => entry.id !== id);
	}

	setYear(id: string) {
		const previous = this.scopeIdentity();
		this.yearId = id;
		this.syncPeriodToYear();
		this.persistSelection();
		this.notifyScopeChange(previous);
	}

	setPeriod(id: string) {
		if (!this.selectablePeriodsForYear.some(period => period.id === id)) {
			return;
		}
		const previous = this.scopeIdentity();
		this.periodId = id;
		this.persistSelection();
		this.notifyScopeChange(previous);
	}

	/** Year/period chosen during onboarding — validated against the next shell catalog. */
	applyOnboardingSelection(yearId: string, periodId: string) {
		const previous = this.scopeIdentity();
		if (yearId) {
			this.yearId = yearId;
		}
		if (periodId) {
			this.periodId = periodId;
		}
		this.persistSelection();
		this.notifyScopeChange(previous);
	}

	resolveSelectionForApi(): { academicYearId: string; academicPeriodId: string } | null {
		const academicYearId = this.resolveAcademicYearIdForApi() ?? '';
		const academicPeriodId = resolveAcademicPeriodId(this.periods, academicYearId, this.periodId);
		if (!academicYearId || !academicPeriodId) {
			return null;
		}
		return { academicYearId, academicPeriodId };
	}

	/** Year id for structure mutations — ignores stale sessionStorage from another school. */
	resolveAcademicYearIdForApi(): string | null {
		if (this.yearId && this.years.some(year => year.id === this.yearId)) {
			return this.yearId;
		}
		const published = this.years.find(year => year.status === 'published');
		return published?.id ?? this.years[0]?.id ?? null;
	}

	private syncPeriodToYear() {
		const periodId = resolveAcademicPeriodId(this.periods, this.yearId, this.periodId);
		if (periodId !== this.periodId) {
			this.periodId = periodId;
			this.persistSelection();
		}
	}

	init(years: AcademicYear[], periods: AcademicPeriod[], classes: ClassNode[]) {
		this.years = years;
		this.canonicalPeriods = periods;
		this.canonicalClasses = classes;

		if (years.length > 0 && !years.some(y => y.id === this.yearId)) {
			const activeYear = years.find(y => y.status === 'published') ?? years[0];
			if (activeYear) {
				this.setYear(activeYear.id);
			}
		}
		else {
			const previous = this.scopeIdentity();
			this.syncPeriodToYear();
			this.notifyScopeChange(previous);
		}
	}

	initAcademic(catalog: Pick<AppShellData, 'schools' | 'academicYears' | 'academicPeriods'>) {
		this.schools = clone(catalog.schools);
		this.init(catalog.academicYears, catalog.academicPeriods, this.canonicalClasses);
		this.academicReady = true;
	}

	initFromShell(shell: AppShellData) {
		this.shellFailed = false;
		this.academicReady = true;
		this.schools = clone(shell.schools);
		this.canonicalGradeLevels = clone(shell.gradeLevels);
		this.canonicalPeriodDefinitions = clone(shell.periodDefinitions);
		this.studentCount = shell.studentCount;
		this.guardianCount = shell.guardianCount;
		this.staffCount = shell.staffCount;
		this.teacherCount = shell.teacherCount;
		this.init(shell.academicYears, shell.academicPeriods, shell.classes);
		this.shellReady = true;
	}

	updateSchool(school: School) {
		const index = this.schools.findIndex(entry => entry.id === school.id);
		if (index === -1) {
			this.schools = [...this.schools, school];
			return;
		}
		const next = [...this.schools];
		next[index] = school;
		this.schools = next;
	}

	reset() {
		const previous = this.scopeIdentity();
		this.clearShellCatalog();
		this.yearId = '';
		this.periodId = '';
		this.schoolScopeId = '';
		if (this.effects.browser) {
			this.effects.writePreference('session', STORAGE_YEAR, null);
			this.effects.writePreference('session', STORAGE_PERIOD, null);
		}
		this.notifyScopeChange(previous);
	}

	private scopeIdentity(): string {
		return academicScopeIdentity(this.schoolScopeId, this.yearId, this.periodId);
	}

	private notifyScopeChange(previous: string) {
		const next = nextAcademicScopeGeneration(previous, this.scopeIdentity(), this.scopeGeneration);
		if (!next.changed) {
			return;
		}
		this.scopeGeneration = next.generation;
		this.effects.invalidate();
	}

	/** Clears loaded catalog data without wiping year/period selection (e.g. before shell reload). */
	clearShellCatalog() {
		this.dropCatalog();
		if (this.effects.browser && !this.yearId) {
			this.hydrateSelection();
		}
	}

	private dropCatalog() {
		this.years = [];
		this.canonicalPeriods = [];
		this.canonicalClasses = [];
		this.canonicalGradeLevels = [];
		this.canonicalPeriodDefinitions = [];
		this.schools = [];
		this.studentCount = 0;
		this.guardianCount = 0;
		this.staffCount = 0;
		this.teacherCount = 0;
		this.shellReady = false;
		this.shellSections = {};
		this.academicReady = false;
		this.shellFailed = false;
	}
}
