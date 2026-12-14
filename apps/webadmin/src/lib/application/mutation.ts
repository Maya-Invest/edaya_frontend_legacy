export interface MutationState {
	saving: boolean;
	succeeded: boolean;
	error: string;
}

interface Effects {
	actor: () => { actorId: string } | null;
	id: () => string;
	describe: (error: unknown) => string;
	refresh: () => void;
}

/** A retry of the same intent retains its identifier. Ignore answers after the owner changes. */
export function createMutation(state: MutationState, effects: Effects) {
	let intent = { fingerprint: '', requestId: '' };
	let disposed = false;
	function reset() {
		state.error = '';
		state.succeeded = false;
		intent = { fingerprint: '', requestId: '' };
	}
	async function run<T, R>(action: string, body: T, command: (input: T & { requestId: string }) => Promise<R>) {
		if (disposed || state.saving)
			return;
		const authority = effects.actor();
		const fingerprint = JSON.stringify([authority?.actorId, action, body]);
		if (intent.fingerprint !== fingerprint)
			intent = { fingerprint, requestId: effects.id() };
		state.saving = true;
		state.error = '';
		state.succeeded = false;
		try {
			const result = await command({ ...body, requestId: intent.requestId });
			if (disposed || effects.actor() !== authority)
				return;
			state.succeeded = true;
			effects.refresh();
			return result;
		}
		catch (reason) {
			if (!disposed && effects.actor() === authority)
				state.error = effects.describe(reason);
		}
		finally {
			state.saving = false;
		}
	}
	function dispose() {
		disposed = true;
	}
	return { reset, run, dispose };
}
