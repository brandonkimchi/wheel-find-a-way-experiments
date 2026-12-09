import type { LngLat, Place } from '#lib/types.ts';

/**
 * Ask our own server to find places matching a query (OneMap, else an address
 * search, behind it). `near` = where you are, so nearby matches come first.
 */
export async function searchPlaces(query: string, near?: LngLat): Promise<Place[]> {
	const params = new URLSearchParams({ q: query });
	if (near) params.set('near', `${near[0].toFixed(5)},${near[1].toFixed(5)}`);
	const res = await fetch(`/api/search?${params}`);
	if (!res.ok) throw new Error(`Search failed (${res.status})`);
	return res.json();
}
