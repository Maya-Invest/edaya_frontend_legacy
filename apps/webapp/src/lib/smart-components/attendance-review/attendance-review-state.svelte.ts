import type { components } from '$lib/api/schema';
import type { AttendanceReviewPort } from '$lib/application/attendance';
import type { PageQueryRequest } from '$lib/queries/page-status';
import { reviewCommand } from '$lib/application/attendance';
import { resolvePageLoad } from '$lib/queries/page-status';

export class AttendanceReviewState {
	record = $state<components['schemas']['Attendance'] | null>(null);
	busy = $state(false);
	private generation = 0;
	private identity?: string;

	constructor(private readonly port: AttendanceReviewPort) {}

	clear() {
		this.generation++;
		this.identity = undefined;
		this.record = null;
		this.busy = false;
	}

	query(id: string, url: URL, request?: PageQueryRequest) {
		const scope = this.port.identity();
		if (this.identity !== scope || this.record?.id !== id)
			this.clear();
		const generation = ++this.generation;
		this.busy = false;
		return resolvePageLoad(url, {
			empty: () => ({}),
			hasItems: () => true,
			load: async (signal) => {
				const row = await this.port.read(id, signal);
				signal.throwIfAborted();
				if (generation === this.generation && scope === this.port.identity()) {
					this.identity = scope;
					this.record = row;
				}
				return {};
			},
		}, request);
	}

	async save(decision: 'excused' | 'rejected', reason: string, notes: string) {
		if (!this.record || this.busy || this.identity !== this.port.identity())
			return false;
		const generation = this.generation;
		const current = () => generation === this.generation && this.identity === this.port.identity();
		this.busy = true;
		try {
			const row = await this.port.save(reviewCommand(this.record, decision, reason, notes), current);
			if (!row || !current())
				return false;
			this.record = row;
			return true;
		}
		finally {
			if (generation === this.generation)
				this.busy = false;
		}
	}
}
