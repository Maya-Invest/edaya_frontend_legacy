import type { SecondaryAccountCredentials, SecondaryAccounts } from '../../support/api-provision';

interface Fixtures {
	teacher(): Promise<SecondaryAccountCredentials>;
	educator(): Promise<SecondaryAccountCredentials>;
	conversation(): Promise<void>;
}

// Each fixture needs people. A failed admission must not hide unrelated failures.
export function accountChapters(entities: { secondaryAccounts?: SecondaryAccounts }, fixtures: Fixtures) {
	const accounts: SecondaryAccounts = {};
	entities.secondaryAccounts = accounts;
	return [
		{ id: 'teacher-account', dependsOn: ['people'], run: async () => { accounts.teacher = await fixtures.teacher(); } },
		{ id: 'educator-account', dependsOn: ['people'], run: async () => { accounts.educator = await fixtures.educator(); } },
		{ id: 'conversation', dependsOn: ['people'], run: () => fixtures.conversation() },
	];
}
