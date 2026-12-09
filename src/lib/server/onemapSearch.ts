import type { Place } from '#lib/types.ts';
import { fetchWithRetry } from './retry.ts';

/**
 * OneMap place search (address / building / MRT names).
 * GET https://www.onemap.gov.sg/api/common/elastic/search?searchVal=&returnGeom=Y&getAddrDetails=Y
 *
 * This used to work without a token. OneMap now answers 401 Unauthorized unless the
 * request carries one (found 2026-12-01, when every search fell back to the five
 * preset places), so pass the same token the routing uses.
 */
interface OneMapResult {
	SEARCHVAL: string;
	BLK_NO: string;
	ROAD_NAME: string;
	BUILDING: string;
	ADDRESS: string;
	POSTAL: string;
	LATITUDE: string;
	LONGITUDE: string;
}

export async function oneMapSearch(
	query: string,
	fetch: typeof globalThis.fetch,
	/** OneMap access token (see onemapAuth.ts); without one OneMap refuses the search */
	token?: string,
	limit = 8
): Promise<Place[]> {
	const url = new URL('https://www.onemap.gov.sg/api/common/elastic/search');
	url.searchParams.set('searchVal', query);
	url.searchParams.set('returnGeom', 'Y');
	url.searchParams.set('getAddrDetails', 'Y');
	url.searchParams.set('pageNum', '1');

	const res = await fetchWithRetry(fetch, url, {
		headers: token ? { Authorization: token } : undefined,
		signal: AbortSignal.timeout(8_000)
	});
	if (!res.ok) throw new Error(`OneMap search ${res.status}: ${await res.text()}`);

	const data = (await res.json()) as { results?: OneMapResult[] };
	const seen = new Set<string>();
	const places: Place[] = [];
	for (const r of data.results ?? []) {
		const name = titleCase(r.BUILDING && r.BUILDING !== 'NIL' ? r.BUILDING : r.SEARCHVAL);
		if (seen.has(name)) continue;
		seen.add(name);
		// "8 SOMAPAH ROAD SINGAPORE 487372" → "8 Somapah Road, Singapore 487372"
		const street = [r.BLK_NO, r.ROAD_NAME].filter((s) => s && s !== 'NIL').join(' ');
		const postal = r.POSTAL && r.POSTAL !== 'NIL' ? `Singapore ${r.POSTAL}` : 'Singapore';
		places.push({
			name,
			address: [street && titleCase(street), postal].filter(Boolean).join(', '),
			coord: [Number(r.LONGITUDE), Number(r.LATITUDE)]
		});
		if (places.length >= limit) break;
	}
	return places;
}

/** OneMap returns SHOUTING NAMES; make them readable. */
function titleCase(s: string): string {
	return (
		s
			.toLowerCase()
			.replace(/\b([a-z])/g, (c) => c.toUpperCase())
			// "University Of Technology And Design" → "University of Technology and Design"
			.replace(/(?<=\S )(Of|And|The|At|In|On|For)\b/g, (w) => w.toLowerCase())
			.replace(/\bMrt\b/g, 'MRT')
			.replace(/\bLrt\b/g, 'LRT')
			.replace(/\bHdb\b/g, 'HDB')
	);
}
