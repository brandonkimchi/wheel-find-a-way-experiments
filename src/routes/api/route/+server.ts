import { json, error } from '@sveltejs/kit';
import { ORS_API_KEY, ONEMAP_TOKEN, ONEMAP_EMAIL, ONEMAP_PASSWORD } from '$app/env/private';
import { mockRoute } from '#lib/mocks/mockRoute.ts';
import { getOneMapToken, hasOneMapCredentials } from '#lib/server/onemapAuth.ts';
import { fetchWithRetry } from '#lib/server/retry.ts';
import {
	decodePolyline,
	distance,
	distanceToLine,
	lineOverlap,
	nearestIndex,
	pointAhead
} from '#lib/geo.ts';
import type { LngLat, Maneuver, Place, Route, RouteStep } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/**
 * POST /api/route  { from: Place, to: Place }                     →  Route
 * POST /api/route  { from: Place, to: Place, alternatives: true }  →  Route[]
 *
 * Runs on the server, so the routing API key never reaches the browser.
 * Providers are tried in order and fall back to the mock router on failure:
 *   1. ONEMAP_EMAIL + ONEMAP_PASSWORD (auto-renewing) or ONEMAP_TOKEN set → OneMap cycling route (Singapore)
 *   2. ORS_API_KEY set → OpenRouteService cycling route
 *   3. otherwise       → mock route (works offline, good for UI work)
 *
 * With `alternatives`, up to 3 routes come back: OneMap's (it only ever gives one,
 * but it knows the park connectors) followed by OpenRouteService's alternatives,
 * which also say how much of each is on roads (for "Avoid roads"). ORS routes that
 * mostly retrace OneMap's are dropped. Short trips often have just one route.
 */
export const POST: RequestHandler = async ({ request, fetch }) => {
	const body = (await request.json().catch(() => null)) as {
		from?: Place;
		to?: Place;
		alternatives?: boolean;
		/** spots to steer clear of, e.g. a reported closure (bypass while riding) */
		avoid?: LngLat[];
		/** 'walk' for a route on foot (to a shared bike you're about to rent); default cycling */
		mode?: TravelMode;
	} | null;
	if (!body?.from?.coord || !body?.to?.coord) error(400, 'Expected { from, to } with coords');
	const { from, to } = body;
	const avoid = (body.avoid ?? []).filter(
		(p): p is LngLat => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
	);

	// On foot: one route, timed at walking pace. (No alternatives or detours: it's a
	// short walk to a bike, not a ride.)
	if (body.mode === 'walk')
		return json(atPace(await bestRoute(from, to, fetch, 'walk'), WALKING_KMH));

	if (body.alternatives) return json((await routeOptions(from, to, fetch, avoid)).map(atOnePace));
	return json(atOnePace(await bestRoute(from, to, fetch)));
};

/** How the trip is made. Cycling everywhere, except the walk to a shared bike. */
type TravelMode = 'cycle' | 'walk';

/** How close (metres) a route may pass an avoided spot before it counts as going through it. */
const AVOID_M = 30;

/** Does the route keep clear of every avoided spot? */
function avoids(route: Route, avoid: LngLat[]): boolean {
	return avoid.every((p) => distanceToLine(p, route.coordinates) > AVOID_M);
}

/**
 * Riding speed used for every time estimate, in km/h. Providers disagree wildly
 * (OneMap assumes ~9 km/h, OpenRouteService ~16 km/h), which made routes from
 * different providers impossible to compare. A relaxed city pace; Singapore is flat.
 */
const RIDING_KMH = 15;

/** Walking speed for the time estimate of a route on foot, in km/h. */
const WALKING_KMH = 4.5;

/** Replace the provider's time estimate with distance at a set speed. */
function atPace(route: Route, kmh: number): Route {
	return { ...route, duration: route.distance / ((kmh * 1000) / 3600) };
}

/** Replace the provider's time estimate with distance at RIDING_KMH. */
const atOnePace = (route: Route) => atPace(route, RIDING_KMH);

