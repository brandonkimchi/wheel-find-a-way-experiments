import type { BikeParking, LngLat, Route } from '#lib/types.ts';

/** A route in the Follow Route list, as the map needs it: a pin where it starts. */
export interface BrowseRoute {
	id: string;
	name: string;
	start: LngLat;
}

/**
 * Shared map-view settings.
 *
 * The map lives in the `/map` +layout.svelte, so the individual map sub-pages
 * (navigate, follow, record) can't pass props to it directly — they're
 * rendered as the layout's children, not as MapView's parent.  This store is
 * the communication channel: pages write to it, the layout's MapView reads
 * from it.
 */
class MapViewStore {
	/** Rider heading in degrees (0 = north) — rotates the view cone. */
	heading = $state(0);

	/** Route to draw on the map as a line layer (null = none). */
	route = $state<Route | null>(null);

	/**
	 * Bumped whenever the map should re-fit its viewport to the whole route
	 * (i.e. a brand-new destination). Reroutes to a nearby parking spot leave
	 * this untouched so the map keeps the rider's current zoom/position.
	 */
	fitToken = $state(0);

	// ── Picking a spot by tapping the map ───────────────────────────────────
	/**
	 * While set, the next tap on the map picks a spot: the map shows `pickPrompt`,
	 * calls `onPick` with where you tapped, and stops picking. Used to choose a
	 * start by hand (Navigate, the route planner).
	 */
	pick = $state<{ prompt: string; onPick: (at: LngLat) => void } | null>(null);

	/** Ask for the next map tap. */
	startPicking(prompt: string, onPick: (at: LngLat) => void) {
		this.pick = { prompt, onPick };
	}

	stopPicking() {
		this.pick = null;
	}

	/** Set a new route and ask the map to fit its viewport to it. */
	setRoute(route: Route, fit = true) {
		this.route = route;
		if (fit) this.fitToken++;
	}

	// ── Navigation mode ─────────────────────────────────────────────────────
	/**
	 * True once the rider taps "Start" on a planned route. Switches the map from
	 * free-pan planning into an active ride: tilted follow-camera, a bigger
	 * arrow marker, and a greyed-out traversed portion of the route. Never set
	 * automatically — only through startNavigation().
	 */
	navigating = $state(false);

	/**
	 * How far along `route.coordinates` the rider has progressed, as a vertex
	 * index. Everything at or before this index is drawn greyed ("done"); the
	 * rest stays brand-coloured. Monotonic — only ever increases during a ride
	 * (prototype simplification; avoids snapping backwards at route crossings).
	 */
	progressIndex = $state(0);

	/**
	 * One-shot camera command for navigation: bumped to ask the map to frame the
	 * rider + the start of the route when a ride begins. Same pattern as
	 * fitToken, kept separate so it doesn't fight the planning re-fit.
	 */
	navCameraToken = $state(0);

	/** Enter navigation mode and frame the rider + route start. */
	startNavigation() {
		if (!this.route) return;
		this.navigating = true;
		this.progressIndex = 0;
		this.navCameraToken++;
	}

	/** Leave navigation mode, back to the planned-route view. */
	stopNavigation() {
		this.navigating = false;
		this.progressIndex = 0;
	}

	// ── Route choice ─────────────────────────────────────────────────────────
	/**
	 * Other routes to the same destination, drawn greyed out with numbered pins
	 * while the rider picks one. Empty once a route is confirmed.
	 */
	alternatives = $state<Route[]>([]);

	/** Index in `alternatives` of the route currently shown as `route`. */
	alternativeIndex = $state(0);

	/** Offer several routes; the first one is selected. */
	setAlternatives(routes: Route[]) {
		this.alternatives = routes;
		this.alternativeIndex = 0;
		if (routes[0]) this.setRoute(routes[0], true);
	}

	/** Pick one of the offered routes (keeps the current zoom). */
	chooseAlternative(index: number) {
		const r = this.alternatives[index];
		if (!r) return;
		this.alternativeIndex = index;
		this.route = r;
	}

	/** Keep the chosen route and stop showing the others. */
	confirmAlternative() {
		this.alternatives = [];
		this.alternativeIndex = 0;
	}

	/**
	 * Mark where the route on the map starts and ends ("Start" / "End" markers).
	 * On for screens where you're looking at someone's route to decide whether to
	 * ride it (Follow Route, route details); off in Navigate, where the start is
	 * you and the end is the place you searched for.
	 */
	showEnds = $state(false);

	// ── Follow Route: the listed routes on the map ───────────────────────────
	/** Routes in the Follow Route list; the map puts a pin where each one starts. */
	browse = $state<BrowseRoute[]>([]);
	/** The listed route picked (by its pin or its card), or null. */
	browseSelected = $state<string | null>(null);
	/** Bumped when the map should zoom to show every pin in `browse`. */
	browseFitToken = $state(0);

	/** Show these routes' start pins; `fit` zooms the map out to show them all. */
	setBrowse(routes: BrowseRoute[], fit = true) {
		this.browse = routes;
		if (!routes.some((r) => r.id === this.browseSelected)) this.browseSelected = null;
		if (fit) this.browseFitToken++;
	}

	/** Bike-parking spots to drop as markers. */
	parking = $state<BikeParking[]>([]);

	/** Index of the highlighted parking spot in `parking`, or null. */
	selectedParking = $state<number | null>(null);

	/**
	 * Bottom-panel sheet state, published by Panel so the map controls (compass,
	 * recenter, Report) can sit just above the panel and hide when it's full.
	 */
	panelSnap = $state<'collapsed' | 'default' | 'full'>('default');
	/** Live panel height as a fraction (0–1) of the map area, updated during drag. */
	panelFraction = $state(0.55);

	/**
	 * A page asking the swipeable panel to move to a height (e.g. Navigate shrinks it
	 * to a slim bar when a ride starts). `n` counts requests, so the same height can be
	 * asked for twice and a panel ignores requests made before it appeared.
	 */
	panelRequest = $state<{ snap: 'collapsed' | 'default' | 'full'; n: number } | null>(null);

	requestPanel(snap: 'collapsed' | 'default' | 'full') {
		this.panelRequest = { snap, n: (this.panelRequest?.n ?? 0) + 1 };
	}

	/**
	 * While navigating: metres to the next turn (null when there's none), so the
	 * camera can zoom in a little as a turn comes up, like Google Maps does.
	 */
	nextTurnM = $state<number | null>(null);

	/** Clear everything the Navigate flow put on the map. */
	/**
	 * The hazard report a card is asking about right now (reroute? still there?),
	 * so the map can make that pin stand out. Null when no card is open.
	 */
	focusHazardId = $state<string | null>(null);

	clear() {
		this.pick = null;
		this.focusHazardId = null;
		this.browse = [];
		this.browseSelected = null;
		this.showEnds = false;
		this.route = null;
		this.alternatives = [];
		this.alternativeIndex = 0;
		this.parking = [];
		this.selectedParking = null;
		this.navigating = false;
		this.progressIndex = 0;
	}
}

export const mapView = new MapViewStore();
