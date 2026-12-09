<script lang="ts">
	// Someone else's profile: name, km, followers, a Follow button and the routes they shared.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Bike, ChevronLeft } from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import RouteListItem from '#lib/components/RouteListItem.svelte';
	import {
		follow,
		followCounts,
		getPerson,
		relationship,
		unfollow,
		type Person
	} from '#lib/services/follows.ts';
	import { listSharedBy, type SavedRoute } from '#lib/services/routes.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

	let person = $state<Person | null>(null);
	let missing = $state(false);
	let counts = $state({ followers: 0, following: 0 });
	let youFollow = $state(false);
	let followsYou = $state(false);
	let routes = $state<SavedRoute[] | null>(null);
	let busy = $state(false);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		const id = page.params.id ?? '';
		if (!auth.member) return;
		// your own profile has its own page
		if (id === auth.memberId) {
			goto(resolve('/profile'), { replaceState: true });
			return;
		}
		if (!UUID.test(id)) {
			missing = true;
			return;
		}
		person = null;
		missing = false;
		routes = null;
		Promise.all([getPerson(id), followCounts(id), relationship(id), listSharedBy(id)])
			.then(([p, c, rel, r]) => {
				if (!p) {
					missing = true;
					return;
				}
				person = p;
				counts = c;
				youFollow = rel.youFollow;
				followsYou = rel.followsYou;
				routes = r;
			})
			.catch((e) => {
				console.error('Profile failed to load:', e);
				missing = true;
			});
	});

	async function toggleFollow() {
		if (!person) return;
		busy = true;
		try {
			if (youFollow) await unfollow(person.id);
			else await follow(person.id);
			youFollow = !youFollow;
			counts.followers += youFollow ? 1 : -1;
		} catch (e) {
			console.error('Follow failed:', e);
			toast.show(youFollow ? 'Could not unfollow' : 'Could not follow');
		} finally {
			busy = false;
		}
	}

	function back() {
		if (history.length > 1) history.back();
		else goto(resolve('/profile/friends'));
	}
</script>

<div class="page">
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={back}>
			<ChevronLeft size={26} />
		</button>
	</div>

	{#if missing}
		<p class="empty">This person doesn't exist.</p>
	{:else if !person}
		<p class="empty">Loading…</p>
	{:else}
		<div class="scroll">
			<header class="me">
				<Avatar url={person.avatar_url} size={84} stroke={1.2} />
				<div class="who">
					<h2>{person.username}</h2>
					<p class="km"><Bike size={18} /> {Math.round(person.total_km)} km</p>
					{#if followsYou}<span class="badge">Follows you</span>{/if}
				</div>
			</header>

			<div class="social">
				<span><strong>{counts.followers}</strong> followers</span>
				<span><strong>{counts.following}</strong> following</span>
				<button
					type="button"
					class="follow"
					class:on={youFollow}
					disabled={busy}
					onclick={toggleFollow}
				>
					{youFollow ? 'Following' : followsYou ? 'Follow back' : 'Follow'}
				</button>
			</div>

			<h3>Shared routes</h3>
			{#if routes === null}
				<p class="empty">Loading…</p>
			{:else if routes.length === 0}
				<p class="empty">{person.username} hasn't shared any routes yet.</p>
			{:else}
				{#each routes as route (route.id)}
					<RouteListItem {route} />
				{/each}
			{/if}
		</div>
	{/if}
</div>

<style>
	.page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.top {
		padding: var(--sp-2) var(--sp-1) 0;
		background: var(--surface);
	}
	.icon {
		display: flex;
		padding: var(--sp-1);
		border: none;
		background: none;
		cursor: pointer;
	}
	.scroll {
		flex: 1;
		overflow-y: auto;
	}
	.me {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		padding: var(--sp-2) var(--sp-4) var(--sp-4);
		background: var(--surface);
	}
	.who {
		min-width: 0;
	}
	.me h2 {
		margin: 0;
		font-size: var(--fs-lg);
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.km {
		margin: var(--sp-1) 0 0;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--text-muted);
	}
	.badge {
		display: inline-block;
		margin-top: var(--sp-1);
		padding: 2px var(--sp-2);
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
	.social {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		padding: var(--sp-3) var(--sp-4);
		background: var(--surface);
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
		font-size: var(--fs-sm);
	}
	.follow {
		margin-left: auto;
		min-width: 110px;
		height: 36px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--border-strong);
		color: var(--surface);
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.follow.on {
		background: var(--surface);
		color: var(--text);
	}
	.follow:disabled {
		opacity: 0.5;
	}
	h3 {
		margin: 0;
		padding: var(--sp-4) var(--sp-4) var(--sp-2);
		font-size: var(--fs-md);
		border-bottom: 1px solid var(--border);
	}
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