/** OneMap's route, or null if OneMap isn't configured or fails. */
async function tryOneMap(
	from: Place,
	to: Place,
	fetch: typeof globalThis.fetch,
	mode: TravelMode = 'cycle'
) {
	const oneMapCreds = { email: ONEMAP_EMAIL, password: ONEMAP_PASSWORD, token: ONEMAP_TOKEN };
	if (!hasOneMapCredentials(oneMapCreds)) return null;
	try {
		return await oneMap(from, to, await getOneMapToken(oneMapCreds, fetch), fetch, mode);
	} catch (e) {
		console.error('OneMap routing failed:', e);
		return null;
	}
}

/**
 * Up to 3 different routes: OneMap first, then ORS alternatives that aren't near-copies.
 *
 * With `avoid` (a reported closure to steer around), ORS is asked to route around
 * each spot and only routes that keep clear count. Avoidance is judged BEFORE
 * near-copies are dropped: a detour that leaves the main route for 200 m and
 * rejoins it is mostly identical to it, but it is exactly what the rider wants.
 * If nothing is clear, the spots are pushed further along the way and the fence
 * widened, because a fence on the very stretch the rider stands on makes ORS
 * give up ("route could not be found"). If still nothing, the normal options
 * come back rather than none.
 */
async function routeOptions(
	from: Place,
	to: Place,
	fetch: typeof globalThis.fetch,
	avoid: LngLat[] = []
) {
	const orsOptions = (spots: LngLat[], fenceM: number) =>
		ORS_API_KEY
			? openRouteService(from, to, ORS_API_KEY, fetch, true, spots, fenceM).catch((e) => {
					console.error('OpenRouteService alternatives failed:', e);
					return [] as Route[];
				})
			: Promise.resolve([] as Route[]);

	const [main, ors] = await Promise.all([
		tryOneMap(from, to, fetch),
		orsOptions(avoid, AVOID_M * 2)
	]);
	const candidates = main ? [main, ...ors] : ors;
	if (!avoid.length) return finish(dedupe(candidates), from, to);

	let clear = candidates.filter((r) => avoids(r, avoid));
	if (!clear.length && ORS_API_KEY) {
		// Long road edges (campus roads, expressway-side paths) swallow the rider's own
		// segment: keep pushing the fence along the way until ORS can leave it.
		const along = (metres: number) =>
			main ? avoid.map((p) => pointAhead(main.coordinates, p, metres)) : avoid;
		const attempts: [LngLat[], number][] = [
			[along(70), AVOID_M * 2],
			[along(70), AVOID_M * 6],
			[along(170), AVOID_M * 2],
			[along(300), AVOID_M * 2]
		];
		for (const [spots, fenceM] of attempts) {
			const more = await orsOptions(spots, fenceM);
			clear = more.filter((r) => avoids(r, spots));
			if (clear.length) break;
		}
	}
	if (!clear.length) return finish(dedupe(candidates), from, to);
	return finish(
		dedupe(clear).map((r) => ({ ...r, detour: true })),
		from,
		to
	);
}

/** At most 3 routes, or the mock route when there are none at all. */
function finish(routes: Route[], from: Place, to: Place): Route[] {
	return routes.length ? routes.slice(0, 3) : [mockRoute(from, to)];
}

/** Drop routes that mostly retrace one already kept (first one wins). */
function dedupe(routes: Route[]): Route[] {
	const kept: Route[] = [];
	for (const r of routes) if (kept.every((k) => overlap(r, k) < 0.8)) kept.push(r);
	return kept;
}

/** Share (0–1) of route `a` that runs within ~30 m of route `b`. */
const overlap = (a: Route, b: Route) => lineOverlap(a.coordinates, b.coordinates);

/** One route from the first provider that works: OneMap → OpenRouteService → mock. */
async function bestRoute(
	from: Place,
	to: Place,
	fetch: typeof globalThis.fetch,
	mode: TravelMode = 'cycle'
): Promise<Route> {
	const main = await tryOneMap(from, to, fetch, mode);
	if (main) return main;

	if (ORS_API_KEY) {
		try {
			return (await openRouteService(from, to, ORS_API_KEY, fetch, false, [], undefined, mode))[0];
		} catch (e) {
			console.error('OpenRouteService failed, falling back to mock:', e);
		}
	}

	return mockRoute(from, to);
}

