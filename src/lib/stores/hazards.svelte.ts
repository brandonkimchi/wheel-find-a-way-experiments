import { answeredIds, hazardsIn, type Hazard } from '#lib/services/hazards.ts';
import { auth } from '#lib/stores/auth.svelte.ts';
import { FIXED_AT } from '#lib/stores/location.svelte.ts';
import { supabase } from '#lib/supabase.ts';
import type { LngLat } from '#lib/types.ts';

/** Active hazards around what the map is showing, shared by the map and Navigate. */
class HazardStore {
	list = $state<Hazard[]>([]);
	/** hazards you've already answered, so you aren't asked twice */
	answered = $state(new Set<string>());
	/**
	 * The report whose card is open over the map (photo, description, how fresh).
	 * Set by tapping its pin, or its row in Navigate's "on this route" list.
	 */
	viewing = $state<Hazard | null>(null);
	#lastBox: [LngLat, LngLat] | null = null;
	/** the map view that #lastBox was padded from */
	#lastView: [LngLat, LngLat] | null = null;
	/** whose answers `answered` holds: a user id, null for a guest, undefined before the first load */
	#answeredFor: string | null | undefined = undefined;

	/** when #lastBox was loaded (ms) */
	#loadedAt = 0;

	/**
	 * Load hazards for what the map shows (west/south, east/north). Fetches a box
	 * 50% bigger and skips reloads while the view stays inside it, because during
	 * navigation the camera moves every second. Guests get hazards too (but no answers).
	 */
	async load(view: [LngLat, LngLat], force = false) {
		if (!supabase) return;
		const who = auth.memberId; // a guest's answers aren't saved, so there are none to load
		const sameRider = this.#answeredFor === who;
		const fresh = Date.now() - this.#loadedAt < 60_000;
		if (!force && sameRider && fresh && this.#lastBox && contains(this.#lastBox, view)) return;

		this.#lastView = view;
		const [[w, s], [e, n]] = view;
		const padX = (e - w) / 4;
		const padY = (n - s) / 4;
		const box: [LngLat, LngLat] = [
			[w - padX, s - padY],
			[e + padX, n + padY]
		];
		this.#lastBox = box;
		this.#loadedAt = Date.now();
		try {
			const [list, answered] = await Promise.all([
				hazardsIn(box),
				sameRider ? null : answeredIds()
			]);
			if (this.#lastBox !== box) return; // a newer load is on its way
			this.list = list.filter(shown);
			if (answered) {
				this.answered = answered;
				this.#answeredFor = who;
			}
		} catch (e) {
			console.error('Hazards failed to load:', e);
		}
	}

	/** Reload the last box, e.g. after reporting. */
	refresh() {
		if (this.#lastView) return this.load(this.#lastView, true);
	}

	/**
	 * Load (fresh) every hazard along a route line, e.g. when a ride starts, so
	 * the "obstruction ahead" warning sees reports made after the map opened.
	 */
	loadFor(line: LngLat[]) {
		if (line.length === 0) return;
		let w = Infinity,
			s = Infinity,
			e = -Infinity,
			n = -Infinity;
		for (const [lng, lat] of line) {
			if (lng < w) w = lng;
			if (lng > e) e = lng;
			if (lat < s) s = lat;
			if (lat > n) n = lat;
		}
		// about 200 m of margin either side
		const pad = 0.002;
		return this.load(
			[
				[w - pad, s - pad],
				[e + pad, n + pad]
			],
			true
		);
	}

	/**
	 * The report you just sent, so Navigate can offer to reroute around it at
	 * once (the list only catches up after the next load). Null when consumed.
	 */
	justReported = $state<Hazard | null>(null);
	/** id of a report you took back with Undo, so any prompt about it goes away */
	withdrawnId = $state<string | null>(null);

	reported(h: Hazard) {
		this.justReported = h;
		this.withdrawnId = null;
		this.refresh();
	}

	withdrawn(id: string) {
		if (this.justReported?.id === id) this.justReported = null;
		this.withdrawnId = id;
		this.refresh();
	}

	markAnswered(id: string) {
		this.answered = new Set([...this.answered, id]);
	}
}

/**
 * TEMPORARY (usability study): each participant sees only the pins they reported
 * themselves, so 30 people testing at once (all placed at the same SUTD spot)
 * don't see each other's pins, or anyone else's. Turns off with FIXED_AT = null.
 */
function shown(h: Hazard): boolean {
	return !FIXED_AT || h.user_id === auth.user?.id;
}

function contains([[w, s], [e, n]]: [LngLat, LngLat], [[w2, s2], [e2, n2]]: [LngLat, LngLat]) {
	return w2 >= w && s2 >= s && e2 <= e && n2 <= n;
}

export const hazards = new HazardStore();
