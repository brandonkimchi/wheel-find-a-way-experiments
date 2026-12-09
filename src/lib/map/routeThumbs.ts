/**
 * Small map pictures of routes, for the cards in the feed and on Follow Route.
 *
 * Presentation feedback: a shared route was shown as a line on a blank grey box,
 * so you couldn't tell where it was. Now the line is drawn on the real map.
 *
 * How: one hidden MapLibre map, kept off-screen, draws each route in turn and
 * hands back a picture of it. One map for all cards (a map per card would run
 * out of graphics contexts), routes are drawn one after another, and each
 * picture is kept for the rest of the visit. MapLibre is only downloaded the
 * first time a picture is asked for, so the feed still opens quickly.
 */
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '#lib/types.ts';

/** picture size in CSS pixels (cards show it at 2:1), drawn at 2× for sharp screens */
const WIDTH = 360;
const HEIGHT = 180;
/** give up on one picture after this long: the card keeps its plain line */
const TIMEOUT_MS = 12_000;

const ROUTE = 'thumb-route';

/**
 * A finished picture, and where the route's two ends are on it, as fractions of
 * its width and height (0–1). The ends aren't drawn into the picture: the card
 * lays its own Start / End markers over it at these spots, so they stay the same
 * readable size whether the picture is shown 100 px wide or 330.
 */
export interface Thumb {
	url: string;
	start: [x: number, y: number];
	end: [x: number, y: number];
}

/** finished pictures by key, usually the route's id */
const done = new Map<string, Thumb>();
/** pictures on their way, so two cards asking for the same route share one */
const inFlight = new Map<string, Promise<Thumb>>();
/** the queue: each picture starts when the one before it has finished */
let last: Promise<unknown> = Promise.resolve();
let renderer: Promise<MapLibreMap> | null = null;

async function createRenderer(): Promise<MapLibreMap> {
	const [maplibre, { Protocol }, { basemapStyle }, worker] = await Promise.all([
		import('maplibre-gl'),
		import('pmtiles'),
		import('./basemap.ts'),
		import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')
	]);
	maplibre.setWorkerUrl(worker.default);
	// same protocol the main map registers; doing it again is harmless
	maplibre.addProtocol('pmtiles', new Protocol().tile);

	// Off-screen but still laid out, so the map has a real size to draw into.
	const box = document.createElement('div');
	box.setAttribute('aria-hidden', 'true');
	box.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDTH}px;height:${HEIGHT}px;pointer-events:none`;
	document.body.append(box);

	const map = new maplibre.Map({
		container: box,
		style: basemapStyle({ labels: false }),
		interactive: false,
		attributionControl: false, // RouteThumb shows the credit on the picture
		fadeDuration: 0,
		pixelRatio: 2,
		// keep the drawn frame readable, so it can be copied out as a picture
		canvasContextAttributes: { preserveDrawingBuffer: true }
	});
	await map.once('load');

	const empty = { type: 'FeatureCollection' as const, features: [] };
	map.addSource(ROUTE, { type: 'geojson', data: empty });
	// the same white casing + blue line as the main map, drawn bold enough to read
	// when the picture is shown small (about 100 px wide on the Follow Route cards)
	map.addLayer({
		id: 'thumb-casing',
		type: 'line',
		source: ROUTE,
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 }
	});
	map.addLayer({
		id: 'thumb-line',
		type: 'line',
		source: ROUTE,
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-color': '#0b63f3', 'line-width': 5.5 }
	});
	return map;
}

async function draw(coords: LngLat[]): Promise<Thumb> {
	const map = await (renderer ??= createRenderer());
	const { LngLatBounds } = await import('maplibre-gl');

	(map.getSource(ROUTE) as GeoJSONSource).setData({
		type: 'Feature',
		properties: {},
		geometry: { type: 'LineString', coordinates: coords }
	});
	const bounds = coords.reduce((b, c) => b.extend(c), new LngLatBounds(coords[0], coords[0]));
	// room around the line for the Start / End markers the card puts on top
	map.fitBounds(bounds, { padding: 34, maxZoom: 16, animate: false });

	// "idle" = every tile for this view has loaded and been drawn
	await map.once('idle');
	const blob = await new Promise<Blob | null>((resolve) =>
		map.getCanvas().toBlob(resolve, 'image/jpeg', 0.85)
	);
	if (!blob) throw new Error('Could not copy the map picture');
	const spot = (at: LngLat): [number, number] => {
		const p = map.project(at);
		return [p.x / WIDTH, p.y / HEIGHT];
	};
	return {
		url: URL.createObjectURL(blob),
		start: spot(coords[0]),
		end: spot(coords[coords.length - 1])
	};
}

const timeout = (ms: number) =>
	new Promise<never>((_, reject) =>
		setTimeout(() => reject(new Error('Map picture timed out')), ms)
	);

/**
 * A map picture of a route (a URL for an `<img>`) and where its ends are on it.
 * Rejects if it can't be drawn (no WebGL, tiles unreachable, too slow); callers
 * keep their fallback.
 */
export function routeThumb(key: string, coords: LngLat[]): Promise<Thumb> {
	const ready = done.get(key);
	if (ready) return Promise.resolve(ready);
	const waiting = inFlight.get(key);
	if (waiting) return waiting;
	if (coords.length < 2) return Promise.reject(new Error('Not a line'));

	const job = last
		.catch(() => {}) // a failed picture doesn't stop the ones queued behind it
		.then(() => Promise.race([draw(coords), timeout(TIMEOUT_MS)]))
		.then((thumb) => {
			done.set(key, thumb);
			return thumb;
		})
		.finally(() => inFlight.delete(key));
	last = job;
	inFlight.set(key, job);
	return job;
}
