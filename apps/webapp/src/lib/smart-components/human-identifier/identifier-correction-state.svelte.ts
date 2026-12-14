import type { IdentifierCorrectionPort } from '$lib/application/identifier-correction';
import type { PersonKind } from '$lib/people-profile-fields';
import { identifierGroups } from './identifier-groups';

interface Context { kind: PersonKind; entityId: string; identifier: string; onCorrected: (value: string) => void }
export class IdentifierCorrectionState {
 open = $state(false);
 busy = $state(false);
 proposed = $state('');
 expected = $state('');
 private contextKey = '';
 private attempt = '';
 constructor(private readonly ports: IdentifierCorrectionPort, private context: () => Context) {}
 private key = () => JSON.stringify([this.ports.authSession.schoolId, this.ports.caller(), this.context().kind, this.context().entityId]);
 get normalized() { return this.proposed.normalize('NFKC').trim().replace(/[a-z]/g, letter => letter.toUpperCase()); }
 get valid() { return this.normalized.length <= 20 && (!this.normalized || /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(this.normalized)) && this.normalized !== this.expected && this.contextKey === this.key(); }
 begin = () => {
 this.expected = this.context().identifier;
  this.proposed = this.expected;
  this.contextKey = this.key();
  this.attempt = this.ports.newId();
  this.open = true;
};

 submit = async () => {
  if (!this.valid || this.busy)
return;
  this.busy = true;
  const context = this.context();
  const key = this.contextKey;
  try {
   const result = await this.ports.runMutation(() => this.ports.correctHumanIdentifier({ group: identifierGroups[context.kind], entityId: context.entityId, expectedIdentifier: this.expected || null, identifier: this.normalized || null, requestId: this.attempt }), { successMessage: this.ports.translate('identifier.corrected'), versionKeys: ['students', 'teachers', 'guardians', 'staff'] });
   if (result && key === this.key()) {
 context.onCorrected(result.identifier ?? '');
  this.open = false;
}
  }
 finally { this.busy = false; }
 };
}
