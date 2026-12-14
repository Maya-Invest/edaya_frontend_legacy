import type { academicContext } from '$lib/academic/context.svelte';
import type { fetchAcademicContext, refreshClassCatalog } from '$lib/api/shell-data';
import type { authSession } from '$lib/auth/session.svelte';
import type { getAppShellData } from '$lib/queries/shell.queries';
import type { BoundOperation } from './school-operations';

export interface ShellPort {
	authSession: Pick<typeof authSession, 'schoolId' | 'sessionKind' | 'userId'>;
	academicContext: Pick<typeof academicContext, 'academicReady' | 'canonicalClasses' | 'canonicalGradeLevels' | 'clearShellCatalog' | 'guardianCount' | 'initAcademic' | 'initFromShell' | 'shellFailed' | 'shellSections' | 'staffCount' | 'studentCount' | 'teacherCount' | 'yearId'>;
	configure: (options: { getYearId: () => string | undefined }) => void;
	refreshClassCatalog: BoundOperation<typeof refreshClassCatalog>;
	fetchAcademicContext: BoundOperation<typeof fetchAcademicContext>;
	getAppShellData: typeof getAppShellData;
	resetSession: () => void;
	resetQueries: () => void;
	step: (key: 'academicMs') => void;
	wait: (delay: number) => Promise<void>;
	offline: () => boolean;
	status: (error: unknown) => number | undefined;
}

export function createShellBootstrap(ports: ShellPort) {
	let bootstrapPromise: Promise<void> | null = null;
	let bootstrapShellKey = '';
	let bootstrapGeneration = 0;
	let academicPromise: Promise<void> | undefined;

	function ensureAcademicReady() {
		const shell = bootstrapAppShell();
		void shell.catch(() => {});
		return academicPromise ?? shell;
	}

	async function refreshClasses(classId: string) {
		const schoolId = ports.authSession.schoolId;
		if (!schoolId)
			return;
		const generation = bootstrapGeneration;
		const { classesList, shellCounts } = await ports.refreshClassCatalog(schoolId, ports.academicContext.canonicalGradeLevels, classId);
		if (generation !== bootstrapGeneration || schoolId !== ports.authSession.schoolId)
			return;
		const changed = classesList[0];
		if (!changed)
			return;
		const previous = ports.academicContext.canonicalClasses;
		ports.academicContext.canonicalClasses = previous.some(row => row.id === classId)
			? previous.map(row => row.id === classId ? changed : row)
			: [...previous, changed];
		ports.academicContext.studentCount = shellCounts.studentCount;
		ports.academicContext.guardianCount = shellCounts.guardianCount;
		ports.academicContext.staffCount = shellCounts.staffCount;
		ports.academicContext.teacherCount = shellCounts.teacherCount;
	}

	function shellBootstrapKey(): string {
		return `${ports.authSession.sessionKind ?? ''}:${ports.authSession.schoolId ?? ''}:${ports.authSession.userId ?? ''}`;
	}

	function isTransientShellFailure(error: unknown): boolean {
		if (ports.offline())
			return false;
		return error instanceof TypeError || [502, 503, 504].includes(ports.status(error) ?? 0);
	}

	function bootstrapAppShell(): Promise<void> {
		const key = shellBootstrapKey();
		if (bootstrapPromise && bootstrapShellKey === key) {
			return bootstrapPromise;
		}
		bootstrapShellKey = key;
		bootstrapPromise = runBootstrapAppShell(key, ++bootstrapGeneration);
		return bootstrapPromise;
	}

	function resetAppShellBootstrap() {
		bootstrapGeneration += 1;
		academicPromise = undefined;
		bootstrapPromise = null;
		bootstrapShellKey = '';
		ports.resetSession();
		ports.academicContext.clearShellCatalog();
		ports.resetQueries();
	}

	function invalidateAppShellBootstrapCache() {
		bootstrapGeneration += 1;
		academicPromise = undefined;
		bootstrapPromise = null;
		bootstrapShellKey = '';
	}

	async function runBootstrapAppShell(key: string, generation: number) {
		const isCurrent = () => generation === bootstrapGeneration && key === shellBootstrapKey();
		ports.configure({
			getYearId: () => (ports.academicContext.academicReady ? ports.academicContext.yearId : undefined),
		});

		const schoolId = ports.authSession.schoolId;
		async function retry<T>(load: () => Promise<T>) {
			try {
				return await load();
			}
			catch (error) {
				if (!isCurrent() || !isTransientShellFailure(error))
					throw error;
				await ports.wait(400);
				if (!isCurrent())
					throw error;
				return load();
			}
		}
		let catalog: Awaited<ReturnType<typeof fetchAcademicContext>> | undefined;
		ports.academicContext.shellFailed = false;
		academicPromise = (async () => {
			if (!schoolId)
				return;
			catalog = await retry(() => ports.fetchAcademicContext(schoolId));
			if (isCurrent()) {
				ports.academicContext.initAcademic(catalog);
				ports.step('academicMs');
			}
		})();
		try {
			await academicPromise;
			if (!isCurrent())
				return;
			// Retry only failed sections in this generation. Never share them across a scope reset.
			const sections = new Map<string, Promise<unknown>>();
			ports.academicContext.shellSections = {};
			function section<T>(name: import('$lib/api/shell-data').ShellSection, read: () => Promise<T>): Promise<T> {
				const existing = sections.get(name);
				if (existing)
					return existing as Promise<T>;
				if (!isCurrent())
					return Promise.reject(new DOMException('Scope changed', 'AbortError'));
				ports.academicContext.shellSections[name] = 'loading';
				const pending = read().then((value) => {
					if (isCurrent())
						ports.academicContext.shellSections[name] = 'ready';
					return value;
				}).catch((error) => {
					sections.delete(name);
					if (isCurrent())
						ports.academicContext.shellSections[name] = 'error';
					throw error;
				});
				sections.set(name, pending);
				return pending;
			}
			const shell = await retry(() => ports.getAppShellData(catalog, section));
			if (isCurrent())
				ports.academicContext.initFromShell(shell);
		}
		catch (error) {
			if (!isCurrent())
				return;
			bootstrapPromise = null;
			if (!ports.academicContext.academicReady)
				ports.academicContext.clearShellCatalog();
			ports.academicContext.shellFailed = true;
			throw error;
		}
	}

	return { bootstrapAppShell, ensureAcademicReady, invalidateAppShellBootstrapCache, refreshClasses, resetAppShellBootstrap };
}
