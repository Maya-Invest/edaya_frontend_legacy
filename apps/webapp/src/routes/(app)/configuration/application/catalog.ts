export interface CatalogNavigation {
	schoolId: () => string;
	navigate: (href: string) => void;
}
