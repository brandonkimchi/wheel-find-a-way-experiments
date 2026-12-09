import { json, error } from '@sveltejs/kit';
import { LTA_ACCOUNT_KEY } from '$app/env/private';
import { distance } from '#lib/geo.ts';
import type { BikeParking, LngLat } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/** Most parking spots to return — enough to be useful, few enough to stay readable on the map. */
const MAX_SPOTS = 10;

/**
 * GET /api/bike-parking?lat=&lng=&dist=  →  BikeParking[]
 *
 * Proxies the LTA DataMall Bicycle Parking dataset so the AccountKey never
 * reaches the browser (and to avoid CORS). Falls back to mock spots around the
 * requested point when LTA_ACCOUNT_KEY is unset or the upstream call fails, so the
 * feature is demoable offline.
 *
 * LTA endpoint: GET .../ltaodataservice/BicycleParkingv2?Lat=&Long=&Dist=
 * Header: AccountKey: <LTA_ACCOUNT_KEY>
 */
export const GET: RequestHandler = async ({ url, fetch }) => {
	const lat = Number(url.searchParams.get('lat'));
	const lng = Number(url.searchParams.get('lng'));
	const dist = Number(url.searchParams.get('dist') ?? '0.5');
	if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
		error(400, 'Expected ?lat=&lng= query params');
	}

	if (!LTA_ACCOUNT_KEY) return json(mockParking([lng, lat]));

	try {
		return json(await ltaBicycleParking(lat, lng, dist, LTA_ACCOUNT_KEY, fetch));
	} catch (e) {
		console.error('LTA bike-parking failed, falling back to mock:', e);
		return json(mockParking([lng, lat]));
	}
};

interface LtaParkingRow {
	Description: string;
	Latitude: number;
	Longitude: number;
	RackType: string;
	RackCount: number;
	ShelterIndicator: string; // "Y" | "N"
}

async function ltaBicycleParking(
	lat: number,
	lng: number,
	dist: number,
	key: string,
	fetch: typeof globalThis.fetch
): Promise<BikeParking[]> {
	const url =
		`https://datamall2.mytransport.sg/ltaodataservice/BicycleParkingv2` +
		`?Lat=${lat}&Long=${lng}&Dist=${dist}`;

	const res = await fetch(url, { headers: { AccountKey: key, Accept: 'application/json' } });
	if (!res.ok) throw new Error(`LTA ${res.status}: ${await res.text()}`);

	const data = (await res.json()) as { value?: LtaParkingRow[] };
	const center: LngLat = [lng, lat];
	return (
		(data.value ?? [])
			.map((r) => ({
				description: r.Description,
				coord: [r.Longitude, r.Latitude] as LngLat,
				rackType: r.RackType,
				rackCount: r.RackCount,
				sheltered: r.ShelterIndicator?.toUpperCase() === 'Y'
			}))
			// LTA can return a lot of spots; show the closest handful.
			.sort((a, b) => distance(center, a.coord) - distance(center, b.coord))
			.slice(0, MAX_SPOTS)
	);
}

/** A handful of plausible parking spots ringed around `center` for offline demos. */
function mockParking(center: LngLat): BikeParking[] {
	const [lng, lat] = center;
	// ~0.0012° ≈ 130 m offsets in a rough ring around the destination
	const spots: Array<[number, number, string, string, number, boolean]> = [
		[0.0011, 0.0008, 'Yellow Box', 'Blk 1 Cycle Park (N)', 12, true],
		[-0.0013, 0.0006, 'Racks', 'Town Centre Racks (W)', 20, true],
		[0.0007, -0.0012, 'Yellow Box', 'MRT Station Bicycle Lot', 40, false],
		[-0.0009, -0.001, 'Racks', 'Community Club Racks', 8, false],
		[0.0014, 0.0001, 'MRT', 'Bus Interchange Bike Bay', 16, true]
	];
	return spots.map(([dLng, dLat, rackType, description, rackCount, sheltered]) => ({
		description,
		coord: [lng + dLng, lat + dLat] as LngLat,
		rackType,
		rackCount,
		sheltered
	}));
}
