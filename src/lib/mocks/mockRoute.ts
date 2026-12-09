import { bearing, cumulative, distance, lerp } from '#lib/geo.ts';
import type { LngLat, Maneuver, Place, Route, RouteStep } from '#lib/types.ts';

/**
 * A fake router: builds a plausible "city grid" ride between any two points
 * (east/west, then north/south, with a jog in the middle), complete with
 * turn-by-turn steps. Lets you design and test every screen with no API key
 * and no internet connection for routing.
 */
export function mockRoute(from: Place, to: Place): Route {
	const [x0, y0] = from.coord;
	const [x1, y1] = to.coord;
	// If start and end are nearly level on one axis, add a ~300 m detour so the
	// route still has real turns instead of a tiny 30 m zig-zag.
	const MIN_JOG = 0.003; // degrees ≈ 330 m
	const dx = x1 - x0;
	const dy = y1 - y0;
	const midX = x0 + (Math.abs(dx) < MIN_JOG * 2 ? MIN_JOG : dx * 0.55);
	const midY = y0 + (Math.abs(dy) < MIN_JOG * 2 ? MIN_JOG : dy * 0.45);

	const corners: LngLat[] = [
		[x0, y0],
		[midX, y0],
		[midX, midY],
		[x1, midY],
		[x1, y1]
	];

	// Densify to a point every ~15 m so the mock GPS replay moves smoothly.
	const coordinates: LngLat[] = [corners[0]];
	const cornerIndex: number[] = [0];
	for (let i = 1; i < corners.length; i++) {
		const n = Math.max(1, Math.round(distance(corners[i - 1], corners[i]) / 15));
		for (let k = 1; k <= n; k++) coordinates.push(lerp(corners[i - 1], corners[i], k / n));
		cornerIndex.push(coordinates.length - 1);
	}

	const cum = cumulative(coordinates);
	const total = cum[cum.length - 1];
	const streets = ['Somapah Road', 'Park Connector', 'Cycling Path', 'Service Road'];

	const steps: RouteStep[] = [];
	for (let c = 0; c < corners.length - 1; c++) {
		const startIndex = cornerIndex[c];
		const endIndex = cornerIndex[c + 1];
		let maneuver: Maneuver = 'depart';
		if (c > 0) maneuver = turnBetween(corners[c - 1], corners[c], corners[c + 1]);
		const street = streets[c % streets.length];
		steps.push({
			maneuver,
			startIndex,
			distance: cum[endIndex] - cum[startIndex],
			instruction:
				maneuver === 'depart'
					? `Head out on ${street}`
					: `Turn ${maneuver.replace('-', ' ')} onto ${street}`
		});
	}
	steps.push({
		maneuver: 'arrive',
		startIndex: coordinates.length - 1,
		distance: 0,
		instruction: `Arrive at ${to.name}`
	});

	return {
		from,
		to,
		coordinates,
		distance: total,
		duration: total / 4.2, // ~15 km/h average cycling speed
		steps,
		source: 'mock'
	};
}

/** Classify the turn at b when riding a → b → c. */
export function turnBetween(a: LngLat, b: LngLat, c: LngLat): Maneuver {
	const delta = ((bearing(b, c) - bearing(a, b) + 540) % 360) - 180; // −180…180, + = right
	if (Math.abs(delta) < 15) return 'straight';
	if (delta > 0) return delta < 45 ? 'slight-right' : 'right';
	return delta > -45 ? 'slight-left' : 'left';
}
