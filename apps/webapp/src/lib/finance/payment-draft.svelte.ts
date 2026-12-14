import type { AllocationMode, PaymentMethod } from '$lib/api/finance-types';
import type { PaymentService } from '$lib/application/payment';
import type { StudentBilling } from '$lib/types/school';
import { previewFifoAllocation } from './allocation-preview';
import { majorToMinor, minorToMajor, parseMajorInput } from './money';

/** Both payment entry points own one draft; changing workspace invalidates its context. */
export class FinancePaymentDraft {
	studentId = $state('');
	selectedClassId = $state<string | undefined>();
	amount = $state('');
	date = $state('');
	method = $state<PaymentMethod>('cash');
	reference = $state('');
	notes = $state('');
	mode = $state<AllocationMode>('targeted');
	targets = $state<Record<string, string>>({});
	charges = $state<StudentBilling[]>([]);
	accountId = $state<string | undefined>();
	available = $state(0);
	loading = $state(false);
	error = $state(false);
	busy = $state(false);
	loadedStudent = $state('');
	private revision = 0;
	private scope = '';
	private preselected: StudentBilling | undefined;
	private disposed = false;

	constructor(private readonly service: PaymentService) {}

	get currency() { return this.service.currency(); }

	dispose() {
		this.disposed = true;
		this.reset();
	}

	reset(charge?: StudentBilling) {
		this.revision++;
		this.loading = false;
		this.busy = false;
		this.studentId = charge?.studentId ?? '';
		this.selectedClassId = charge?.classId;
		this.preselected = charge;
		this.amount = charge ? String(minorToMajor(charge.remaining, this.currency)) : '';
		this.date = this.service.today();
		this.method = 'cash';
		this.reference = '';
		this.notes = '';
		this.mode = 'targeted';
		this.targets = {};
		this.charges = [];
		this.accountId = undefined;
		this.available = 0;
		this.loadedStudent = '';
		this.error = false;
		this.scope = this.service.readKey();
	}

	async loadStudent() {
		if (this.disposed)
			return;
		const id = this.studentId;
		const revision = ++this.revision;
		this.busy = false;
		const scope = this.service.readKey();
		const current = () => revision === this.revision && id === this.studentId && scope === this.service.readKey();
		this.loading = true;
		this.error = false;
		this.targets = {};
		this.loadedStudent = '';
		this.accountId = undefined;
		this.available = 0;
		this.charges = [];
		if (!id) {
			this.loading = false;
			return;
		}
		try {
			const { charges, accountId, available } = await this.service.load(id);
			if (!current())
				return;
			this.charges = charges;
			this.accountId = accountId;
			this.available = available;
			this.loadedStudent = id;
			this.scope = scope;
			const selected = charges.find(row => row.id === this.preselected?.id);
			if (selected)
				this.targets = { [selected.id]: String(minorToMajor(selected.remaining, this.currency)) };
		}
		catch {
			if (current())
				this.error = true;
		}
		finally {
			if (revision === this.revision)
				this.loading = false;
		}
	}

	minor(value: string) {
		const parsed = parseMajorInput(value);
		return parsed === null ? 0 : majorToMinor(parsed, this.currency);
	}

	get received() { return this.minor(this.amount); }
	get allocations() {
		if (this.mode === 'account_only')
			return [];
		if (this.mode === 'fifo')
			return previewFifoAllocation(this.accountId ?? '', this.received + this.available, 0, this.charges).allocations;
		return Object.entries(this.targets).map(([chargeId, value]) => ({ chargeId, amount: this.minor(value), label: this.charges.find(row => row.id === chargeId)?.label ?? '' }));
	}

	get resultingCredit() { return this.available + this.received - this.allocations.reduce((sum, row) => sum + row.amount, 0); }
	get permissionContext() { return { studentId: this.studentId, classId: this.charges[0]?.classId ?? this.selectedClassId ?? this.preselected?.classId }; }
	get canSubmit() {
		if (this.disposed || this.busy || this.loading || this.error || this.loadedStudent !== this.studentId || !this.studentId || this.received <= 0 || !this.date || this.scope !== this.service.readKey())
			return false;
		if (!this.service.permitted(this.mode, this.permissionContext))
			return false;
		if (this.mode === 'targeted' && this.allocations.length === 0)
			return false;
		return this.resultingCredit >= 0 && this.allocations.every(target => target.amount > 0 && target.amount <= (this.charges.find(row => row.id === target.chargeId)?.remaining ?? 0));
	}

	toggle(charge: StudentBilling, selected: boolean) {
		if (!selected) {
			const next = { ...this.targets };
			delete next[charge.id];
			this.targets = next;
			return;
		}
		this.targets = { ...this.targets, [charge.id]: String(minorToMajor(Math.min(charge.remaining, Math.max(0, this.resultingCredit)), this.currency)) };
	}

	async submit(successMessage: string) {
		if (!this.canSubmit)
			return false;
		const revision = this.revision;
		const identity = this.service.identity();
		const studentId = this.studentId;
		this.busy = true;
		try {
			const ok = await this.service.record({
				studentId,
				accountId: this.accountId,
				amount: this.received,
				method: this.method,
				reference: this.reference,
				notes: this.notes,
				successMessage,
			}, this.date, this.mode, this.allocations);
			// A successful payment invalidates finance reads, but leaves the actor and school unchanged.
			return ok && revision === this.revision && studentId === this.studentId && identity === this.service.identity();
		}
		finally {
			if (revision === this.revision)
				this.busy = false;
		}
	}
}
