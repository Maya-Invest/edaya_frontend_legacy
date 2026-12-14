import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { can } from '$lib/auth/platform-session';
import { createAdministrationList, createAdministrationMutation } from '$lib/state/administration.svelte';
import { jobFilters } from './filters';

type Job = components['schemas']['ListOperationsResponse']['items'][number];
export function createDiagnosticsState(dependencies: Pick<Administration, 'navigation' | 'adminSession' | 'id' | 'operations'>) {
  const { operations: api } = dependencies;
  const jobs = createAdministrationList(dependencies, 'PLATFORM_OPERATIONS_READ', (input, params) => api.listOperations({ ...input, ...jobFilters(params) }));
  const mutation = createAdministrationMutation(dependencies, jobs.refresh);
  const inspection = createAdministrationMutation(dependencies, () => {});
  let target = $state<Job>();
  let reason = $state('');
  let email = $state('');
  let revoking = $state(false);
  let account = $state<components['schemas']['InspectAccountResponse']>();
  let projectionPending = $state(false);
  $effect(() => {
    if (!can(jobs.admission.me, 'PLATFORM_ACCOUNT_READ')) {
      account = undefined;
      email = '';
      revoking = false;
    }
  });
  return { jobs, mutation, inspection, get target() {
    return target;
  }, get reason() {
    return reason;
  }, set reason(value: string) {
    reason = value;
  }, get email() {
    return email;
  }, set email(value: string) {
    email = value;
  }, get account() {
    return account;
  }, get revoking() {
    return revoking;
  }, get projectionPending() {
    return projectionPending;
  }, retry(row: Job) {
    target = row;
    reason = '';
    mutation.reset();
  }, revoke() {
    revoking = true;
    reason = '';
    mutation.reset();
  }, close() {
    if (!mutation.saving) {
      target = undefined;
      revoking = false;
    }
  }, async inspect() {
    account = undefined;
    inspection.reset();
    projectionPending = false;
    const result = await inspection.run('account.inspect', { email }, input => api.inspectAccount(input));
    if (can(jobs.admission.me, 'PLATFORM_ACCOUNT_READ'))
      account = result;
  }, async confirm() {
    if (target?.schoolId) {
      const result = await mutation.run('operation.retry', { id: target.id, schoolId: target.schoolId, updatedAt: target.updatedAt, reason }, input => api.retryOperation(input));
      if (result)
        target = undefined;
    }
    else if (revoking && account) {
      const result = await mutation.run('account.revoke', { subjectId: account.subjectId, reason }, input => api.revokeAccountSessions(input));
      if (result) {
        revoking = false;
        account = { ...account, activeSessions: 0 };
        projectionPending = result.auditProjectionPending;
      }
    }
  } };
}
