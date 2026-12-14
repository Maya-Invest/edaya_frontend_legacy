import { describe, expect, test } from 'bun:test';
import type { FamilyFeedbackCampaign } from '../../src/lib/api/family-feedback-types';
import { FAMILY_FEEDBACK_STATUSES } from '../../src/lib/api/family-feedback-types';
import { familyFeedbackActionAvailable, familyFeedbackActionBlocker } from '../../src/routes/(app)/school/family-feedback/lib/family-feedback-actions';
import { familyFeedbackErrorKey } from '../../src/lib/family-feedback/errors';
import { ApiError } from '@maya-invest/edaya-api-client';

const now = Date.parse('2026-10-10T12:00:00Z');
const draft: FamilyFeedbackCampaign = {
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
	targetCount: 2,
	eligibleSlotCount: 20,
	completedSlotCount: 0,
	opensAt: '2026-10-11T12:00:00Z',
	closesAt: '2026-10-15T12:00:00Z',
};

describe('family feedback action prerequisites', () => {
	test('requires at least one class before opening or scheduling', () => {
		for (const action of ['open', 'schedule'] as const) {
			expect(familyFeedbackActionBlocker({ ...draft, classGroupIds: [], classCount: 0 }, action, now)).toBe('familyFeedback.error.classesRequired');
			expect(familyFeedbackActionBlocker(draft, action, now)).toBeUndefined();
		}
	});
	test('manual opening allows absent dates but scheduling needs both', () => {
		const campaign = { ...draft, opensAt: undefined, closesAt: undefined };
		expect(familyFeedbackActionBlocker(campaign, 'open', now)).toBeUndefined();
		expect(familyFeedbackActionBlocker(campaign, 'schedule', now)).toBe('familyFeedback.error.scheduleRequired');
	});
	test('rejects elapsed cutoff, invalid dates and reversed windows', () => {
		expect(familyFeedbackActionBlocker({ ...draft, closesAt: new Date(now).toISOString() }, 'open', now)).toBe('familyFeedback.error.closed');
		expect(familyFeedbackActionBlocker({ ...draft, closesAt: 'invalid' }, 'schedule', now)).toBe('familyFeedback.error.scheduleInvalid');
		expect(familyFeedbackActionBlocker({ ...draft, opensAt: '2026-10-20T12:00:00Z' }, 'schedule', now)).toBe('familyFeedback.error.scheduleInvalid');
	});
	test('only open campaigns close and only closed campaigns accept theme drafts', () => {
		for (const status of FAMILY_FEEDBACK_STATUSES) {
			expect(familyFeedbackActionAvailable({ ...draft, status }, 'close')).toBe(status === 'open');
			expect(familyFeedbackActionAvailable({ ...draft, status }, 'theme')).toBe(status === 'closed');
			expect(familyFeedbackActionAvailable({ ...draft, status }, 'archive')).toBe(status === 'published' || status === 'cancelled');
		}
	});
	test('blocks theme editing when comments are disabled or answers are purged', () => {
		expect(familyFeedbackActionBlocker({ ...draft, status: 'closed', allowComment: false }, 'theme', now)).toBe('familyFeedback.error.commentsDisabled');
		expect(familyFeedbackActionBlocker({ ...draft, status: 'closed', answersPurgedAt: '2026-10-09' }, 'theme', now)).toBe('familyFeedback.error.purged');
	});
	test('cannot reopen a closed campaign or publish purged answers', () => {
		expect(familyFeedbackActionBlocker({ ...draft, status: 'closed' }, 'open', now)).toBe('familyFeedback.error.lifecycle');
		expect(familyFeedbackActionBlocker({ ...draft, status: 'closed', answersPurgedAt: '2026-10-09' }, 'publish', now)).toBe('familyFeedback.error.purged');
	});
});

test('domain conflicts retain actionable error keys; unknown errors use the shared fallback', () => {
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'FAMILY_FEEDBACK_MODERATOR_CONFLICT' }))).toBe('familyFeedback.error.moderatorConflict');
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'FAMILY_FEEDBACK_CLASSES_REQUIRED' }))).toBe('familyFeedback.error.classesRequired');
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'FAMILY_FEEDBACK_TEMPLATE_IN_USE' }))).toBe('familyFeedback.error.templateInUse');
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'FAMILY_FEEDBACK_NO_TARGETS' }))).toBe('familyFeedback.error.noTargets');
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'FAMILY_FEEDBACK_COMMENTS_DISABLED' }))).toBe('familyFeedback.error.commentsDisabled');
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'SOME_OTHER_CONFLICT' }))).toBeUndefined();
	expect(familyFeedbackErrorKey(new ApiError(409, { code: 'constructor' }))).toBeUndefined();
	expect(familyFeedbackErrorKey(new Error('offline'))).toBeUndefined();
});
