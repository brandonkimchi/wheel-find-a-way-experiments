<script lang="ts">
	// Route Planner — search for stops A, B, C…, see the route, save it to "Planned".
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onDestroy } from 'svelte';
	import { ChevronLeft, Crosshair, LocateFixed, Plus, Trash2 } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import { createRoute } from '#lib/services/routes.ts';
	import { fetchRoute, routingError } from '#lib/services/routing.ts';
	import { searchPlaces } from '#lib/services/search.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import type { Place, Route } from '#lib/types.ts';

	const MAX_STOPS = 8;

	let stops = $state<(Place | null)[]>([null, null]);
	/** which empty row the search box belongs to */
	let editing = $state(0);
	let query = $state('');
	let results = $state<Place[]>([]);
	let searching = $state(false);
	let route = $state<Route | null>(null);
	let routing = $state(false);
	let saving = $state(false);

	const letter = (i: number) => String.fromCharCode(65 + i);
	const chosen = $derived(stops.filter((s): s is Place => s !== null));

	// Search as you type, after a short pause.
	$effect(() => {
		const q = query.trim();
		if (q.length < 2) {
			results = [];
			return;
		}
		const t = setTimeout(async () => {
			searching = true;
			try {
				const r = await searchPlaces(q);
				if (query.trim() === q) results = r;
			} catch (e) {
				console.error('Search failed:', e);
			} finally {
				searching = false;
			}
		}, 300);
		return () => clearTimeout(t);
	});

	// Re-plan whenever the chosen stops change.
	let planId = 0;
	$effect(() => {
		const pts = chosen;
		const id = ++planId;
		if (pts.length < 2) {
			route = null;
			mapView.clear();
			return;
		}
		routing = true;
		planLegs(pts)
			.then((r) => {
				if (id !== planId) return;
				route = r;
				mapView.setRoute(r, true);
			})
			.catch((e) => {
				console.error('Planning failed:', e);
				if (id === planId) {
					// don't leave an old line up that looks like the answer
					route = null;
					mapView.clear();
					toast.show(routingError(e, 'Could not plan that route'));
				}
			})
			.finally(() => {
				if (id === planId) routing = false;
			});
	});

	/** Route each leg (A→B, B→C, …) and join them into one route. */
	async function planLegs(pts: Place[]): Promise<Route> {
		const legs = await Promise.all(pts.slice(1).map((to, i) => fetchRoute(pts[i], to)));
		const joined: Route = {
			from: pts[0],
			to: pts.at(-1)!,
			coordinates: [],
			distance: 0,
			duration: 0,
			steps: [],
			// every leg is real (fetchRoute refuses demo routes), so the first one's source will do
			source: legs[0].source
		};
		legs.forEach((leg, i) => {
			const last = i === legs.length - 1;
			// each leg starts where the previous ended, so drop its first point
			const coords = i === 0 ? leg.coordinates : leg.coordinates.slice(1);
			const offset = joined.coordinates.length - (i === 0 ? 0 : 1);
			for (const s of leg.steps) {
				// keep only the final "arrive" and the first "depart"
				if ((s.maneuver === 'arrive' && !last) || (s.maneuver === 'depart' && i > 0)) continue;
				joined.steps.push({ ...s, startIndex: Math.max(0, s.startIndex + offset) });
			}
			joined.coordinates.push(...coords);
			joined.distance += leg.distance;
			joined.duration += leg.duration;
		});
		return joined;
	}

	function pick(place: Place) {
		stops[editing] = place;
		query = '';
		results = [];
		// move the search box to the next empty row, if any
		const next = stops.findIndex((s) => s === null);
		if (next !== -1) editing = next;
	}

	/** Fill stop `i` with a spot tapped on the map. */
	function pickOnMap(i: number) {
		const which = i === 0 ? 'start' : `stop ${letter(i)}`;
		mapView.startPicking(`Tap the map to set your ${which}`, (coord) => {
			editing = i;
			pick({ name: i === 0 ? 'Pinned start' : `Pinned spot ${letter(i)}`, coord });
		});
	}

	function addStop() {
		if (stops.length >= MAX_STOPS) return toast.show(`Up to ${MAX_STOPS} stops`);
		stops.push(null);
		editing = stops.length - 1;
	}

	function removeStop(i: number) {
		if (stops.length > 2) stops.splice(i, 1);
		else stops[i] = null;
		const next = stops.findIndex((s) => s === null);
		editing = next === -1 ? 0 : next;
		query = '';
	}

	async function save() {
		if (!route) return;
		if (!auth.member) {
			toast.show('Log in to save routes');
			return goto(resolve('/login'));
		}
		saving = true;
		try {
			const id = await createRoute({
				kind: 'planned',
				name: `${chosen[0].name} → ${chosen.at(-1)!.name}`.slice(0, 120),
				waypoints: chosen,
				coordinates: route.coordinates,
				steps: route.steps,
				distance_m: Math.round(route.distance),
				duration_s: Math.round(route.duration)
			});
			toast.show('Route saved');
			await goto(resolve('/map/routes/[id]', { id }), { replaceState: true });
		} catch (e) {
			console.error('Save failed:', e);
			toast.show('Could not save the route');
		} finally {
			saving = false;
		}
	}

	onDestroy(() => mapView.clear());
