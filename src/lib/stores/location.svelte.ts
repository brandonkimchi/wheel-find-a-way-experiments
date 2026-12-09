import { SvelteSet } from 'svelte/reactivity';
import { bearing, cumulative, distance, lerp } from '#lib/geo.ts';
import { DEFAULT_ORIGIN } from '#lib/mocks/places.ts';
import type { LngLat, Place } from '#lib/types.ts';

/** Where you last were (this device only), so the map can open there next time. */
const LAST_KEY = 'wfaw.lastPosition';
/** Save the last position at most this often (ms), or after moving this far (m). */
const SAVE_EVERY_MS = 30_000;
const SAVE_AFTER_M = 100;

function readLast(): LngLat | null {
	try {
		const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null');
		return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? (v as LngLat) : null;
	} catch {
		return null;
	}
}

export type LocationMode = 'gps' | 'mock';

/**
 * What the GPS is doing, for the on-map hint:
 *  - searching: waiting for the first fix
 *  - ok: we have a position
 *  - denied: the user (or browser settings) blocked location access
 *  - unavailable: no GPS signal / location services off
 *  - insecure: the page isn't HTTPS (e.g. opened by LAN IP), so browsers block GPS
 *  - unsupported: no geolocation in this browser
 */
export type LocationStatus =
	'searching' | 'ok' | 'denied' | 'unavailable' | 'insecure' | 'unsupported';

// GPS anti-drift tuning ─────────────────────────────────────────────────────
/** Fixes at least this precise (metres) count as good GPS. */
const MAX_ACCURACY_M = 50;
/** After this long without an accepted fix (ms), take a rough one rather than stay stuck. */
const STALE_MS = 15_000;
/** faster than this (m/s, about 7 km/h) the arrow follows the direction of travel, not the compass */
const RIDING_MS = 2;
/** Minimum move (metres) to count as real; smaller changes are treated as jitter. */
const MIN_MOVE_M = 3;
/** Position smoothing 0–1: fraction of the way to ease toward each new fix. */
const SMOOTHING = 0.35;

/**
 * TEMPORARY (usability study): everyone is placed at SUTD and the phone's GPS is
 * never asked, so participants get no location prompt. Set to null to use real GPS.
 */
export const FIXED_AT: LngLat | null = [103.9638, 1.3413];

/**
 * Where the rider is. Two sources behind one interface:
 *  - 'gps'  → the phone's real GPS (needs HTTPS + permission)
 *  - 'mock' → replays a route line at cycling speed, so you can demo and
 *             usability-test navigation from a chair
 * Screens only read `position`, `heading` and `speed`, so they never care which.
 */
class Location {
	mode = $state<LocationMode>('mock');
	position = $state<LngLat | null>(null);
	heading = $state(0); // degrees, 0 = north (direction of travel, from GPS)
	speed = $state(0); // m/s
	/** where the phone's top points, from its compass (degrees, 0 = north); null = no compass */
	compass = $state<number | null>(null);
	#compassOn = false;
	error = $state<string | null>(null);
	status = $state<LocationStatus>('searching');
	/** metres; how precise `position` is (lower is better) */
	accuracy = $state(Infinity);
	/** when the last fix was accepted (ms) */
	#fixAt = 0;
	/** where you were last time (saved on this device), until live GPS takes over */
	lastKnown = $state<LngLat | null>(readLast());
	#savedAt = 0;

	/** Live position, else where you last were, else the app's default spot. */
	get best(): LngLat {
		return this.position ?? this.lastKnown ?? DEFAULT_ORIGIN.coord;
	}

	/** `best` as a named place, for planning a route from it. */
	get bestPlace(): Place {
		if (this.position) return { name: 'My location', coord: this.position };
		if (this.lastKnown) return { name: 'Last known location', coord: this.lastKnown };
		return DEFAULT_ORIGIN;
	}

	/** Remember a real GPS position (throttled). Never called for demo rides. */
	#remember(p: LngLat) {
		const now = Date.now();
		const moved = this.lastKnown ? distance(this.lastKnown, p) : Infinity;
		if (now - this.#savedAt < SAVE_EVERY_MS && moved < SAVE_AFTER_M) return;
		this.#savedAt = now;
		this.lastKnown = p;
		try {
			localStorage.setItem(LAST_KEY, JSON.stringify(p));
		} catch {
			// not remembered, which is fine
		}
	}

