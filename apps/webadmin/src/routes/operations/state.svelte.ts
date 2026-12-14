import type { Administration } from '$lib/composition/context';
import type { components } from '@maya-invest/edaya-api-client/schema';
import { errorMessage } from '$lib/application/errors';
import { can } from '$lib/auth/platform-session';
import { listQuery } from '$lib/state/administration.svelte';
import { SvelteURL, SvelteURLSearchParams } from 'svelte/reactivity';
import { fromStore } from 'svelte/store';

import { deliveryFilters } from './filters';

export function createOperationsState(dependencies: Pick<Administration, 'navigation' | 'adminSession' | 'operations'>) {
  const { adminSession, operations: api } = dependencies;
  const admission = fromStore(adminSession);
  let result = $state<components['schemas']['NotificationDeliveryListResponse'] | null>(null);
  let detail = $state<components['schemas']['NotificationDeliveryInspectionResponse'] | null>(null);
  let error = $state('');
  let detailError = $state('');
  let loading = $state(false);
  let revision = $state(0);
  const query = $derived(listQuery(dependencies.navigation.url));
  const schoolId = $derived(dependencies.navigation.url.searchParams.get('schoolId')?.trim() ?? '');
  const deliveryId = $derived(dependencies.navigation.url.searchParams.get('delivery'));
  const offset = $derived(Math.max(0, Number.parseInt(dependencies.navigation.url.searchParams.get('offset') ?? '0') || 0));
  $effect(() => {
    const actor = admission.current.me;
    const school = schoolId;
    const skip = offset;
    void revision;
    let active = true;
    result = null;
    error = '';
    if (!can(actor, 'PLATFORM_NOTIFICATION_LOG_READ')) {
      loading = false;
      return;
    }
    loading = true;
    void api.listNotificationDeliveries({
        ...(school ? { schoolId: school } : {}),
        ...deliveryFilters(new SvelteURLSearchParams(query)),
        offset: skip,
        limit: 25,
      })
      .then((data) => {
        if (active) {
          result = data;
        }
      })
      .catch((e) => {
        if (active) {
          error = errorMessage(e);
        }
      })
      .finally(() => {
        if (active) {
          loading = false;
        }
      });
    return () => {
      active = false;
    };
  });
  $effect(() => {
    void revision;
    const id = deliveryId;
    const school = schoolId;
    const actor = admission.current.me;
    let active = true;
    detail = null;
    detailError = '';
    if (id && can(actor, 'PLATFORM_NOTIFICATION_LOG_READ')) {
      void api.inspectNotificationDelivery({
          deliveryId: id,
          ...(school ? { schoolId: school } : {}),
        })
        .then((data) => {
          if (active) {
            detail = data;
          }
        })
        .catch((e) => {
          if (active) {
            detailError = errorMessage(e);
          }
        });
    }
    return () => {
      active = false;
    };
  });
  function navigate(key: string, value: string | undefined = undefined) {
    const url = new SvelteURL(dependencies.navigation.url);
    if (key === 'offset') {
      const stack = (url.searchParams.get('previous') || '').split(',').filter(Boolean);
      if (Number(value) > offset)
stack.push(String(offset));
      else value = stack.pop() ?? '0';
      url.searchParams.set('previous', stack.slice(-80).join(','));
      url.searchParams.delete('delivery');
    }
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
    else {
      url.searchParams.delete(key);
    }
    void dependencies.navigation.go(url.pathname + url.search, {
      noScroll: true,
      keepFocus: true,
    });
  }
  return {
    get admission() {
      return admission.current;
    },
    get result() {
      return result;
    },
    get detail() {
      return detail;
    },
    get error() {
      return error;
    },
    get detailError() {
      return detailError;
    },
    get loading() {
      return loading;
    },
    get revision() {
      return revision;
    },
    set revision(next: typeof revision) {
      revision = next;
    },
    get schoolId() {
      return schoolId;
    },
    get deliveryId() {
      return deliveryId;
    },
    get offset() {
      return offset;
    },
    navigate,
  };
}
