const dateOptions = { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'medium' } as const;
const dates = {
	en: new Intl.DateTimeFormat('en', dateOptions),
	fr: new Intl.DateTimeFormat('fr', dateOptions),
};

interface LocaleEffects {
	read: () => string | null;
	write: (locale: string) => void;
	language: (locale: string) => void;
}

export function createLocale(effects: LocaleEffects) {
	const ui = $state({ locale: 'fr' as 'fr' | 'en' });

	function restoreLocale() {
		try {
			const saved = effects.read();
			if (saved === 'en' || saved === 'fr')
				ui.locale = saved;
		}
		catch { /* Language selection also works when browser storage is unavailable. */ }
		effects.language(ui.locale);
	}

	function selectLocale(locale: string) {
		if (locale !== 'en' && locale !== 'fr')
			return;
		ui.locale = locale;
		effects.language(locale);
		try {
			effects.write(locale);
		}
		catch { /* Keep the selected language for this visit. */ }
	}

	function t(en: string, fr: string): string {
		return ui.locale === 'fr' ? fr : en;
	}

	function timestamp(value: string | null | undefined, empty = '—') {
		if (!value)
			return empty;
		const date = Date.parse(value);
		return Number.isNaN(date) ? value : `${dates[ui.locale].format(date)} UTC`;
	}

	return { ui, restoreLocale, selectLocale, t, timestamp, dispose() {
		ui.locale = 'fr';
	} };
}
