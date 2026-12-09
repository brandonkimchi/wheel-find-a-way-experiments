<script lang="ts">
	/**
	 * "Choose start location", shown in the bottom panel (the map stays where it is):
	 * a search box, then Your location, then recent places, and search results with
	 * their address and distance as you type. The keyboard only opens when you tap the
	 * box: opening it straight away made iPhones shift and zoom the whole page.
	 * Addresses, block numbers, streets and places all work; postal codes need OneMap
	 * (see /api/search).
	 */
	import { ArrowLeft, Clock, LocateFixed, MapPin, X } from '@lucide/svelte';
	import { distance, formatDistance } from '#lib/geo.ts';
	import { searchPlaces } from '#lib/services/search.ts';
	import type { LngLat, Place } from '#lib/types.ts';

	interface Props {
		title: string;
		placeholder: string;
		/** where you are: shown distances and nearby-first results */
		near: LngLat | null;
		/** your recent places, shown before you type */
		recents: Place[];
		/** chosen: a place, or null for "Your location" */
		onpick: (place: Place | null) => void;
		oncancel: () => void;
	}

	let { title, placeholder, near, recents, onpick, oncancel }: Props = $props();

	let query = $state('');
	let results = $state<Place[]>([]);
	let searching = $state(false);
	let failed = $state(false);
	let input = $state<HTMLInputElement | null>(null);

	const q = $derived(query.trim());
	const isPostal = $derived(/^\d{6}$/.test(q));
	/** recents matching what's typed, so a familiar place is one tap away */
	const matchingRecents = $derived(
		q
			? recents.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 3)
			: recents.slice(0, 6)
	);

	// search as you type, after a short pause; only the latest answer counts
	$effect(() => {
		const text = q;
		if (text.length < 2) {
			results = [];
			searching = false;
			failed = false;
			return;
		}
		searching = true;
		const t = setTimeout(async () => {
			try {
				const found = await searchPlaces(text, near ?? undefined);
				if (q === text) {
					results = found;
					failed = false;
				}
			} catch (e) {
				console.error('Place search failed:', e);
				if (q === text) failed = true;
			} finally {
				if (q === text) searching = false;
			}
		}, 250);
		return () => clearTimeout(t);
	});

	const away = (p: Place) => (near ? formatDistance(distance(near, p.coord)) : '');

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') oncancel();
		// Enter takes the top answer, as in the map apps
		if (e.key === 'Enter' && results[0]) onpick(results[0]);
	}
</script>

<section class="picker" aria-label={title}>
	<div class="bar">
		<button type="button" class="icon" aria-label="Back" onclick={oncancel}>
			<ArrowLeft size={24} />
		</button>
		<label class="field">
			<span class="visually-hidden">{title}</span>
			<input
				bind:this={input}
				bind:value={query}
				type="search"
				inputmode="search"
				enterkeyhint="search"
				autocomplete="off"
				{placeholder}
				{onkeydown}
			/>
			{#if query}
				<button
					type="button"
					class="clear"
					aria-label="Clear"
					onclick={() => {
						query = '';
						input?.focus();
					}}
				>
					<X size={18} />
				</button>
			{/if}
		</label>
	</div>

	<div class="body">
		{#if !q}
			<ul class="list">
				<li>
					<button type="button" class="row" onclick={() => onpick(null)}>
						<span class="badge mine"><LocateFixed size={20} /></span>
						<span class="text"><strong>Your location</strong></span>
					</button>
				</li>
			</ul>
		{/if}

		{#if matchingRecents.length}
			{#if !q}<h3>Recent</h3>{/if}
			<ul class="list">
				{#each matchingRecents as p (p.name + p.coord.join())}
					<li>
						<button type="button" class="row" onclick={() => onpick(p)}>
							<span class="badge"><Clock size={20} /></span>
							<span class="text">
								<strong>{p.name}</strong>
								{#if p.address}<small>{p.address}</small>{/if}
							</span>
							{#if near}<span class="away">{away(p)}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if q.length >= 2}
			{#if results.length}
				<ul class="list" aria-live="polite">
					{#each results as p (p.name + p.coord.join())}
						<li>
							<button type="button" class="row" onclick={() => onpick(p)}>
								<span class="badge"><MapPin size={20} /></span>
								<span class="text">
									<strong>{p.name}</strong>
									{#if p.address}<small>{p.address}</small>{/if}
								</span>
								{#if near}<span class="away">{away(p)}</span>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{:else if searching}
				<p class="note">Searching…</p>
			{:else if failed}
				<p class="note">Search isn't working right now. Check your connection and try again.</p>
			{:else}
				<p class="note">
					{#if isPostal}
						Couldn't find postal code {q}. Try the street address instead, e.g. “8 Somapah Road”.
					{:else}
						No places match “{q}”. Try a street address, block number or building name.
					{/if}
				</p>
			{/if}
		{:else if !q && !matchingRecents.length}
			<p class="note">Type an address, block number, building or postal code.</p>
		{/if}
	</div>
</section>

<style>
	/* inside the bottom panel: the list scrolls with the panel */
	.picker {
		display: flex;
		flex-direction: column;
	}
	.bar {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		margin: 0 0 var(--sp-1) calc(-1 * var(--sp-2)); /* the back arrow lines up with the panel edge */
	}
	.icon {
		flex: none;
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		padding: 0;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.field {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		min-height: 46px;
		padding: 0 var(--sp-1) 0 var(--sp-3);
		border: 2px solid var(--accent);
		border-radius: 999px;
		background: var(--surface);
	}
	.field input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		color: var(--text);
		font: inherit;
		/* 16px stops iOS zooming in on focus */
		font-size: 16px;
		outline: none;
	}
	.field input::-webkit-search-cancel-button {
		display: none;
	}
	.clear {
		flex: none;
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	/* the rows run edge to edge, past the panel's side padding */
	.body {
		margin: 0 calc(-1 * var(--sp-4));
		padding-bottom: var(--sp-4);
	}
	h3 {
		margin: var(--sp-3) var(--sp-4) var(--sp-1);
		color: var(--text-muted);
		font-size: var(--fs-sm);
		font-weight: 700;
	}
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		width: 100%;
		min-height: 60px;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-4);
		border: none;
		border-bottom: 1px solid var(--border);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.row:active {
		background: var(--surface-2);
	}
	.badge {
		flex: none;
		width: 38px;
		height: 38px;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--surface-2);
		color: var(--text-muted);
	}
	.badge.mine {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	/* names can run to two lines: the end often tells places apart ("(Building 3)") */
	.text strong {
		font-weight: 700;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.text small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.text small {
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.away {
		flex: none;
		color: var(--text-muted);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.note {
		margin: var(--sp-5) auto;
		max-width: 290px;
		color: var(--text-muted);
		text-align: center;
	}
</style>
