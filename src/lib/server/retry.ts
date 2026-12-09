/**
 * fetch, but a "Too Many Requests" (429) answer is tried again after a short,
 * random wait instead of failing straight away.
 *
 * OneMap and OpenRouteService both turn requests away when many arrive at once
 * (a load test with 50 riders planning together got 429s from both), even though
 * they'd happily answer the same requests a second later. The random part of the
 * wait spreads the retries out so they don't all come back at the same moment.
 */
const WAITS_MS = [600, 1500, 3000];

export async function fetchWithRetry(
	fetch: typeof globalThis.fetch,
	input: string | URL,
	init?: RequestInit
): Promise<Response> {
	for (const wait of WAITS_MS) {
		const res = await fetch(input, init);
		if (res.status !== 429) return res;
		await res.body?.cancel();
		await new Promise((r) => setTimeout(r, wait + Math.random() * wait));
	}
	return fetch(input, init);
}
