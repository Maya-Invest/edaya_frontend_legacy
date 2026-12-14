import type { Administration } from '$lib/composition/context';
import type { SettingsSection, SettingsSnapshot } from './sections';
import { beforeNavigate, goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { errorMessage } from '$lib/application/errors';
import { can } from '$lib/auth/platform-session';
import { createAdministrationMutation } from '$lib/state/administration.svelte';
import { t } from '$lib/ui.svelte';
import { onDestroy } from 'svelte';
import { SvelteURL } from 'svelte/reactivity';
import { fromStore } from 'svelte/store';
import { sectionSettings, settingsSections } from './sections';

export function createSettingsState(dependencies: Pick<Administration, 'adminSession' | 'id' | 'settings'>) {
  const { adminSession, settings: api } = dependencies;
  const admission = fromStore(adminSession);
  let snapshot = $state<SettingsSnapshot>();
  let draft = $state<SettingsSnapshot>();
  let loading = $state(false);
  let error = $state('');
  let reason = $state('');
  let revision = $state(0);
  let alive = true;
  let saved = $state(false);
  let leavingAfterSave = false;
  const tab = $derived(page.url.searchParams.get('tab') === 'schools' ? 'schools' : 'platform');
  const sections = $derived(settingsSections.filter(section => section.tab === tab));
  const editing = $derived(can(admission.current.me, 'PLATFORM_SETTINGS_MANAGE') && page.url.searchParams.get('modal') === 'edit-settings'
    ? sections.find(section => section.id === page.url.searchParams.get('modalTarget'))
    : undefined);
  const dirty = $derived(!!editing && !!draft && !!snapshot && (reason.trim() !== '' || editing.fields.some(field => draft![field.key] !== snapshot![field.key])));
  const mutation = createAdministrationMutation(dependencies, () => {});

  beforeNavigate((navigation) => {
    if (mutation.saving) {
      navigation.cancel();
      return;
    }
    if (!leavingAfterSave && dirty) {
      // Native confirmation also works while a modal owns focus.
      // eslint-disable-next-line no-alert
      if (navigation.willUnload || !window.confirm(t('Discard unsaved settings changes?', 'Abandonner les modifications non enregistrées ?')))
        navigation.cancel();
    }
  });
  onDestroy(() => {
    alive = false;
  });
  $effect(() => {
    const me = admission.current.me;
    void revision;
    let current = true;
    snapshot = undefined;
    error = '';
    const allowed = can(me, 'PLATFORM_SETTINGS_READ');
    loading = allowed;
    if (allowed) {
      void api.getSettings({}).then((value) => {
        if (current)
          snapshot = value;
      }).catch((e) => {
        if (current)
          error = errorMessage(e);
      }).finally(() => {
        if (current)
          loading = false;
      });
    }
    return () => {
      current = false;
    };
  });
  $effect(() => {
    draft = editing && snapshot ? { ...snapshot } : undefined;
    reason = '';
    mutation.reset();
  });
  function navigate(section?: SettingsSection) {
    const url = new SvelteURL(page.url);
    if (section) {
      url.searchParams.set('modal', 'edit-settings');
      url.searchParams.set('modalTarget', section.id);
    }
    else {
      url.searchParams.delete('modal');
      url.searchParams.delete('modalTarget');
    }
    return goto(resolve((url.pathname + url.search) as '/settings'), { noScroll: true, keepFocus: true });
  }
  return {
    get admission() { return admission.current; },
    get snapshot() { return snapshot; },
    get draft() { return draft; },
    get editing() { return editing; },
    get tab() { return tab; },
    get sections() { return sections; },
    get loading() { return loading; },
    get error() { return error; },
    get saved() { return saved; },
    get reason() { return reason; },
    set reason(value: string) { reason = value; },
    get saveError() {
      return mutation.error === 'ADMIN_REVISION_CONFLICT'
        ? t('Settings changed since you opened this page. Your changes have been kept. Close this form and reload the page before editing again.', 'Les paramètres ont changé depuis l’ouverture de cette page. Vos modifications sont conservées. Fermez ce formulaire et rechargez la page avant de modifier à nouveau.')
        : mutation.error;
    },
    mutation,
    refresh() { revision++; },
    edit(section: SettingsSection) {
      saved = false;
      void navigate(section);
    },
    close() {
      if (!mutation.saving)
        void navigate();
    },
    async save() {
      if (!draft || !snapshot || !editing || mutation.saving)
        return;
      const target = editing;
      const result = await mutation.run(`settings:${target.id}`, { revision: snapshot.revision, settings: sectionSettings(snapshot, draft, target), reason }, input => api.updateSettings(input));
      if (!result || !alive || editing?.id !== target.id)
        return;
      leavingAfterSave = true;
      try {
        await navigate();
        if (alive) {
          snapshot = result;
          saved = true;
        }
      }
      finally { leavingAfterSave = false; }
    },
  };
}
