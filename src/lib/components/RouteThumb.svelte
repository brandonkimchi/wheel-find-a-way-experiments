<script lang="ts">
	/**
	 * Small route preview for the cards: the route on the real map, with its
	 * start and end marked.
	 *
	 * The plain line (drawn from `path`) shows straight away and stays as the
	 * fallback. When the card scrolls into view and `id` + `coords` were given, a
	 * map picture of the route is asked for (routeThumbs.ts) and laid over it once
	 * it's ready.
	 *
	 * Start and End are markers laid on top, not part of the picture, so they're
	 * the same readable size on a 100 px card and a 330 px one: a green play arrow
	 * where the route starts, a red flag where it ends (the same pair the map
	 * uses, routeMarker.css). Wide cards also get the words.
	 */
	import { Flag, Play } from '@lucide/svelte';
	import type { LngLat } from '#lib/types.ts';
	import type { Thumb } from '#lib/map/routeThumbs.ts';

	interface Props {
		/** the line scaled into a 100 × 50 box (thumbPath) */
		path: string;
		/** with `coords`: draw the route on the real map (the id names the cached picture) */
		id?: string;
		coords?: LngLat[];
	}
	let { path, id, coords }: Props = $props();

	let box = $state<HTMLElement | null>(null);
	/** the map picture, once drawn, and where the route's ends are on it */
	let picture = $state<Thumb | null>(null);

	// Where the ends are, as fractions of the box: on the map picture once there is
	// one, until then read from the plain line (its path runs in a 100 × 50 box).
	const ends = $derived.by(() => {
		if (picture) return { start: picture.start, end: picture.end };
		const first = path
			.match(/M\s*(-?[\d.]+)\s+(-?[\d.]+)/)
			?.slice(1)
			.map(Number) ?? [50, 25];
		const last = path.trim().split(/\s+/).slice(-2).map(Number);
		return {
			start: [first[0] / 100, first[1] / 50] as [number, number],
			end: [last[0] / 100, last[1] / 50] as [number, number]
		};
	});
	const at = ([x, y]: [number, number]) => `left: ${x * 100}%; top: ${y * 100}%`;
	/** a loop: the route ends where it starts, so the two markers would sit on each other */
	const loop = $derived(
		Math.hypot(ends.start[0] - ends.end[0], (ends.start[1] - ends.end[1]) / 2) < 0.07
	);

	// Only cards you actually scroll to get a map picture.
	$effect(() => {
		const el = box;
		const key = id;
		const line = coords;
		if (!el || !key || !line || line.length < 2) return;
		picture = null;
		let gone = false;
		const seen = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				seen.disconnect();
				import('#lib/map/routeThumbs.ts')
					.then((m) => m.routeThumb(key, line))
					.then((thumb) => {
						if (!gone) picture = thumb;
					})
					// no map picture: the plain line stays
					.catch((e) => console.warn('Route preview fell back to the plain line:', e));
			},
			{ rootMargin: '200px' }
		);
		seen.observe(el);
		return () => {
			gone = true;
			seen.disconnect();
		};
	});
</script>

<div class="thumb" bind:this={box} role="img" aria-label="Route preview, start and end marked">
	<svg viewBox="0 0 100 50" aria-hidden="true">
		<rect width="100" height="50" fill="var(--map-bg)" />
		<path d={path} fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round" />
	</svg>
	{#if picture}
		<img src={picture.url} alt="" />
		<span class="credit">© OpenStreetMap</span>
	{/if}
	<!-- The word goes on the side with more room, so it isn't cut off at the picture's
	     edge. On a loop the two share a spot: End steps aside and the words go
	     opposite ways, so both can still be seen. -->
	<span
		class="end finish"
		class:loop
		class:flip={loop ? false : ends.end[0] > 0.6}
		style={at(ends.end)}
	>
		<span class="dot"><Flag size={8} strokeWidth={3} fill="currentColor" /></span>
		<span class="word">End</span>
	</span>
	<span class="end start" class:flip={loop ? true : ends.start[0] > 0.6} style={at(ends.start)}>
		<span class="dot"><Play size={8} strokeWidth={3} fill="currentColor" /></span>
		<span class="word">Start</span>
	</span>
</div>

<style>
	.thumb {
		position: relative;
		width: 100%;
		aspect-ratio: 2;
		overflow: hidden;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		/* lets the Start / End words show only when the picture is wide enough */
		container-type: inline-size;
	}
	svg,
	img {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}
	img {
		object-fit: cover;
	}
	/* the map data's credit, required wherever the map is shown */
	.credit {
		position: absolute;
		right: 0;
		bottom: 0;
		padding: 1px 4px;
		border-top-left-radius: 4px;
		background: rgb(255 255 255 / 0.75);
		color: #1c2420;
		font-size: 8px;
		line-height: 1.2;
	}

	/* ── Start and End markers ──────────────────────────────────── */
	.end {
		position: absolute;
		width: 0;
		height: 0; /* a point: the dot is centred on it */
		line-height: 0;
	}
	/* a loop: End sits just to the right of Start instead of under it */
	.end.loop {
		transform: translateX(12px);
	}
	/* a little smaller on the small cards, so it isn't cut off at the picture's edge */
	.dot {
		position: absolute;
		left: -7px;
		top: -7px;
		width: 14px;
		height: 14px;
		display: grid;
		place-items: center;
		border: 2px solid #ffffff;
		border-radius: 50%;
		color: #ffffff;
		box-shadow: 0 1px 3px rgb(18 26 22 / 0.5);
	}
	.start .dot,
	.start .word {
		background: #12853f;
	}
	.finish .dot,
	.finish .word {
		background: #d5312b;
	}
	/* the words only fit on the big feed cards; small cards rely on colour and icon */
	.word {
		display: none;
		position: absolute;
		left: 12px;
		top: -8px;
		padding: 2px 6px;
		border-radius: 999px;
		color: #ffffff;
		font-size: 10px;
		font-weight: 800;
		line-height: 1.2;
		white-space: nowrap;
	}
	.flip .word {
		left: auto;
		right: 12px;
	}
	@container (min-width: 220px) {
		.dot {
			left: -9px;
			top: -9px;
			width: 18px;
			height: 18px;
		}
		.word {
			display: block;
		}
	}
</style>
