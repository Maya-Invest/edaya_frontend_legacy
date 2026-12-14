import type { components } from '$lib/api/schema';
import type { ReportCardResult } from '$lib/types/report-cards';
import type { ClassReports } from '../../src/routes/(app)/classes/[classId]/report-cards/application/reports';
import type { StudentReports } from '../../src/routes/(app)/school/students/application/reports';
import type { StudentDetailHost } from '../../src/routes/(app)/school/students/lib/student-detail-host';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';

const { ReportCardsPageState } = await import('../../src/routes/(app)/classes/[classId]/report-cards/report-cards-page.svelte');
const { StudentReportCardTabState } = await import('../../src/routes/(app)/school/students/[[id]]/(tabs)/report-card/student-report-card-tab.svelte');

const base: ReportCardResult = {
	id: 'r', studentId: 's', schoolId: 'school', classId: 'class', academicPeriodId: 'p', gradeLevelId: 'grade',
	academicYearId: 'y', gradeScaleId: 'scale', version: 2, reportConfigurationRevision: 4, gradingPolicyRevision: 5,
	status: 'generated', sectionResults: [],
};
const now = '2026-12-13T12:00:00.000Z';
function roster(ids: string[], nextCursor: string | null = null): components['schemas']['ClassReportRosterResponse'] {
	return {
		items: ids.map(studentId => ({ studentId, studentName: studentId, photoUrl: null, report: null })),
		matchedPupils: ids.length, nextCursor, missingGrading: false, missingValues: false,
		totals: { generatedCount: 0, publishedCount: 0, commentFilledCount: 0, remainingFields: 0 },
	};
}
function environment() {
	const effects: string[] = [];
	const state = { actor: 'teacher', period: 'p', url: new URL('https://app.test/classes/class/report-cards/r') };
	const port = {
		now: () => now, nextId: testClock().id,
		identity: () => state.actor, period: () => state.period,
		versions: () => ({ capture: () => new Map(), markLoaded() {}, isStale: () => false, hasLoaded: () => false }),
		mutate: (<T>(options: Parameters<typeof executeMutation<T>>[0]) => executeMutation(options, {
			bump: key => effects.push(key), success: text => effects.push(text), error: text => effects.push(text), translate: key => key,
		})),
	};
	return { effects, state, port };
}
function classroom(overrides: Partial<ClassReports>) {
	const { effects, state, port } = environment();
	const page = new ReportCardsPageState(() => state.url, fakePort<ClassReports>({
		...port, name: async () => 'Noa', roster: async () => roster([]), unavailable: () => false, ...overrides,
	}));
	return { page, state, effects };
}

test('roster translates generated to draft, retries the same cursor, deduplicates and resets on new filters', async () => {
	const queries: components['schemas']['ClassReportRosterQuery'][] = [];
	const { page, state } = classroom({ roster: async (input) => {
		queries.push(input);
		if (queries.length === 2)
			throw new Error('offline');
		return input.cursor ? roster(['a', 'b']) : roster(['a'], 'next');
	} });
	state.url.search = '?status=generated&q=Noa';
	await page.refreshList();
	expect(queries[0]).toMatchObject({ q: 'Noa', status: 'draft', classGroupId: 'class', periodId: 'p' });
	await page.list.more();
	expect(page.list.failed).toBe('more');
	await page.list.more();
	expect(queries[2]).toEqual(queries[1]);
	expect(page.list.current?.items.map(row => row.id)).toEqual(['a','b']);
	state.url.search = '?status=draft';
	expect(page.list.current).toBeUndefined();
	await page.refreshList();
	expect(page.list.current?.items).toEqual([]);
	expect(queries).toHaveLength(3);
	page.dispose();
});

test('late detail loads for the same drawer cannot replace a newer revision, persist after logout or populate a disposed store', async () => {
	const first = deferred<ReportCardResult>();
	const last = deferred<ReportCardResult>();
	const reads = [first.promise, Promise.resolve(base), last.promise];
	const { page, state } = classroom({ detail: () => reads.shift()! });
	const signal = new AbortController().signal;
	const previous = page.loadDetail(signal);
	expect(await page.loadDetail(signal)).toBe(true);
	first.resolve({ ...base, version: 1 });
	expect(await previous).toBe(false);
	expect(page.selected?.version).toBe(2);
	expect(page.studentFor('s')?.name).toBe('Noa');
	state.actor = '';
	expect(page.selected).toBeUndefined();
	state.actor = 'new';
	const late = page.loadDetail(signal);
	page.dispose();
	last.resolve(base);
	expect(await late).toBe(false);
	expect(page.selected).toBeUndefined();
});

test('only explicit review can publish a revision and it uses the original id and the revised policy, draft and template versions', async () => {
	const sent: unknown[] = [];
	const { page, effects } = classroom({
		detail: async () => ({ ...base, status: 'published', revisedDraft: { ...base, id: 'revision', version: 8, gradingPolicyRevision: 11, reportConfigurationRevision: 12 } }),
		publish: async command => sent.push(command),
	});
	expect(await page.publishResult({ resultId: 'r' })).toBe(false);
	expect(sent).toHaveLength(0);
	expect(await page.publishResult({ resultId: 'r', reviewedRevision: true, successMessage: 'published' })).toBe(true);
	expect(sent).toEqual([{ id: 'r', studentId: 's', periodId: 'p', reviewedGradingRevision: 11, reviewedDraftVersion: 8, reviewedReportConfigurationRevision: 12, publishedAt: now }]);
	expect(effects).toEqual(['reportCards','published']);
	page.dispose();
});

