import type { createRelationshipService, GuardianLink, GuardianRelationshipFields } from '$lib/application/guardian-links';

export type { GuardianLink, GuardianRelationshipFields } from '$lib/application/guardian-links';

export function guardianRelationshipDraft(link?: GuardianLink): GuardianRelationshipFields {
    return { relationship: link?.relationship ?? 'parent', isPrimary: link?.isPrimary ?? false, isBillingContact: link?.isBillingContact ?? false, legalGuardian: link?.legalGuardian ?? false, canPickup: link?.canPickup ?? false, emergencyContactPriority: link?.emergencyContactPriority ?? null, receivesAcademicReports: link?.receivesAcademicReports ?? true, receivesAttendanceAlerts: link?.receivesAttendanceAlerts ?? true, contactRestrictions: link?.contactRestrictions ?? null, notes: link?.notes ?? null };
}
export class GuardianRelationshipState {
    busy = $state(false);
    current = $state<GuardianLink | undefined>();
    private disposed = false;
    constructor(private readonly service: ReturnType<typeof createRelationshipService>) {}

    dispose() {
        this.disposed = true;
        this.current = undefined;
    }

    async save(guardianId: string, studentId: string, fields: GuardianRelationshipFields, existing?: GuardianLink) {
        if (this.busy || this.disposed)
            return false;
        this.busy = true;
        try {
            const value = await this.service.save(guardianId, studentId, fields, existing);
            if (!value || this.disposed)
                return false;
            this.current = value;
            return true;
        }
        finally {
            this.busy = false;
        }
    }
}
