import { distance } from '#lib/geo.ts';
import { createRoute } from '#lib/services/routes.ts';
import { auth } from '#lib/stores/auth.svelte.ts';
import { location } from '#lib/stores/location.svelte.ts';
import { navSettings } from '#lib/stores/navSettings.svelte.ts';
import { toast } from '#lib/stores/toast.svelte.ts';
import type { LngLat } from '#lib/types.ts';

/** What a finished recording hands back, ready to save. */
export interface RecordedRide {
	coordinates: LngLat[];
	metres: number;
	seconds: number;
	/** the positions came from the no-GPS demo ride, so it isn't real riding */
	demo: boolean;
}

/**
 * The ride being recorded, shared by every map screen.
 *
 * Recording used to live inside the Ride & Record page, so planning a route or
 * starting navigation stopped it. Now it runs in the background: Record starts
 * it, the map layout feeds it GPS fixes, a chip over the map shows it ticking,
 * and Navigate can finish it on arrival.
 */
class RideRecorder {
	recording = $state(false);
	/**
	 * Taking a break (a red light that lasts, a coffee stop): the clock and the
	 * distance stand still until Resume. Only ever true while `recording`.
	 */
	paused = $state(false);
	/** seconds of riding since Start (time spent paused isn't counted) */
	elapsed = $state(0);
	metres = $state(0);
	trail = $state<LngLat[]>([]);
	#timer: ReturnType<typeof setInterval> | undefined;
	/** just resumed: the next fix starts a new stretch, so the move made while paused isn't counted */
	#resumed = false;

	start() {
		if (this.recording) return;
		this.recording = true;
		this.paused = false;
		this.#resumed = false;
		this.elapsed = 0;
		this.metres = 0;
		this.trail = [];
		clearInterval(this.#timer);
		this.#timer = setInterval(() => {
			if (!this.paused) this.elapsed++;
		}, 1000);
	}

	pause() {
		if (this.recording) this.paused = true;
	}

	resume() {
		if (!this.paused) return;
		this.paused = false;
		this.#resumed = true;
	}

	/** Add a position fix to the trail (the map layout calls this as GPS moves). */
	track(p: LngLat) {
		if (!this.recording || this.paused) return;
		const last = this.trail.at(-1);
		if (!last || this.#resumed) {
			// first fix, or first one after a pause: add the point, count no distance
			this.#resumed = false;
			this.trail.push(p);
			return;
		}
		const d = distance(last, p);
		if (d > 3) {
			this.metres += d;
			this.trail.push(p);
		}
	}

	/** Stop and hand back the ride. */
	stop(): RecordedRide {
		clearInterval(this.#timer);
		this.recording = false;
		this.paused = false;
		const ride: RecordedRide = {
			coordinates: $state.snapshot(this.trail),
			metres: this.metres,
			seconds: this.elapsed,
			// a simulated ride (Demo setting) counts as real so demos can be saved and shared
			demo: location.mode === 'mock' && !navSettings.simulate
		};
		this.trail = [];
		return ride;
	}

	/** Cancel: stop and throw the ride away without saving. Returns whether it was a demo ride. */
	discard(): boolean {
		const { demo } = this.stop();
		this.elapsed = 0;
		this.metres = 0;
		return demo;
	}

	/** "01:02:03" */
	get clock() {
		return clock(this.elapsed);
	}
}

export function clock(s: number) {
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	return [h, m, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * Save a finished recording to "Recorded" and return its id, or null when it
 * wasn't saved (too short, demo ride, not logged in, or the save failed) — each
 * case explained with a toast.
 */
export async function saveRecording(ride: RecordedRide): Promise<string | null> {
	if (ride.demo) {
		toast.show('Demo ride finished (not saved)');
		return null;
	}
	if (ride.coordinates.length < 2 || ride.metres < 30) {
		toast.show('Ride too short to save');
		return null;
	}
	if (!auth.member) {
		toast.show('Log in to save your rides', 3000);
		return null;
	}
	try {
		const started = Date.now() - ride.seconds * 1000;
		const when = new Intl.DateTimeFormat('en-SG', {
			day: 'numeric',
			month: 'short',
			hour: 'numeric',
			minute: '2-digit'
		}).format(started);
		const id = await createRoute({
			kind: 'recorded',
			name: `Ride · ${when}`,
			waypoints: [],
			coordinates: ride.coordinates,
			steps: [],
			distance_m: Math.round(ride.metres),
			duration_s: ride.seconds
		});
		toast.show(`Ride saved · ${(ride.metres / 1000).toFixed(1)} km in ${clock(ride.seconds)}`);
		return id;
	} catch (e) {
		console.error('Saving ride failed:', e);
		toast.show('Could not save your ride');
		return null;
	}
}

export const ride = new RideRecorder();