	/** Forget the saved position (on log out / account deletion). */
	forgetLast() {
		this.lastKnown = null;
		try {
			localStorage.removeItem(LAST_KEY);
		} catch {
			// nothing saved
		}
	}

	/** GPS can't work right now (not just slow): use a demo ride instead. */
	get blocked() {
		return (
			this.status === 'denied' ||
			this.status === 'insecure' ||
			this.status === 'unsupported' ||
			this.status === 'unavailable'
		);
	}
	/** Mock replay speed-up, e.g. 4 = four times real speed. */
	// TEMP: 12 = 3× the usual 4 for the video recording; set back to 4 afterwards
	playbackRate = $state(24);

	/**
	 * Reasons the simulated rider is standing still (a report sheet, a reroute
	 * card…). Replay pauses while any are held; real GPS is never affected.
	 */
	#holds = new SvelteSet<string>();
	get paused() {
		return this.#holds.size > 0;
	}
	hold(reason: string) {
		this.#holds.add(reason);
	}
	release(reason: string) {
		this.#holds.delete(reason);
	}

	#watchId: number | null = null;
	#timer: ReturnType<typeof setInterval> | null = null;

	startGps() {
		const wasMock = this.mode === 'mock';
		this.stop();
		this.mode = 'gps';
		if (FIXED_AT) {
			this.error = null;
			this.status = 'ok';
			this.accuracy = 5;
			this.speed = 0;
			this.position = FIXED_AT;
			return;
		}
		if (!('geolocation' in navigator)) {
			this.error = 'This browser has no GPS access';
			this.status = 'unsupported';
			return;
		}
		// Phones block GPS on plain http:// pages (e.g. the dev server opened by IP address).
		if (!window.isSecureContext) {
			this.error = 'Location needs a secure (https://) page';
			this.status = 'insecure';
			return;
		}
		if (wasMock || this.status !== 'ok') {
			// coming off a demo ride: its position isn't real, so the first real fix replaces it
			this.status = 'searching';
			this.accuracy = Infinity;
		}
		this.#watchId = navigator.geolocation.watchPosition(
			(p) => {
				const raw: LngLat = [p.coords.longitude, p.coords.latitude];
				const prev = this.position;
				const speed = p.coords.speed ?? 0;
				const accuracy = p.coords.accuracy ?? 999;

				const now = Date.now();
				this.error = null;
				this.status = 'ok';

				// 1. Accuracy gate. Phones often start with a rough fix (Wi-Fi/cell,
				//    hundreds of metres off) and sharpen over the next few seconds, so:
				//    - a fix more precise than what we have is always taken, and snapped
				//      to, so we don't stay stuck on that first rough guess;
				//    - an imprecise fix is dropped while ours is good and recent (that's
				//      what causes "teleporting"), but taken once ours goes stale.
				const better = accuracy < this.accuracy;
				const stale = now - this.#fixAt > STALE_MS;
				if (prev && accuracy > MAX_ACCURACY_M && !better && !stale) return;
				const snap = !prev || this.accuracy > MAX_ACCURACY_M || stale;

				// 2. Dead-zone: if we've barely moved relative to the fix's own
				//    accuracy, treat it as stationary jitter and don't move.
				const moved = prev ? distance(prev, raw) : Infinity;
				const deadzone = Math.max(MIN_MOVE_M, accuracy * 0.5);
				if (prev && !snap && moved < deadzone && speed < 0.5) {
					this.speed = 0;
					this.#fixAt = now;
					return;
				}

				// 3. Smooth: ease toward the new fix instead of snapping to it, once
				//    we're already on good GPS.
				const next: LngLat = prev && !snap ? lerp(prev, raw, SMOOTHING) : raw;
				this.accuracy = accuracy;
				this.#fixAt = now;

				// Heading: trust the device heading when moving; else derive a
				// bearing, but only on a real move so noise doesn't spin us.
				if (p.coords.heading != null && !Number.isNaN(p.coords.heading) && speed > 0.5) {
					this.heading = p.coords.heading;
				} else if (prev && moved > 2) {
					this.heading = bearing(prev, next);
				}

				this.position = next;
				this.speed = speed;
				this.#remember(next);
			},
			(e) => {
				// A timeout just means "no fix yet": watchPosition keeps trying.
				if (e.code === e.TIMEOUT) return;
				this.error = e.message;
				this.status = e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable';
			},
			{ enableHighAccuracy: true, maximumAge: 1000, timeout: 10_000 }
		);
	}

	/** Replay `line` as if riding it at `speedMs` metres per second. */
	startMock(line: LngLat[], speedMs = 4.2) {
		this.stop();
		this.mode = 'mock';
		this.status = 'ok';
		this.accuracy = Infinity;
		if (line.length < 2) return;

		const cum = cumulative(line);
		const total = cum[cum.length - 1];
		let travelled = 0;
		let seg = 0;
		const tickMs = 200;

		this.position = line[0];
		this.heading = bearing(line[0], line[1]);
		this.speed = speedMs;

		this.#timer = setInterval(() => {
			if (this.paused) return; // deciding something: the rider waits
			travelled = Math.min(total, travelled + speedMs * (tickMs / 1000) * this.playbackRate);
			while (seg < line.length - 2 && cum[seg + 1] < travelled) seg++;
			const segLen = cum[seg + 1] - cum[seg] || 1;
			this.position = lerp(line[seg], line[seg + 1], (travelled - cum[seg]) / segLen);
			this.heading = bearing(line[seg], line[seg + 1]);
			if (travelled >= total) {
				this.speed = 0;
				this.stop();
			}
		}, tickMs);
	}

	/**
	 * Stand still at a fixed spot (simulated rides): no GPS, no replay. Used by the
	 * "Simulate ride" setting so demos always begin from the same place.
	 */
	placeAt(coord: LngLat) {
		this.stop();
		this.mode = 'mock';
		this.status = 'ok';
		this.error = null;
		this.accuracy = Infinity;
		this.position = coord;
		this.speed = 0;
	}

	/**
	 * Which way the rider's arrow points (degrees, 0 = north). Riding: the GPS direction
	 * of travel, steady on a bike. Standing or walking: the compass, so the arrow turns
	 * as you turn the phone (like Google Maps). Demo rides use their own heading.
	 */
	get facing(): number {
		if (this.mode === 'mock' || this.compass == null) return this.heading;
		return this.speed > RIDING_MS ? this.heading : this.compass;
	}

	/**
	 * Start reading the compass. iPhones only allow it after asking, and only from a
	 * tap, so call this from a tap handler (Start navigation, the locate button);
	 * it does nothing the second time. Android and others start straight away.
	 */
	startCompass() {
		if (this.#compassOn || typeof window === 'undefined') return;
		const DOE = window.DeviceOrientationEvent as
			(typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
		if (!DOE) return; // no compass on this device
		this.#compassOn = true;
		const listen = () => {
			// Android/Chrome: absolute orientation; alpha counts anticlockwise from north
			addEventListener('deviceorientationabsolute', (e) => this.#onOrientation(e));
			// iPhone: webkitCompassHeading, already clockwise from north
			addEventListener('deviceorientation', (e) => this.#onOrientation(e));
		};
		if (typeof DOE.requestPermission === 'function') {
			DOE.requestPermission()
				.then((answer) => {
					if (answer === 'granted') listen();
					else this.#compassOn = false; // asked again on the next tap
				})
				.catch(() => (this.#compassOn = false));
		} else {
			listen();
		}
	}

	#onOrientation(e: DeviceOrientationEvent) {
		const ios = (e as DeviceOrientationEvent & { webkitCompassHeading?: number })
			.webkitCompassHeading;
		let deg: number | null = null;
		if (typeof ios === 'number' && !Number.isNaN(ios)) deg = ios;
		else if (e.absolute && e.alpha != null) deg = (360 - e.alpha) % 360;
		if (deg == null) return;
		// the screen turned sideways: the top of the screen isn't the top of the phone
		deg = (deg + (screen.orientation?.angle ?? 0)) % 360;
		// ignore the jitter of a phone held still
		if (this.compass != null && Math.abs(((deg - this.compass + 540) % 360) - 180) < 3) return;
		this.compass = deg;
	}

	stop() {
		if (this.#watchId != null) navigator.geolocation.clearWatch(this.#watchId);
		if (this.#timer) clearInterval(this.#timer);
		this.#watchId = null;
		this.#timer = null;
	}
}

export const location = new Location();
