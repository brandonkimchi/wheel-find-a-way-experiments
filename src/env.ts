import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * Environment variables, set in `.env` locally and in Vercel's project settings when deployed.
 * Private (non-public) values are only importable on the server via `$app/env/private`.
 */
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: {
		description: 'Supabase project URL (Project Settings → API). Leave unset to disable accounts.',
		public: true,
		static: true,
		schema: (value) => value || undefined
	},
	PUBLIC_SUPABASE_ANON_KEY: {
		description:
			'Supabase anon (public) key. Safe in the browser: row-level security in supabase/schema.sql protects the data.',
		public: true,
		static: true,
		schema: (value) => value || undefined
	},
	ORS_API_KEY: {
		description: 'OpenRouteService API key. Leave unset to use the mock router.',
		// returning undefined makes it optional
		schema: (value) => value || undefined
	},
	ONEMAP_TOKEN: {
		description:
			'OneMap API token (JWT) for real Singapore cycling routes. Expires after ~3 days; prefer ONEMAP_EMAIL + ONEMAP_PASSWORD. Leave unset to use the mock router.',
		schema: (value) => value || undefined
	},
	ONEMAP_EMAIL: {
		description:
			'OneMap account email. With ONEMAP_PASSWORD, tokens are fetched and renewed automatically.',
		schema: (value) => value || undefined
	},
	ONEMAP_PASSWORD: {
		description: 'OneMap account password. Used with ONEMAP_EMAIL.',
		schema: (value) => value || undefined
	},
	LTA_ACCOUNT_KEY: {
		description:
			'LTA DataMall AccountKey for the Bicycle Parking dataset. Leave unset to use mock parking spots.',
		schema: (value) => value || undefined
	}
});
