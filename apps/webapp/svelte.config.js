import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import adapter from '@sveltejs/adapter-static';

const testOtpAccess = (process.env.PUBLIC_TEST_OTP_ACCESS ?? loadEnv(process.env.NODE_ENV ?? 'development', fileURLToPath(new URL('.', import.meta.url)), 'PUBLIC_TEST_OTP_ACCESS').PUBLIC_TEST_OTP_ACCESS) === 'true';

// Keep temporary previews separate from the default deployable directory.
const output = process.env.EDAYA_BUILD_OUTPUT === 'preview' ? '.svelte-kit/preview' : 'build';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		experimental: {
			async: true,
		},
	},
	kit: {
		alias: {
			
			'$tests': 'tests',
			'$testOtpPanel': testOtpAccess ? 'src/lib/smart-components/test-otp-panel/TestOtpPanel.svelte' : 'src/lib/smart-components/test-otp-panel/DisabledOtpPanel.svelte',
		},
		paths: {
			relative: false,
		},
		adapter: adapter({
			pages: output,
			assets: output,
			fallback: '200.html',
			strict: false,
		}),
		prerender: {
			handleUnseenRoutes: 'ignore',
		},
	},
};

export default config;
