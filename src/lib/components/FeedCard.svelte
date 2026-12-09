<script lang="ts">
	import { resolve } from '$app/paths';
	import { Bookmark, MessageSquare, Share, Star, Users } from '@lucide/svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import { tagLabel, thumbPath, type SavedRoute } from '#lib/services/routes.ts';
	import { shareRoute } from '#lib/services/share.ts';
	import { bookmarks } from '#lib/stores/bookmarks.svelte.ts';
	import Avatar from './Avatar.svelte';
	import RouteThumb from './RouteThumb.svelte';

	let { route }: { route: SavedRoute } = $props();
	const saved = $derived(bookmarks.has(route.id));
	const href = $derived(resolve('/map/routes/[id]', { id: route.id }));
</script>

<article class="card">
	<a class="author" href={resolve('/people/[id]', { id: route.user_id })}>
		<Avatar url={route.author?.avatar_url} size={36} stroke={1.6} />
		<span class="name">{route.author?.username ?? 'Unknown'}</span>
		{#if route.visibility === 'followers'}
			<!-- only people who follow the author see this one -->
			<span class="audience" title="Shared with followers only"><Users size={13} /> Followers</span>
		{/if}
	</a>

	<a class="body" {href}>
		<p class="route">{route.name}</p>
		<p class="meta">{formatDistance(route.distance_m)} · {formatDuration(route.duration_s)}</p>
		{#if route.description}<p class="description">{route.description}</p>{/if}
		{#if route.tags?.length}
			<ul class="tags" aria-label="Tags">
				{#each route.tags as t (t)}<li>{tagLabel(t)}</li>{/each}
			</ul>
		{/if}
		<RouteThumb path={thumbPath(route.coordinates)} id={route.id} coords={route.coordinates} />
	</a>

	<footer class="actions">
		<a class="pill" href="{href}#reviews" aria-label="Rating, {route.rating_count ?? 0} ratings">
			<Star size={18} />
			{route.rating_count
				? `${Number(route.rating_avg).toFixed(1)} (${route.rating_count})`
				: 'Rate'}
		</a>
		<a class="pill" href="{href}#reviews" aria-label="{route.comment_count ?? 0} comments">
			<MessageSquare size={18} />
			{route.comment_count ?? 0}
		</a>
		<span class="spacer"></span>
		<button
			class="round"
			class:on={saved}
			type="button"
			aria-label={saved ? 'Remove from saved' : 'Save route'}
			aria-pressed={saved}
			onclick={() => bookmarks.toggle(route.id)}
		>
			<Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
		</button>
		<button class="round" type="button" aria-label="Share route" onclick={() => shareRoute(route)}>
			<Share size={20} />
		</button>
	</footer>
</article>

<style>
	.card {
		padding: var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.author {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		width: fit-content;
		color: inherit;
		text-decoration: none;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: 0 0 var(--sp-3);
		padding: 0;
		list-style: none;
	}
	.tags li {
		padding: 2px var(--sp-2);
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		color: var(--text);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.audience {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin-left: var(--sp-1);
		padding: 2px var(--sp-2);
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	/* the owner's notes, cut to two lines in the feed */
	.description {
		/* tuck under the distance line, keep the gap above the map */
		margin: calc(-1 * var(--sp-2)) 0 var(--sp-3);
		color: var(--text);
		font-size: var(--fs-sm);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.name {
		font-size: var(--fs-lg);
		font-weight: 700;
	}
	.body {
		display: block;
		color: inherit;
		text-decoration: none;
	}
	.route {
		margin: var(--sp-3) 0 0;
		font-weight: 700;
	}
	.meta {
		margin: 2px 0 var(--sp-3);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-top: var(--sp-3);
	}
	.spacer {
		flex: 1;
	}
	.pill {
		height: 40px;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		text-decoration: none;
	}
	.round {
		width: 40px;
		height: 40px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1.5px solid var(--border-strong);
		border-radius: 50%;
		background: var(--surface);
		cursor: pointer;
	}
	.round.on {
		color: var(--accent);
		border-color: var(--accent);
	}
</style>
