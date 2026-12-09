/**
 * Places you navigate to (supabase/08_places.sql): your Recent list and Popular Spots.
 */
import { distance } from '#lib/geo.ts';
import { auth } from '#lib/stores/auth.svelte.ts';
import { supabase } from '#lib/supabase.ts';
import type { LngLat, Place } from '#lib/types.ts';

/** A place you went to, with the route planned there. */
export interface RecentPlace extends Place {
	distance_m: number | null;
	duration_s: number | null;
}

/** A Popular Spots entry. */
export interface PopularSpot extends Place {
	/** different riders who navigated here (community spots only) */
	riders?: number;
	/** metres from you */
	away: number;
}

/**
 * Well-known Singapore cycling destinations, shown while the app has too little
 * community data. Coordinates from OneMap search.
 */
const CLASSIC_SPOTS: Place[] = [
	{ name: 'East Coast Park', coord: [103.9246, 1.3133] },
	{ name: 'Gardens by the Bay', coord: [103.8647, 1.2846] },
	{ name: 'Marina Barrage', coord: [103.8705, 1.2799] },
	{ name: 'Punggol Waterway Park', coord: [103.9048, 1.411] },
	{ name: 'Pasir Ris Beach Park', coord: [103.9471, 1.381] },
	{ name: 'Changi Beach Park', coord: [104.002, 1.3827] },
	{ name: 'Bishan-Ang Mo Kio Park', coord: [103.8477, 1.3611] },
	{ name: 'Jurong Lake Gardens', coord: [103.7273, 1.3394] },
	{ name: 'Coney Island Park', coord: [103.9226, 1.4088] },
	{ name: 'Sengkang Riverside Park', coord: [103.8842, 1.3995] },
	{ name: 'Bedok Reservoir Park', coord: [103.9225, 1.3391] },
	{ name: 'West Coast Park', coord: [103.7627, 1.2967] },
	{ name: 'Kallang Riverside Park', coord: [103.8683, 1.3072] },
	{ name: 'Lower Seletar Reservoir Park', coord: [103.8312, 1.4096] },
	{ name: 'Tampines Eco Green', coord: [103.9482, 1.3638] }
];

/** How many Popular Spots to show. */
const POPULAR_COUNT = 8;

function db() {
	if (!supabase) throw new Error('Accounts are not set up');
	return supabase;
}

/** Remember that you navigated somewhere (no-op when logged out). */
export async function recordVisit(place: Place, route?: { distance: number; duration: number }) {
	if (!supabase || !auth.member) return;
	const { error } = await db()
		.from('place_visits')
		.insert({
			name: place.name.slice(0, 120),
			lng: place.coord[0],
			lat: place.coord[1],
			distance_m: route ? Math.round(route.distance) : null,
			duration_s: route ? Math.round(route.duration) : null
		});
	if (error) throw error;
}

/** Forget every place you've navigated to (empties Recent). */
export async function clearRecentPlaces() {
	const me = auth.memberId;
	if (!supabase || !me) return;
	const { error } = await db().from('place_visits').delete().eq('user_id', me);
	if (error) throw error;
}

/** Your most recent distinct destinations, newest first. */
export async function recentPlaces(limit = 8): Promise<RecentPlace[]> {
	const me = auth.memberId;
	if (!supabase || !me) return [];
	const { data, error } = await db()
		.from('place_visits')
		.select('name, lng, lat, distance_m, duration_s')
		.eq('user_id', me)
		.order('created_at', { ascending: false })
		.limit(50);
	if (error) throw error;
	// newest visit of each place only
	const seen = new Set<string>();
	const out: RecentPlace[] = [];
	for (const v of data) {
		if (seen.has(v.name)) continue;
		seen.add(v.name);
		out.push({
			name: v.name,
			coord: [v.lng, v.lat],
			distance_m: v.distance_m,
			duration_s: v.duration_s
		});
		if (out.length >= limit) break;
	}
	return out;
}

/**
 * Where riders around you go most, topped up with classic cycling spots
 * (nearest first) until there are enough.
 */
export async function popularSpots(at: LngLat): Promise<PopularSpot[]> {
	let community: PopularSpot[] = [];
	if (supabase && auth.member) {
		const { data, error } = await db().rpc('popular_places', { at_lng: at[0], at_lat: at[1] });
		if (error) console.error('Popular places failed to load:', error);
		community = ((data ?? []) as { name: string; lng: number; lat: number; riders: number }[]).map(
			(p) => ({
				name: p.name,
				coord: [p.lng, p.lat] as LngLat,
				riders: Number(p.riders),
				away: distance(at, [p.lng, p.lat])
			})
		);
	}
	const classics = CLASSIC_SPOTS
		// skip classics the community list already covers (within 500 m)
		.filter((c) => !community.some((p) => distance(p.coord, c.coord) < 500))
		.map((c) => ({ ...c, away: distance(at, c.coord) }))
		.sort((a, b) => a.away - b.away);
	return [...community, ...classics].slice(0, POPULAR_COUNT);
}
