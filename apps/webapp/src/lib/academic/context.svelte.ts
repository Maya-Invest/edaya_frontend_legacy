import { browser } from '$app/environment';
import { lang } from '$lib/i18n';
import { readPreference, writePreference } from '$lib/preferences/storage';
import { invalidatePageQueryCache } from '$lib/queries/page-query-cache';
import { AcademicContext } from './academic-store.svelte';

export const academicContext = new AcademicContext({ browser, lang, readPreference, writePreference, invalidate: invalidatePageQueryCache });
