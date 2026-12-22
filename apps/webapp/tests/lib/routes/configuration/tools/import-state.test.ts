import type { components } from '$lib/api/schema';
import type { ImportPort } from '../../../../../src/routes/(app)/configuration/tools/application/imports';
import type { ImportDependencies } from '../../../../../src/routes/(app)/configuration/tools/import-state.svelte';
import { Buffer } from 'node:buffer';
import { executeMutation } from '$lib/api/mutations/execute-mutation';
import { deferred, fakePort } from '@edaya/web-testing';
import { ApiError } from '@maya-invest/edaya-api-client';
import { expect, test } from 'bun:test';
import { browserImportFiles } from '../../../../../src/routes/(app)/configuration/tools/adapters/import-files';
import { importService } from '../../../../../src/routes/(app)/configuration/tools/application/imports';

type Detail = components['schemas']['SchoolImportDetail'];
const { DataImportState } = await import('../../../../../src/routes/(app)/configuration/tools/import-state.svelte');

function createState(api: Partial<ImportPort>, errors: string[] = [], overrides: Partial<ImportDependencies> = {}) {
	const port = fakePort<ImportPort>(api);
	const runMutation: ImportDependencies['runMutation'] = (request, options) => executeMutation({ ...options, request }, {
		bump: () => {},
		success: () => {},
		error: message => errors.push(message),
		translate: key => key,
	});
	return new DataImportState({
		workbook: () => import('../../../../../src/routes/(app)/configuration/tools/adapters/import-workbook'),
		service: importService(() => port, {
			encode: browserImportFiles.encode,
			limitMessage: () => 'durableImport.fileLimit',
			download: () => { throw new Error('Unexpected download'); },
		}, runMutation),
		runMutation,
		bump: () => {},
		translate: key => key,
		status: error => error instanceof ApiError ? error.status : undefined,
		schedule: () => () => {},
		...overrides,
	});
}

