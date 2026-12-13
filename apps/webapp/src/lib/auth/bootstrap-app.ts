import { academicContext } from '$lib/academic/context.svelte';
import { configureBrowserSchoolClient, getBrowserSchoolClient } from '$lib/api/school-client';
import { fetchAcademicContext, refreshClassCatalog } from '$lib/api/shell-data';
import { resetBootstrapSession } from '$lib/auth/bootstrap';
import { authSession } from '$lib/auth/session.svelte';
import { pageQueryStatus } from '$lib/queries/page-query-status.svelte';
import { getAppShellData } from '$lib/queries/shell.queries';
import { navigationStep } from '@edaya/web-auth/performance';
import { ApiError } from '@maya-invest/edaya-api-client';

let bootstrapPromise: Promise<void> | null = null;
let bootstrapShellKey = '';
let bootstrapGeneration = 0;
let academicPromise: Promise<void> | undefined;

export function ensureAcademicReady() {
	const shell = bootstrapAppShell();
	void shell.catch(() => {});
	return academicPromise ?? shell;
}

export async function refreshClasses(classId: string) {
	const schoolId = authSession.schoolId;
	if (!schoolId)
		return;
	const generation = bootstrapGeneration;
	const { classesList, shellCounts } = await refreshClassCatalog(getBrowserSchoolClient(), schoolId, academicContext.canonicalGradeLevels, classId);
	if (generation !== bootstrapGeneration || schoolId !== authSession.schoolId)
		return;
	const changed = classesList[0];
	if (!changed)
		return;
	const previous = academicContext.canonicalClasses;
	academicContext.canonicalClasses = previous.some(row => row.id === classId)
		? previous.map(row => row.id === classId ? changed : row)
		: [...previous, changed];
	academicContext.studentCount = shellCounts.studentCount;
	academicContext.guardianCount = shellCounts.guardianCount;
	academicContext.staffCount = shellCounts.staffCount;
	academicContext.teacherCount = shellCounts.teacherCount;
}

function shellBootstrapKey(): string {
	return `${authSession.sessionKind ?? ''}:${authSession.schoolId ?? ''}:${authSession.userId ?? ''}`;
}

function isTransientShellFailure(error: unknown): boolean {
	if (typeof navigator !== 'undefined' && navigator.onLine === false)
		return false;
	return error instanceof TypeError || (error instanceof ApiError && [502, 503, 504].includes(error.status));
}

export function bootstrapAppShell(): Promise<void> {
	const key = shellBootstrapKey();
	if (bootstrapPromise && bootstrapShellKey === key) {
		return bootstrapPromise;
	}
	bootstrapShellKey = key;
	bootstrapPromise = runBootstrapAppShell(key, ++bootstrapGeneration);
	return bootstrapPromise;
}

export function resetAppShellBootstrap() {
	bootstrapGeneration += 1;
	academicPromise = undefined;
	bootstrapPromise = null;
	bootstrapShellKey = '';
	resetBootstrapSession();
	academicContext.clearShellCatalog();
	pageQueryStatus.reset();
}

export function invalidateAppShellBootstrapCache() {
	bootstrapGeneration += 1;
	academicPromise = undefined;
	bootstrapPromise = null;
	bootstrapShellKey = '';
}

async function runBootstrapAppShell(key: string, generation: number) {
	const isCurrent = () => generation === bootstrapGeneration && key === shellBootstrapKey();
	configureBrowserSchoolClient({
		getYearId: () => (academicContext.academicReady ? academicContext.yearId : undefined),
	});

	const schoolId = authSession.schoolId;
	async function retry<T>(load: () => Promise<T>) {
		try {
			return await load();
		}
		catch (error) {
			if (!isCurrent() || !isTransientShellFailure(error))
				throw error;
			await new Promise(resolve => setTimeout(resolve, 400));
			if (!isCurrent())
				throw error;
			return load();
		}
	}
	let catalog: Awaited<ReturnType<typeof fetchAcademicContext>> | undefined;
	academicContext.shellFailed = false;
	academicPromise = (async () => {
		if (!schoolId)
			return;
		catalog = await retry(() => fetchAcademicContext(getBrowserSchoolClient(), schoolId));
		if (isCurrent()) {
			academicContext.initAcademic(catalog);
			navigationStep('academicMs');
		}
	})();
	try {
		await academicPromise;
		if (!isCurrent())
			return;
		// Retry only failed sections in this generation. Never share them across a scope reset.
		const sections = new Map<string, Promise<unknown>>();
		academicContext.shellSections = {};
		function section<T>(name: import('$lib/api/shell-data').ShellSection, read: () => Promise<T>): Promise<T> {
			const existing = sections.get(name);
			if (existing)
				return existing as Promise<T>;
			if (!isCurrent())
				return Promise.reject(new DOMException('Scope changed', 'AbortError'));
			academicContext.shellSections[name] = 'loading';
			const pending = read().then((value) => {
				if (isCurrent())
					academicContext.shellSections[name] = 'ready';
				return value;
			}).catch((error) => {
				sections.delete(name);
				if (isCurrent())
					academicContext.shellSections[name] = 'error';
				throw error;
			});
			sections.set(name, pending);
			return pending;
		}
		const shell = await retry(() => getAppShellData(catalog, section));
		if (isCurrent())
			academicContext.initFromShell(shell);
	}
	catch (error) {
		if (!isCurrent())
			return;
		bootstrapPromise = null;
		if (!academicContext.academicReady)
			academicContext.clearShellCatalog();
		academicContext.shellFailed = true;
		throw error;
	}
}
