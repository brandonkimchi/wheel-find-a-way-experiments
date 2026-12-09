<script lang="ts">
	// Route details — the route on the map, who made it, and what you can do with it.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onDestroy } from 'svelte';
	import {
		Bike,
		Bookmark,
		ChevronLeft,
		Globe,
		Lock,
		MapPin,
		MessageSquare,
		Pencil,
		Share,
		Star,
		Trash2,
		Users
	} from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Button from '#lib/components/Button.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import RouteReviews from '#lib/components/RouteReviews.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import RouteDetailsFields from '#lib/components/RouteDetailsFields.svelte';
	import { formatDistance, formatDuration } from '#lib/geo.ts';
	import {
		deleteRoute,
		getRoute,
		setVisibility,
		toMapRoute,
		updateRouteDetails,
		tagLabel,
		VISIBILITY,
		type RouteTag,
		type SavedRoute,
		type Visibility
	} from '#lib/services/routes.ts';
	import { shareRoute } from '#lib/services/share.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { bookmarks } from '#lib/stores/bookmarks.svelte.ts';
	import { mapView } from '#lib/stores/mapView.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	let route = $state<SavedRoute | null>(null);
	let missing = $state(false);
	/** couldn't load it (network etc.), as opposed to it not existing */
	let failed = $state(false);
	let attempt = $state(0);
	let busy = $state(false);
	/** the rename / description form is open */
	let editing = $state(false);
	let draftVisibility = $state<Visibility>('private');
	let draftName = $state('');
	let draftDescription = $state('');
	let draftTags = $state<RouteTag[]>([]);

	const mine = $derived(route?.user_id === auth.user?.id);

	$effect(() => {
		const id = page.params.id;
		if (!auth.member || !id) return;
		void attempt; // reload on "Try again"
		failed = false;
		missing = false;
		bookmarks.load();
		getRoute(id)
			.then((r) => {
				route = r;
				// someone's route, being looked over: mark where it starts and ends
				mapView.showEnds = true;
				mapView.setRoute(toMapRoute(r), true);
			})
			.catch((e) => {
				console.error('Route failed to load:', e);
				// no row (deleted / not shared) or a malformed id in the link
				if (e?.code === 'PGRST116' || e?.code === '22P02') missing = true;
				else failed = true;
			});
	});

	$effect(() => {
		if (auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	onDestroy(() => mapView.clear());

	/** a review changed: reload the route for its new average */
	async function refreshRating() {
		if (!route) return;
		try {
			const fresh = await getRoute(route.id);
			route.rating_avg = fresh.rating_avg;
			route.rating_count = fresh.rating_count;
			route.comment_count = fresh.comment_count;
		} catch (e) {
			console.error('Route refresh failed:', e);
		}
	}

	function back() {
		if (history.length > 1) history.back();
		else goto(resolve('/profile/saved'));
	}

	async function run(action: () => Promise<void>, failMessage: string) {
		busy = true;
		try {
			await action();
		} catch (e) {
			console.error(e);
			toast.show(failMessage);
		} finally {
			busy = false;
		}
	}

	const saved = $derived(route ? bookmarks.has(route.id) : false);

	/** Hand the route to the Navigate screen, which can start turn-by-turn. */
	function openInMap() {
		// the path is resolved; the rule just can't see through the added ?route= query
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(`${resolve('/map/navigate')}?route=${route!.id}`);
	}

	function startEdit() {
		draftName = route!.name;
		draftDescription = route!.description ?? '';
		draftTags = [...(route!.tags ?? [])];
		draftVisibility = route!.visibility;
		editing = true;
	}

	const saveEdit = (e: SubmitEvent) => {
		e.preventDefault();
		const name = draftName.trim();
		const description = draftDescription.trim();
		if (!name) return toast.show('Give the route a name');
		run(async () => {
			const tags = [...draftTags];
			await updateRouteDetails(route!.id, name, description, tags);
			route!.name = name;
			route!.description = description;
			route!.tags = tags;
			const visibility = draftVisibility;
			if (visibility !== route!.visibility) {
				await setVisibility(route!.id, visibility);
				route!.visibility = visibility;
				route!.is_public = visibility === 'public';
			}
			editing = false;
			toast.show('Route updated');
		}, 'Could not save changes');
	};

	const remove = () => {
		if (!confirm(`Delete “${route!.name}”?`)) return;
		run(async () => {
			await deleteRoute(route!.id);
			toast.show('Route deleted');
			await goto(resolve('/profile/saved'), { replaceState: true });
		}, 'Could not delete route');
	};
</script>

<Panel>
	<header class="head">
		<button type="button" class="icon" aria-label="Back" onclick={back}>
			<ChevronLeft size={26} />
		</button>
		{#if route}
			<Avatar url={route.author?.avatar_url} size={34} />
			<div class="titles">
				<a class="author" href={resolve('/people/[id]', { id: route.user_id })}>
					{route.author?.username ?? 'Unknown'}
				</a>
				<span class="name">{route.name}</span>
			</div>
		{/if}
	</header>

	{#if missing}
		<p class="note">This route doesn't exist or isn't shared.</p>
	{:else if failed}
		<LoadError message="Couldn't load this route." onretry={() => attempt++} />
	{:else if !route}
		<p class="note">Loading…</p>
	{:else}
		<div class="actions">
			<a class="pill" href="#reviews" aria-label="Rating, {route.rating_count ?? 0} ratings">
				<Star size={16} />
				{route.rating_count
					? `${Number(route.rating_avg).toFixed(1)} (${route.rating_count})`
					: 'No ratings'}
			</a>
			<a class="pill" href="#reviews" aria-label="{route.comment_count ?? 0} comments">
				<MessageSquare size={16} />
				{route.comment_count ?? 0}
			</a>
			<span class="spacer"></span>
			<button
				type="button"
				class="round"
				class:on={saved}
				aria-label={saved ? 'Remove from saved' : 'Save route'}
				aria-pressed={saved}
				onclick={() => bookmarks.toggle(route!.id)}
			>
				<Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
			</button>
			<button
				type="button"
				class="round"
				aria-label="Share route"
				onclick={() => shareRoute(route!)}
			>
				<Share size={20} />
			</button>
			{#if mine}
				<button
					type="button"
					class="round"
					class:on={editing}
					aria-label="Edit name and description"
					aria-pressed={editing}
					onclick={() => (editing ? (editing = false) : startEdit())}
				>
					<Pencil size={20} />
				</button>
				<button
					type="button"
					class="round danger"
					aria-label="Delete route"
					disabled={busy}
					onclick={remove}
				>
					<Trash2 size={20} />
				</button>
			{/if}
		</div>
		{#if route.visibility === 'followers' && !mine}
			<p class="audience-badge"><Users size={14} /> Shared with followers</p>
		{/if}

		{#if editing}
			<form class="edit" onsubmit={saveEdit}>
				<RouteDetailsFields
					bind:name={draftName}
					bind:description={draftDescription}
					bind:tags={draftTags}
					bind:visibility={draftVisibility}
				/>
				<div class="edit-actions">
					<Button variant="secondary" onclick={() => (editing = false)} disabled={busy}>
						Cancel
					</Button>
					<Button type="submit" disabled={busy}>Save</Button>
				</div>
			</form>
		{:else}
			{#if mine}
				{@const audience = VISIBILITY.find((v) => v.value === route!.visibility)}
				<div class="audience-now">
					<p class="audience-title">
						{#if route.visibility === 'private'}<Lock
								size={18}
							/>{:else if route.visibility === 'followers'}<Users size={18} />{:else}<Globe
								size={18}
							/>{/if}
						{audience?.label}
					</p>
					<p class="audience-hint">{audience?.hint}</p>
				</div>
			{/if}
			{#if route.description}<p class="description">{route.description}</p>{/if}
			{#if route.tags?.length}
				<ul class="tags" aria-label="Tags">
					{#each route.tags as t (t)}<li>{tagLabel(t)}</li>{/each}
				</ul>
			{/if}
		{/if}

		<div class="stats">
			<span><Bike size={22} /> {formatDuration(route.duration_s)}</span>
			<span><MapPin size={22} /> {formatDistance(route.distance_m)}</span>
		</div>

		<Button block variant="secondary" onclick={openInMap}>Open route in map</Button>

		<RouteReviews routeId={route.id} {mine} onchange={refreshRating} />
	{/if}
</Panel>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin-bottom: var(--sp-3);
	}
	.icon {
		display: flex;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	.titles {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	a.author {
		color: inherit;
		text-decoration: none;
	}
	.author {
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.name {
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.note {
		color: var(--text-muted);
		text-align: center;
	}
	/* one row: ratings and comments on the left, the round buttons on the right */
	.actions {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.spacer {
		flex: 1;
	}
	.audience-hint {
		margin: var(--sp-1) 0 0;
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	.audience-badge {
		margin: var(--sp-3) 0 0;
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--text-muted);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	/* your own route: who can see it, title over the explanation */
	.audience-now {
		margin-top: var(--sp-3);
	}
	.audience-title {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: var(--fs-md);
		font-weight: 800;
	}
	.pill {
		height: 40px;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-1);
		min-width: 0; /* on a very narrow phone the text gives way, not the buttons */
		padding: 0 var(--sp-2);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-decoration: none;
	}
	.pill :global(svg) {
		flex: none;
	}
	.round {
		flex: none;
		width: 36px;
		height: 36px;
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
	.round.danger {
		color: var(--danger);
	}
	.edit {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		margin-top: var(--sp-4);
	}
	.edit-actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--sp-2);
	}
	.description {
		margin: var(--sp-4) 0 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}
	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin: var(--sp-3) 0 0;
		padding: 0;
		list-style: none;
	}
	.tags li {
		padding: 2px var(--sp-2);
		border: 1px solid var(--border-strong);
		border-radius: 999px;
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.stats {
		display: flex;
		justify-content: center;
		gap: var(--sp-6);
		margin: var(--sp-4) 0;
		font-size: var(--fs-lg);
		font-weight: 800;
	}
	.stats span {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
</style>