// ── OneMap ──────────────────────────────────────────────────────────────────

/**
 * OneMap `route_instructions` are tuples shaped like:
 *   [0] direction   "Right" | "Straight" | "Left" | "Slight Left" | …
 *   [1] road name   "SOMAPAH ROAD"
 *   [2] distance     metres
 *   [3] "lat,lng"    position where the step starts
 *   [4] time         seconds
 *   [5] "287m"       distance label
 *   [9] instruction  human-readable, e.g. "Head West On Somapah Road"
 * There is no geometry index, so we map [3] to the nearest decoded vertex.
 */
function oneMapManeuver(
	direction: string | undefined,
	isFirst: boolean,
	isLast: boolean
): Maneuver {
	if (isFirst) return 'depart';
	if (isLast) return 'arrive';
	const d = (direction ?? '').toLowerCase();
	if (d.includes('slight') && d.includes('left')) return 'slight-left';
	if (d.includes('slight') && d.includes('right')) return 'slight-right';
	if (d.includes('left')) return 'left';
	if (d.includes('right')) return 'right';
	return 'straight';
}

type OneMapInstruction = [
	string, // 0 direction
	string, // 1 road name
	number, // 2 distance (m)
	string, // 3 "lat,lng" start position
	number, // 4 time (s)
	string, // 5 distance label
	...unknown[] // 6.. bearings, mode, [9] instruction text
];

/** Parse OneMap's "lat,lng" position string into our [lng, lat] order. */
function parseLatLng(s: string | undefined): LngLat | null {
	if (!s) return null;
	const [lat, lng] = s.split(',').map(Number);
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
	return [lng, lat];
}

async function oneMap(
	from: Place,
	to: Place,
	key: string,
	fetch: typeof globalThis.fetch,
	mode: TravelMode = 'cycle'
): Promise<Route> {
	// OneMap wants lat,lng (opposite of our [lng, lat] LngLat order).
	const start = `${from.coord[1]},${from.coord[0]}`;
	const end = `${to.coord[1]},${to.coord[0]}`;
	const url =
		`https://www.onemap.gov.sg/api/public/routingsvc/route` +
		`?start=${start}&end=${end}&routeType=${mode}`;

	const res = await fetchWithRetry(fetch, url, { headers: { Authorization: key } });
	if (!res.ok) throw new Error(`OneMap ${res.status}: ${await res.text()}`);

	const data = (await res.json()) as {
		route_geometry?: string;
		route_summary?: { total_distance: number; total_time: number };
		route_instructions?: OneMapInstruction[];
		error?: string;
	};
	if (!data.route_geometry || !data.route_summary) {
		throw new Error(`OneMap: unexpected response ${JSON.stringify(data).slice(0, 200)}`);
	}

	const coordinates = decodePolyline(data.route_geometry, 5);
	const instructions = data.route_instructions ?? [];

	const steps: RouteStep[] = instructions.map((ins, i) => {
		const isFirst = i === 0;
		const isLast = i === instructions.length - 1;
		const maneuver = oneMapManeuver(ins[0], isFirst, isLast);
		const road = ins[1] || 'the path';
		const text = typeof ins[9] === 'string' ? (ins[9] as string) : '';
		const at = parseLatLng(ins[3]);
		const startIndex = at ? nearestIndex(coordinates, at) : 0;
		return {
			maneuver,
			distance: ins[2] ?? 0,
			startIndex,
			instruction: isLast
				? `Arrive at ${to.name}`
				: text ||
					(isFirst ? `Head out on ${road}` : `Turn ${maneuver.replace('-', ' ')} onto ${road}`)
		};
	});

	return {
		from,
		to,
		coordinates,
		distance: data.route_summary.total_distance,
		duration: data.route_summary.total_time,
		source: 'onemap',
		steps
	};
}

