import type { FamilyFeedbackTemplate } from '$lib/api/family-feedback-types';
import type { FeedbackRoutePort } from '$lib/application/family-feedback';
import { feedbackSession } from '$lib/application/family-feedback';

type Create = Pick<FamilyFeedbackTemplate, 'title' | 'questions' | 'allowComment' | 'isDefault' | 'description'>;
type Update = Omit<Create, 'description'> & { id: string; description: string | null };
interface Notice { successMessage?: string }
interface Changes { upsertTemplate: (template: FamilyFeedbackTemplate) => void }

export interface TemplatePort extends FeedbackRoutePort {
	list: (includeArchived: boolean, signal?: AbortSignal) => Promise<FamilyFeedbackTemplate[]>;
	create: (input: Create) => Promise<FamilyFeedbackTemplate>;
	update: (input: Update) => Promise<FamilyFeedbackTemplate>;
	archive: (id: string) => Promise<FamilyFeedbackTemplate>;
}

export function templateService(port: TemplatePort) {
	const session = feedbackSession(port);
	function save(state: Changes, request: () => Promise<FamilyFeedbackTemplate>, successMessage?: string) {
		return port.commit({
			current: session.current(),
			request,
			successMessage,
			onSuccess: template => state.upsertTemplate(template),
		});
	}
	return {
		...session,
		list: (includeArchived: boolean, signal?: AbortSignal) => port.list(includeArchived, signal),
		async create(state: Changes, { successMessage, ...input }: Create & Notice) {
			const template = await save(state, () => port.create(input), successMessage);
			return template?.id ?? null;
		},
		async update(state: Changes, { successMessage, ...input }: Update & Notice) {
			return Boolean(await save(state, () => port.update(input), successMessage));
		},
		async archive(state: Changes, id: string, successMessage?: string) {
			return Boolean(await save(state, () => port.archive(id), successMessage));
		},
	};
}
export type TemplateService = ReturnType<typeof templateService>;
