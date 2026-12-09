<script lang="ts">
	// 2B. Map View (Follow Route) — pick a route to ride from the community,
	// your recorded rides, or the routes you saved. Tapping one opens it
	// (route details → "Open route in map" → Start).
	// The map above the list shows a pin where each listed route starts. Tapping a
	// pin, or a card's "show on map" button, draws that route and highlights its
	// card, so you can see where a route goes before opening it.
	import { onDestroy, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronLeft, Search } from '@lucide/svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import PillTabs from '#lib/components/PillTabs.svelte';
	import RouteCard from '#lib/components/RouteCard.svelte';
	import { distance } from '#lib/geo.ts';
	import {
		listBookmarked,
		listFeed,
		listMine,
		toMapRoute,
		type SavedRoute
	} from '#lib/services/routes.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { bookmarks } from '#lib/stores/bookmarks.svelte.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	type Tab = 'community' | 'recorded' | 'saved';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'community', label: 'Community' },
		{ id: 'recorded', label: 'Recorded' },
		{ id: 'saved', label: 'Saved' }
	];
	const EMPTY: Record<Tab, string> = {
		community: 'No routes shared yet. Share one of yours from its page to start the list.',
		recorded: 'Rides you record with Ride & Record show up here.',
		saved: 'Tap the save button on any route to keep it here.'
	};

	let tab = $state<Tab>('community');
	let query = $state('');
	let routes = $state<SavedRoute[] | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);

	/** Community routes starting closest to you come first. */
	async function nearestFirst(list: Promise<SavedRoute[]>) {
		const here = location.best;
		return (await list)
			.map((r) => ({ r, d: r.coordinates.length ? distance(here, r.coordinates[0]) : Infinity }))
			.sort((a, b) => a.d - b.d)
			.map(({ r }) => r);
	}

	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		const current = tab;
		routes = null;
		failed = false;
		bookmarks.load();
		const load =
			current === 'community'
				? nearestFirst(listFeed())
				: current === 'recorded'
					? listMine('recorded')
					: listBookmarked();
		load
			.then((r) => {
				if (tab === current) routes = r;
			})
			.catch((e) => {
				console.error('Routes failed to load:', e);
				failed = true;
			});
	});

	const shown = $derived.by(() => {
		let list = routes ?? [];
		// unsaving a route on the Saved tab takes it off the list straight away
		if (tab === 'saved') list = list.filter((r) => bookmarks.has(r.id));
		const q = query.trim().toLowerCase();
		if (q) {
			list = list.filter((r) => `${r.name} ${r.author?.username ?? ''}`.toLowerCase().includes(q));
		}
		return list;
	});

	// ── The list on the map ──────────────────────────────────────────────────
	// the route you pick is drawn with Start and End markers, so its direction is clear
	mapView.showEnds = true;
	const pins = (list: SavedRoute[]) =>
		list
			.filter((r) => r.coordinates.length > 1)
			.map((r) => ({ id: r.id, name: r.name, start: r.coordinates[0] }));

	// A pin for every route listed. Zoom to show them all when a tab's routes
	// arrive; while typing in the search box the pins just follow the list.
	let fitted: SavedRoute[] | null = null;
	$effect(() => {
		const list = shown;
		const fresh = routes !== fitted;
		fitted = routes;
		// untrack: re-run for a new list only, not for what setBrowse itself reads
		untrack(() => mapView.setBrowse(pins(list), fresh));
	});

	// Picked a route (its pin, or "show on map" on its card): draw its line, and
	// bring its card into view. Nothing picked: no line.
	$effect(() => {
		const id = mapView.browseSelected;
		const picked = id ? (routes ?? []).find((r) => r.id === id) : null;
		if (!picked) {
			mapView.route = null;
			return;
		}
		mapView.setRoute(toMapRoute(picked), true);
		tick().then(() =>
			document
				.querySelector(`[data-route="${picked.id}"]`)
				?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
		);
	});

	/** "Show on map" on a card: pick it, or put it back if it's already picked. */
	function show(id: string) {
		mapView.browseSelected = mapView.browseSelected === id ? null : id;
	}

	onDestroy(() => mapView.clear());
</script>

<Panel>
	<div class="search-row">
		<button type="button" class="icon" aria-label="Back" onclick={() => goto(resolve('/map'))}>
			<ChevronLeft size={28} strokeWidth={2.4} />
		</button>
		<label class="search">
			<Search size={18} />
			<span class="visually-hidden">Search routes</span>
			<input type="search" placeholder="Search routes" autocomplete="off" bind:value={query} />
		</label>
	</div>

	{#if !supabase}
		<p class="empty">Accounts aren't set up yet.</p>
	{:else if auth.ready && !auth.member}
		<p class="empty"><a href={resolve('/login')}>Log in</a> to find routes to follow.</p>
	{:else}
		<div class="tabs"><PillTabs tabs={TABS} bind:value={tab} /></div>

		{#if failed}
			<LoadError message="Couldn't load routes." onretry={() => attempt++} />
		{:else if routes === null}
			<p class="empty">Loading…</p>
		{:else if shown.length === 0}
			<p class="empty">{query.trim() ? `No routes match “${query.trim()}”.` : EMPTY[tab]}</p>
		{:else}
			<div class="list">
				{#each shown as route (route.id)}
					<RouteCard
						{route}
						selected={mapView.browseSelected === route.id}
						onshow={() => show(route.id)}
					/>
				{/each}
			</div>
		{/if}
	{/if}
</Panel>

<style>
	.search-row {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
	}
	.icon {
		flex: none;
		width: 40px;
		height: 44px;
		display: grid;
		place-items: center;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	.search {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		min-height: 44px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-muted);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		font: inherit;
		color: var(--text);
		outline: none;
	}
	/* the tab row and cards run edge to edge, past the panel's side padding */
	.tabs {
		margin: var(--sp-2) calc(-1 * var(--sp-4)) 0;
	}
	.tabs :global(.tabs) {
		border-bottom: 1.5px solid var(--border-strong);
	}
	.list {
		margin: 0 calc(-1 * var(--sp-4));
	}
	.empty {
		margin: var(--sp-5) auto;
		max-width: 280px;
		text-align: center;
		color: var(--text-muted);
	}
	.empty a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
