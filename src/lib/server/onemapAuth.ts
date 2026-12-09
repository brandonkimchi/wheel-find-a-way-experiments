/**
 * OneMap auth (originally by lacro29, from the `api` branch).
 *
 * Tokens from POST /api/auth/post/getToken {email, password} expire after ~3 days.
 * With an email + password we log in ourselves, cache the token in memory and
 * renew it shortly before it expires. A pasted ONEMAP_TOKEN is the fallback.
 */
import { fetchWithRetry } from './retry.ts';

const TOKEN_URL = 'https://www.onemap.gov.sg/api/auth/post/getToken';

export interface OneMapCredentials {
	email?: string;
	password?: string;
	token?: string;
}

let cached: { token: string; expiresAt: number } | null = null;
/** a login under way: requests arriving meanwhile wait for it instead of logging in again */
let pending: Promise<string> | null = null;

async function login(email: string, password: string, fetch: typeof globalThis.fetch) {
	if (cached && cached.expiresAt - Date.now() > 10 * 60_000) return cached.token;
	pending ??= freshLogin(email, password, fetch).finally(() => (pending = null));
	return pending;
}

async function freshLogin(email: string, password: string, fetch: typeof globalThis.fetch) {
	const res = await fetchWithRetry(fetch, TOKEN_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email, password })
	});
	if (!res.ok) throw new Error(`OneMap auth ${res.status}: ${await res.text()}`);

	const data = (await res.json()) as { access_token: string; expiry_timestamp: string | number };
	cached = { token: data.access_token, expiresAt: Number(data.expiry_timestamp) * 1000 };
	return cached.token;
}

export function hasOneMapCredentials(creds: OneMapCredentials) {
	return Boolean((creds.email && creds.password) || creds.token);
}

/** Prefer logging in (tokens renew themselves); fall back to a pasted token if the login fails. */
export async function getOneMapToken(creds: OneMapCredentials, fetch: typeof globalThis.fetch) {
	if (creds.email && creds.password) {
		try {
			return await login(creds.email, creds.password, fetch);
		} catch (e) {
			if (!creds.token) throw e;
			console.warn('OneMap login failed, using ONEMAP_TOKEN instead:', (e as Error).message);
		}
	}
	if (creds.token) return creds.token;
	throw new Error('OneMap: no credentials');
}