const detail = (id: string): Detail => ({ batch: { id, schoolId: 'school', academicYearId: 'year', createdByStaffId: 'staff', createdBySubjectId: 'subject', defaultOnExisting: 'M', enrollmentEffectiveDate: null, revision: 1, state: 'draft', previewDigest: null, workId: null, approval: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' }, files: [], rows: [], counts: {} });

test('route-owned history restores the selected batch and ignores a stale response after navigation', async () => {
	let finish!: (value: Detail) => void;
	const api: Partial<ImportPort> = {
		history: async () => ({
			batches: [],
		}),
		detail: async ({
			batchId,
		}: {
			batchId: string;
		}) => batchId === 'old'
			? new Promise<Detail>((resolve) => {
					finish = resolve;
				})
			: detail(batchId),
	};
	const state = createState(api);
	const old = state.connect('old', 'school:user');
	await Promise.resolve();
	await state.connect('new', 'school:user');
	finish(detail('old'));
	await old;
	expect(state.detail?.batch.id).toBe('new');
	state.disconnect();
});
test('switching user clears previous private batch data even when loading the same ID fails', async () => {
	let denied = false;
	const api: Partial<ImportPort> = {
		history: async () => ({
			batches: [],
		}),
		detail: async () => {
			if (denied)
				throw new Error('denied');
			return detail('batch');
		},
	};
	const state = createState(api);
	await state.connect('batch', 'school:first-user');
	denied = true;
	await state.connect('batch', 'school:second-user');
	expect(state.detail).toBeNull();
	expect(state.error).not.toBe('');
	state.disconnect();
});

test('a completed creation from the previous user cannot navigate the next user to its batch', async () => {
	let finish!: (value: Detail['batch']) => void;
	const api: Partial<ImportPort> = {
		history: async () => ({
			batches: [],
		}),
		create: async () => new Promise<Detail['batch']>((resolve) => {
			finish = resolve;
		}),
	};
	const state = createState(api);
	await state.connect(null, 'school:first-user');
	const creating = state.create('year', 'M', '');
	await state.connect(null, 'school:second-user');
	finish(detail('private-batch').batch);
	expect(await creating).toBeNull();
	expect(state.detail).toBeNull();
	expect(state.busy).toBe(false);
	state.disconnect();
});

test('closing and reopening the same scope rejects the previous creation response', async () => {
	let finish!: (value: Detail['batch']) => void;
	const api: Partial<ImportPort> = {
		history: async () => ({
			batches: [],
		}),
		create: async () => new Promise<Detail['batch']>((resolve) => {
			finish = resolve;
		}),
	};
	const state = createState(api);
	await state.connect(null, 'school:same-user');
	const creating = state.create('year', 'M', '');
	state.disconnect();
	await state.connect(null, 'school:same-user');
	finish(detail('stale-batch').batch);
	expect(await creating).toBeNull();
	expect(state.detail).toBeNull();
	expect(state.busy).toBe(false);
	state.disconnect();
});

test('a history failure does not hide an independently authorized batch', async () => {
	const api: Partial<ImportPort> = {
		history: async () => { throw new ApiError(503, {}); },
		detail: async () => detail('batch'),
	};
	const state = createState(api);
	await state.connect('batch', 'school:user');
	expect(state.detail?.batch.id).toBe('batch');
	expect(state.readStatus).toBe('ready');
	expect(state.historyError).not.toBe('');
	state.disconnect();
});

test('revoked read access clears previously loaded private detail and disables execution', async () => {
	let denied = false;
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => {
			if (denied)
				throw new ApiError(403, {});
			return detail('batch');
		},
	};
	const state = createState(api);
	await state.connect('batch', 'school:user');
	denied = true;
	expect(await state.refresh()).toBe(false);
	expect(state.readStatus).toBe('denied');
	expect(state.detail).toBeNull();
	expect(state.canExecute).toBe(false);
	state.disconnect();
});

test('the newest same-batch refresh wins even when an older request resolves last', async () => {
	const responses: ((value: Detail) => void)[] = [];
	let defer = false;
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => defer ? new Promise<Detail>(resolve => responses.push(resolve)) : detail('batch'),
	};
	const state = createState(api);
	await state.connect('batch', 'school:user');
	defer = true;
	const older = state.refresh();
	const newer = state.refresh();
	const newest = detail('batch');
	newest.batch.revision = 3;
	responses[1]!(newest);
	expect(await newer).toBe(true);
	responses[0]!(detail('batch'));
	expect(await older).toBe(false);
	expect(state.detail?.batch.revision).toBe(3);
	state.disconnect();
});

test('confirmed settings survive failed refresh without replaying the write or reporting failed save', async () => {
	const feedback: string[] = [];
	let writes = 0;
	let failedRead = false;
	const saved = { ...detail('batch').batch, defaultOnExisting: 'S' as const, revision: 2 };
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => {
			if (failedRead)
				throw new ApiError(503, {});
			return detail('batch');
		},
		settings: async () => {
			writes++;
			failedRead = true;
			return saved;
		},
	};
	const state = createState(api, feedback);
	await state.connect('batch', 'school:user');
	expect(await state.settings('S', '')).toEqual(saved);
	expect(state.detail?.batch.defaultOnExisting).toBe('S');
	expect(state.savedRefreshFailed).toBe(true);
	expect(state.mutationError).toBe('');
	expect(feedback).toEqual(['mutation.savedRefreshFailed']);
	await state.refresh();
	expect(writes).toBe(1);
	expect(state.canExecute).toBe(false);
	state.disconnect();
});

test('execution requires a pending row and the reviewed revision and digest', async () => {
	const validated = detail('batch');
	validated.batch.state = 'validated';
	validated.batch.revision = 7;
	validated.batch.previewDigest = 'reviewed-digest';
	validated.rows = [{
		id: 'row',
		batchId: 'batch',
		schoolId: 'school',
		type: 'students',
		source: { fileId: 'file', revisionId: 'revision', row: 2 },
		raw: {},
		values: {},
		targetId: 'student',
		sourceKey: 'stable-row',
		effectiveMode: 'M',
		inputDigest: 'input',
		operationId: 'durable-operation',
		dependencies: [],
		current: null,
		proposed: { name: 'Aminata' },
		expectedDigest: null,
		issues: [],
		outcome: 'pending',
		result: null,
	}];
	const submitted: unknown[] = [];
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => validated,
		confirm: async (payload: unknown) => {
			submitted.push(payload);
			return { ...validated.batch, state: 'completed' as const };
		},
	};
	const state = createState(api);
	await state.connect('batch', 'school:user');
	state.previewStale = true;
	expect(await state.confirm()).toBeNull();
	expect(submitted).toHaveLength(0);
	state.previewStale = false;
	state.detail = { ...validated, rows: validated.rows.map(row => ({ ...row, outcome: 'blocked' })) };
	expect(state.canExecute).toBe(false);
	expect(await state.confirm()).toBeNull();
	expect(submitted).toHaveLength(0);
	state.detail = validated;
	await state.confirm();
	expect(submitted).toEqual([{ batchId: 'batch', revision: 7, previewDigest: 'reviewed-digest' }]);
	state.disconnect();
});