test('a class retry fetches only reports still missing after a partial failure', async () => {
	const pending = new Set(['a','b','c']);
	const sent: string[] = [];
	const { page } = classroom({
		roster: async input => roster(input.status === 'none' ? [...pending] : []),
		generate: async input => {
			sent.push(input.id);
			if (sent.length === 2)
				throw new Error('conflict');
			pending.delete(input.studentId);
		},
	});
	expect(await page.generateForClass({ classId: 'class' })).toBeNull();
	expect(await page.generateForClass({ classId: 'class' })).toBe(2);
	expect(sent).toEqual(['rcr-a-p','rcr-b-p','rcr-b-p','rcr-c-p']);
	page.dispose();
});

test('duplicate generation is suppressed and changing period stops remaining reports and success feedback', async () => {
	const wait = deferred<void>();
	const started = deferred<void>();
	const sent: string[] = [];
	const { page, state, effects } = classroom({
		roster: async () => roster(['a','b']),
		generate: async ({ studentId }) => { sent.push(studentId); started.resolve(); await wait.promise; },
	});
	const task = page.generateForClass({ classId: 'class', successMessage: 'done' });
	await started.promise;
	expect(await page.generateForClass({ classId: 'class' })).toBeNull();
	state.period = 'summer';
	wait.resolve();
	expect(await task).toBeNull();
	expect(sent).toEqual(['a']);
	expect(effects).toEqual([]);
	page.dispose();
});

test('published exports send 50 items at a time with unique request ids, final feedback only, and stop after a change of actor', async () => {
	const batches: Parameters<ClassReports['issueBatch']>[0][] = [];
	const { page, state } = classroom({
		published: async () => Array.from({ length: 51 }, (_, i) => ({ id: String(i), studentId: 's'+i })),
		issueBatch: async batch => {
			batches.push(batch);
			if (batches.length === 3)
				state.actor = 'other';
			return {};
		},
	});
	await page.exportPublished('class','done');
	await page.exportPublished('class','done');
	expect(batches.map(x => x.items.length)).toEqual([50,1,50]);
	expect(batches.map(x => x.successMessage)).toEqual([undefined,'done',undefined]);
	expect(new Set(batches.flatMap(x => x.items.map(i => i.requestId))).size).toBe(101);
	page.dispose();
});

function pupil(overrides: Partial<StudentReports>) {
	const { state, effects, port } = environment();
	const host = fakePort<StudentDetailHost>({ findStudent: () => undefined });
	const page = new StudentReportCardTabState(() => host, fakePort<StudentReports>({
		...port, allowed: () => true, any: () => true, periods: () => [], year: () => 'y', message: key => key,
		student: async () => ({ results: [base], raw: [] }), annual: async () => [], ...overrides,
	}));
	return { page, state, effects, url: new URL('https://app.test/school/students/s/report-card') };
}

test('student reports clear cached results on denial and cannot publish after a scope change', async () => {
	let allowed = true;
	const { page, state, url } = pupil({ allowed: () => allowed });
	const read = page.query();
	expect((await read(url)).status).toBe('ready');
	expect(page.reportCardResultsFor('s')).toHaveLength(1);
	state.actor = 'second';
	expect(page.reportCardResultsFor('s')).toHaveLength(0);
	expect(await page.publishReportCard({ studentId: 's', periodId: 'p', resultId: 'r' })).toBe(false);
	allowed = false;
	expect((await read(url)).status).toBe('denied');
	expect(page.annual.isCurrent('s')).toBe(false);
	page.clear();
});

test('annual aggregation preserves weights and cannot refresh, repeat or notify once the student view closes', async () => {
	const pending = deferred<void>();
	const sent: unknown[] = [];
	const { page, effects } = pupil({
		generate: async command => { sent.push(command); await pending.promise; },
	});
	page.annual.seed('s', []);
	const selection = { studentId: 's', targetId: 'year', sourceIds: ['p','q'], weights: { p: 2, q: 1 } };
	const saving = page.annual.generate(selection);
	expect(await page.annual.generate(selection)).toBe(false);
	page.clear();
	pending.resolve();
	expect(await saving).toBe(false);
	expect(effects).toEqual([]);
	expect(sent).toEqual([{ id: '00000000-0000-4000-8000-000000000001', studentId: 's', periodId: 'year', generatedAt: now, aggregation: { source: 'report_cards', sourcePeriodIds: ['p','q'], periodWeightsByPeriodId: { p: 2, q: 1 } } }]);
});

test('homeroom comment rejection preserves the displayed version and request identity on retry', async () => {
	const sent: unknown[] = [];
	const { page } = classroom({ writeHomeroom: async input => { sent.push(input); return sent.length === 2; } });
	const comment = { resultId: base.id, expectedVersion: base.version!, teacherComment: 'Well done', requestId: 'stable' };
	expect(await page.performWriteHomeroomReportComment(comment)).toBe(false);
	expect(await page.performWriteHomeroomReportComment(comment)).toBe(true);
	expect(sent).toEqual([comment, comment]);
	page.dispose();
});
