import { afterEach, expect, mock, test } from 'bun:test';
import { ApiError } from '@maya-invest/edaya-api-client';
import type { FamilyFeedbackCampaign, FamilyFeedbackCampaignDetail, FamilyFeedbackTarget } from '../../src/lib/api/family-feedback-types';
import type { CampaignPort } from '../../src/routes/(app)/school/family-feedback/application/campaigns';
import { deferred, fakePort, testClock } from '@edaya/web-testing';
import { campaignService } from '../../src/routes/(app)/school/family-feedback/application/campaigns';
import { feedbackCommit } from '../../src/lib/adapters/feedback-mutation';
import { executeMutation } from '../../src/lib/api/mutations/execute-mutation';

const { FamilyFeedbackPageState } = await import('../../src/routes/(app)/school/family-feedback/family-feedback-page.svelte');

const session = { authUserId: 'account', userId: 'staff', schoolId: 'school' };
const errors: string[] = [];
let requests = 0;
let reads = 0;
let command: () => Promise<FamilyFeedbackCampaign>;
let read: () => Promise<FamilyFeedbackCampaignDetail | null>;
let themeCommand: () => Promise<FamilyFeedbackTarget>;

const commit = feedbackCommit(options => executeMutation(options, {
	bump: () => {},
	success: () => {},
	error: message => errors.push(message),
	translate: key => key,
}), key => key);

const initial: FamilyFeedbackCampaignDetail = {
	id: 'campaign',
	title: 'Term 1 Feedback',
	status: 'draft',
	academicYearId: 'year',
	academicPeriodId: 'period',
	templateId: 'tpl-1',
	templateTitle: 'Standard Template',
	allowComment: true,
	classGroupIds: ['class-1'],
	classCount: 1,
	targetCount: 1,
	eligibleSlotCount: 15,
	completedSlotCount: 0,
	targets: [
		{
			id: 'target-1',
			campaignId: 'campaign',
			classGroupId: 'class-1',
			classSubjectId: 'cs-1',
			teacherAssignmentId: 'ta-1',
			teacherId: 'teacher-1',
			subjectId: 'sub-1',
			classNameSnapshot: '6e A',
			subjectNameSnapshot: 'Mathematics',
			teacherNameSnapshot: 'Ms. Ada',
			eligibleSlotCount: 15,
			completedSlotCount: 0,
			commentCount: 2,
			hasSnapshot: false,
			canModerate: true,
		},
	],
};

function page(campaign = initial, overrides: Partial<CampaignPort> = {}) {
	const service = campaignService(fakePort<CampaignPort>({
		identity: () => session.schoolId,
		context: () => ({ academicYearId: 'year', lang: 'en' }),
		translate: key => key,
		now: testClock().now,
		commit,
		list: async () => ({ items: [], total: 0, nextCursor: null }),
		canModerate: () => true,
		saveTheme: async () => {
			requests++;
			return themeCommand();
		},
		writer: () => ({
			transition: async () => {
				requests++;
				return command();
			},
			update: async () => { throw new Error('Unexpected update'); },
			read: async () => {
				reads++;
				return read();
			},
		}),
		...overrides,
	}));
	const state = new FamilyFeedbackPageState(() => new URL('http://localhost/school/family-feedback/campaign/setup'), {
		...service,
		versions: { capture: () => new Map(), markLoaded() {}, hasLoaded: () => false, isStale: () => false },
	});
	state.appendCampaign(structuredClone(campaign));
	return { state, current: () => state.selected! };
}

afterEach(() => {
	requests = 0;
	reads = 0;
	errors.length = 0;
	session.schoolId = 'school';
	read = async () => null;
});

test('missing classes and scheduled close are blocked without sending a command', async () => {
	const p = page({ ...initial, classGroupIds: [], classCount: 0 });
	expect(await p.state.openCampaign('campaign')).toBe(false);
	expect(errors).toEqual(['familyFeedback.error.classesRequired']);
	expect(await page({ ...initial, status: 'scheduled' }).state.closeCampaign('campaign')).toBe(false);
	expect(requests).toBe(0);
});

test('a successful opening updates the visible status with one command', async () => {
	const p = page();
	command = async () => ({ ...initial, status: 'open' });
	read = async () => ({ ...initial, status: 'open' });
	expect(await p.state.openCampaign('campaign')).toBe(true);
	expect(p.current().status).toBe('open');
	expect(requests).toBe(1);
});

