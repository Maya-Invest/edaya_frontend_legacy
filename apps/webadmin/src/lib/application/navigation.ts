export interface AdministrationNavigation {
	readonly url: URL;
	go: (href: string, options: { replaceState?: boolean; noScroll?: boolean; keepFocus?: boolean }) => Promise<void>;
	before: (guard: (navigation: { willUnload: boolean; cancel: () => void }) => void) => void;
}
