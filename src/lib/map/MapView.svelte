<script lang="ts">
	/**
	 * Real map using MapLibre GL JS + PMTiles served from Cloudflare R2.
	 *
	 * Replaces the SVG placeholder. Renders a vector or raster basemap from a
	 * .pmtiles file hosted on R2, shows the rider's position with a heading
	 * cone, and has working compass / recenter / Report buttons.
	 *
	 * Overlays (route loops, recorded trail) still use the `overlay` snippet
	 * prop for now — they'll migrate to MapLibre GeoJSON layers next.
	 */
	import type { Snippet } from 'svelte';
	import { onMount, onDestroy } from 'svelte';
	import {
		Map as MapLibreMap,
		Marker,
		LngLatBounds,
		addProtocol,
		setWorkerUrl,
		type ErrorEvent,
		type GeoJSONSource
	} from 'maplibre-gl';
	import maplibreglWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import { Protocol, PMTiles } from 'pmtiles';
	import { Compass, Crosshair, Navigation, TriangleAlert } from '@lucide/svelte';
	import HazardCard from './HazardCard.svelte';
	import ReportSheet from './ReportSheet.svelte';
	import { reportTimer } from '#lib/usability.ts';
	import { basemapStyle, PMTILES_URL } from './basemap.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { hazardsOnRoute } from '#lib/services/hazards.ts';
	import type { BikeParking, Route } from '#lib/types.ts';
	import { createParkingMarker } from './bikeMarker.ts';
	import { createHazardMarker, type HazardMarker } from './hazardMarker.ts';
	import { createEndMarker, createRouteMarker, type RouteMarker } from './routeMarker.ts';
	import { createNavMarkerElement } from './userMarker.ts';
	import { bearing, distanceToLine, nearestIndex, pointAhead } from '#lib/geo.ts';
	import './bikeMarker.css';
	import './hazardMarker.css';
	import './routeMarker.css';

	// Provide Vite's bundled worker URL to MapLibre
	setWorkerUrl(maplibreglWorker);

	interface Props {
		/** rider heading in degrees (0 = north) — rotates the view cone */
		heading?: number;
		/** route to draw as a line layer on the map */
		route?: Route | null;
		/** bumped by the caller when the map should re-fit its viewport to the route */
		fitToken?: number;
		/** bike-parking spots to drop as markers */
		parking?: BikeParking[];
		/** index of the highlighted parking spot in `parking` */
		selectedParking?: number | null;
		/** called when the user taps a parking marker */
		onParkingSelect?: (index: number) => void;
		/** other routes on offer, drawn greyed out with numbered pins */
		alternatives?: Route[];
		/** index in `alternatives` of the selected route */
		alternativeIndex?: number;
		/** called when the user taps an offered route or its pin */
		onAlternativeSelect?: (index: number) => void;
		/** SVG content drawn on the map (rider-centred coordinates, legacy) */
		overlay?: Snippet;
	}

	let {
		heading = 0,
		route = null,
		fitToken = 0,
		parking = [],
		selectedParking = null,
		onParkingSelect,
		alternatives = [],
		alternativeIndex = 0,
		onAlternativeSelect,
		overlay
	}: Props = $props();
	let reportOpen = $state(false);
	// A simulated rider stands still while the report sheet is open.
	$effect(() => {
		if (reportOpen) location.hold('report');
		else location.release('report');
	});

	// The compass/recenter/Report controls float just above the bottom panel at
	// its collapsed/default heights, and hide once the panel is swiped to full.
	const controlsVisible = $derived(mapView.panelSnap !== 'full');
	// Mid-ride you must always be able to report what's in front of you, so with the
	// panel swiped up (reading the directions) Report moves to the top corner instead
	// of hiding.
	const reportPinned = $derived(mapView.navigating && mapView.panelSnap === 'full');
	// Distance from the viewport bottom to the panel's top edge, in %.
	const controlsBottom = $derived(`calc(${mapView.panelFraction * 100}% + var(--sp-3))`);

	let map: MapLibreMap | null = null;
	let mapReady = $state(false);
	let userMarker = $state.raw<Marker | null>(null);
	let userCone = $state.raw<HTMLElement | null>(null);
	let navEl: HTMLElement | null = null; // big arrow marker element (nav mode)
	let parkingMarkers: Marker[] = [];
	let hasFlewToUser = false;
	let markerOnMap = false;
	let lastFitToken = 0;
	let lastNavCameraToken = 0;

	const ROUTE_SOURCE = 'active-route';
	const ALT_SOURCE = 'alt-routes';
	const HAZARD_SEGMENTS = 'hazard-segments';
	/** a hazard this close (metres) to the route turns that stretch red */
	const HAZARD_ON_ROUTE_M = 30;

	/** Tilted, zoomed-in camera for the on-the-ground navigation feel. */
	const NAV_PITCH = 55;
	const NAV_ZOOM = 17.2;
	/** a little closer as a turn comes up, so you can see which way it goes */
	const NAV_ZOOM_TURN = 17.9;
	const TURN_ZOOM_WITHIN_M = 120;
	/** on the route if within this; further off, face the GPS heading instead */
	const ON_ROUTE_M = 40;
	/** dragged the map while riding: stop following for this long (or until re-centre) */
	const FOLLOW_PAUSE_MS = 10_000;

	/** the rider moved the map by hand during navigation: don't snap it back yet */
	let followPaused = $state(false);
	let followTimer: ReturnType<typeof setTimeout> | undefined;

	/**
	 * Which way to face while riding: along the route just ahead of you (steady,
	 * like Google Maps), not the raw GPS heading, which swings about at low speed.
	 * Off the route, the GPS heading is all there is.
	 */
	function navBearing(line: [number, number][], p: [number, number]): number {
		if (line.length < 2 || distanceToLine(p, line) > ON_ROUTE_M) return location.heading;
		const here = pointAhead(line, p, 0);
		const ahead = pointAhead(line, p, 30);
		return here[0] === ahead[0] && here[1] === ahead[1] ? location.heading : bearing(here, ahead);
	}

	/**
	 * Camera padding while navigating: you sit low on the screen, just above the
	 * bottom bar, so most of the view is the road ahead (as in Waze and Google Maps).
	 */
	function navPadding() {
		const h = map?.getContainer().clientHeight ?? 0;
		return {
			top: Math.round(h * 0.42),
			bottom: Math.round(h * mapView.panelFraction) + 16,
			left: 0,
			right: 0
		};
	}

	// Ask for GPS on mount so the browser permission prompt appears immediately.
	// If the user denies, location.error will be set and the marker stays hidden.
	location.startGps();

	onMount(() => {
		// Register the pmtiles:// protocol so MapLibre can read .pmtiles archives
		const protocol = new Protocol();
		addProtocol('pmtiles', protocol.tile);

		// Create a shared PMTiles instance and register it with the protocol
		// so both MapLibre's tile fetcher and our code use the same cache.
		const p = new PMTiles(PMTILES_URL);
		protocol.add(p);

		// location.startGps() is async, so position is usually still null here.
		map = new MapLibreMap({
			container: 'map-container',
			zoom: 14,
			minZoom: 10,
			// live GPS, else where you were last time, else the default spot
			center: location.best,
			// restricts bounds to southwest corner of Singapore to northeast corner
			maxBounds: [
				[103.6, 1.2],
				[104.1, 1.5]
			],
			attributionControl: { compact: false },
			style: basemapStyle()
		});

		// Picking a spot (mapView.startPicking): the tap is the answer. Registered
		// first (before the map loads, so an early tap counts too) and before the
		// route-choice handler, which checks defaultPrevented, so it wins.
		// a hand on the map mid-ride (not the camera following you) pauses following
		map.on('dragstart', pauseFollow);

		map.on('click', (e) => {
			const pick = mapView.pick;
			if (!pick) return;
			e.preventDefault(); // so the route-choice handler below leaves this tap alone
			mapView.stopPicking();
			pick.onPick([e.lngLat.lng, e.lngLat.lat]);
		});

		// Add MapLibre's default navigation controls (hidden — we have our own)
		// but keep the attribution control visible (required by PMTiles/OSM licence)
		map.on('load', () => {
			if (!map) return;

			// Empty GeoJSON source for the active route; we update its data reactively.
			map.addSource(ROUTE_SOURCE, {
				type: 'geojson',
				data: { type: 'FeatureCollection', features: [] }
			});
			// Routes on offer (Route Selection), under the selected route.
			map.addSource(ALT_SOURCE, {
				type: 'geojson',
				data: { type: 'FeatureCollection', features: [] }
			});
			map.addLayer({
				id: 'route-alt',
				type: 'line',
				source: ALT_SOURCE,
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-color': '#4b5752', 'line-width': 5, 'line-opacity': 0.75 }
			});
			// Tapping a greyed route selects it. The wider invisible layer makes it easy to hit.
			map.addLayer({
				id: 'route-alt-hit',
				type: 'line',
				source: ALT_SOURCE,
				paint: { 'line-color': '#000000', 'line-width': 24, 'line-opacity': 0 }
			});
			map.on('click', 'route-alt-hit', (e) => {
				if (e.defaultPrevented) return;
				const i = e.features?.[0]?.properties?.index;
				if (typeof i === 'number') onAlternativeSelect?.(i);
			});

			// Casing underneath, brand-coloured line on top (reads well over the basemap).
			map.addLayer({
				id: 'route-casing',
				type: 'line',
				source: ROUTE_SOURCE,
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 }
			});
			map.addLayer({
				id: 'route-line',
				type: 'line',
				source: ROUTE_SOURCE,
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-color': '#0b63f3', 'line-width': 5 }
			});
			// Stretches of the route next to a reported hazard, drawn red on top.
			map.addSource(HAZARD_SEGMENTS, {
				type: 'geojson',
				data: { type: 'FeatureCollection', features: [] }
			});
			map.addLayer({
				id: 'hazard-segments',
				type: 'line',
				source: HAZARD_SEGMENTS,
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-color': '#e0403a', 'line-width': 6 }
			});

			// Load hazards for whatever the map shows, after each pan/zoom.
			map.on('moveend', loadHazards);

			// Create the user location marker. It holds BOTH visuals and we toggle
			// a `.nav` class to switch between them:
			//  - the small heading cone (planning)
			//  - the big arrow puck (navigation)
			// Rotation (setRotation) spins whichever is visible around the fix.
			userCone = document.createElement('div');
			userCone.className = 'user-cone';
			userCone.innerHTML = `
				<svg class="cone-svg" width="56" height="56" viewBox="-20 -20 40 40" aria-hidden="true">
					<g class="cone-group">
						<path d="M0 0 L-7 -16 A18 18 0 0 1 7 -16 Z" fill="var(--rider)" opacity="0.18" />
					</g>
					<circle r="4.5" fill="var(--surface)" stroke="var(--rider)" stroke-width="1.5" />
					<circle r="2.5" fill="var(--rider)" />
				</svg>
			`;
			navEl = createNavMarkerElement();
			userCone.appendChild(navEl);

			userMarker = new Marker({ element: userCone, rotationAlignment: 'map' });
			// GPS may have already fired before the map finished loading.
			// If we already have a position, add the marker now
			if (location.position) {
				userMarker.setLngLat(location.position).addTo(map);
				map.flyTo({ center: location.position, zoom: 16, duration: 800 });
				markerOnMap = true;
				hasFlewToUser = true;
			}

			// Signal that layers/markers can now be synced from props.
			mapReady = true;
			loadHazards();
		});

		// Keep hazards current as the view moves; the store skips reloads while the
		// view stays inside the last box it fetched, so this is cheap during a ride.
		map.on('moveend', loadHazards);

		// Zoomed out, hazard pins drop their labels (see hazardMarker.css).
		const checkZoom = () => (zoomedOut = !!map && map.getZoom() < HAZARD_LABEL_ZOOM);
		map.on('zoom', checkZoom);
		checkZoom();

		map.on('error', (e: ErrorEvent) => {
			console.error('MapLibre error:', e);
		});
	});

	// ── Track user position ───────────────────────────────────────────────
	// The marker is intentionally not added to the map at creation time.
	// It becomes visible only when the first real position arrives.
	$effect(() => {
		const pos = location.position;
		if (!map || !userMarker) return;
		if (pos) {
			userMarker.setLngLat(pos);
			// Add to map on first fix
			if (!markerOnMap) {
				userMarker.addTo(map);
				markerOnMap = true;
			}
			// Fly to the user only on the first position fix (planning only; the
			// nav follow-camera below owns the camera once a ride is underway).
			if (!hasFlewToUser && !mapView.navigating) {
				map.flyTo({ center: pos, zoom: 16, duration: 800 });
				hasFlewToUser = true;
			}
		}
	});

	// ── Navigation: progress + tilted follow-camera ───────────────────────
	// While navigating, advance progress along the route (monotonic — never
	// backwards) and keep the camera locked over the rider: tilted, zoomed, and
	// turned to the rider's heading so it feels like you're on the ground. The
	// user can still drag/rotate between fixes; the next fix re-centres.
	$effect(() => {
		const pos = location.position;
		const navigating = mapView.navigating;
		const route = mapView.route;
		if (!map || !navigating || !route) return;
		const coords = route.coordinates;
		if (pos && coords.length > 1) {
			// Only ever move forward along the line.
			const idx = nearestIndex(coords, pos);
			if (idx > mapView.progressIndex) mapView.progressIndex = idx;
		}
		if (followPaused) return; // looking around the map: leave the camera be
		const turnSoon = mapView.nextTurnM != null && mapView.nextTurnM < TURN_ZOOM_WITHIN_M;
		map.easeTo({
			center: pos ?? map.getCenter(),
			bearing: pos ? navBearing(coords, pos) : map.getBearing(),
			pitch: NAV_PITCH,
			zoom: turnSoon ? NAV_ZOOM_TURN : NAV_ZOOM,
			padding: navPadding(),
			duration: 900,
			easing: (t) => t // steady glide between GPS fixes, no ease-in/out wobble
		});
	});

	// Dragging the map mid-ride pauses following (look ahead, check a street), and it
	// resumes by itself after a few seconds, or straight away with re-centre.
	function pauseFollow() {
		if (!mapView.navigating) return;
		followPaused = true;
		clearTimeout(followTimer);
		followTimer = setTimeout(() => (followPaused = false), FOLLOW_PAUSE_MS);
	}

	// Thicker route line while riding, so it reads at a glance.
	$effect(() => {
		const nav = mapView.navigating;
		if (!mapReady || !map) return;
		map.setPaintProperty('route-line', 'line-width', nav ? 9 : 5);
		map.setPaintProperty('route-casing', 'line-width', nav ? 14 : 9);
		if (!nav) {
			followPaused = false;
			clearTimeout(followTimer);
		}
	});

	// Toggle the marker between the planning cone and the big arrow puck, and
	// frame the rider + route start when a ride begins.
	$effect(() => {
		// Read reactive deps FIRST so the effect re-runs when they change, even
		// if the map/marker guard below bailed out on the initial pass.
		const nav = mapView.navigating;
		const camToken = mapView.navCameraToken;
		if (!map || !userMarker) return;
		userMarker.getElement().classList.toggle('nav', nav);

		if (nav && camToken !== lastNavCameraToken) {
			lastNavCameraToken = camToken;
			const pos = location.position;
			const coords = mapView.route?.coordinates ?? [];
			if (pos && coords.length > 1) {
				// Frame the rider and the first stretch of the route ahead.
				const ahead = coords.slice(0, Math.min(coords.length, 12));
				const bounds = ahead.reduce((b, c) => b.extend(c), new LngLatBounds(pos, pos));
				map.fitBounds(bounds, {
					padding: { top: 120, bottom: 300, left: 60, right: 60 },
					pitch: NAV_PITCH,
					bearing: location.heading,
					maxZoom: NAV_ZOOM,
					duration: 700
				});
			} else if (pos) {
				map.easeTo({ center: pos, pitch: NAV_PITCH, zoom: NAV_ZOOM, duration: 700 });
			}
		}
		// Leaving nav mode: flatten the camera back to top-down, rider in the middle again.
		if (!nav)
			map.easeTo({ pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
	});

	// ── Rotate the heading cone ───────────────────────────────────────────
	// Use the live GPS/mock heading from the location store so the cone turns on
	// every screen. The `heading` prop is only non-zero on the record screen,
	// which drives it explicitly; prefer it when set, else follow location.
	//
	// Rotation is driven through MapLibre's own Marker.setRotation() (with the
	// marker's rotationAlignment: 'map'), NOT by hand-rotating an inner SVG
	// group — MapLibre rewrites the marker's transform every frame, so a child
	// transform gets visually overridden (the marker moves but never turns).
	// The centre dot is radially symmetric, so rotating the whole marker only
	// visibly turns the cone. Smoothing eases an accumulated, UNWRAPPED angle so
	// we always turn the short way (350°→10° is +20°, never −340°).
	let coneAngle = 0; // current (rendered) angle, unwrapped
	let coneTarget = 0; // latest unwrapped target angle
	let coneRaf: number | null = null;

	function applyConeAngle() {
		userMarker?.setRotation(coneAngle);
	}

	function animateCone() {
		const diff = coneTarget - coneAngle;
		if (Math.abs(diff) < 0.5) {
			coneAngle = coneTarget;
			applyConeAngle();
			coneRaf = null;
			return;
		}
		coneAngle += diff * 0.2; // ease toward target
		applyConeAngle();
		coneRaf = requestAnimationFrame(animateCone);
	}

	$effect(() => {
		if (!userMarker) return;
		// the record screen passes its own heading; everywhere else: where you're facing
		const target = heading || location.facing;
		// advance the unwrapped target by the shortest signed delta
		const delta = ((((target - coneTarget) % 360) + 540) % 360) - 180;
		coneTarget += delta;
		if (coneRaf == null) coneRaf = requestAnimationFrame(animateCone);
	});

	// ── Draw / clear the active route line ────────────────────────────────
	$effect(() => {
		if (!mapReady || !map) return;
		const src = map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
		if (!src) return;

		if (route && route.coordinates.length > 1) {
			src.setData({
				type: 'Feature',
				properties: {},
				geometry: { type: 'LineString', coordinates: route.coordinates }
			});

			// Only re-fit the viewport when the caller asks for it (a new
			// destination). Reroutes to a parking spot bump nothing, so the map
			// keeps the rider's current zoom/position. The nav follow-camera owns
			// the camera during a ride, so skip the planning fit then.
			if (fitToken !== lastFitToken && !mapView.navigating) {
				lastFitToken = fitToken;
				const bounds = route.coordinates.reduce(
					(b, c) => b.extend(c),
					new LngLatBounds(route.coordinates[0], route.coordinates[0])
				);
				map.fitBounds(bounds, {
					padding: { top: 60, bottom: 260, left: 40, right: 40 },
					duration: 700
				});
			}
		} else {
			src.setData({ type: 'FeatureCollection', features: [] });
		}
	});

	// ── Follow Route: a pin where each listed route starts ────────────────
	let routeMarkers: RouteMarker[] = [];
	$effect(() => {
		if (!mapReady || !map) return;
		for (const m of routeMarkers) m.remove();
		routeMarkers = [];
		for (const r of mapView.browse) {
			// the picked route gets the green Start marker below instead of its pin
			if (mapView.showEnds && r.id === mapView.browseSelected) continue;
			const m = createRouteMarker({
				name: r.name,
				at: r.start,
				selected: r.id === mapView.browseSelected,
				onSelect: () => (mapView.browseSelected = r.id)
			});
			m.marker.addTo(map);
			routeMarkers.push(m);
		}
	});

	// "Start" and "End" markers on the route shown, on the screens that ask for them.
	let endMarkers: RouteMarker[] = [];
	$effect(() => {
		if (!mapReady || !map) return;
		for (const m of endMarkers) m.remove();
		endMarkers = [];
		const line = mapView.showEnds ? (route?.coordinates ?? []) : [];
		if (line.length < 2) return;
		// End first, so Start sits on top where the two meet (a loop)
		for (const m of [
			createEndMarker('end', line[line.length - 1]),
			createEndMarker('start', line[0])
		]) {
			m.marker.addTo(map);
			endMarkers.push(m);
		}
	});

	// Zoom out to show every listed route's start, when the list asks for it.
	let lastBrowseFit = 0;
	$effect(() => {
		const token = mapView.browseFitToken;
		const list = mapView.browse;
		if (!mapReady || !map || token === lastBrowseFit || list.length === 0) return;
		lastBrowseFit = token;
		const bounds = list.reduce(
			(b, r) => b.extend(r.start),
			new LngLatBounds(list[0].start, list[0].start)
		);
		map.fitBounds(bounds, {
			padding: { top: 60, bottom: 260, left: 40, right: 40 },
			maxZoom: 15,
			duration: 700
		});
	});

	// ── Routes on offer: grey lines + numbered pins ──────────────────────
	let altMarkers: Marker[] = [];
	$effect(() => {
		if (!mapReady || !map) return;
		const src = map.getSource(ALT_SOURCE) as GeoJSONSource | undefined;
		if (!src) return;

		for (const m of altMarkers) m.remove();
		altMarkers = [];

		const others = alternatives
			.map((r, index) => ({ r, index }))
			.filter(({ r, index }) => index !== alternativeIndex && r.coordinates.length > 1);
		src.setData({
			type: 'FeatureCollection',
			features: others.map(({ r, index }) => ({
				type: 'Feature',
				properties: { index },
				geometry: { type: 'LineString', coordinates: r.coordinates }
			}))
		});

		if (alternatives.length < 2) return;
		alternatives.forEach((r, index) => {
			if (r.coordinates.length < 2) return;
			// stagger the pins along each line so they don't stack where routes overlap
			const at = r.coordinates[Math.floor(r.coordinates.length * (0.3 + 0.2 * index))];
			const el = document.createElement('button');
			el.type = 'button';
			el.className = 'alt-pin';
			el.classList.toggle('selected', index === alternativeIndex);
			el.textContent = String(index + 1);
			el.setAttribute('aria-label', `Route ${index + 1}`);
			el.addEventListener('click', (e) => {
				e.stopPropagation();
				onAlternativeSelect?.(index);
			});
			altMarkers.push(new Marker({ element: el }).setLngLat(at).addTo(map!));
		});
	});

	// ── Location status notice ────────────────────────────────────────────
	// Explain why there's no "you are here" marker, instead of failing silently.
	// "Searching" only shows if the first fix is slow, so a quick fix shows nothing.
	let slowFix = $state(false);
	$effect(() => {
		if (location.status !== 'searching') {
			slowFix = false;
			return;
		}
		const t = setTimeout(() => (slowFix = true), 5000);
		return () => clearTimeout(t);
	});
	const GPS_HINTS: Record<string, string> = {
		denied:
			'Location is blocked. Allow location for this site in your browser settings, then tap Retry.',
		unavailable: "Can't get your location. Check that Location is turned on, then tap Retry.",
		insecure:
			'Location only works on https:// pages. Open the app through its Vercel link, not a local IP address.',
		unsupported: "This browser can't share your location."
	};
	const gpsHint = $derived(
		location.mode !== 'gps'
			? null
			: location.status === 'searching'
				? slowFix
					? 'Finding your location… Being outdoors helps.'
					: null
				: (GPS_HINTS[location.status] ?? null)
	);
	const canRetry = $derived(location.status === 'denied' || location.status === 'unavailable');

	// ── Reported hazards ──────────────────────────────────────────────────
	function loadHazards() {
		if (!map || map.getZoom() < 11) return;
		const b = map.getBounds();
		hazards.load([
			[b.getWest(), b.getSouth()],
			[b.getEast(), b.getNorth()]
		]);
	}

	// Guests see hazards too (supabase/18_guest_hazards.sql). Load again when someone
	// logs in or out, so the "already answered" list matches who's riding.
	$effect(() => {
		void auth.user;
		if (mapReady) loadHazards();
	});

	/** below this zoom, hazard pins hide their labels (unless they're on the route) */
	const HAZARD_LABEL_ZOOM = 13;
	let zoomedOut = $state(false);

	// One coloured pin per report; the ones on the route shown are bigger and pulse.
	let hazardMarkers: HazardMarker[] = [];
	$effect(() => {
		if (!mapReady || !map) return;
		for (const m of hazardMarkers) m.remove();
		hazardMarkers = [];
		// same distance as the red stretches below, so pin and line always agree
		const onRoute = new Set(
			hazardsOnRoute(route?.coordinates ?? [], hazards.list, HAZARD_ON_ROUTE_M).map((h) => h.id)
		);
		for (const h of hazards.list) {
			const m = createHazardMarker({
				hazard: h,
				onRoute: onRoute.has(h.id),
				focus: h.id === mapView.focusHazardId,
				// the card (photo and details) is drawn below, from hazards.viewing
				onSelect: () => (hazards.viewing = h)
			});
			m.marker.addTo(map);
			hazardMarkers.push(m);
		}
	});

	// Red stretches of the route next to hazards.
	$effect(() => {
		if (!mapReady || !map) return;
		const src = map.getSource(HAZARD_SEGMENTS) as GeoJSONSource | undefined;
		if (!src) return;
		const line = route?.coordinates ?? [];
		const segments =
			line.length < 2
				? []
				: hazards.list.flatMap((h) => {
						const at: [number, number] = [h.lng, h.lat];
						const i = nearestIndex(line, at);
						// same test as the "passes N hazards" warning, so they always agree
						if (distanceToLine(at, line) > HAZARD_ON_ROUTE_M) return [];
						// a short stretch either side of the closest point
						const from = Math.max(0, i - 2);
						const to = Math.min(line.length, i + 3);
						return [line.slice(from, to)];
					});
		src.setData({
			type: 'FeatureCollection',
			features: segments
				.filter((c) => c.length > 1)
				.map((coordinates) => ({
					type: 'Feature',
					properties: {},
					geometry: { type: 'LineString', coordinates }
				}))
		});
	});

	// ── Bike-parking markers ──────────────────────────────────────────────
	$effect(() => {
		if (!mapReady || !map) return;
		// Rebuild markers whenever the parking list or selection changes.
		for (const m of parkingMarkers) m.remove();
		parkingMarkers = [];

		parking.forEach((spot: BikeParking, i: number) => {
			const marker = createParkingMarker({
				spot,
				selected: i === selectedParking,
				onSelect: () => onParkingSelect?.(i)
			});
			marker.addTo(map!);
			parkingMarkers.push(marker);
		});
	});

	onDestroy(() => {
		for (const m of parkingMarkers) m.remove();
		parkingMarkers = [];
		for (const m of altMarkers) m.remove();
		altMarkers = [];
		for (const m of hazardMarkers) m.remove();
		hazardMarkers = [];
		for (const m of routeMarkers) m.remove();
		routeMarkers = [];
		for (const m of endMarkers) m.remove();
		endMarkers = [];
		if (coneRaf != null) cancelAnimationFrame(coneRaf);
		map?.remove();
		map = null;
	});

	function recenter() {
		// a tap: the moment iPhones allow asking for the compass (the arrow turns with you)
		location.startCompass();
		// navigating: hand the camera back to the ride (it re-frames on the next fix)
		if (mapView.navigating) {
			followPaused = false;
			clearTimeout(followTimer);
			const pos = location.position;
			if (map && pos) map.easeTo({ center: pos, padding: navPadding(), duration: 500 });
			return;
		}
		const pos = location.position;
		if (!pos) {
			// No position yet — ask for GPS permission. The browser will show its
			// native permission prompt. Once the first fix arrives the $effect above
			// will add the marker and fly to the user automatically.
			location.startGps();
			return;
		}
		if (map) map.flyTo({ center: pos, zoom: 16, duration: 600 });
		toast.show('Recentred');
	}

	function resetNorth() {
		if (map) map.easeTo({ bearing: 0, duration: 300 });
	}
</script>

<div class="map" class:map-far={zoomedOut} class:picking={mapView.pick}>
	<div id="map-container" class="canvas"></div>

	{#if mapView.pick}
		<!-- choosing a spot by hand: say what a tap will do, and how to back out -->
		<div class="pick-hint" role="status">
			<Crosshair size={18} />
			<span>{mapView.pick.prompt}</span>
			<button type="button" onclick={() => mapView.stopPicking()}>Cancel</button>
		</div>
	{/if}

	<!-- Legacy SVG overlay (still rendered but visually behind the map container) -->
	{#if overlay}
		<div class="overlay-layer" aria-hidden="true">
			{@render overlay()}
		</div>
	{/if}

	{#if gpsHint}
		<div class="gps-hint" role="status">
			<span>{gpsHint}</span>
			{#if canRetry}
				<button type="button" onclick={() => location.startGps()}>Retry</button>
			{/if}
		</div>
	{/if}

	<!-- riding: the map turns with the road on its own, and the turn banner sits up here -->
	{#if !mapView.navigating}
		<button class="ctrl compass" type="button" aria-label="Reset to north" onclick={resetNorth}>
			<Compass size={24} />
		</button>
	{/if}
	<button
		class="ctrl recenter"
		class:hidden={!controlsVisible}
		style="bottom: {controlsBottom}"
		type="button"
		class:resume={mapView.navigating && followPaused}
		aria-label="Recenter on my location"
		onclick={recenter}
	>
		<Navigation size={22} />
		{#if mapView.navigating && followPaused}<span>Re-centre</span>{/if}
	</button>
	<button
		class="report"
		class:hidden={!controlsVisible && !reportPinned}
		class:pinned={reportPinned}
		style={reportPinned ? undefined : `bottom: ${controlsBottom}`}
		type="button"
		onclick={() => {
			reportTimer.opened();
			reportOpen = true;
		}}
	>
		<TriangleAlert size={18} />
		Report
	</button>

	<ReportSheet
		bind:open={reportOpen}
		at={() => location.position ?? (map ? map.getCenter().toArray() : null)}
	/>

	{#if hazards.viewing}
		<HazardCard hazard={hazards.viewing} onclose={() => (hazards.viewing = null)} />
	{/if}
</div>

<style>
	/* numbered pin on each offered route (Route Selection) */
	:global(.alt-pin) {
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 2px solid #1c2420;
		border-radius: 50%;
		background: #ffffff;
		color: #1c2420;
		font: 700 14px/1 var(--font);
		box-shadow: 0 2px 6px rgb(0 0 0 / 0.25);
		cursor: pointer;
	}
	:global(.alt-pin.selected) {
		border-color: #ffffff;
		background: #0b63f3;
		color: #ffffff;
	}
	.map {
		position: absolute;
		inset: 0;
		overflow: hidden;
		background: var(--map-bg);
	}
	.canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.overlay-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: 0; /* Hidden once map is live — overlays migrate to map layers next */
	}
	/* MapLibre marker styling */
	:global(.user-cone) {
		cursor: default;
	}
	:global(.user-cone svg) {
		display: block;
	}
	/* The big nav arrow lives inside the same marker element; show only the
	   relevant visual for the mode. Default (planning): cone only. */
	:global(.user-nav-marker) {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 48px;
		height: 48px;
		transform: translate(-50%, -50%);
		display: none;
		pointer-events: none;
	}
	:global(.user-cone.nav .cone-svg) {
		display: none;
	}
	:global(.user-cone.nav .user-nav-marker) {
		display: block;
	}
	:global(.user-nav-marker .puck) {
		fill: var(--rider);
		stroke: var(--surface);
		stroke-width: 3;
	}
	:global(.user-nav-marker .arrow) {
		fill: var(--surface);
		color: var(--surface);
	}

	.ctrl,
	.report {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--surface);
		border: 1.5px solid var(--border-strong);
		box-shadow: var(--shadow-sm);
		cursor: pointer;
	}
	/* recenter + Report float above the panel; fade/slide out when it's full */
	.recenter,
	.report {
		transition:
			bottom 0.28s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.18s,
			transform 0.18s;
	}
	.recenter.hidden,
	.report.hidden {
		opacity: 0;
		transform: translateY(8px);
		pointer-events: none;
	}
	/* why there's no "you are here" marker, top-left so it clears the compass */
	.picking :global(.maplibregl-canvas) {
		cursor: crosshair;
	}
	.pick-hint {
		position: absolute;
		top: var(--sp-3);
		left: var(--sp-3);
		right: var(--sp-3);
		z-index: 26;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-3);
		border-radius: var(--radius);
		background: var(--text);
		color: var(--surface);
		font-size: var(--fs-sm);
		font-weight: 700;
		box-shadow: var(--shadow);
	}
	.pick-hint span {
		flex: 1;
	}
	.pick-hint button {
		min-height: 36px;
		padding: 0 var(--sp-3);
		border: none;
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		cursor: pointer;
	}
	.gps-hint {
		position: absolute;
		top: var(--sp-3);
		left: var(--sp-3);
		right: calc(var(--tap) + var(--sp-3) * 2);
		z-index: 6;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		box-shadow: var(--shadow-sm);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.gps-hint span {
		flex: 1;
	}
	.gps-hint button {
		flex: none;
		min-height: 32px;
		padding: 0 var(--sp-3);
		border: none;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 700;
		cursor: pointer;
	}
	.ctrl {
		width: var(--tap);
		height: var(--tap);
	}
	.compass {
		top: var(--sp-3);
		right: var(--sp-3);
		border-radius: 50%;
	}
	.recenter {
		left: var(--sp-3);
		border-radius: var(--radius-sm);
	}
	/* moved the map mid-ride: a labelled button to get back to following */
	.recenter.resume {
		width: auto;
		gap: var(--sp-1);
		padding: 0 var(--sp-3);
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 700;
	}
	.recenter :global(svg) {
		transform: rotate(-90deg); /* arrow points up-left like the sketch */
	}
	.report {
		right: var(--sp-3);
		height: var(--tap); /* same height as the recenter button beside it */
		gap: var(--sp-1);
		padding: 0 var(--sp-3);
		border-radius: 999px;
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	.report :global(svg) {
		color: var(--warn);
	}
	/* navigating with the panel full: top-right, over the panel's edge (it sits above
	   the compass, which is covered by the panel then anyway) */
	.report.pinned {
		top: var(--sp-3);
		z-index: 12;
		box-shadow: var(--shadow);
	}

	/* MapLibre controls — keep attribution but hide zoom/compass controls */
	:global(.maplibregl-ctrl-attrib) {
		font-size: 9px;
		background: rgb(255 255 255 / 0.7);
	}
</style>
