import type { LngLat } from './types';

const R = 6_371_000; // Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function distance(a: LngLat, b: LngLat): number {
	const dLat = rad(b[1] - a[1]);
	const dLng = rad(b[0] - a[0]);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.sqrt(h));
}

/** Compass bearing from a to b, 0–360°. Used to rotate the map in the riding direction. */
export function bearing(a: LngLat, b: LngLat): number {
	const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
	const x =
		Math.cos(rad(a[1])) * Math.sin(rad(b[1])) -
		Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
	return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Linear interpolation between two points (fine over the few metres between GPS fixes). */
export function lerp(a: LngLat, b: LngLat, t: number): LngLat {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Cumulative distance along a line at each vertex: [0, d01, d01+d12, …]. */
export function cumulative(line: LngLat[]): number[] {
	const out = [0];
	for (let i = 1; i < line.length; i++) out.push(out[i - 1] + distance(line[i - 1], line[i]));
	return out;
}

/** Index of the vertex closest to p. Good enough for snapping a rider to a dense route line. */
export function nearestIndex(line: LngLat[], p: LngLat): number {
	let best = 0;
	let bestD = Infinity;
	for (let i = 0; i < line.length; i++) {
		const d = distance(line[i], p);
		if (d < bestD) {
			bestD = d;
			best = i;
		}
	}
	return best;
}

/**
 * Decode a Google/OSRM-style encoded polyline into `LngLat[]`.
 *
 * OneMap's `route_geometry` is an encoded polyline at precision 5, with pairs
 * stored as (lat, lng). We return the repo's `[lng, lat]` order so the result
 * drops straight into MapLibre / GeoJSON.
 */
export function decodePolyline(encoded: string, precision = 5): LngLat[] {
	const factor = 10 ** precision;
	const out: LngLat[] = [];
	let index = 0;
	let lat = 0;
	let lng = 0;

	while (index < encoded.length) {
		let result = 0;
		let shift = 0;
		let byte: number;
		// latitude
		do {
			byte = encoded.charCodeAt(index++) - 63;
			result |= (byte & 0x1f) << shift;
			shift += 5;
		} while (byte >= 0x20);
		lat += result & 1 ? ~(result >> 1) : result >> 1;

		result = 0;
		shift = 0;
		// longitude
		do {
			byte = encoded.charCodeAt(index++) - 63;
			result |= (byte & 0x1f) << shift;
			shift += 5;
		} while (byte >= 0x20);
		lng += result & 1 ? ~(result >> 1) : result >> 1;

		out.push([lng / factor, lat / factor]);
	}

	return out;
}

/**
 * Chaikin corner-cutting: softens sharp corners in a polyline by replacing each
 * interior vertex with two points a fraction `q` in from its neighbours. One or
 * two light passes rounds aggressive turns (e.g. street-corner route geometry)
 * without noticeably moving the line. Endpoints are preserved.
 *
 * NOTE: currently unused. It can be applied to the displayed route geometry in
 * MapView's route effect — e.g. `smoothPath(route.coordinates, 1)` — if we
 * decide the rounded path looks better than the raw OneMap geometry. Keep it
 * display-only (don't mutate route.coordinates) so distance/steps stay accurate.
 *
 * @param line        the polyline to smooth
 * @param iterations  how many passes (more = rounder); 1 is subtle
 * @param q           cut ratio 0–0.5; 0.25 is the classic Chaikin value
 */
export function smoothPath(line: LngLat[], iterations = 1, q = 0.25): LngLat[] {
	if (line.length < 3) return line;
	let pts = line;
	for (let it = 0; it < iterations; it++) {
		const out: LngLat[] = [pts[0]]; // keep the exact start
		for (let i = 0; i < pts.length - 1; i++) {
			const a = pts[i];
			const b = pts[i + 1];
			// point q of the way from a→b, and point (1−q) of the way
			out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]);
			out.push([a[0] + (b[0] - a[0]) * (1 - q), a[1] + (b[1] - a[1]) * (1 - q)]);
		}
		out.push(pts[pts.length - 1]); // keep the exact end
		pts = out;
	}
	return pts;
}

export function formatDistance(m: number): string {
	if (m < 1000) return `${Math.round(m / 10) * 10} m`;
	return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

export function formatDuration(s: number): string {
	const min = Math.round(s / 60);
	if (min < 60) return `${min} min`;
	return `${Math.floor(min / 60)} h ${min % 60} min`;
}

/**
 * Metres from p to the nearest point on a line (not just its vertices: OneMap lines
 * have long straight stretches with few points). Flat-earth maths, fine at city scale.
 */
export function distanceToLine(p: LngLat, line: LngLat[]): number {
	const mPerLat = 111_320;
	const mPerLng = mPerLat * Math.cos((p[1] * Math.PI) / 180);
	const xy = (c: LngLat) => [(c[0] - p[0]) * mPerLng, (c[1] - p[1]) * mPerLat];
	let best = Infinity;
	for (let i = 0; i < line.length - 1; i++) {
		const [ax, ay] = xy(line[i]);
		const [bx, by] = xy(line[i + 1]);
		const dx = bx - ax;
		const dy = by - ay;
		const len2 = dx * dx + dy * dy;
		// p is the origin, so project (0, 0) onto segment a→b
		const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
		best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
	}
	return best;
}

/**
 * The point `metres` further along `line` from the vertex nearest `p` (or the
 * line's end). Used to push an avoid zone ahead of a rider standing right on it.
 */
export function pointAhead(line: LngLat[], p: LngLat, metres: number): LngLat {
	if (line.length < 2) return p;
	const cum = cumulative(line);
	const start = nearestIndex(line, p);
	const target = cum[start] + metres;
	for (let i = start; i < line.length - 1; i++) {
		if (cum[i + 1] >= target) {
			const segLen = cum[i + 1] - cum[i] || 1;
			return lerp(line[i], line[i + 1], (target - cum[i]) / segLen);
		}
	}
	return line[line.length - 1];
}

/**
 * Share (0–1) of line `a` that runs within `metres` of line `b`, from ~40 sample
 * points. Used to drop route options that are near-copies of one another.
 */
export function lineOverlap(a: LngLat[], b: LngLat[], metres = 30): number {
	if (a.length === 0 || b.length < 2) return 0;
	const step = Math.max(1, Math.floor(a.length / 40));
	let sampled = 0;
	let near = 0;
	for (let i = 0; i < a.length; i += step) {
		sampled++;
		if (distanceToLine(a[i], b) < metres) near++;
	}
	return near / sampled;
}
