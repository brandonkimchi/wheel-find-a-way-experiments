/**
 * Spotting a rider going straight through a reported closure or construction,
 * as evidence that it's gone (supabase/17_hazard_clearing.sql).
 *
 * Fed every GPS fix while navigating. A report counts as "passed" when the rider
 *   1. comes within ENTER_M of it (close enough to really be at that spot),
 *   2. leaves on the far side: at least THROUGH_M from where they came in, so
 *      riding up to it and turning back doesn't count, and
 *   3. did it at riding pace (at least MIN_SPEED), so stopping, looking, and
 *      wheeling the bike around the barrier doesn't count either.
 * Each report is judged once per ride. Only the outcome leaves the phone.
 */
import { distance } from '#lib/geo.ts';
import type { Hazard, HazardKind } from '#lib/services/hazards.ts';
import type { LngLat } from '#lib/types.ts';

/**
 * Report kinds where riding straight through means it's probably gone. (Riding
 * through a pothole or debris doesn't: you can ride over or around those.)
 */
export const CLEARABLE_KINDS: ReadonlySet<HazardKind> = new Set(['closure', 'construction']);

/** counts as "at the spot" within this many metres */
const ENTER_M = 20;
/** judged once the rider is this far from it again */
const EXIT_M = 40;
/** the exit has to be this far from the entry: through it, not there and back */
const THROUGH_M = 35;
/** about 6.5 km/h: faster than walking a bike past a barrier */
const MIN_SPEED = 1.8;
/** hanging around longer than this near it isn't riding through */
const MAX_DWELL_MS = 3 * 60_000;

interface Visit {
	enteredAt: number;
	entry: LngLat;
}

export class PassWatcher {
	#visits = new Map<string, Visit>();
	/** already judged this ride */
	#judged = new Set<string>();

	/** A new ride: every report can be judged again. */
	reset() {
		this.#visits.clear();
		this.#judged.clear();
	}

	/**
	 * Feed a GPS fix; returns the reports the rider has just ridden straight through.
	 * `me` is left out: riding through your own report proves nothing new.
	 */
	update(p: LngLat, now: number, list: Hazard[], me: string | undefined): Hazard[] {
		const passed: Hazard[] = [];
		for (const h of list) {
			if (!CLEARABLE_KINDS.has(h.kind) || h.user_id === me || this.#judged.has(h.id)) continue;
			const d = distance(p, [h.lng, h.lat]);
			const visit = this.#visits.get(h.id);
			if (!visit) {
				if (d <= ENTER_M) this.#visits.set(h.id, { enteredAt: now, entry: p });
				continue;
			}
			if (now - visit.enteredAt > MAX_DWELL_MS) {
				// stood there a long time: not a ride-through, whatever happens next
				this.#visits.delete(h.id);
				this.#judged.add(h.id);
				continue;
			}
			if (d < EXIT_M) continue; // still at the spot
			this.#visits.delete(h.id);
			this.#judged.add(h.id);
			const through = distance(visit.entry, p);
			const seconds = Math.max(1, (now - visit.enteredAt) / 1000);
			if (through >= THROUGH_M && through / seconds >= MIN_SPEED) passed.push(h);
		}
		return passed;
	}
}
