import type { InvitationHistoryEntry } from '$lib/api/invitation-data';
import type { createLinkService, LinkTarget } from '$lib/application/account-linking';

/** Self-contained invitation workflow, scoped to the currently displayed actor. */
export class AccountLinkingState {
    busy = $state(false);
    deliveryOpen = $state(false);
    revokeTarget = $state<{ id: string; name: string; address: string } | null>(null);
    revokeError = $state('');
    requiresReissue = $state(false);
    historyOpen = false;
    private historyRequest = 0;
    phoneMethods = $state<('sms' | 'whatsapp')[]>([]);
    methodsLoading = $state(false);
    pendingLoading = $state(false);
    methodsError = $state(false);
    emailEnabled = $state(true);
    eligible = $state(true);
    validating = $state(false);
    private lookup = 0;
    method = $state<'email' | 'sms' | 'whatsapp'>('email');
    address = $state('');
    pendingDelivery = $state<{ method: 'email' | 'sms' | 'whatsapp'; address: string } | null>(null);
    deliveryAction = $state<'send' | 'resend'>('send');

    get canKeepDestination() {
        const current = this.pendingDelivery;
        return this.deliveryAction === 'resend' && !!current && (current.method === 'email') === (this.method === 'email');
    }

    private initialAddress() {
        return this.canKeepDestination ? '' : this.method === 'email' ? this.target().contactEmail : this.target().contactPhone ?? '';
    }

    chooseMethod = (method: 'email' | 'sms' | 'whatsapp') => {
        const previous = this.method;
        this.method = method;
        this.eligible = method === 'email' ? this.emailEnabled : this.phoneMethods.includes(method);
        if ((previous === 'email') !== (method === 'email'))
            this.address = this.initialAddress();
    };

    get canInvite() {
        return !this.pendingLoading && !this.methodsLoading && !this.methodsError && (this.emailEnabled || this.phoneMethods.length > 0);
    }

    openDelivery = (action: 'send' | 'resend') => {
        if (!this.canInvite)
            return;
        const current = this.pendingDelivery;
        this.deliveryAction = action;
        const preferred = this.emailEnabled && this.target().contactEmail ? 'email' : this.phoneMethods[0] ?? 'email';
        this.method = current?.method ?? preferred;
        this.address = this.initialAddress();
        this.eligible = this.method === 'email' ? this.emailEnabled : this.phoneMethods.includes(this.method);
        this.deliveryOpen = true;
    };

    async checkAddress() {
        const request = ++this.lookup;
        const generation = this.generation;
        const address = this.address.trim();
        const method = this.method;
        this.validating = false;
        if (method === 'email' || !address) {
            this.eligible = Boolean(address || this.canKeepDestination) && (method === 'email' ? this.emailEnabled : this.phoneMethods.includes(method));
            return;
        }
        this.validating = true;
        try {
            const options = await this.service.options(address);
            if (request === this.lookup && generation === this.generation && address === this.address.trim() && method === this.method)
                this.eligible = this.phoneMethods.includes(method) && options.methods.includes(method);
        }
        catch {
            if (request === this.lookup && generation === this.generation)
                this.eligible = false;
        }
        finally {
            if (request === this.lookup)
                this.validating = false;
        }
    }

    submitDelivery = async () => {
        await this.checkAddress();
        if (this.deliveryOpen && this.eligible && !this.validating)
            await this.mutate(this.deliveryAction, true);
    };

    history = $state<InvitationHistoryEntry[]>([]);
    historyLoading = $state(false);
    historyError = $state(false);
    pendingOverride = $state<string | null | undefined>(undefined);
    serverPendingId = $state<string | null>(null);
    private generation = 0;
    constructor(private readonly target: () => LinkTarget, private readonly service: ReturnType<typeof createLinkService>) {
    }

    private async loadMethods(generation: number) {
        try {
            const options = await this.service.options();
            if (generation !== this.generation)
                return;
            this.emailEnabled = options.email ?? true;
            this.phoneMethods = options.methods.filter(method => method === 'whatsapp');
        }
        catch {
            if (generation === this.generation)
                this.methodsError = true;
        }
        finally {
            if (generation === this.generation)
                this.methodsLoading = false;
        }
    }

