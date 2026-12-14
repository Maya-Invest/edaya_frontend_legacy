import { installRunes } from '@edaya/web-testing/runes';
import { mock } from 'bun:test';

installRunes();

function resolvePath(route: string, params: Record<string, string | undefined> = {}): string {
	return route
		.replace(/\/\([^)]+\)/g, '')
		.replace(/\/\[\[([^\]]+)\]\]/g, (_, key: string) => params[key] ? `/${params[key]}` : '')
		.replace(/\[([^\]]+)\]/g, (_, key: string) => params[key] ?? '');
}

mock.module('$env/static/public', () => ({
	PUBLIC_API_URL: 'http://localhost:8787',
	PUBLIC_APP_ENV: 'test',
	PUBLIC_ALLOW_SCHOOL_REGISTRATION: undefined,
}));

mock.module('$app/environment', () => ({
	browser: false,
	dev: true,
	building: false,
	version: 'test',
}));

mock.module('$app/navigation', () => ({
	goto: () => Promise.resolve(),
	invalidate: () => Promise.resolve(),
	invalidateAll: () => Promise.resolve(),
	beforeNavigate: () => {},
	afterNavigate: () => {},
	disableScrollHandling: () => {},
}));

function readableStore<T>(value: T) {
	return {
		subscribe(run: (next: T) => void) {
			run(value);
			return () => {};
		},
	};
}

mock.module('$app/stores', () => ({
	page: readableStore({
		url: new URL('http://localhost/'),
		params: {},
		route: { id: null },
		status: 200,
		error: null,
		data: {},
		form: null,
		state: {},
	}),
	navigating: readableStore(null),
	updated: {
		...readableStore(false),
		check: async () => false,
	},
}));

mock.module('$app/paths', () => ({
	base: '',
	assets: '',
	resolve: resolvePath,
}));
