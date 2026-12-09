<script lang="ts">
	// Compact route card from the Follow Route sketch: author, name, km · time, rating,
	// comments, save and share on the left; the route thumbnail on the right.
	// With `onshow`, the card can also be picked: a "show on map" button draws the
	// route on the map above the list, and the picked card is highlighted.
	import { resolve } from '$app/paths';
	import {
		Bike,
		Bookmark,
		Map as MapIcon,
		MapPin,
		MessageSquare,
		Share,
		Star
	} from '@lucide/svelte';
	import Avatar from './Avatar.svelte';
	import RouteThumb from './RouteThumb.svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import { thumbPath, type SavedRoute } from '#lib/services/routes.ts';
	import { shareRoute } from '#lib/services/share.ts';
	import { bookmarks } from '#lib/stores/bookmarks.svelte.ts';

	interface Props {
		route: SavedRoute;
		/** this card's route is the one drawn on the map */
		selected?: boolean;
		/** given: adds a "show on map" button that calls it */
		onshow?: () => void;
	}
	let { route, selected = false, onshow }: Props = $props();

	const href = $derived(resolve('/map/routes/[id]', { id: route.id }));
	const saved = $derived(bookmarks.has(route.id));
</script>

<article class="card" class:selected data-route={route.id}>
	<div class="info">
		<a class="author" href={resolve('/people/[id]', { id: route.user_id })}>
			<Avatar url={route.author?.avatar_url} size={20} />
			<span>{route.author?.username ?? 'Unknown'}</span>
		</a>
		<a class="name" {href}>{route.name}</a>
		<p class="meta">
			<span><MapPin size={14} /> {formatDistance(route.distance_m)}</span>
			<span><Bike size={14} /> {formatDuration(route.duration_s)}</span>
		</p>
		<div class="actions">
			<a class="pill" href="{href}#reviews" aria-label="Rating, {route.rating_count ?? 0} ratings">
				<Star size={15} />
				{route.rating_count
					? `${Number(route.rating_avg).toFixed(1)} (${route.rating_count})`
					: 'Rate'}
			</a>
			<a class="pill" href="{href}#reviews" aria-label="{route.comment_count ?? 0} comments">
				<MessageSquare size={15} />
				{route.comment_count ?? 0}
			</a>
			<button
				type="button"
				class="round"
				class:on={saved}
				aria-label={saved ? 'Remove from saved' : 'Save route'}
				aria-pressed={saved}
				onclick={() => bookmarks.toggle(route.id)}
			>
				<Bookmark size={16} fill={saved ? 'currentColor' : 'none'} />
			</button>
			<button
				type="button"
				class="round"
				aria-label="Share route"
				onclick={() => shareRoute(route)}
			>
				<Share size={16} />
			</button>
			{#if onshow}
				<button
					type="button"
					class="round"
					class:on={selected}
					aria-label="Show {route.name} on the map"
					aria-pressed={selected}
					onclick={onshow}
				>
					<MapIcon size={16} />
				</button>
			{/if}
		</div>
	</div>
	<a class="thumb" {href} aria-label="Open {route.name}">
		<RouteThumb path={thumbPath(route.coordinates)} id={route.id} coords={route.coordinates} />
	</a>
</article>

<style>
	.card {
		display: flex;
		gap: var(--sp-3);
		padding: var(--sp-3);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}
	/* the route drawn on the map above the list */
	.card.selected {
		background: var(--accent-soft);
		box-shadow: inset 4px 0 0 var(--accent);
	}
	.info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.author {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		width: fit-content;
		color: var(--text-muted);
		font-size: var(--fs-xs);
		font-weight: 600;
		text-decoration: none;
	}
	.name {
		color: var(--text);
		font-weight: 800;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		display: flex;
		gap: var(--sp-3);
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	.meta span {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		margin-top: var(--sp-1);
	}
	.pill {
		height: 32px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 0 var(--sp-2);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		color: inherit;
		font-size: var(--fs-xs);
		font-weight: 700;
		text-decoration: none;
		white-space: nowrap;
	}
	.round {
		flex: none;
		width: 32px;
		height: 32px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 1.5px solid var(--border-strong);
		border-radius: 50%;
		background: var(--surface);
		cursor: pointer;
	}
	.round.on {
		background: var(--border-strong);
		color: var(--surface);
	}
	.thumb {
		flex: none;
		width: 104px;
		align-self: center;
	}
</style>
