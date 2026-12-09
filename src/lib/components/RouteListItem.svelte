<script lang="ts">
	// One row of a route list (Saved Routes, a rider's shared routes): name, km · time,
	// author, and the route on a small map.
	import { resolve } from '$app/paths';
	import { Bike, CircleUser, MapPin } from '@lucide/svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import { thumbPath, type SavedRoute } from '#lib/services/routes.ts';
	import RouteThumb from './RouteThumb.svelte';

	let { route }: { route: SavedRoute } = $props();
</script>

<a class="item" href={resolve('/map/routes/[id]', { id: route.id })}>
	<div class="text">
		<p class="name">{route.name}</p>
		<p class="meta">
			<MapPin size={15} />
			{formatDistance(route.distance_m)} ·
			<Bike size={15} />
			{formatDuration(route.duration_s)}
		</p>
		<p class="meta"><CircleUser size={15} /> {route.author?.username ?? 'Unknown'}</p>
	</div>
	<!-- the route on the real map (like the feed cards), the plain line until it's drawn -->
	<div class="thumb">
		<RouteThumb path={thumbPath(route.coordinates)} id={route.id} coords={route.coordinates} />
	</div>
</a>

<style>
	.item {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.item:active {
		background: var(--surface-2);
	}
	.text {
		flex: 1;
		min-width: 0;
	}
	.name {
		margin: 0 0 var(--sp-1);
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta {
		margin: 2px 0 0;
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.thumb {
		flex: none;
		width: 110px;
	}
</style>
