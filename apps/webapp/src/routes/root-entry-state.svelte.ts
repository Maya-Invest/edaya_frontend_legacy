interface EntryPort<T extends { session: object }> {
	restore: (current: () => boolean) => Promise<{ data: T | null; error: { status?: number } | null }>;
	login: () => Promise<unknown>;
	complete: (data: T) => Promise<boolean>;
}

export class RootEntryState<T extends { session: object }> {
	constructor(private readonly entry: EntryPort<T>) {}

	failed = $state(false);
	private generation = 0;

	enterApp = async () => {
		const generation = ++this.generation;
		this.failed = false;
		try {
			const { data, error } = await this.entry.restore(() => generation === this.generation);
			if (generation !== this.generation)
				return;
			if (error && error.status !== 401) {
				this.failed = true;
				return;
			}
			if (!data?.session) {
				await this.entry.login();
				return;
			}
			const completed = await this.entry.complete(data);
			if (generation === this.generation)
				this.failed = !completed;
		}
		catch {
			if (generation === this.generation)
				this.failed = true;
		}
	};

	dispose = () => { this.generation++; };
}