    get pendingInvitationId() {
        const { kind, targetId } = this.target();
        return this.pendingOverride !== undefined ? this.pendingOverride : this.serverPendingId ?? this.service.cached(kind, targetId);
    }

    get linkStatus() {
        if (this.target().subjectId)
            return 'linked';
        if (this.requiresReissue)
            return 'reissue_required';
        return this.pendingInvitationId ? 'pending' : 'not_linked';
    }

    async loadPending() {
        const generation = ++this.generation;
        const { kind, targetId, subjectId } = this.target();
        this.revokeTarget = null;
        this.revokeError = '';
        this.requiresReissue = false;
        this.history = [];
        this.historyError = false;
        this.pendingOverride = undefined;
        this.serverPendingId = null;
        this.busy = false;
        this.deliveryOpen = false;
        this.phoneMethods = [];
        this.pendingDelivery = null;
        this.pendingLoading = false;
        if (subjectId)
            return;
        this.pendingLoading = true;
        if (this.service.allowed()) {
            this.methodsLoading = true;
            this.methodsError = false;
            void this.loadMethods(generation);
        }
        try {
            const invitation = await this.service.pending(kind, targetId);
            if (generation === this.generation) {
                this.serverPendingId = invitation?.id ?? null;
                this.requiresReissue = invitation?.status === 'reissue_required';
                this.pendingOverride = this.serverPendingId;
                if (invitation)
                    this.pendingDelivery = { method: invitation.contactChannel === 'phone' ? invitation.phoneMethod ?? 'sms' : 'email', address: invitation.contactValue };
            }
        }
        finally {
            if (generation === this.generation)
                this.pendingLoading = false;
        }
    }

    async loadHistory() {
        if (!this.service.allowed())
            return;
        const generation = this.generation;
        const request = ++this.historyRequest;
        const { kind, targetId } = this.target();
        this.historyLoading = true;
        this.historyError = false;
        try {
            const entries = await this.service.entries(kind, targetId);
            if (generation === this.generation && request === this.historyRequest)
                this.history = entries;
        }
        catch {
            if (generation === this.generation && request === this.historyRequest)
                this.historyError = true;
        }
        finally {
            if (generation === this.generation && request === this.historyRequest)
                this.historyLoading = false;
        }
    }

    cancelPending() {
        this.generation++;
    }

    private async mutate(kind: 'send' | 'resend' | 'revoke', useDraft = false) {
        const target = this.target();
        const generation = this.generation;
        const invitationId = this.pendingInvitationId;
        if (this.busy || (kind !== 'send' && !invitationId))
            return;
        this.busy = true;
        try {
            const draft = useDraft ? { method: this.method, address: this.address } : undefined;
            const result = await this.service.submit(kind, target, invitationId, draft, (message) => {
                if (generation === this.generation)
                    this.revokeError = message;
            });
            if (generation !== this.generation)
                return;
            if (!result) {
                if (kind === 'revoke' && !this.revokeError)
                    this.revokeError = this.service.failure();
                return;
            }
            this.requiresReissue = false;
            this.revokeTarget = null;
            if (this.historyOpen)
                void this.loadHistory();
            this.deliveryOpen = false;
            if (typeof result === 'boolean') {
                this.pendingDelivery = null;
                this.pendingOverride = null;
                this.serverPendingId = null;
            }
            else {
                this.pendingDelivery = { method: this.method, address: result.maskedDestination };
                this.pendingOverride = result.invitationId;
                this.serverPendingId = result.invitationId;
            }
        }
        finally {
            if (generation === this.generation)
                this.busy = false;
        }
    }

    send = () => this.mutate('send');
    resend = () => this.mutate('resend');
    requestRevoke = () => {
        if (this.busy || !this.pendingInvitationId || !this.pendingDelivery)
            return;
        this.revokeError = '';
        this.revokeTarget = { id: this.pendingInvitationId, name: this.target().displayName, address: this.pendingDelivery.address };
    };

    confirmRevoke = async () => {
        if (this.revokeTarget && this.revokeTarget.id === this.pendingInvitationId)
            await this.mutate('revoke');
    };
}
