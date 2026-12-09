<script lang="ts">
	// 2A. Map View (Navigating) — pick a destination, get a real OneMap cycling
	// route, and see nearby LTA bike-parking you can re-route to.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { getRoute, toMapRoute } from '#lib/services/routes.ts';
	import {
		ArrowUpDown,
		Bike,
		Bookmark,
		Flag,
		Flame,
		MapPin,
		OctagonAlert,
		ParkingSquare,
		Circle,
		Pause,
		Play,
		X,
		ChevronLeft,
		ChevronRight,
		Footprints,
		LocateFixed,
		Settings,
		Square,
		TriangleAlert,
		TreePine
	} from '@lucide/svelte';
	import Panel from '#lib/components/Panel.svelte';
	import PlacePicker from '#lib/components/PlacePicker.svelte';
	import SearchBar from '#lib/components/SearchBar.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import RecentItem from '#lib/components/RecentItem.svelte';
	import Button from '#lib/components/Button.svelte';
	import HazardBadge from '#lib/components/HazardBadge.svelte';
	import HazardPhoto from '#lib/components/HazardPhoto.svelte';
	import { PRESET_DESTINATIONS } from '#lib/mocks/places.ts';
	import {
		byFewestRoads,
		fetchRoute,
		fetchRouteOptions,
		routingError
	} from '#lib/services/routing.ts';
	import { searchPlaces } from '#lib/services/search.ts';
	import {
		popularSpots,
		recentPlaces,
		recordVisit,
		type PopularSpot,
		type RecentPlace
	} from '#lib/services/places.ts';
	import { navSettings } from '#lib/stores/navSettings.svelte.ts';
	import { fetchBikeParking } from '#lib/services/bikeParking.ts';
	import {
		cumulative,
		distance,
		formatDistance,
		formatDuration,
		lineOverlap,
		nearestIndex,
		pointAhead
	} from '#lib/geo.ts';
	import {
		answerHazard,
		recordOutcome,
		deleteHazard,
		hazardsOnRoute,
		describeHazards,
		kindInfo,
		kindLabel,
		kindNoun,
		OBSTRUCTION_KINDS,
		type Hazard
	} from '#lib/services/hazards.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { maneuverIcon } from '#lib/map/maneuverIcon.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { PassWatcher } from '#lib/hazardPasses.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { ride, saveRecording } from '#lib/stores/ride.svelte.ts';
	import { reportTimer, UNDO_MS } from '#lib/usability.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import type { BikeParking, LngLat, Place, Route } from '#lib/types.ts';

	let query = $state('');
	let planning = $state(false);
	/** the destination we planned a route to (null = idle, showing search) */
	let destination = $state<Place | null>(null);
	/** Route Selection: several routes on offer, waiting for Confirm */
	let choosing = $state(false);
	/** the routes as the server returned them, before any "avoid roads" ordering */
	let offered: Route[] = [];
	let showSettings = $state(false);
	/** OneMap place search results for what's typed */
	let results = $state<Place[]>([]);
	/** a search for what's typed is still on its way (so "no places found" isn't said too early) */
	let searching = $state(false);

	// Search places as you type, after a short pause.
	$effect(() => {
		const q = query.trim();
		if (q.length < 2) {
			results = [];
			searching = false;
			return;
		}
		searching = true;
		const t = setTimeout(() => {
			searchPlaces(q)
				.then((r) => {
					if (query.trim() === q) results = r;
				})
				.catch((e) => {
					console.error('Place search failed:', e);
					if (query.trim() === q) results = [];
				})
				.finally(() => {
					if (query.trim() === q) searching = false;
				});
		}, 300);
		return () => clearTimeout(t);
	});

	// Typing in the search box while the shared-bike list is up means "I want to
	// search now": put the list away, or the results would have nowhere to show.
	$effect(() => {
		if (rental && !destination && query.trim()) endRental(true);
	});

	/** your recent destinations (from your account) */
	let recents = $state<RecentPlace[] | null>(null);
	const recent = $derived(
		(recents ?? []).filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
	);

	/** Popular Spots, shown instead of Recent after tapping the chip */
	let popular = $state<PopularSpot[] | null>(null);
	let showPopular = $state(false);

	function loadRecents() {
		recentPlaces()
			.then((r) => (recents = r))
			.catch((e) => {
				console.error('Recent places failed to load:', e);
				recents = [];
			});
	}

	$effect(() => {
		if (auth.ready) loadRecents();
	});

	async function togglePopular() {
		showPopular = !showPopular;
		if (!showPopular) return;
		popular = null;
		try {
			popular = await popularSpots(startPlace().coord);
		} catch (e) {
			console.error('Popular spots failed to load:', e);
			popular = [];
		}
	}

	// ── Where the ride starts ────────────────────────────────────────────────
	// Presentation feedback: let the rider pick the start, e.g. to plan tomorrow's
	// ride from home. By default it's where you are.
	/** a start picked instead of where you are; null = "My location" */
	let customStart = $state<Place | null>(null);
	/** the search box is choosing the start right now, not the destination */
	let pickingStart = $state(false);
	/** the destination to plan again once a new start is picked ("Change" on a planned route) */
	let replanTo: Place | null = null;

	/** Where the route is planned from: the picked start, else live GPS, else the demo origin. */
	function startPlace(): Place {
		return customStart ?? location.bestPlace;
	}

	/** A place picked from the destination lists. */
	function choosePlace(p: Place) {
		planTo(p);
	}

	/** Use this start (null = back to "My location"), and re-plan if a route was waiting for it. */
	function setStart(p: Place | null) {
		customStart = p;
		pickingStart = false;
		query = '';
		const dest = replanTo;
		replanTo = null;
		if (dest) planTo(dest, true);
		else toast.show(p ? `Starting from ${p.name}` : 'Starting from your location');
	}

	/** Open the start picker. On a planned route, the same destination is planned again after. */
	function changeStart() {
		if (destination) {
			const dest = destination;
			reset();
			replanTo = dest;
		}
		pickingStart = true;
	}

	/** Swap start and destination (the ⇅ on a planned route), as in the map apps. */
	function swapEnds() {
		if (!destination || planning) return;
		const oldStart = customStart ?? location.bestPlace;
		customStart = destination;
		planTo(oldStart, true);
	}

	/** Recent places for the start picker (newest first). */
	const pickerRecents = $derived<Place[]>(
		(recents ?? []).map((p) => ({ name: p.name, coord: p.coord }))
	);

	/** Stop choosing a start; a route that was waiting for it is planned as it was. */
	function cancelPickingStart() {
		mapView.stopPicking();
		pickingStart = false;
		query = '';
		const dest = replanTo;
		replanTo = null;
		if (dest) planTo(dest, true);
	}

	// ── Getting to where a route starts ──────────────────────────────────────
	// A route can start somewhere you aren't: someone's shared route (Follow Route),
	// or a start you picked. Pressing Start there began the directions as if you were
	// already on it. Now the app offers to take you to the start first, and begins
	// the route itself when you arrive.

	/** Further than this from where the route starts, offer to ride there first (metres). */
	const START_FAR_M = 150;
	/** the route waiting to be ridden, while you're on your way to its start */
	let pendingRoute = $state<Route | null>(null);
	/**
	 * Metres from you to where the route on the map starts. 0 when that doesn't
	 * apply: no route, the walk to a shared bike, or already riding to a start.
	 */
	const startAway = $derived.by(() => {
		const line = mapView.route?.coordinates;
		if (!line || line.length < 2 || rental || pendingRoute) return 0;
		return distance(location.best, line[0]);
	});

	/** "Ride to the start first": directions from where you are to the route's first point. */
	async function rideToStart() {
		const target = mapView.route;
		if (!target) return;
		planning = true;
		try {
			const start: Place = { name: 'the start of the route', coord: target.coordinates[0] };
			const leg = await fetchRoute(location.bestPlace, start);
			choosing = false;
			mapView.confirmAlternative();
			pendingRoute = target;
			mapView.setRoute(leg, true);
			startNavigation();
		} catch (e) {
			console.error('Route to the start failed:', e);
			toast.show(routingError(e, 'Could not find a way to the start'));
		} finally {
			planning = false;
		}
	}

	/** At the start: switch to the route that was waiting and begin its directions. */
	function startPending() {
		const route = pendingRoute;
		if (!route) return;
		pendingRoute = null;
		mapView.stopNavigation();
		destination = route.to;
		mapView.setRoute(route, false);
		startNavigation();
	}

	/** Look up a typed query against the recent places and preset destinations. */
	function resolveQuery(q: string): Place | null {
		const needle = q.trim().toLowerCase();
		const recentMatch = recents?.find((p) => p.name.toLowerCase().includes(needle));
		if (recentMatch) return { name: recentMatch.name, coord: recentMatch.coord };
		return PRESET_DESTINATIONS.find((p) => p.name.toLowerCase().includes(needle)) ?? null;
	}

	/**
	 * Where to tell the router to steer around a hazard. A report made right where
	 * the rider stands would fence in the start point (the router then finds no
	 * route at all), so such a spot is pushed ~80 m ahead along the line instead.
	 */
	const ON_TOP_M = 70;
	function avoidSpot(line: LngLat[], h: Hazard, from: LngLat): LngLat {
		const at: LngLat = [h.lng, h.lat];
		return distance(at, from) < ON_TOP_M ? pointAhead(line, at, 80) : at;
	}

	/** Reported closures/construction/hazards lying on any of these routes (each once). */
	function blockingOn(routes: Route[]): Hazard[] {
		// plain Set: local bookkeeping for one call, nothing reactive reads it
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const seen = new Set<string>();
		return routes.flatMap((r) =>
			hazardsOnRoute(r.coordinates, hazards.list).filter((h) => {
				if (!OBSTRUCTION_KINDS.has(h.kind) || seen.has(h.id)) return false;
				seen.add(h.id);
				return true;
			})
		);
	}
	const blockingCount = (r: Route | null) => (r ? blockingOn([r]).length : 0);

	/** What a route steers clear of that the other options pass: "1 closure". */
	const avoidedText = (r: Route) => {
		const passed = new Set(blockingOn([r]).map((h) => h.id));
		return describeHazards(blockingOn(mapView.alternatives).filter((h) => !passed.has(h.id)));
	};

	/**
	 * Plan to `dest`. If the routes on offer pass reported obstructions, also ask
	 * for routes that steer around them, so the rider can choose to avoid them.
	 * `again` = re-planning the same destination (e.g. "Avoid them"): don't count
	 * it as another visit.
	 */
	async function planTo(dest: Place, again = false) {
		planning = true;
		destination = dest;
		choosing = false;
		lastRoutedParking = null;
		mapView.parking = [];
		mapView.selectedParking = null;
		try {
			const from = startPlace();
			offered = await fetchRouteOptions(from, dest);
			if (!offered.length) throw new Error('No routes returned');
			if (offered[0].source === 'mock') {
				// only reachable on a dev machine: the live site refuses demo routes
				toast.show('Showing a demo route (live routing unavailable)');
			}
			// remember it for Recent (and, in total, Popular Spots)
			if (!again) {
				recordVisit(dest, offered[0])
					.then(loadRecents)
					.catch((e) => console.error('Saving recent place failed:', e));
			}

			// Fresh reports along the way, then a detour option for anything blocking.
			await hazards.loadFor(offered.flatMap((r) => r.coordinates));
			const blocking = blockingOn(offered);
			if (blocking.length) {
				try {
					const detours = await fetchRouteOptions(
						from,
						dest,
						blocking.map((h) => avoidSpot(offered[0].coordinates, h, from.coord))
					);
					for (const d of detours) {
						const fresh = offered.every((o) => lineOverlap(d.coordinates, o.coordinates) < 0.8);
						if (d.detour && fresh) offered.push(d);
					}
					if (!offered.some((r) => blockingCount(r) === 0)) {
						toast.show(`Every route passes ${describeHazards(blocking)} — marked in red`, 3500);
					}
				} catch (e) {
					console.error('Detour planning failed:', e);
				}
			}

			const ordered = navSettings.avoidRoads ? byFewestRoads(offered) : offered;
			if (ordered.length > 1) {
				// Route Selection: show them all, first one selected, wait for Confirm.
				mapView.setAlternatives(ordered);
				choosing = true;
			} else {
				mapView.confirmAlternative();
				mapView.setRoute(ordered[0], true);
			}
			await loadParking(dest);
		} catch (e) {
			console.error('Routing failed:', e);
			toast.show(routingError(e, 'Could not plan a route — please try again'));
			destination = null;
		} finally {
			planning = false;
		}
	}

	/** How many reported hazards a route passes (the same ones drawn red on the map). */
	const hazardCount = (r: Route | null) =>
		r ? hazardsOnRoute(r.coordinates, hazards.list).length : 0;
	/** …and what they are: "1 closure and 2 hazards". */
	const hazardText = (r: Route | null) =>
		r ? describeHazards(hazardsOnRoute(r.coordinates, hazards.list)) : '';

	/**
	 * The reports a route passes, in the order you'd meet them, each with how far
	 * along the route it is (metres). Lets the route screens say what each one is
	 * in the reporter's words, so you can judge a route before you pick it.
	 */
	function hazardsAlong(r: Route | null): { h: Hazard; at: number }[] {
		if (!r || r.coordinates.length < 2) return [];
		const line = r.coordinates;
		const cum = cumulative(line);
		return hazardsOnRoute(line, hazards.list)
			.map((h) => ({ h, at: cum[nearestIndex(line, [h.lng, h.lat])] }))
			.sort((a, b) => a.at - b.at);
	}
	/** most reports to spell out on one route-choice row before "+N more" */
	const CHOICE_HAZARDS_MAX = 3;

	/** Bike parking around the destination, if the setting is on (non-fatal if it fails). */
	async function loadParking(dest: Place) {
		if (!navSettings.showParking) {
			mapView.parking = [];
			mapView.selectedParking = null;
			return;
		}
		try {
			mapView.parking = await fetchBikeParking(dest.coord);
			mapView.selectedParking = null;
		} catch (e) {
			console.error('Bike parking lookup failed:', e);
			mapView.parking = [];
		}
	}

	/** Keep the selected route and continue to the planned-route view. */
	function confirmRoute() {
		mapView.confirmAlternative();
		choosing = false;
	}

	function setAvoidRoads(on: boolean) {
		navSettings.avoidRoads = on;
		navSettings.save();
		if (!choosing) return;
		// Re-order the offered routes, keeping the same one selected.
		const current = mapView.route;
		const ordered = on ? byFewestRoads(offered) : offered;
		mapView.alternatives = ordered;
		mapView.alternativeIndex = Math.max(0, ordered.indexOf(current!));
	}

	function setShowParking(on: boolean) {
		navSettings.showParking = on;
		navSettings.save();
		if (destination) loadParking(destination);
	}

	/** "Mostly paths & PCN", "Half on roads"… from the provider's road share. */
	function pathsLabel(r: Route): string | null {
		if (r.roadShare == null) return null;
		const paths = Math.round((1 - r.roadShare) * 100);
		return `${paths}% on paths & park connectors`;
	}

	/** The offered route with the least riding on roads (when any route reports it). */
	const bestForPcn = $derived.by(() => {
		const known = mapView.alternatives.filter((r) => r.roadShare != null);
		if (known.length < 2) return null;
		return known.reduce((a, b) => (b.roadShare! < a.roadShare! ? b : a));
	});

	/** Index we last computed a parking reroute for, so we don't refetch it. */
	let lastRoutedParking: number | null = null;

	/** Re-route from the current start to a chosen parking spot. */
	async function routeToParking(index: number) {
		const spot = mapView.parking[index];
		if (!spot) return;
		lastRoutedParking = index;
		planning = true;
		// rerouting to parking ends any route choice in progress
		choosing = false;
		mapView.confirmAlternative();
		try {
			const route = await fetchRoute(startPlace(), {
				name: spot.description,
				coord: spot.coord
			});
			// Reroute → keep the rider's current zoom/position (no viewport fit).
			mapView.setRoute(route, false);
			toast.show(`Routing to ${spot.description}`);
		} catch (e) {
			console.error('Re-route failed:', e);
			toast.show(routingError(e, 'Could not route to that spot'));
		} finally {
			planning = false;
		}
	}

	// ── Rent a shared bike near me ───────────────────────────────────────────
	// Presentation feedback: help a rider with no bike get to one. Shared bikes
	// (dockless) have to be left at public bike parking, so that's where they're
	// found. LTA publishes where that parking is, but nobody publishes how many
	// shared bikes are at each spot right now, so the app says so plainly and
	// sends the rider to the operator's app for that.
	/** looking for a shared bike: nearby spots listed, routes are on foot */
	let rental = $state(false);
	/** the spots found near you (null while loading) */
	let rentalSpots = $state<BikeParking[] | null>(null);
	/** how far around you to look (km): a walkable distance */
	const RENTAL_DIST_KM = 0.8;
	/** LTA rack types where shared bikes are usually left, in plain words (HDB racks are residents' own) */
	const SHARED_SPOT: Record<string, string> = {
		'Yellow Box': 'Yellow box',
		MRT_RACKS: 'MRT bike racks'
	};
	/** The bike-sharing companies licensed in Singapore, for the "unlock with" hint. */
	const BIKE_SHARE_APPS = [
		{ name: 'Anywheel', url: 'https://www.anywheel.sg/' },
		{ name: 'HelloRide', url: 'https://www.helloride-global.com/' }
	];

	/** "Rent a bike near me": show where shared bikes are parked around you. */
	async function rentalNearMe() {
		rental = true;
		rentalSpots = null;
		showPopular = false;
		const here = location.best;
		try {
			const all = await fetchBikeParking(here, RENTAL_DIST_KM);
			const shared = all.filter((s) => s.rackType in SHARED_SPOT);
			// nothing of the usual kind nearby: any public bike parking is still worth a look
			rentalSpots = (shared.length ? shared : all).sort(
				(a, b) => distance(here, a.coord) - distance(here, b.coord)
			);
			mapView.parking = rentalSpots;
			mapView.selectedParking = null;
		} catch (e) {
			console.error('Shared-bike parking lookup failed:', e);
			toast.show('Could not look for shared bikes near you');
			rental = false;
		}
	}

	/** Walk to a shared-bike spot: a route on foot from where you are. */
	async function walkTo(index: number) {
		const spot = mapView.parking[index];
		if (!spot) return;
		lastRoutedParking = index;
		planning = true;
		choosing = false;
		mapView.confirmAlternative();
		destination = { name: spot.description, coord: spot.coord };
		try {
			const route = await fetchRoute(location.bestPlace, destination, 'walk');
			mapView.setRoute(route, true);
		} catch (e) {
			console.error('Walking route failed:', e);
			toast.show(routingError(e, 'Could not find a way to walk there'));
			destination = null;
			mapView.selectedParking = null;
		} finally {
			planning = false;
		}
	}

	/** Leave "rent a bike": back to the plain search screen (`keepQuery`: mid-typing a search). */
	function endRental(keepQuery = false) {
		const typed = query;
		reset();
		if (keepQuery) query = typed;
	}

	// Selecting a parking spot — from the panel list OR by tapping its map
	// marker — reroutes to it. Tracking lastRoutedParking means a map tap and a
	// list tap for the same spot only fetch once, and the null reset is ignored.
	$effect(() => {
		const sel = mapView.selectedParking;
		if (sel == null) {
			untrack(() => (lastRoutedParking = null));
			return;
		}
		// untrack so only selectedParking is a dependency — updating the parking
		// list or route inside routeToParking must not re-trigger this effect.
		untrack(() => {
			if (sel === lastRoutedParking) return;
			// looking for a shared bike: walk there; otherwise ride there
			if (rental) walkTo(sel);
			else routeToParking(sel);
		});
	});

	function onSubmit(v: string) {
		const dest = results[0] ?? resolveQuery(v);
		if (dest) choosePlace(dest);
		else if (v.trim()) toast.show(`No place found for “${v.trim()}”`);
	}

	// ── Navigation mode ──────────────────────────────────────────────────────
	/** The step the rider is currently on, derived from progress along the line. */
	const currentStepIndex = $derived.by(() => {
		const route = mapView.route;
		if (!route) return 0;
		const p = mapView.progressIndex;
		// Last step whose startIndex we've already reached.
		let i = 0;
		for (let s = 0; s < route.steps.length; s++) {
			if (route.steps[s].startIndex <= p) i = s;
			else break;
		}
		return i;
	});

	// ── Live numbers for the turn banner and the bottom bar (like Google Maps) ──
	/** metres from the start of the line to each of its points */
	const navCum = $derived(mapView.route ? cumulative(mapView.route.coordinates) : []);
	/** how far along the route the rider is (metres), between points too */
	const along = $derived.by(() => {
		const line = mapView.route?.coordinates;
		if (!line || !navCum.length) return 0;
		const i = Math.min(mapView.progressIndex, line.length - 1);
		const p = location.position;
		const next = navCum[i + 1] ?? navCum[i];
		// past point i towards i+1, never beyond it
		return p ? Math.min(next, navCum[i] + distance(line[i], p)) : navCum[i];
	});
	/** the turn coming up (null on the last stretch) and the one after it */
	const nextStep = $derived(mapView.route?.steps[currentStepIndex + 1] ?? null);
	const thenStep = $derived(mapView.route?.steps[currentStepIndex + 2] ?? null);
	/** metres to the next turn, or to the destination on the last stretch */
	const toNextM = $derived(
		Math.max(0, (nextStep ? navCum[nextStep.startIndex] : (navCum.at(-1) ?? 0)) - along)
	);
	const leftM = $derived(Math.max(0, (navCum.at(-1) ?? 0) - along));
	const leftS = $derived(
		mapView.route ? (mapView.route.duration * leftM) / Math.max(1, mapView.route.distance) : 0
	);
	/** arrival time, refreshed with each GPS fix */
	const eta = $derived(
		new Date(Date.now() + leftS * 1000).toLocaleTimeString('en-SG', {
			hour: 'numeric',
			minute: '2-digit'
		})
	);
	/** "Then turn left" only when that turn comes close after the next one */
	const thenSoon = $derived(
		!!nextStep && !!thenStep && navCum[thenStep.startIndex] - navCum[nextStep.startIndex] < 150
	);
	/** distances in the banner: rounded the way a rider reads them */
	const bannerDistance = (m: number) =>
		m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : formatDistance(m);

	/** the turn banner's height (px), kept clear when the panel is swiped all the way up */
	let bannerHeight = $state(0);

	// the camera zooms in a little as a turn comes up
	$effect(() => {
		mapView.nextTurnM = mapView.navigating && nextStep ? toNextM : null;
	});

	// Riding: the panel shrinks to the slim bar so the map gets the screen (swipe up
	// for the directions). Arrived, or not navigating: back to its usual height.
	let lastPanelWant: 'collapsed' | 'default' | null = null;
	$effect(() => {
		const want = mapView.navigating && !arrived ? 'collapsed' : 'default';
		if (want === lastPanelWant) return;
		const first = lastPanelWant === null;
		lastPanelWant = want;
		if (!first || want === 'collapsed') untrack(() => mapView.requestPanel(want));
	});

	// ── "Is the hazard still there?" ─────────────────────────────────────────
	/** ask about someone else's report once we're this close (metres) */
	const ASK_WITHIN_M = 80;
	let asking = $state<Hazard | null>(null);
	/** metres ahead along the route, when the question is about a report on it; else null */
	let askingAhead = $state<number | null>(null);
	let thanked = $state(false);
	/** hazards already asked about this visit (answered or not) */
	// plain Set on purpose: it's bookkeeping, nothing on screen depends on it
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const asked = new Set<string>();

	$effect(() => {
		const p = location.position;
		if (!mapView.navigating || !p || asking || thanked || obstruction) return;
		const near = hazards.list.find(
			(h) =>
				h.user_id !== auth.user?.id &&
				!hazards.answered.has(h.id) &&
				!asked.has(h.id) &&
				distance(p, [h.lng, h.lat]) < ASK_WITHIN_M
		);
		if (near) {
			asked.add(near.id);
			askingAhead = null;
			asking = near;
		}
	});

	// ── Riding through a closure: evidence it's gone (hazardPasses.ts) ─────────
	const passes = new PassWatcher();
	/** only real rides count: never a simulated one, never without GPS */
	const realRide = $derived(
		mapView.navigating && location.mode === 'gps' && !navSettings.simulate && !!auth.member
	);

	$effect(() => {
		const p = location.position;
		if (!realRide || !p) return;
		const through = passes.update(p, Date.now(), hazards.list, auth.user?.id);
		for (const h of through) {
			recordOutcome(h.id, 'passed').catch((e) => console.error('Pass not recorded:', e));
		}
	});

	async function answer(stillThere: boolean) {
		const h = asking;
		if (!h) return;
		asking = null;
		hazards.markAnswered(h.id);
		const line = mapView.route?.coordinates;
		if (stillThere && line && hazardsOnRoute(line, [h]).length) {
			// Still blocking the way you're riding: now offer to go around it.
			confirmed = true;
			obstruction = h;
		} else {
			thanked = true;
			setTimeout(() => (thanked = false), 2500);
		}
		// A guest's answer still steers their own ride (Yes → offer to reroute), but
		// only logged-in riders' answers are saved and count toward clearing a report.
		if (!auth.member) return;
		try {
			await answerHazard(h.id, stillThere);
			// "No" may take it off the map
			if (!stillThere) hazards.refresh();
		} catch (e) {
			console.error('Answer failed:', e);
		}
	}

	/** "Record this ride" switch under Start navigation (the Record route setting, remembered). */
	function setRecord(on: boolean) {
		navSettings.autoRecord = on;
		navSettings.save();
	}

	/** Mid-ride, not recording yet: start now, from where the rider is. */
	function recordFromHere() {
		if (ride.recording) return;
		ride.start();
		toast.show(
			auth.member ? 'Recording your ride' : 'Recording. Log in before you finish to save it',
			3000
		);
	}

	/** Begin the ride: nav mode, tilted follow-camera, big arrow marker. */
	function startNavigation() {
		if (!mapView.route) return;
		// asked here because iPhones only allow it from a tap: the arrow then turns
		// with the phone when you're standing or walking
		location.startCompass();
		mapView.startNavigation();
		ended = null;
		// a new ride: reports on the route are asked about again
		dismissed.clear();
		asked.clear();
		passes.reset();
		obstruction = null;
		// "Record route" setting: the ride records itself from the moment you start.
		if (navSettings.autoRecord && !ride.recording) {
			ride.start();
			toast.show('Recording your ride');
		}
		// Fresh reports along the whole route, so the warning doesn't rely on what
		// happened to be loaded when the map opened.
		hazards.loadFor(mapView.route.coordinates);
		// Simulate ride: replay the route line as fake GPS so you can demo from a chair.
		if (navSettings.simulate) location.startMock(mapView.route.coordinates);
	}

	// While riding, re-check for new reports along the route every 30 s.
	$effect(() => {
		if (!mapView.navigating) return;
		const t = setInterval(() => {
			const line = mapView.route?.coordinates;
			if (line) hazards.loadFor(line);
		}, 30_000);
		return () => clearInterval(t);
	});

	/**
	 * Pressed End partway along a route: what the "Ride ended" card shows. Null
	 * once the rider has dealt with it (Done / Finish ride) or started something new.
	 */
	let ended = $state<{ metres: number; to: string; index: number } | null>(null);
	/** End paused the recording's clock; carrying on (any way) should start it again */
	let pausedByEnd = false;

	function resumeIfEndPaused() {
		if (pausedByEnd) ride.resume();
		pausedByEnd = false;
	}

	/**
	 * The End button mid-ride. Instead of dropping back to the planned-route view
	 * (which, from halfway along, offers "Ride to the start first" as if the ride
	 * never happened), show a "Ride ended" card with what was covered and, with a
	 * recording running, the choice to finish it or keep it going.
	 * On the way to a route's start, or walking to a bike, End still shows the
	 * planned route: nothing has been ridden yet.
	 */
	function stopRide() {
		const route = mapView.route;
		const card =
			route && !pendingRoute && !rental
				? { metres: along, to: route.to.name, index: mapView.progressIndex }
				: null;
		endNavigation();
		ended = card;
		// the ride is over unless they say otherwise: the clock stops with it
		if (card && ride.recording && !ride.paused) {
			ride.pause();
			pausedByEnd = true;
		}
	}

	/**
	 * End was a slip: carry on with the same ride from where the rider is. Unlike
	 * a fresh start, reports already answered stay answered and the recording is
	 * left as it is.
	 */
	function continueRide() {
		const route = mapView.route;
		if (!route || !ended) return;
		const from = ended.index;
		ended = null;
		resumeIfEndPaused();
		mapView.startNavigation();
		mapView.progressIndex = from;
		// the simulated rider picks the line up again from where it stopped
		if (navSettings.simulate) location.startMock(route.coordinates.slice(from));
	}

	/** Back to the search screen once the ended ride has been dealt with. */
	function doneEnded() {
		ended = null;
		resumeIfEndPaused();
		reset();
	}

	/** Finish the recording on Ride & Record, which opens its Stop prompt (save or upload). */
	function finishEnded() {
		resumeIfEndPaused(); // Ride & Record's Stop prompt pauses it again itself
		// the path is resolved; the rule just can't see through the added ?finish= query
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(`${resolve('/map/record')}?finish=1`);
	}

	/** End the ride and return to the planned-route view. */
	function endNavigation() {
		mapView.stopNavigation();
		obstruction = null;
		// Stopped on the way to a route's start: show that route again, not the way there.
		if (pendingRoute) {
			const route = pendingRoute;
			pendingRoute = null;
			destination = route.to;
			mapView.setRoute(route, true);
		}
		// A simulated rider stays where the ride ended, so a recording can be stopped there.
		if (navSettings.simulate) location.stop();
	}

	// ── Arrival ──────────────────────────────────────────────────────────────
	/** this close (metres) to the end of the route counts as arrived */
	const ARRIVE_WITHIN_M = 30;
	const arrived = $derived.by(() => {
		const route = mapView.route;
		const p = location.position;
		if (!mapView.navigating || !route || !p) return false;
		const end = route.coordinates.at(-1);
		return (
			!!end &&
			(distance(p, end) < ARRIVE_WITHIN_M || mapView.progressIndex >= route.coordinates.length - 1)
		);
	});

	/** Arrived with a recording running: stop it, save it, and open the saved ride. */
	async function finishRide() {
		endNavigation();
		if (!ride.recording) return;
		const finished = ride.stop();
		if (finished.demo) location.startGps();
		const id = await saveRecording(finished);
		if (id) await goto(resolve('/map/routes/[id]', { id }));
	}

	// ── Obstruction ahead: "still there?" first, then reroute ────────────────
	// One report used to mean up to three cards: "reroute?" at 400 m, "still
	// there?" on passing it, then "reroute?" again after a Yes. Now the order is
	// the natural one: ask whether it's still there, and only offer the reroute
	// if it is. A No ends it with a thank-you.
	/**
	 * Ask about a closure this far ahead along the route (metres): close enough
	 * to see it and answer, with a little room left to turn off.
	 */
	const ASK_AHEAD_M = 100;
	/** a hazard just behind the rider still counts (GPS lag) */
	const AVOID_BEHIND_M = 20;
	/** the obstruction the reroute card is about right now */
	let obstruction = $state<Hazard | null>(null);
	/** the card came from answering "Yes, still there" */
	let confirmed = $state(false);
	let bypassing = $state(false);
	/** obstructions the rider chose to ignore this ride */
	// plain Set on purpose: bookkeeping only, nothing on screen depends on it
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const dismissed = new Set<string>();

	/**
	 * Closures, construction and hazards on the route within ASK_AHEAD_M of the
	 * rider: ask if it's still there. Asked once per ride, even if you answered on
	 * an earlier ride, because this is also the only way to the reroute card.
	 */
	$effect(() => {
		const route = mapView.route;
		const p = location.position;
		const from = mapView.progressIndex;
		if (!mapView.navigating || !route || !p || arrived) return;
		if (obstruction || asking || thanked) return;
		const line = route.coordinates;
		if (line.length < 2) return;
		const cum = cumulative(line);
		const aheadOf = (h: Hazard) => cum[nearestIndex(line, [h.lng, h.lat])] - cum[from];
		const next = hazardsOnRoute(line, hazards.list).find((h) => {
			if (!OBSTRUCTION_KINDS.has(h.kind) || dismissed.has(h.id) || asked.has(h.id)) return false;
			// your own report: you already know it's there
			if (h.user_id === auth.user?.id) return false;
			const ahead = aheadOf(h);
			return ahead >= -AVOID_BEHIND_M && ahead <= ASK_AHEAD_M;
		});
		if (next) {
			asked.add(next.id);
			askingAhead = Math.max(0, aheadOf(next));
			asking = next;
		}
	});

	/**
	 * You just reported something blocking the path while a route is on the map
	 * (planned or riding it): offer to reroute now.
	 */
	$effect(() => {
		const own = hazards.justReported;
		if (!own || !mapView.route || obstruction) return;
		hazards.justReported = null;
		if (OBSTRUCTION_KINDS.has(own.kind) && !dismissed.has(own.id)) {
			obstruction = own;
			ownReport = true;
		}
	});

	/** Undo on the report toast takes the prompt away with it. */
	$effect(() => {
		const gone = hazards.withdrawnId;
		if (gone && obstruction?.id === gone) obstruction = null;
	});

	/** the card is about the report you just made (so Keep going / Reroute offer Undo) */
	let ownReport = $state(false);

	$effect(() => {
		if (!obstruction) {
			confirmed = false;
			ownReport = false;
		}
	});

	// The map makes the pin a card is about stand out, so you can tell which one it means.
	$effect(() => {
		mapView.focusHazardId = obstruction?.id ?? asking?.id ?? null;
	});

	// While a card waits for an answer (reroute? still there?), a simulated rider
	// stands still so the choice can be made calmly. Released when the page leaves.
	$effect(() => {
		if (obstruction || asking) location.hold('card');
		else location.release('card');
		return () => location.release('card');
	});

	function ignoreObstruction() {
		const h = obstruction;
		const justReported = ownReport;
		if (h) dismissed.add(h.id);
		obstruction = null;
		// Your own report, kept: now the usual confirmation with a chance to undo.
		if (h && justReported) {
			toast.show('Reported. Other riders will see this.', UNDO_MS, {
				label: 'Undo',
				onclick: () => undoReported(h)
			});
		}
	}

	/** Take back the report you just made (Undo on the toast after Reroute / Keep going). */
	async function undoReported(h: Hazard) {
		try {
			await deleteHazard(h.id);
			hazards.withdrawn(h.id);
			toast.show('Report removed');
			reportTimer.undone(h.id, 'reroute card');
		} catch (e) {
			console.error('Undo failed:', e);
			toast.show('Could not remove the report — delete it under Profile → Reported hazards', 4000);
		}
	}

	/** Re-plan from here to the destination, steering around the obstruction. */
	async function bypass() {
		const h = obstruction;
		const route = mapView.route;
		const justReported = ownReport;
		if (!h || !route) return;
		bypassing = true;
		try {
			// from where the rider is now (not a start picked while planning)
			const from = location.bestPlace;
			const options = await fetchRouteOptions(from, route.to, [
				avoidSpot(route.coordinates, h, from.coord)
			]);
			if (!options.length) throw new Error('No routes returned');
			const ordered = navSettings.avoidRoads ? byFewestRoads(options) : options;
			const detour = ordered[0];
			dismissed.add(h.id);
			obstruction = null;
			if (!detour.detour) {
				// Every option still goes past it: keep the current route rather than
				// swap to one that is no better. (The server flags routes that steered
				// clear; measuring here would fail, since a report made where the rider
				// stands is at 0 m from any route that starts there.)
				toast.show(
					`No way around the ${kindNoun(h.kind)} — every route goes past it. Ride carefully.`,
					3500
				);
				return;
			}
			asked.add(h.id); // off the new route, so don't ask if it's still there
			// going around someone else's report says it's still there (keeps it on the map)
			if (realRide && h.user_id !== auth.user?.id) {
				recordOutcome(h.id, 'rerouted').catch((e) => console.error('Reroute not recorded:', e));
			}
			if (asking?.id === h.id) asking = null;
			// Keep navigating on the new line from where the rider is now.
			mapView.setRoute(detour, false);
			mapView.progressIndex = 0;
			hazards.loadFor(detour.coordinates);
			if (navSettings.simulate && mapView.navigating) location.startMock(detour.coordinates);
			toast.show(
				`Rerouted around the ${kindNoun(h.kind)} · ${formatDistance(detour.distance)} to ${route.to.name}`,
				justReported ? UNDO_MS : 3000,
				justReported ? { label: 'Undo report', onclick: () => undoReported(h) } : null
			);
		} catch (e) {
			console.error('Bypass failed:', e);
			toast.show(routingError(e, 'Could not find a way around — try again'));
		} finally {
			bypassing = false;
		}
	}

	/** Back out of a parking reroute to the plain destination route. */
	function backToDestination() {
		if (!destination) return;
		mapView.selectedParking = null; // the $effect resets lastRoutedParking
		planTo(destination);
	}

	/** Show bike parking near the rider right now, with no route planned yet. */
	async function parkingNearMe() {
		const here = location.best;
		try {
			mapView.parking = await fetchBikeParking(here);
			mapView.selectedParking = null;
			toast.show('Showing bike parking near you — tap one to route there');
		} catch (e) {
			console.error('Nearby parking lookup failed:', e);
			toast.show('Could not load nearby bike parking');
		}
	}

	function reset() {
		ended = null;
		destination = null;
		choosing = false;
		query = '';
		pickingStart = false;
		replanTo = null;
		pendingRoute = null;
		rental = false;
		rentalSpots = null;
		mapView.clear();
	}

	// A saved route: /map/navigate?route=<id> ("Open route in map"),
	// plus &start=1 to go straight into turn-by-turn (Follow Route → Start).
	onMount(async () => {
		const id = page.url.searchParams.get('route');
		if (!id) return;
		planning = true;
		try {
			const saved = toMapRoute(await getRoute(id));
			destination = saved.to;
			mapView.setRoute(saved, true);
			if (page.url.searchParams.get('start') === '1') startNavigation();
			await loadParking(saved.to);
		} catch (e) {
			console.error('Saved route failed to load:', e);
			toast.show('Could not open that route');
		} finally {
			planning = false;
		}
	});

	// Leaving the Navigate screen clears the map overlays it added.
	onDestroy(() => {
		if (navSettings.simulate && mapView.navigating) location.stop();
		mapView.clear();
	});
