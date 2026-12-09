import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
	// v1 and v2 can run side by side (npm run dev:v1 / dev:v2): give each its own cache
	cacheDir: `node_modules/.vite-${mode}`,
	worker: {
		format: 'es'
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// check for a new deploy every 2 minutes (default: hourly); see +layout.svelte
			version: { pollInterval: 120_000 }
		})
	]
}));