test('domain conflict refreshes for review and preserves the specific reason', async () => {
	const p = page();
	command = async () => {
		throw new ApiError(409, { code: 'FAMILY_FEEDBACK_NO_TARGETS' });
	};
	read = async () => ({ ...initial, targetCount: 0 });
	expect(await p.state.openCampaign('campaign')).toBe(false);
	expect(errors).toEqual(['familyFeedback.error.noTargets']);
	expect(p.current().targetCount).toBe(0);
	expect(requests).toBe(1);
	expect(reads).toBe(1);
});

test('stale lifecycle is refreshed without retrying the opening', async () => {
	const p = page();
	command = async () => {
		throw new ApiError(409, { code: 'FAMILY_FEEDBACK_LIFECYCLE_INVALID' });
	};
	read = async () => ({ ...initial, status: 'closed' });
	expect(await p.state.openCampaign('campaign')).toBe(false);
	expect(p.current().status).toBe('closed');
	expect(requests).toBe(1);
	expect(errors).toEqual(['familyFeedback.error.lifecycle']);
});

test('failed refresh retains the original reason and failed commands do not produce a success', async () => {
	const p = page();
	command = async () => {
		throw new ApiError(409, { code: 'FAMILY_FEEDBACK_NO_ELIGIBLE_SLOTS' });
	};
	read = async () => {
		throw new Error('offline');
	};
	expect(await p.state.openCampaign('campaign')).toBe(false);
	expect(p.current().status).toBe('draft');
	expect(errors).toEqual(['familyFeedback.error.noEligibleSlots']);
	expect(requests).toBe(1);
});

test('late success cannot update a different school', async () => {
	const p = page();
	command = async () => {
		session.schoolId = 'other';
		return { ...initial, status: 'open' };
	};
	await p.state.openCampaign('campaign');
	expect(p.state.selected).toBeUndefined();
	session.schoolId = 'school';
	expect(p.current().status).toBe('draft');
});

test('late conflict refresh cannot update a different school', async () => {
	const p = page();
	command = async () => {
		throw new ApiError(409, { code: 'FAMILY_FEEDBACK_LIFECYCLE_INVALID' });
	};
	read = async () => {
		session.schoolId = 'other';
		return { ...initial, status: 'closed' };
	};
	await p.state.openCampaign('campaign');
	expect(p.state.selected).toBeUndefined();
	session.schoolId = 'school';
	expect(p.current().status).toBe('draft');
	expect(requests).toBe(1);
});

test('network failure preserves campaign and does not issue a refresh or retry', async () => {
	const p = page();
	command = async () => {
		throw new Error('offline');
	};
	expect(await p.state.openCampaign('campaign')).toBe(false);
	expect(p.current().status).toBe('draft');
	expect(requests).toBe(1);
	expect(reads).toBe(0);
});

test('saving a per-target theme draft patches the matching target', async () => {
	const p = page({ ...initial, status: 'closed' });
	themeCommand = async () => ({
		...initial.targets[0]!,
		themeDraft: 'Clear explanations and timely feedback.',
	});
	expect(await p.state.saveThemeDraft({
		campaignId: 'campaign',
		targetId: 'target-1',
		themeDraft: 'Clear explanations and timely feedback.',
	})).toBe(true);
	expect(p.current().targets[0]?.themeDraft).toBe('Clear explanations and timely feedback.');
	expect(requests).toBe(1);
});

test('a later moderation request wins even for the same target, and a lost grant cannot expose private comments', async () => {
	const comment = { id: 'private', comment: 'Examples', createdAt: '2026-12-13' };
	const held = deferred<typeof comment[]>();
	let allowed = true;
	const comments = mock(async () => [comment]);
	const { state } = page(initial, { comments, canModerate: () => allowed });
	comments.mockImplementationOnce(() => held.promise);
	const pending = state.loadComments(initial.id, 'target-1');
	expect(state.commentsStatus).toBe('loading');
	await state.loadComments(initial.id, 'target-1');
	held.resolve([]);
	await pending;
	expect(state.comments).toEqual([comment]);
	const inFlight = state.loadComments(initial.id, 'target-1');
	allowed = false;
	await inFlight;
	expect(state.commentsStatus).toBe('ready');
	expect(state.comments).toEqual([]);
	await state.loadComments(initial.id, 'target-1');
	expect(comments).toHaveBeenCalledTimes(3);
});

test('closing the route while a campaign is opening suppresses the follow-up read and success', async () => {
	const pending = deferred<FamilyFeedbackCampaign>();
	command = () => pending.promise;
	const { state } = page();
	const result = state.openCampaign(initial.id);
	state.dispose();
	pending.resolve({ ...initial, status: 'open' });
	expect(await result).toBe(false);
	expect(reads).toBe(0);
	expect(state.selected).toBeUndefined();
	expect(requests).toBe(1);
});