</script>

<!-- Over the top of the map: the next turn while riding (big, like Google Maps), then
     any hazard question under it. Stacked, so a card never covers the turn. -->
<div class="top-stack">
	{#if mapView.navigating && mapView.route && !arrived}
		<!-- measured, so the directions panel stops below it when swiped up -->
		<div class="turn-wrap" bind:offsetHeight={bannerHeight}>
			<div class="turn-banner" role="status" aria-live="polite">
				{#if nextStep}
					{@const Icon = maneuverIcon(nextStep.maneuver)}
					<div class="banner-icon"><Icon size={34} strokeWidth={2.6} /></div>
					<div class="banner-text">
						<span class="banner-dist">{bannerDistance(toNextM)}</span>
						<span class="banner-what">{nextStep.instruction}</span>
					</div>
				{:else}
					<div class="banner-icon"><Flag size={30} strokeWidth={2.6} /></div>
					<div class="banner-text">
						<span class="banner-dist">{bannerDistance(toNextM)}</span>
						<span class="banner-what">Arrive at {mapView.route.to.name}</span>
					</div>
				{/if}
			</div>
			{#if thenSoon && thenStep}
				{@const ThenIcon = maneuverIcon(thenStep.maneuver)}
				<div class="then-chip"><span>Then</span> <ThenIcon size={18} strokeWidth={2.6} /></div>
			{/if}
		</div>
	{/if}

	{#if obstruction}
		<!-- the card takes the type's colour and badge, the same as its pin on the map -->
		<div
			class="hazard-ask obstruction"
			role="alertdialog"
			aria-labelledby="obstruction-title"
			style="--pin: {kindInfo(obstruction.kind).color}"
		>
			<p id="obstruction-title">
				<HazardBadge kind={obstruction.kind} />
				<span>
					{#if ownReport}
						{kindLabel(obstruction.kind)} reported — reroute around it?
					{:else}
						Reroute around the {kindNoun(obstruction.kind)}, or keep going?
					{/if}
				</span>
			</p>
			<!-- short on purpose: the description and photo were on the "still there?" card
			     a moment ago (or it's your own report) -->
			<p class="ask-desc">
				{confirmed ? 'Thanks for confirming.' : 'Thanks — other riders will see this.'}
			</p>
			<div class="ask-buttons">
				<button type="button" class="primary" disabled={bypassing} onclick={bypass}>
					{bypassing ? `Finding a way around the ${kindNoun(obstruction.kind)}…` : 'Reroute'}
				</button>
				<button type="button" disabled={bypassing} onclick={ignoreObstruction}>Keep going</button>
			</div>
		</div>
	{:else if asking}
		<div class="hazard-ask" role="alertdialog" aria-labelledby="ask-title">
			<p id="ask-title" class="ask-title">
				<HazardBadge kind={asking.kind} />
				<span>
					{#if askingAhead != null}
						{kindLabel(asking.kind)}
						{askingAhead < 30 ? 'just ahead' : `${formatDistance(askingAhead)} ahead`} — is it still there?
					{:else}
						Is the {kindNoun(asking.kind)} still there?
					{/if}
				</span>
			</p>
			{#if asking.description}<p class="ask-desc">{asking.description}</p>{/if}
			{#if asking.photo_url}
				<div class="ask-photo">
					<HazardPhoto url={asking.photo_url} label={kindLabel(asking.kind)} />
				</div>
			{/if}
			<div class="ask-buttons">
				<button type="button" onclick={() => answer(true)}>Yes</button>
				<button type="button" onclick={() => answer(false)}>No</button>
			</div>
		</div>
	{:else if thanked}
		<div class="hazard-ask" role="status"><p>Thank you for reporting</p></div>
	{/if}
</div>

<!-- How to get a shared bike once you're at the parking: the app can't unlock one
     itself, so it points to the companies that can. -->
{#snippet recordSwitch()}
	<!-- record while navigating: decided right where the ride starts (same as the
	     Record route setting, so it's remembered for next time) -->
	<label class="record-switch" class:on={navSettings.autoRecord || ride.recording}>
		<Circle size={14} fill="currentColor" class="rec-dot" />
		<span>
			{ride.recording ? 'Already recording' : 'Record this ride'}
			<small>
				{#if ride.recording}
					Your recording carries on while you navigate
				{:else if auth.member}
					Saved to your Recorded rides when you finish
				{:else}
					Log in before you finish to save it
				{/if}
			</small>
		</span>
		<input
			type="checkbox"
			role="switch"
			disabled={ride.recording}
			checked={navSettings.autoRecord || ride.recording}
			onchange={(e) => setRecord(e.currentTarget.checked)}
		/>
	</label>
{/snippet}

{#snippet unlockHint()}
	<div class="unlock">
		<p>
			Unlock a bike with a bike-sharing app. This app can't see how many bikes are here right now.
		</p>
		<div class="apps">
			{#each BIKE_SHARE_APPS as app (app.name)}
				<!-- an outside website, not an app page: nothing to resolve -->
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={app.url} target="_blank" rel="noopener noreferrer">{app.name}</a>
			{/each}
		</div>
	</div>
{/snippet}

<!-- riding: collapsed is the slim bar, a little taller than usual so it fits -->
<Panel
	collapsedHeight={mapView.navigating && !arrived ? 0.17 : 0.12}
	reserveTop={mapView.navigating && !arrived && bannerHeight ? bannerHeight + 16 : 0}
>
	{#if pickingStart}
		<!-- ── Choosing where to start: in the panel, the map stays put ── -->
		<PlacePicker
			title="Choose start location"
			placeholder="Search address, block, postal code"
			near={location.position ?? location.lastKnown}
			recents={pickerRecents}
			onpick={setStart}
			oncancel={cancelPickingStart}
		/>
	{:else if mapView.navigating && mapView.route}
		<!-- ── Navigating: turn-by-turn directions ─────────────────────── -->
		{#if arrived}
			<div class="arrived" role="status">
				<Flag size={28} />
				<div class="turn-text">
					{#if pendingRoute}
						<span class="instruction">You're at the start of the route</span>
						<span class="turn-dist">
							{formatDistance(pendingRoute.distance)} to {pendingRoute.to.name}
						</span>
					{:else}
						<span class="instruction">You've arrived at {mapView.route.to.name}</span>
					{/if}
					{#if rental}
						<span class="turn-dist">Shared bikes are parked here.</span>
					{/if}
					{#if ride.recording}
						<span class="turn-dist"
							>{ride.paused ? 'Recording paused' : 'Recording'} · {ride.clock} · {(
								ride.metres / 1000
							).toFixed(1)} km</span
						>
					{/if}
				</div>
			</div>
			{#if rental}
				{@render unlockHint()}
			{/if}
			<div class="arrived-actions">
				{#if pendingRoute}
					<!-- rode to the start: now the route itself -->
					<Button block onclick={startPending}><Play size={18} /> Start the route</Button>
					<Button block variant="secondary" onclick={endNavigation}>Not now</Button>
				{:else if rental}
					<!-- got the bike: on to the search screen to say where you're riding -->
					<Button
						block
						onclick={() => {
							endNavigation();
							reset();
						}}
					>
						I have a bike — choose where to ride
					</Button>
				{:else if ride.recording}
					<Button block onclick={finishRide}><Square size={16} /> Finish &amp; save ride</Button>
					<Button block variant="secondary" onclick={endNavigation}>Done, keep recording</Button>
				{:else}
					<Button block onclick={endNavigation}>Done</Button>
				{/if}
			</div>
		{:else}
			<!-- the slim bar (the turn itself is in the banner over the map): when you'll
			     get there, what's left, End. Swipe up for every direction. -->
			<div class="nav-bar">
				<div class="nav-left">
					<span class="eta"><strong>{eta}</strong> arrival</span>
					<span class="left">{formatDuration(leftS)} · {formatDistance(leftM)}</span>
				</div>
				<button class="end" type="button" aria-label="End navigation" onclick={stopRide}>
					<Square size={16} /> End
				</button>
			</div>
			{#if pendingRoute}
				<p class="pending-note" role="status">
					On the way to the start. The route to {pendingRoute.to.name} begins when you get there.
				</p>
			{/if}
			{#if ride.recording}
				<!-- the ride being recorded (Record route setting, or started on Ride & Record):
				     pause it for a break without leaving the directions -->
				<div class="rec-row" class:paused={ride.paused}>
					<span class="rec-status" role="status">
						{#if ride.paused}
							<Pause size={12} fill="currentColor" />
						{:else}
							<Circle size={10} fill="currentColor" class="rec-dot" />
						{/if}
						{ride.paused ? 'Paused' : 'Recording'} · {ride.clock} ·
						{(ride.metres / 1000).toFixed(1)} km
					</span>
					<button
						type="button"
						class="rec-toggle"
						onclick={() => (ride.paused ? ride.resume() : ride.pause())}
					>
						{#if ride.paused}
							<Play size={14} fill="currentColor" /> Resume
						{:else}
							<Pause size={14} fill="currentColor" /> Pause
						{/if}
					</button>
				</div>
			{:else}
				<!-- not recording: one tap starts it from here, directions carry on -->
				<button type="button" class="rec-start" onclick={recordFromHere}>
					<Circle size={12} fill="currentColor" class="rec-dot" /> Record this ride from here
				</button>
			{/if}
		{/if}

		<p class="summary">
			Whole route <strong>{formatDistance(mapView.route.distance)}</strong>
			· {formatDuration(mapView.route.duration)}
			{#if pathsLabel(mapView.route)}
				<span class="src"><TreePine size={13} /> {pathsLabel(mapView.route)}</span>
			{/if}
		</p>

		<h3>Directions</h3>
		<ol class="steps">
			{#each mapView.route.steps as step, i (i)}
				{@const Icon = maneuverIcon(step.maneuver)}
				<li class="step" class:done={i < currentStepIndex} class:current={i === currentStepIndex}>
					<Icon size={18} />
					<span class="step-text">{step.instruction}</span>
					{#if step.distance > 0}
						<span class="step-dist">{formatDistance(step.distance)}</span>
					{/if}
				</li>
			{/each}
		</ol>
	{:else if ended}
		<!-- ── Ride ended early (End mid-ride) ─────────────────────────── -->
		<div class="arrived" role="status">
			<Square size={24} fill="currentColor" />
			<div class="turn-text">
				<span class="instruction">Ride ended</span>
				<span class="turn-dist">{formatDistance(ended.metres)} of the way to {ended.to}</span>
				{#if ride.recording}
					<span class="turn-dist"
						>{ride.paused ? 'Recording paused' : 'Recording'} · {ride.clock} · {(
							ride.metres / 1000
						).toFixed(1)} km</span
					>
				{/if}
			</div>
		</div>
		<div class="arrived-actions">
			<!-- pressed End by mistake: pick the ride back up from here -->
			<Button block onclick={continueRide}><Play size={18} /> Continue ride</Button>
			{#if ride.recording}
				<!-- Ride & Record's Stop prompt: save, upload, or carry on -->
				<Button block variant="secondary" onclick={finishEnded}>
					<Square size={16} /> Finish ride
				</Button>
				<Button block variant="secondary" onclick={doneEnded}>Done, keep recording</Button>
			{:else}
				<Button block variant="secondary" onclick={doneEnded}>Done</Button>
			{/if}
		</div>
	{:else if showSettings}
		<!-- ── Navigation Settings ─────────────────────────────────────── -->
		<div class="sheet-head">
			<h2>Navigation Settings</h2>
			<button
				class="clear"
				type="button"
				aria-label="Close settings"
				onclick={() => (showSettings = false)}
			>
				<X size={22} />
			</button>
		</div>
		<label class="setting">
			<span>Show nearby bicycle parking at destination</span>
			<input
				type="checkbox"
				role="switch"
				checked={navSettings.showParking}
				onchange={(e) => setShowParking(e.currentTarget.checked)}
			/>
		</label>
		<label class="setting">
			<span>
				Prefer park connectors, avoid roads
				<small>Puts routes with the most riding on PCN and paths first</small>
			</span>
			<input
				type="checkbox"
				role="switch"
				checked={navSettings.avoidRoads}
				onchange={(e) => setAvoidRoads(e.currentTarget.checked)}
			/>
		</label>
		<label class="setting">
			<span>
				Record route
				<small>Start recording the ride automatically when navigation starts</small>
			</span>
			<input
				type="checkbox"
				role="switch"
				checked={navSettings.autoRecord}
				onchange={(e) => {
					navSettings.autoRecord = e.currentTarget.checked;
					navSettings.save();
				}}
			/>
		</label>
		<Button block variant="secondary" onclick={() => (showSettings = false)}>Done</Button>
	{:else if choosing && destination}
		<!-- ── Route Selection: pick one of the offered routes ─────────── -->
		<div class="sheet-head">
			<button class="clear" type="button" aria-label="Back" onclick={reset}>
				<ChevronLeft size={26} />
			</button>
			<h2>Route Selection</h2>
			<button
				class="clear"
				type="button"
				aria-label="Navigation settings"
				onclick={() => (showSettings = true)}
			>
				<Settings size={22} />
			</button>
		</div>
		<ul class="choices">
			{#each mapView.alternatives as r, i (r)}
				{@const along = hazardsAlong(r)}
				<li>
					<button
						type="button"
						class="choice"
						class:selected={i === mapView.alternativeIndex}
						aria-pressed={i === mapView.alternativeIndex}
						onclick={() => mapView.chooseAlternative(i)}
					>
						<span class="choice-name">
							Route {i + 1}
							{#if r === bestForPcn}
								<span class="pcn-tag"><TreePine size={12} /> Best for PCN</span>
							{/if}
						</span>
						<span class="choice-meta">
							<span><Bike size={15} /> {formatDuration(r.duration)}</span>
							<span><MapPin size={15} /> {formatDistance(r.distance)}</span>
						</span>
						{#if r.roadShare != null}
							<span class="choice-roads">
								{pathsLabel(r)} · {Math.round(r.roadShare * 100)}% on roads
							</span>
						{:else if r.source === 'onemap'}
							<span class="choice-roads">OneMap cycling route (uses park connectors)</span>
						{/if}
						{#if along.length}
							<span class="choice-hazards">
								<TriangleAlert size={13} />
								{hazardText(r)} on the way
							</span>
							<!-- what each one is, in the reporter's words: "Hazard" alone is too vague -->
							{#each along.slice(0, CHOICE_HAZARDS_MAX) as { h } (h.id)}
								<span class="choice-hazard">
									<HazardBadge kind={h.kind} size={18} />
									<span class="choice-hazard-text">
										<strong>{kindLabel(h.kind)}</strong>{#if h.description.trim()}
											· {h.description}{/if}
									</span>
								</span>
							{/each}
							{#if along.length > CHOICE_HAZARDS_MAX}
								<span class="choice-hazard more">+{along.length - CHOICE_HAZARDS_MAX} more</span>
							{/if}
						{:else if mapView.alternatives.some((o) => blockingCount(o) > 0)}
							<span class="choice-hazards avoids">
								<OctagonAlert size={13} /> Avoids {avoidedText(r) || 'reported hazards'}
							</span>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
		<Button block onclick={confirmRoute}>Confirm</Button>
	{:else if destination}
		<!-- ── Planned route: summary, start, parking ──────────────────── -->
		<div class="plan-head">
			<div>
				<span class="to-label">{rental ? 'Walk to' : 'Route to'}</span>
				<h2>{destination.name}</h2>
			</div>
			<button class="clear" type="button" aria-label="Clear route" onclick={reset}>
				<X size={22} />
			</button>
		</div>

		<!-- where it starts, and a way to change that (not for a saved route's fixed line,
		     nor the walk to a shared bike, which always starts where you are) -->
		{#if mapView.route && mapView.route.source !== 'saved' && !rental}
			<!-- From / To, like the map apps: tap either end to change it, ⇅ to swap -->
			<div class="trip">
				<div class="trip-ends">
					<button type="button" class="trip-row" disabled={planning} onclick={changeStart}>
						<span class="dot from" aria-hidden="true"></span>
						<span class="trip-text">
							<small>From</small>
							<strong>{customStart?.name ?? 'Your location'}</strong>
						</span>
					</button>
					<span class="trip-line" aria-hidden="true"></span>
					<button type="button" class="trip-row" disabled={planning} onclick={reset}>
						<span class="dot to" aria-hidden="true"><MapPin size={14} /></span>
						<span class="trip-text">
							<small>To</small>
							<strong>{destination.name}</strong>
						</span>
					</button>
				</div>
				<button
					type="button"
					class="swap"
					aria-label="Swap start and destination"
					disabled={planning}
					onclick={swapEnds}
				>
					<ArrowUpDown size={20} />
				</button>
			</div>
		{/if}

		{#if mapView.route}
			<p class="summary">
				{#if rental}<Footprints size={16} />{/if}
				<strong>{formatDistance(mapView.route.distance)}</strong>
				· {formatDuration(mapView.route.duration)}{rental ? ' walk' : ''}
				<span class="src"
					>{mapView.route.source === 'onemap' ? 'OneMap' : mapView.route.source}</span
				>
				{#if pathsLabel(mapView.route)}
					<span class="src"><TreePine size={13} /> {pathsLabel(mapView.route)}</span>
				{/if}
			</p>
			{#if hazardCount(mapView.route)}
				<div class="hazard-warning" role="status">
					<TriangleAlert size={18} />
					<span>
						This route passes {hazardText(mapView.route)}, marked in red.
					</span>
					{#if blockingCount(mapView.route) && destination}
						<button
							type="button"
							class="avoid"
							disabled={planning}
							onclick={() => planTo(destination!, true)}
						>
							Avoid them
						</button>
					{/if}
				</div>
				<!-- each report on the route, in the order you'd meet it: tap for the photo -->
				<ul class="route-hazards" aria-label="Reports on this route">
					{#each hazardsAlong(mapView.route) as { h, at } (h.id)}
						<li>
							<button type="button" onclick={() => (hazards.viewing = h)}>
								<HazardBadge kind={h.kind} size={32} />
								<span class="rh-text">
									<span class="rh-head">
										<strong>{kindLabel(h.kind)}</strong>
										<small>{at < 50 ? 'at the start' : `after ${formatDistance(at)}`}</small>
									</span>
									<span class="rh-desc" class:none={!h.description.trim()}>
										{h.description.trim() ||
											(h.photo_url ? 'No description — tap to see the photo' : 'No description')}
									</span>
								</span>
								<ChevronRight size={18} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
			{#if startAway > START_FAR_M}
				<!-- the route begins somewhere else: get there first, or start regardless -->
				<p class="from-note">
					This route starts {formatDistance(startAway)} from where you are now.
				</p>
				<div class="start two">
					<Button block disabled={planning} onclick={rideToStart}>
						<MapPin size={18} /> Ride to the start first
					</Button>
					<Button block variant="secondary" disabled={planning} onclick={startNavigation}>
						Start navigation anyway
					</Button>
				</div>
				{@render recordSwitch()}
			{:else}
				<div class="start">
					<Button block disabled={planning} onclick={startNavigation}>
						<Play size={18} /> Start navigation
					</Button>
				</div>
				{@render recordSwitch()}
			{/if}
		{:else if planning}
			<p class="summary muted">Planning your ride…</p>
		{/if}

		{#if rental}
			{@render unlockHint()}
		{/if}
		<h3>
			<ParkingSquare size={18} />
			{rental ? 'Other shared-bike parking nearby' : `Bike parking near ${destination.name}`}
			{#if mapView.selectedParking != null && !rental}
				<button class="back-parking" type="button" onclick={backToDestination}>
					<ChevronLeft size={16} /> Back to route
				</button>
			{/if}
		</h3>
		<ul class="parking">
			{#each mapView.parking as spot, i (spot.description + i)}
				<li>
					<button
						type="button"
						class="spot"
						class:selected={i === mapView.selectedParking}
						onclick={() => (mapView.selectedParking = i)}
					>
						<Bike size={18} />
						<span class="text">
							<span class="name">{spot.description}</span>
							<span class="meta">
								{#if rental}
									{SHARED_SPOT[spot.rackType] ?? 'Bike parking'} ·
									{formatDistance(distance(location.best, spot.coord))} away
								{:else}
									{spot.rackCount} racks · {spot.sheltered ? 'Sheltered' : 'Open'}
								{/if}
							</span>
						</span>
					</button>
				</li>
			{:else}
				<li class="empty">
					{planning ? 'Looking for bike parking…' : 'No bike parking found nearby'}
				</li>
			{/each}
		</ul>
	{:else}
		<!-- ── Idle: search + recent + parking near me ─────────────────── -->
		<SearchBar
			placeholder="Where to?"
			bind:value={query}
			onback={() => goto(resolve('/map'))}
			onsubmit={onSubmit}
			onsettings={() => (showSettings = true)}
		/>

		<!-- Where the ride starts. Tap to pick another place; the lists below then
		     choose the start instead of the destination. -->
		{#if !rental}
			<button type="button" class="from-row" onclick={changeStart}>
				<LocateFixed size={18} />
				<span class="from-text">From <strong>{customStart?.name ?? 'Your location'}</strong></span>
				<span class="from-change">Change</span>
			</button>
		{/if}

		{#if !pickingStart && !rental}
			<div class="chips">
				<Chip label="Saved" icon={Bookmark} onclick={() => goto(resolve('/profile/saved'))} />
				<Chip label="Rent a bike near me" icon={Bike} onclick={rentalNearMe} />
				<Chip label="Parking near me" icon={ParkingSquare} onclick={parkingNearMe} />
				<Chip
					label={showPopular ? 'Recent' : 'Popular Spots'}
					icon={Flame}
					onclick={togglePopular}
				/>
			</div>
		{/if}

		{#if rental}
			<!-- ── Rent a shared bike: where they're parked near you ───────── -->
			<div class="sheet-head">
				<h2>Shared bikes near you</h2>
				<button class="clear" type="button" aria-label="Close" onclick={() => endRental()}>
					<X size={22} />
				</button>
			</div>
			<p class="rental-note">
				Shared bikes are left at public bike parking like these. This app can't see how many are
				there right now, so check the bike-sharing app before you walk over.
			</p>
			<ul class="parking">
				{#if rentalSpots === null}
					<li class="empty">Looking for shared-bike parking…</li>
				{:else}
					{#each rentalSpots as spot, i (spot.description + i)}
						<li>
							<button type="button" class="spot" onclick={() => (mapView.selectedParking = i)}>
								<Bike size={18} />
								<span class="text">
									<span class="name">{spot.description}</span>
									<span class="meta">
										{SHARED_SPOT[spot.rackType] ?? 'Bike parking'} ·
										{formatDistance(distance(location.best, spot.coord))} away
									</span>
								</span>
								<Footprints size={18} />
							</button>
						</li>
					{:else}
						<li class="empty">No public bike parking found within walking distance.</li>
					{/each}
				{/if}
			</ul>
		{/if}

		{#if query.trim().length >= 2 && !rental}
			<h3>Places</h3>
			<ul class="list">
				{#each results as p (p.name)}
					<RecentItem title={p.name} onclick={() => choosePlace(p)} />
				{:else}
					<li class="empty">
						{searching ? 'Searching…' : `No places found for “${query.trim()}”`}
					</li>
				{/each}
			</ul>
		{/if}

		{#if rental}
			<!-- the rental list above replaces Recent / Popular spots -->
		{:else if showPopular}
			<h3>Popular spots</h3>
			<ul class="list">
				{#if popular === null}
					<li class="empty">Loading…</li>
				{:else}
					{#each popular as p (p.name)}
						<RecentItem
							title={p.name}
							detail="{formatDistance(p.away)} away{p.riders
								? ` · ${p.riders} riders went here`
								: ''}"
							onclick={() => choosePlace({ name: p.name, coord: p.coord })}
						/>
					{/each}
				{/if}
			</ul>
		{:else}
			<h3>Recent</h3>
			<ul class="list">
				{#if recents === null}
					<li class="empty">Loading…</li>
				{:else}
					{#each recent as p (p.name)}
						<RecentItem
							title={p.name}
							minutes={p.duration_s != null ? Math.round(p.duration_s / 60) : undefined}
							km={p.distance_m != null ? Math.round(p.distance_m / 100) / 10 : undefined}
							onclick={() => choosePlace({ name: p.name, coord: p.coord })}
						/>
					{:else}
						<li class="empty">
							{query.trim()
								? `No recent places match “${query.trim()}”`
								: auth.member
									? 'Places you navigate to will show up here.'
									: 'Log in to keep your recent places.'}
						</li>
					{/each}
				{/if}
			</ul>
		{/if}
	{/if}
</Panel>

<style>
	.chips {
		display: flex;
		gap: var(--sp-2);
		margin: var(--sp-3) 0;
		overflow-x: auto;
		scrollbar-width: none; /* Firefox */
		-ms-overflow-style: none; /* legacy Edge/IE */
	}
	.chips::-webkit-scrollbar {
		display: none; /* Chrome/Safari */
	}
	h3 {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		margin: var(--sp-3) 0 0;
		padding-bottom: var(--sp-2);
		border-bottom: 1.5px solid var(--border-strong);
		font-size: var(--fs-md);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.empty {
		padding: var(--sp-3) 0;
		color: var(--text-muted);
	}

	/* ── "Is the hazard still there?" card over the map ─────────────── */
	/* inside .top-stack, under the turn banner when riding */
	.hazard-ask {
		align-self: stretch;
		padding: var(--sp-3) var(--sp-4);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		box-shadow: var(--shadow);
		text-align: center;
	}
	.hazard-ask p {
		margin: 0;
		font-weight: 800;
	}
	.hazard-ask .ask-desc {
		margin-top: var(--sp-1);
		font-weight: 400;
		font-size: var(--fs-sm);
		color: var(--text-muted);
	}
	.ask-photo {
		margin-top: var(--sp-2);
	}
	.ask-buttons {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--sp-3);
		margin-top: var(--sp-3);
	}
	.ask-buttons button {
		min-height: 44px;
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-weight: 700;
		cursor: pointer;
	}
	.ask-buttons button.primary {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.ask-buttons button:disabled {
		opacity: 0.6;
	}
	/* "Closure ahead" — same card, with a thick edge in the type's colour (the
	   colour of its pin) so it reads as a warning about that kind of report */
	.hazard-ask.obstruction {
		border: 2.5px solid var(--pin, var(--danger));
	}
	.hazard-ask.obstruction #obstruction-title,
	.hazard-ask .ask-title {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		text-align: left;
	}
	.ask-buttons button:active {
		background: var(--border-strong);
		color: var(--surface);
	}

	/* ── Settings + Route Selection ─────────────────────────────────── */
	.sheet-head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-bottom: var(--sp-2);
	}
	.sheet-head h2 {
		flex: 1;
	}
	.setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		min-height: var(--tap);
		padding: var(--sp-2) 0;
		border-bottom: 1px solid var(--border);
		font-weight: 600;
	}
	.setting small {
		display: block;
		font-weight: 400;
		font-size: var(--fs-xs);
		color: var(--text-muted);
	}
	.setting:last-of-type {
		margin-bottom: var(--sp-4);
	}
	/* checkbox drawn as an on/off switch, like the sketch */
	.setting input,
	.record-switch input {
		flex: none;
		appearance: none;
		width: 52px;
		height: 30px;
		margin: 0;
		border: 2px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		position: relative;
		cursor: pointer;
		transition: background 0.15s;
	}
	.setting input::after,
	.record-switch input::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--border-strong);
		transition: transform 0.15s;
	}
	.setting input:checked,
	.record-switch input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.setting input:checked::after,
	.record-switch input:checked::after {
		background: var(--surface);
		transform: translateX(22px);
	}
	.setting input:focus-visible,
	.record-switch input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.choices {
		list-style: none;
		margin: 0 0 var(--sp-3);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.choice {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 2px var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		text-align: left;
		cursor: pointer;
	}
	.choice.selected {
		background: var(--border-strong);
		color: var(--surface);
	}
	.choice-name {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.pcn-tag {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-xs);
		font-weight: 800;
	}
	.choice-meta {
		display: flex;
		gap: var(--sp-3);
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	.choice-meta span {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
	}
	.choice-hazards {
		grid-column: 1 / -1;
		width: 100%;
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		white-space: normal;
		font-size: var(--fs-xs);
		font-weight: 700;
		line-height: 1.3;
		color: var(--danger);
	}
	.choice-hazards :global(svg) {
		flex: none;
	}
	.choice-hazards.avoids {
		color: var(--accent);
	}
	/* one line per report under the count: type badge, type, the reporter's words */
	.choice-hazard {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		font-size: var(--fs-xs);
		line-height: 1.3;
	}
	.choice-hazard-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.choice-hazard.more {
		padding-left: 24px;
		opacity: 0.8;
	}
	/* ── Reports on the planned route: tap one for its photo ───────── */
	.route-hazards {
		list-style: none;
		margin: calc(-1 * var(--sp-1)) 0 var(--sp-3);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	.route-hazards button {
		width: 100%;
		min-height: var(--tap);
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--text);
		text-align: left;
		cursor: pointer;
	}
	.route-hazards button:active {
		background: var(--surface-2);
	}
	.rh-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.rh-head {
		display: flex;
		align-items: baseline;
		gap: var(--sp-2);
	}
	.rh-head small {
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	/* the reporter's words, up to two lines */
	.rh-desc {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.rh-desc.none {
		color: var(--text-muted);
	}
	/* "Avoid them" inside the hazard warning */
	.hazard-warning span {
		flex: 1;
	}
	.hazard-warning .avoid {
		flex: none;
		min-height: 32px;
		padding: 0 var(--sp-3);
		border: none;
		border-radius: 999px;
		background: var(--danger);
		color: #fff;
		font-size: var(--fs-xs);
		font-weight: 800;
		cursor: pointer;
	}
	.hazard-warning .avoid:disabled {
		opacity: 0.6;
	}
	/* the selected (dark) row needs a lighter red to stay readable */
	.choice.selected .choice-hazards {
		color: #ff9b96;
	}
	.hazard-warning {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: 0 0 var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--danger);
		border-radius: var(--radius-sm);
		background: #fdecec;
		color: #a3201b;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.choice-roads {
		grid-column: 1 / -1;
		font-size: var(--fs-xs);
		opacity: 0.8;
	}

	/* ── Planned route view ─────────────────────────────────────────── */
	/* ── Where the ride starts ──────────────────────────────────────── */
	/* idle screen: a row under the search box; tap it to pick another start */
	.from-row {
		width: 100%;
		min-height: 44px;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-top: var(--sp-2);
		padding: var(--sp-1) var(--sp-3);
		border: 1.5px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--text);
		font-size: var(--fs-sm);
		text-align: left;
	}
	button.from-row {
		cursor: pointer;
	}
	.from-row :global(svg) {
		flex: none;
		color: var(--accent);
	}
	.from-text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.from-change {
		flex: none;
		color: var(--accent);
		font-weight: 700;
	}
	/* choosing a start: the row turns into the instruction, with a way out */
	/* From / To on a planned route, with the swap button */
	.trip {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: var(--sp-2) 0 var(--sp-1);
		padding: var(--sp-1) var(--sp-2) var(--sp-1) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
	}
	.trip-ends {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.trip-row {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: 44px;
		padding: 0;
		border: none;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.trip-row:disabled {
		opacity: 0.6;
	}
	/* the dotted line between the two ends */
	.trip-line {
		width: 0;
		height: 8px;
		margin: -4px 0 -4px 7px;
		border-left: 2px dotted var(--border-strong);
	}
	.dot {
		flex: none;
		width: 16px;
		height: 16px;
		display: grid;
		place-items: center;
		border-radius: 50%;
	}
	.dot.from {
		border: 4px solid var(--accent);
	}
	.dot.to {
		color: var(--danger);
	}
	.trip-text {
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.trip-text small {
		color: var(--text-muted);
		font-size: var(--fs-xs);
		line-height: 1.1;
	}
	.trip-text strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.swap {
		flex: none;
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 1.5px solid var(--border-strong);
		border-radius: 50%;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	.swap:disabled {
		opacity: 0.5;
	}
	/* two ways to start, when the route begins somewhere else */
	.start.two {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
	}
	/* riding to a route's start: a line under the next turn saying so */
	.pending-note {
		margin: var(--sp-3) 0 0;
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
		font-size: var(--fs-sm);
	}
	.from-note {
		margin: var(--sp-1) 0 0;
		padding: var(--sp-2) var(--sp-3);
		border-radius: var(--radius-sm);
		background: var(--accent-soft);
		font-size: var(--fs-sm);
	}
	/* ── Rent a shared bike ─────────────────────────────────────────── */
	.rental-note {
		margin: 0 0 var(--sp-2);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.unlock {
		margin: var(--sp-3) 0 0;
		padding: var(--sp-3);
		border: 1.5px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: var(--fs-sm);
	}
	.unlock p {
		margin: 0 0 var(--sp-2);
	}
	.unlock .apps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
	}
	.unlock a {
		min-height: 36px;
		display: inline-flex;
		align-items: center;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		text-decoration: none;
	}
	.plan-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		margin-top: var(--sp-1);
	}
	.to-label {
		font-size: var(--fs-sm);
		color: var(--text-muted);
	}
	h2 {
		margin: 0;
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.clear {
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border: none;
		background: none;
		cursor: pointer;
	}
	.summary {
		margin: var(--sp-1) 0 var(--sp-2);
		font-size: var(--fs-md);
	}
	.summary.muted {
		color: var(--text-muted);
	}
	.summary .src {
		display: inline-block;
		margin-left: var(--sp-1);
		padding: 2px var(--sp-2);
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-xs);
		font-weight: 700;
		text-transform: capitalize;
	}
	.parking {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.spot {
		width: 100%;
		min-height: var(--tap);
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) 0;
		border: none;
		border-bottom: 1.5px solid var(--border);
		background: none;
		text-align: left;
		cursor: pointer;
	}
	.spot.selected .name {
		color: var(--accent);
	}
	.spot .text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.name {
		font-weight: 700;
	}
	.meta {
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}

	/* ── Start button ───────────────────────────────────────────────── */
	.start {
		margin: var(--sp-2) 0 var(--sp-3);
	}

	/* ── Parking section back button ────────────────────────────────── */
	h3 .back-parking {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px var(--sp-2);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-size: var(--fs-xs);
		font-weight: 700;
		cursor: pointer;
	}

	/* ── Navigating: directions ─────────────────────────────────────── */
	/* the slim bar: arrival time and what's left, End on the right */
	.nav-bar {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: 48px;
	}
	.nav-left {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.eta {
		font-size: var(--fs-lg);
		color: var(--text-muted);
	}
	.eta strong {
		color: var(--accent);
		font-weight: 800;
	}
	.left {
		color: var(--text-muted);
		font-size: var(--fs-sm);
		font-weight: 600;
	}

	/* ── Over the map: the next turn, then any hazard card ─────────── */
	.top-stack {
		position: absolute;
		top: var(--sp-2);
		left: var(--sp-2);
		right: var(--sp-2);
		z-index: 25;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--sp-2);
		pointer-events: none; /* the map stays draggable between the cards */
	}
	.top-stack > :global(*) {
		pointer-events: auto;
	}
	/* big and high-contrast, readable at a glance on a bike (Google Maps' green
	   banner, in the app's blue) */
	.turn-wrap {
		align-self: stretch;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--sp-2);
	}
	.turn-banner {
		align-self: stretch;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		border-radius: var(--radius);
		background: var(--accent);
		color: var(--accent-ink);
		box-shadow: var(--shadow);
	}
	.banner-icon {
		flex: none;
		display: grid;
		place-items: center;
	}
	.banner-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.banner-dist {
		font-size: 28px;
		font-weight: 800;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}
	.banner-what {
		font-size: var(--fs-md);
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	.then-chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-top: calc(-1 * var(--sp-1));
		padding: 4px var(--sp-3);
		border-radius: 0 0 var(--radius-sm) var(--radius-sm);
		background: #0848b4;
		color: #fff;
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	/* ── Arrived ──────────────────────────────────────────────────── */
	.arrived {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		margin-top: var(--sp-1);
		padding: var(--sp-3);
		border-radius: var(--radius);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.arrived .instruction {
		color: var(--text);
	}
	.arrived-actions {
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		margin: var(--sp-3) 0;
	}
	.turn-text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.turn-text .instruction {
		font-weight: 800;
		font-size: var(--fs-md);
	}
	.turn-dist {
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.end {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		padding: var(--sp-1) var(--sp-3);
		border: none;
		border-radius: 999px;
		background: var(--danger);
		color: #fff;
		font-weight: 700;
		font-size: var(--fs-sm);
		cursor: pointer;
	}
	/* ── Record this ride: the switch under Start navigation ──────── */
	.record-switch {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		margin: 0 0 var(--sp-3);
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		cursor: pointer;
	}
	.record-switch > span {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		font-weight: 700;
	}
	.record-switch small {
		color: var(--text-muted);
		font-weight: 500;
		font-size: var(--fs-xs);
	}
	.record-switch :global(.rec-dot) {
		flex: none;
		color: var(--text-muted);
	}
	.record-switch.on {
		border-color: var(--danger);
	}
	.record-switch.on :global(.rec-dot) {
		color: var(--danger);
	}
	.record-switch input:checked {
		background: var(--danger);
		border-color: var(--danger);
	}
	.record-switch input:disabled {
		cursor: default;
		opacity: 0.7;
	}
	/* riding without recording: start it here */
	.rec-start {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		width: 100%;
		min-height: 44px;
		margin-top: var(--sp-3);
		border: 1.5px dashed var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		font-size: var(--fs-sm);
		cursor: pointer;
	}
	.rec-start :global(.rec-dot) {
		color: var(--danger);
	}

	/* ── Recording while navigating: status + Pause / Resume ──────── */
	.rec-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2);
		margin-top: var(--sp-3);
		padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
	}
	.rec-status {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		min-width: 0;
		font-size: var(--fs-sm);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.rec-status :global(.rec-dot) {
		flex: none;
		color: var(--danger);
	}
	.rec-row.paused .rec-status {
		color: var(--text-muted);
	}
	.rec-toggle {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		min-height: 40px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		font-size: var(--fs-sm);
		cursor: pointer;
	}
	.rec-row.paused .rec-toggle {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
	}
	.steps {
		list-style: none;
		margin: var(--sp-2) 0 0;
		padding: 0;
	}
	.step {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) 0;
		border-bottom: 1.5px solid var(--border);
		color: var(--text);
	}
	.step-text {
		flex: 1;
		min-width: 0;
	}
	.step-dist {
		flex: none;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.step.done {
		color: var(--text-muted);
		opacity: 0.55;
	}
	.step.current {
		font-weight: 800;
		color: var(--accent);
	}
</style>