test('running polling reads metadata, preserves row snapshots, and loads final details once', async () => {
	let fullReads = 0;
	let progressReads = 0;
	let completed = false;
	const initial = detail('batch');
	initial.batch.state = 'running';
	initial.counts = { pending: 2 };
	const final = { ...initial, batch: { ...initial.batch, state: 'completed' as const }, counts: { created: 2 } };
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => {
			fullReads++;
			return completed ? final : initial;
		},
		status: async () => {
			progressReads++;
			return { batch: completed ? final.batch : initial.batch, counts: completed ? final.counts : { pending: 1, created: 1 }, version: progressReads, updatedAt: '2026-10-26T00:00:00Z' };
		},
	};
	const state = createState(api);
	try {
		await state.connect('batch', 'school:user');
		const snapshot = state.detail?.rows;
		await state.refresh(true);
		expect(fullReads).toBe(1);
		expect(state.detail?.rows).toBe(snapshot);
		expect(state.detail?.counts).toEqual({ pending: 1, created: 1 });
		completed = true;
		await state.refresh(true);
		expect(fullReads).toBe(2);
		expect(progressReads).toBe(2);
		expect(state.detail).toEqual(final);
	}
	finally {
		state.disconnect();
	}
});

test('a progress response from the previous school cannot replace the current import', async () => {
	let finish!: (value: components['schemas']['SchoolImportStatus']) => void;
	const running = detail('old');
	running.batch.state = 'running';
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async ({ batchId }: { batchId: string }) => batchId === 'old' ? running : detail(batchId),
		status: async () => new Promise<components['schemas']['SchoolImportStatus']>((resolve) => { finish = resolve; }),
	};
	const state = createState(api);
	try {
		await state.connect('old', 'first-school:user');
		const pending = state.refresh(true);
		await state.connect('new', 'second-school:user');
		finish({ batch: running.batch, counts: { created: 10 }, version: 1, updatedAt: null });
		expect(await pending).toBe(false);
		expect(state.detail?.batch.id).toBe('new');
		expect(state.detail?.counts).toEqual({});
	}
	finally {
		state.disconnect();
	}
});

test('permission loss during progress polling clears private rows and stops polling', async () => {
	const running = detail('batch');
	running.batch.state = 'running';
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => running,
		status: async () => { throw new ApiError(403, {}); },
	};
	const state = createState(api);
	try {
		await state.connect('batch', 'school:user');
		expect(await state.refresh(true)).toBe(false);
		expect(state.readStatus).toBe('denied');
		expect(state.detail).toBeNull();
	}
	finally {
		state.disconnect();
	}
});

test('failed final detail retains committed progress and can retry without a write', async () => {
	const running = detail('batch');
	running.batch.state = 'running';
	let fail = false;
	const completed = { ...running, batch: { ...running.batch, state: 'completed' as const }, counts: { created: 2 } };
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => {
			if (fail)
				throw new ApiError(503, {});
			return running;
		},
		status: async () => ({ batch: completed.batch, counts: completed.counts, version: 2, updatedAt: null }),
	};
	const state = createState(api);
	try {
		await state.connect('batch', 'school:user');
		fail = true;
		expect(await state.refresh(true)).toBe(false);
		expect(state.detail?.batch.state).toBe('completed');
		expect(state.detail?.counts).toEqual({ created: 2 });
		expect(state.readStatus).toBe('error');
	}
	finally {
		state.disconnect();
	}
});

const importTypes = ['students', 'guardians', 'staff', 'teachers', 'classes', 'subjects', 'teacher_assignments', 'chapters', 'billing', 'payments', 'academic_disciplines', 'placement_statuses', 'guardian_relationships', 'class_offerings'] as const;
for (const type of importTypes) {
	test(`${type} upload preserves batch, replacement identity, filename and exact bytes`, async () => {
		const writes: unknown[] = [];
		const api: Partial<ImportPort> = {
			history: async () => ({ batches: [] }),
			detail: async () => detail('batch'),
			submit: async (input: unknown) => {
				writes.push(input);
				return {
					id: 'version',
					fileId: 'replacement',
					schoolId: 'school',
					batchId: 'batch',
					type,
					templateVersion: 2,
					fileName: `${type}.xlsx`,
					storageKey: 'key',
					revision: 2,
					headers: [],
					sha256: 'hash',
					createdAt: '2026-01-01',
				};
			},
		};
		const state = createState(api);
		try {
			await state.connect('batch', 'school:user');
			const bytes = new Uint8Array([0, 1, 127, 128, 195, 169, 255]);
			await state.submit(new File([bytes], `${type}.xlsx`), type, 'replacement');
			expect(writes).toEqual([{ batchId: 'batch', type, fileId: 'replacement', fileName: `${type}.xlsx`, base64: Buffer.from(bytes).toString('base64') }]);
			expect(state.mutationError).toBe('');
		}
		finally { state.disconnect(); }
	});
}