test('preview normalizes empty fields, keeps a campaign scoped request and ignores an old year', async () => {
	let identity = 'school:year';
	const preview = mock(async () => ({ campaignId: 'campaign', classCount: 1, targetCount: 1, eligibleStudentCount: 1, eligibleSlotCount: 1, completedSlotCount: 0, warnings: [], blockers: [] }));
	const { state } = page(initial, { preview, identity: () => identity });
	expect((await state.previewAudience({ templateId: '', academicPeriodId: '' }))?.classCount).toBe(1);
	expect(preview).toHaveBeenCalledWith({ academicYearId: 'year', templateId: undefined, academicPeriodId: undefined }, undefined);
	const previous = state.previewAudience({ campaignId: 'campaign' });
	identity = 'school:next';
	expect(await previous).toBeNull();
	expect(preview).toHaveBeenLastCalledWith({ campaignId: 'campaign', academicYearId: undefined, templateId: undefined, academicPeriodId: undefined }, undefined);
});

test('results are read after closure, recover on retry and drop a delayed result after teardown', async () => {
	const results = mock(async () => ({ campaignId: initial.id, status: 'closed' as const, targets: [], allowComment: true }));
	const { state } = page(initial, { results });
	await state.loadAggregates(initial.id);
	expect(results).not.toHaveBeenCalled();
	state.appendCampaign({ ...initial, status: 'closed' });
	results.mockRejectedValueOnce(new Error('offline'));
	await state.loadAggregates(initial.id);
	expect(state.aggregateStatus).toBe('error');
	await state.loadAggregates(initial.id);
	expect(state.aggregate?.campaignId).toBe(initial.id);
	const late = state.loadAggregates(initial.id);
	state.dispose();
	await late;
	expect(state.aggregate).toBeUndefined();
});

test('campaign options do not query without a year and an old denial cannot clear a newer response', async () => {
	let year: string | undefined;
	const options = mock(async () => ({ templates: [], classGroups: [] }));
	const { state } = page(initial, {
		context: () => ({ academicYearId: year, lang: 'en' }),
		denied: error => error === 'forbidden',
		options,
	});
	const { signal } = new AbortController();
	await state.loadOptions(signal);
	expect(options).not.toHaveBeenCalled();
	expect(state.optionsStatus).toBe('ready');
	year = 'year';
	const held = deferred<{ templates: never[]; classGroups: never[] }>();
	options.mockImplementationOnce(() => held.promise);
	const older = state.loadOptions(signal);
	await state.loadOptions(signal);
	held.reject('forbidden');
	await older;
	expect(state.optionsStatus).toBe('ready');
	options.mockRejectedValueOnce('forbidden');
	await state.loadOptions(signal);
	expect(state.optionsStatus).toBe('denied');
	expect(state.options).toBeUndefined();
	state.dispose();
});

test('campaign creation requires a year and separates the notice from the command payload', async () => {
	let year: string | undefined;
	const create = mock(async () => initial);
	const { state } = page(initial, {
		context: () => ({ academicYearId: year, lang: 'en' }),
		error: key => errors.push(key),
		create,
	});
	const input = { title: 'Review', templateId: 'template', classGroupIds: ['class'] };
	expect(await state.createCampaign(input)).toBeNull();
	expect(errors).toEqual(['dataState.errorDescription']);
	expect(create).not.toHaveBeenCalled();
	year = 'year';
	expect(await state.createCampaign({ ...input, academicPeriodId: '', successMessage: 'Saved' })).toBe(initial.id);
	expect(create).toHaveBeenCalledWith({ ...input, academicYearId: year, academicPeriodId: undefined });
	state.dispose();
});

test('campaign settings and dates are updated together and keep the selected campaign after rejection', async () => {
	const requests: unknown[] = [];
	const p = page(initial, { writer: () => ({
		update: async input => { requests.push(input); throw new Error('offline'); },
		read: async () => initial,
		transition: async () => { throw new Error('Unexpected transition'); },
	}) });
	const input = { id: initial.id, title: 'Revised', classGroupIds: ['new-class'], opensAt: '2027-01-01', closesAt: '2027-02-01' };
	expect(await p.state.updateCampaign({ ...input, successMessage: 'Saved' })).toBe(false);
	expect(requests).toEqual([input]);
	expect(p.current().title).toBe(initial.title);
	p.state.dispose();
});