</script>

<Panel>
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={() => history.back()}>
			<ChevronLeft size={26} />
		</button>
		<span class="summary">
			{#if routing}
				Planning…
			{:else if route}
				{formatDistance(route.distance)} · {formatDuration(route.duration)}
			{/if}
		</span>
		<button type="button" class="icon" aria-label="Add a stop" onclick={addStop}>
			<Plus size={30} strokeWidth={2.6} />
		</button>
	</div>

	<ol class="stops">
		{#each stops as stop, i (i)}
			<li>
				<span class="letter">{letter(i)}</span>
				{#if stop}
					<span class="place">{stop.name}</span>
				{:else if editing === i}
					<input
						class="search"
						type="search"
						placeholder="Select or search a point"
						autocomplete="off"
						bind:value={query}
					/>
				{:else}
					<button type="button" class="place empty" onclick={() => (editing = i)}>
						Select or search a point
					</button>
				{/if}
				<button
					type="button"
					class="icon"
					aria-label="Remove stop {letter(i)}"
					onclick={() => removeStop(i)}
				>
					<Trash2 size={20} />
				</button>
			</li>
			{#if stop === null && editing === i && !query.trim()}
				<!-- no typing needed: where you are, or a spot tapped on the map -->
				<li class="quick">
					{#if i === 0}
						<button type="button" onclick={() => pick(location.bestPlace)}>
							<LocateFixed size={16} /> My location
						</button>
					{/if}
					<button type="button" onclick={() => pickOnMap(i)}>
						<Crosshair size={16} /> Pick on map
					</button>
				</li>
			{/if}
			{#if stop === null && editing === i && (results.length || searching)}
				<li class="results">
					{#if searching && !results.length}
						<span class="hint">Searching…</span>
					{/if}
					{#each results as r (r.name)}
						<button type="button" class="result" onclick={() => pick(r)}>{r.name}</button>
					{/each}
				</li>
			{/if}
		{/each}
	</ol>

	<Button block disabled={!route || routing || saving} onclick={save}>
		{saving ? 'Saving…' : 'Save'}
	</Button>
</Panel>

<style>
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--sp-2);
	}
	.summary {
		font-weight: 700;
		color: var(--text-muted);
	}
	.icon {
		display: flex;
		padding: var(--sp-1);
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.stops {
		list-style: none;
		margin: 0 0 var(--sp-4);
		padding: 0;
	}
	.stops > li:not(.results) {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		min-height: var(--tap);
	}
	/* dotted line joining the letters, as in the sketch */
	.stops > li:not(.results) + li:not(.results)::before {
		content: '';
		position: absolute;
		left: 15px;
		top: -10px;
		height: 14px;
		border-left: 2px dotted var(--border-strong);
	}
	.letter {
		flex: none;
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		border: 1.5px solid var(--border-strong);
		border-radius: 50%;
		background: var(--surface);
		font-weight: 700;
	}
	.place {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.place.empty {
		padding: 0;
		border: none;
		background: none;
		text-align: left;
		color: var(--text-muted);
		cursor: pointer;
	}
	.search {
		flex: 1;
		min-width: 0;
		height: 38px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		font: inherit;
		font-size: var(--fs-sm);
	}
	.quick {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2);
		margin: 0 0 var(--sp-2) 44px;
	}
	.quick button {
		min-height: 36px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.results {
		margin: 0 0 var(--sp-2) 44px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--surface);
		overflow: hidden;
	}
	.result {
		display: block;
		width: 100%;
		padding: var(--sp-2) var(--sp-3);
		border: none;
		border-bottom: 1px solid var(--border);
		background: none;
		text-align: left;
		font-size: var(--fs-sm);
		cursor: pointer;
	}
	.result:active {
		background: var(--surface-2);
	}
	.hint {
		display: block;
		padding: var(--sp-2) var(--sp-3);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
</style>
