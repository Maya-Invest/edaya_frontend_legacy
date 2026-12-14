interface ThemeEffects {
	mode?: string;
	palette?: string;
	dark: () => boolean;
	apply: (choice: string, palette: string, mode: 'light' | 'dark') => void;
	remember: (key: string, value: string) => void;
}

export function createThemeStore(effects: ThemeEffects) {
	let choice = $state(effects.mode ?? 'system');
	let palette = $state(effects.palette ?? 'edaya');
	const dark = $derived(choice === 'dark' || (choice === 'system' && effects.dark()));

	$effect.pre(() => {
		effects.apply(choice, palette, dark ? 'dark' : 'light');
	});

	return {
		get dark() { return dark; },
		get choice() { return choice; },
		get palette() { return palette; },
		selectPalette(next: string) {
			if (next !== 'edaya' && next !== 'default')
				return;
			palette = next;
			effects.remember('edaya-admin-palette', palette);
		},
		select(next: string) {
			if (!['system', 'light', 'dark'].includes(next))
				return;
			choice = next;
			effects.remember('edaya-admin-theme', choice);
		},
	};
}