// ── OpenRouteService ──────────────────────────────────────────────────────────

// OpenRouteService step "type" codes → our maneuvers
const ORS_TYPES: Record<number, Maneuver> = {
	0: 'left',
	1: 'right',
	2: 'left',
	3: 'right',
	4: 'slight-left',
	5: 'slight-right',
	6: 'straight',
	7: 'straight', // roundabout — treat as straight for now
	10: 'arrive',
	11: 'depart'
};

/** ORS waytype codes for roads (State Road, Road, Street); the rest are paths, cycleways, etc. */
const ORS_ROAD_WAYTYPES = new Set([1, 2, 3]);

interface OrsStep {
	type: number;
	instruction: string;
	distance: number;
	way_points: number[];
}

interface OrsFeature {
	geometry: { coordinates: LngLat[] };
	properties: {
		summary: { distance: number; duration: number };
		segments: { steps: OrsStep[] }[];
		extras?: { waytype?: { summary: { value: number; distance: number }[] } };
	};
}

/**
 * OpenRouteService directions. api.openrouteservice.org was retired on 2026-11-24
 * (it now answers 410 Gone); HeiGIT moved the same API, with the same keys, here.
 */
const ORS_DIRECTIONS = 'https://api.heigit.org/openrouteservice/v2/directions';

/** A small square (about 2 × `metres`) around a point, as a GeoJSON polygon ring. */
function squareAround([lng, lat]: LngLat, metres: number): LngLat[] {
	const dLat = metres / 111_320;
	const dLng = metres / (111_320 * Math.cos((lat * Math.PI) / 180));
	return [
		[lng - dLng, lat - dLat],
		[lng + dLng, lat - dLat],
		[lng + dLng, lat + dLat],
		[lng - dLng, lat + dLat],
		[lng - dLng, lat - dLat]
	];
}

async function openRouteService(
	from: Place,
	to: Place,
	key: string,
	fetch: typeof globalThis.fetch,
	alternatives: boolean,
	avoid: LngLat[] = [],
	fenceM = AVOID_M * 2,
	mode: TravelMode = 'cycle'
): Promise<Route[]> {
	// Squares to route around. Never fence in the start or the destination: ORS
	// then finds no route at all (a rider reporting a closure right where they stand).
	const fences = avoid
		.filter((p) => distance(p, from.coord) > fenceM + 10 && distance(p, to.coord) > fenceM + 10)
		.map((p) => [squareAround(p, fenceM)]);
	const profile = mode === 'walk' ? 'foot-walking' : 'cycling-regular';
	const res = await fetchWithRetry(fetch, `${ORS_DIRECTIONS}/${profile}/geojson`, {
		method: 'POST',
		headers: { Authorization: key, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			coordinates: [from.coord, to.coord],
			instructions: true,
			extra_info: ['waytype'],
			...(alternatives && {
				alternative_routes: { target_count: 3, share_factor: 0.6, weight_factor: 1.6 }
			}),
			...(fences.length && {
				options: { avoid_polygons: { type: 'MultiPolygon', coordinates: fences } }
			})
		})
	});
	if (!res.ok) throw new Error(`ORS ${res.status}: ${await res.text()}`);

	const data = (await res.json()) as { features: OrsFeature[] };
	return data.features.map((feature) => {
		const { distance, duration } = feature.properties.summary;
		const waytypes = feature.properties.extras?.waytype?.summary ?? [];
		const onRoads = waytypes
			.filter((w) => ORS_ROAD_WAYTYPES.has(w.value))
			.reduce((sum, w) => sum + w.distance, 0);

		return {
			from,
			to,
			coordinates: feature.geometry.coordinates,
			distance,
			duration,
			source: 'openrouteservice',
			roadShare: waytypes.length && distance ? onRoads / distance : undefined,
			steps: feature.properties.segments
				.flatMap((s) => s.steps)
				.map((s) => ({
					instruction: s.instruction,
					distance: s.distance,
					startIndex: s.way_points[0],
					maneuver: ORS_TYPES[s.type] ?? 'straight'
				}))
		};
	});
}