test('an oversized import fails before any upload and retains its selected batch', async () => {
	let uploads = 0;
	const feedback: string[] = [];
	const api: Partial<ImportPort> = {
		history: async () => ({ batches: [] }),
		detail: async () => detail('batch'),
		submit: async () => {
			uploads++;
			throw new Error('Unexpected file');
		},
	};
	const state = createState(api, feedback);
	try {
		await state.connect('batch', 'school:user');
		expect(await state.submit(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'too-large.csv'), 'students')).toBeNull();
		expect(uploads).toBe(0);
		expect(feedback.length).toBe(1);
		expect(state.detail?.batch.id).toBe('batch');
		expect(state.busy).toBe(false);
	}
	finally { state.disconnect(); }
});

test('switching scope during file reading sends no bytes to the new school and shows no stale error', async () => {
	const errors: string[] = [];
	const read = deferred<ArrayBuffer>();
	let uploads = 0;
	const state = createState({
		history: async () => ({ batches: [] }),
		detail: async ({ batchId }) => detail(batchId),
		submit: async () => {
			uploads++;
			throw new Error('Unexpected upload');
		},
	}, errors);
	await state.connect('first', 'school:user');
	const file = fakePort<File>({ name: 'pending.csv', size: 1, arrayBuffer: () => read.promise });
	const pending = state.submit(file, 'students');
	await state.connect('second', 'other:user');
	read.resolve(new ArrayBuffer(1));
	expect(await pending).toBeNull();
	expect(uploads).toBe(0);
	expect(errors).toEqual([]);
	expect(state.detail?.batch.id).toBe('second');
	state.clear();
});

test('polling uses the existing delay, cancels on teardown and clears private batch state', async () => {
	const delays: number[] = [];
	let cancelled = 0;
	const batch = detail('current');
	batch.batch.state = 'running';
	const state = createState({
		history: async () => ({ batches: [batch.batch] }),
		detail: async () => batch,
	}, [], { schedule: (_, delay) => {
		delays.push(delay);
		return () => {
			cancelled++;
		};
	} });
	await state.connect('current', 'school:user');
	expect(delays).toEqual([3000]);
	state.clear();
	state.disconnect();
	expect(cancelled).toBe(1);
	expect(state.detail).toBeNull();
	expect(state.history).toEqual([]);
});

test('a conflicting confirmation cannot be resubmitted until the reviewed preview reloads', async () => {
	const saved = detail('current');
	saved.batch.state = 'validated';
	saved.batch.previewDigest = 'approved';
	saved.rows = [fakePort<Detail['rows'][number]>({ outcome: 'pending' })];
	let attempts = 0;
	const conflict = deferred<Detail['batch']>();
	const state = createState({
		history: async () => ({ batches: [] }),
		detail: async () => saved,
		confirm: () => {
			attempts++;
			return conflict.promise;
		},
	});
	await state.connect('current', 'school:user');
	const pending = state.confirm();
	expect(await state.confirm()).toBeNull();
	conflict.reject(new ApiError(409, {}));
	expect(await pending).toBeNull();
	expect(state.mutationError).toBe('mutation.conflict');
	expect(state.canExecute).toBe(false);
	expect(await state.confirm()).toBeNull();
	expect(attempts).toBe(1);
	await state.refresh();
	expect(state.canExecute).toBe(true);
	state.clear();
});

test('history pagination deduplicates records, preserves the first page on failure and retries the cursor', async () => {
	let attempts = 0;
	const first = detail('first').batch;
	const second = detail('second').batch;
	const state = createState({
		history: async ({ before, limit }) => {
			expect(limit).toBe(100);
			if (!before)
				return { batches: [first] };
			expect(before).toBe('first');
			if (!attempts++)
				throw new Error('offline');
			return { batches: [first, second] };
		},
	});
	await state.connect(null, 'school:user');
	await state.moreHistory();
	expect(state.historyError).toBe('durableImport.historyError');
	expect(state.history).toEqual([first]);
	await state.moreHistory();
	expect(state.historyError).toBe('');
	expect(state.history).toEqual([first, second]);
	state.clear();
});
