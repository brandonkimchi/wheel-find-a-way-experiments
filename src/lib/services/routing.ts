import type { LngLat, Place, Route } from '#lib/types.ts';

/** What riders see when no real route could be found. */
export const NO_REAL_ROUTE = "Couldn't get a real route, try again";

/**
 * Routing is down (or the server sent back the made-up demo route because
 * OneMap and OpenRouteService both failed). The message is fit to show riders.
 */
export class NoRealRouteError extends Error {
	constructor() {
		super(NO_REAL_ROUTE);
	}
}

/**
 * The server falls back to a made-up demo route when OneMap and OpenRouteService
 * both fail. That's handy on a dev machine with no API keys, but on the live site
 * a rider must never be sent down a fake line, so it counts as a failure there.
 */
const allowDemo = import.meta.env.DEV;
const isReal = (r: Route) => allowDemo || r.source !== 'mock';

async function post<T>(body: object): Promise<T> {
	let res: Response;
	try {
		res = await fetch('/api/route', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
	} catch (e) {
		console.error('Routing request failed:', e);
		throw new NoRealRouteError();
	}
	if (!res.ok) {
		console.error(`Routing failed (${res.status})`);
		throw new NoRealRouteError();
	}
	return res.json();
}

/**
 * Waits before trying again (ms, before the random part is added). When many
 * riders plan at the same moment, OneMap and OpenRouteService can both turn a
 * request away even after the server's own retries; a few seconds later the
 * same request goes through. The second wait is longer, to get past a longer
 * busy spell (a 50-rider load test still had one route fail after one retry).
 */
const RETRY_WAITS_MS = [2000, 5000];

/**
 * Try up to twice more before giving up. The random part of each wait
 * (up to as long again) keeps everyone's retries from landing together.
 */
async function withRetries<T>(attempt: () => Promise<T>): Promise<T> {
	for (const wait of RETRY_WAITS_MS) {
		try {
			return await attempt();
		} catch (e) {
			if (!(e instanceof NoRealRouteError)) throw e;
			await new Promise((r) => setTimeout(r, wait + Math.random() * wait));
		}
	}
	return attempt();
}

/**
 * Ask our own server for a route. The server decides which provider to use.
 * `mode: 'walk'` gets a route on foot, for walking to a shared bike.
 */
export function fetchRoute(
	from: Place,
	to: Place,
	mode: 'cycle' | 'walk' = 'cycle'
): Promise<Route> {
	return withRetries(async () => {
		const route = await post<Route>({ from, to, mode });
		if (!isReal(route)) throw new NoRealRouteError();
		return route;
	});
}

/**
 * Up to 3 different routes to choose from (often just 1 for short trips).
 * `avoid` lists spots (e.g. a reported closure) the routes should steer clear of.
 */
export function fetchRouteOptions(from: Place, to: Place, avoid: LngLat[] = []): Promise<Route[]> {
	return withRetries(async () => {
		const routes = (await post<Route[]>({ from, to, alternatives: true, avoid })).filter(isReal);
		if (!routes.length) throw new NoRealRouteError();
		return routes;
	});
}

/** The message to show for a failed routing call: the "no real route" one, or `fallback`. */
export function routingError(e: unknown, fallback: string) {
	return e instanceof NoRealRouteError ? e.message : fallback;
}

/** Order routes by least riding on roads, unknowns last; ties keep the original order. */
export function byFewestRoads(routes: Route[]): Route[] {
	return [...routes].sort((a, b) => (a.roadShare ?? 2) - (b.roadShare ?? 2));
}
