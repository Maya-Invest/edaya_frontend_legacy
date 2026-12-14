import { deferred, testClock } from '@edaya/web-testing';
import { expect, test } from 'bun:test';
import { createMutation } from './mutation';

function setup() {
	const state = { saving: false, succeeded: false, error: '' };
	const actor = { actorId: 'admin' };
	let calls = 0;
	const effects = { actor: () => actor, id: testClock().id, describe: String, refresh: () => ++calls };
	const mutation = createMutation(state, effects);
	return { state, effects, mutation, refreshes: () => calls };
}

test('rejected retries retain identity, changed submissions get fresh ids', async () => {
	const { state, mutation, refreshes } = setup();
	const ids: string[] = [];
	async function save(input: { requestId: string }) {
		ids.push(input.requestId);
		if (ids.length === 1)
			throw new Error('conflict');
		return true;
	}
	await mutation.run('invite', { email: 'a' }, save);
	expect(state.error).toContain('conflict');
	await mutation.run('invite', { email: 'a' }, save);
	await mutation.run('invite', { email: 'b' }, save);
	expect(ids[0]).toBe(ids[1]);
	expect(ids[2]).not.toBe(ids[1]);
	expect(refreshes()).toBe(2);
});

test.each(['switch', 'dispose'])('duplicates and obsolete completions after %s', async (action) => {
	const { state, effects, mutation, refreshes } = setup();
	const pending = deferred<boolean>();
	const request = mutation.run('invite', {}, () => pending.promise);
	expect(state.saving).toBe(true);
	expect(await mutation.run('invite', {}, async () => true)).toBeUndefined();
	if (action === 'dispose')
		mutation.dispose();
	else
		effects.actor = () => ({ actorId: 'other' });
	pending.resolve(true);
	expect(await request).toBeUndefined();
	expect(refreshes()).toBe(0);
	expect(state.succeeded).toBe(false);
});
