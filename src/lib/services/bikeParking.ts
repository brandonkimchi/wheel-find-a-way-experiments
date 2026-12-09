import type { BikeParking, LngLat } from '#lib/types.ts';

/**
 * Ask our own server for bike-parking spots near a point. The server holds the
 * LTA AccountKey and falls back to mock data when it's unset.
 *
 * @param coord centre point as [lng, lat]
 * @param dist  search radius in kilometres (LTA default is 0.5)
 */
export async function fetchBikeParking(coord: LngLat, dist = 0.5): Promise<BikeParking[]> {
	const params = new URLSearchParams({
		lat: String(coord[1]),
		lng: String(coord[0]),
		dist: String(dist)
	});
	const res = await fetch(`/api/bike-parking?${params}`);
	if (!res.ok) throw new Error(`Bike parking lookup failed (${res.status})`);
	return res.json();
}
