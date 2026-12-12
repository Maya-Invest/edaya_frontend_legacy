import type { Lang } from './dictionaries';
import { browser } from '$app/environment';
import { readPreference, writePreference } from '$lib/preferences/storage';
import { derived, writable } from 'svelte/store';

const dictionaries: Partial<Record<Lang, Record<string, string>>> = {};
const complete = new Set<Lang>();

async function loadLanguage(language: Lang, full: boolean) {
	try {
		await loadDictionary(language, full);
	}
	catch (error) {
		if (language === 'en')
			throw error;
		// The selected chunk may be unavailable during a deployment.
		await loadDictionary('en', full);
	}
}

async function loadDictionary(language: Lang, full: boolean) {
	if (complete.has(language) || (!full && dictionaries[language]))
		return;
	if (full) {
		dictionaries[language] = language === 'fr'
			? (await import('./dictionaries/fr')).fr
			: (await import('./dictionaries/en')).en;
		complete.add(language);
	}
	else {
		const { core } = language === 'fr'
			? await import('./dictionaries/fr-core')
			: await import('./dictionaries/en-core');
		dictionaries[language] ??= core;
	}
}

export type { Lang } from './dictionaries';

function initialLang(): Lang {
	if (!browser)
		return 'fr';
	const stored = readPreference('local', 'lang');
	return stored === 'fr' || stored === 'en' ? stored : 'fr';
}

export const lang = writable<Lang>(initialLang());

lang.subscribe((l) => {
	if (browser) {
		writePreference('local', 'lang', l);
		document.documentElement.lang = l;
	}
});

export const locale = derived(lang, $lang => ($lang === 'fr' ? 'fr-FR' : 'en-US'));

function translate($lang: Lang, key: string, vars?: Record<string, string | number>): string {
	let s = dictionaries[$lang]?.[key] ?? dictionaries.en?.[key] ?? key;
	if (vars) {
		for (const [k, v] of Object.entries(vars)) {
			s = s.replace(`{${k}}`, String(v));
		}
	}
	return s;
}

const dictionaryVersion = writable(0);
let current = initialLang();
let fullLanguage = false;
let switchVersion = 0;

export async function prepareLanguage(pathname: string) {
	fullLanguage ||= !['/', '/dashboard', '/login'].includes(pathname);
	if (complete.has(current) || (!fullLanguage && dictionaries[current]))
		return;
	const language = current;
	await loadLanguage(language, fullLanguage);
	if (language !== current)
		await loadLanguage(current, fullLanguage);
	dictionaryVersion.update(version => version + 1);
}

export const t = derived([lang, dictionaryVersion], ([$lang]) => {
	return (key: string, vars?: Record<string, string | number>) => translate($lang, key, vars);
});

export async function setLang(l: Lang) {
	const version = ++switchVersion;
	// A user may follow a link or reload before the selected chunk has arrived.
	if (browser)
		writePreference('local', 'lang', l);
	try {
		await loadLanguage(l, fullLanguage);
		if (fullLanguage && !complete.has(l))
			await loadLanguage(l, true);
	}
	catch (error) {
		if (browser && version === switchVersion)
			writePreference('local', 'lang', current);
		throw error;
	}
	if (switchVersion !== version)
		return;
	current = l;
	lang.set(l);
}
