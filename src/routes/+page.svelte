<script lang="ts">
	// 1. Home Feed — routes people shared to the community, from everyone or just people you follow
	import { resolve } from '$app/paths';
	import FeedCard from '#lib/components/FeedCard.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import PillTabs from '#lib/components/PillTabs.svelte';
	import RouteFilters from '#lib/components/RouteFilters.svelte';
	import { matches, NO_FILTER, type RouteFilter } from '#lib/routeFilters.ts';
	import { listFollowing } from '#lib/services/follows.ts';
	import { listFeed, type SavedRoute } from '#lib/services/routes.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { bookmarks } from '#lib/stores/bookmarks.svelte.ts';
	import { location } from '#lib/stores/location.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	let routes = $state<SavedRoute[] | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);
	/** chips over the feed: Near me, a length, tags (kept when you switch tabs) */
	let filter = $state<RouteFilter>(NO_FILTER);
	const shown = $derived(routes?.filter((r) => matches(r, filter, location.best)) ?? []);

	type Tab = 'everyone' | 'following';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'everyone', label: 'Everyone' },
		{ id: 'following', label: 'Following' }
	];
	const TAB_KEY = 'wfaw.feedTab';
	let tab = $state<Tab>(savedTab());

	/** the tab picked last time on this device */
	function savedTab(): Tab {
		try {
			return localStorage.getItem(TAB_KEY) === 'following' ? 'following' : 'everyone';
		} catch {
			return 'everyone';
		}
	}

	async function load(current: Tab) {
		const authors = current === 'following' ? (await listFollowing()).map((p) => p.id) : undefined;
		return listFeed(authors);
	}

	// Load once we know who's logged in (the feed is for signed-in users), and on tab change.
	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		const current = tab;
		try {
			localStorage.setItem(TAB_KEY, current);
		} catch {
			// not remembered, but the tab still works
		}
		routes = null;
		failed = false;
		bookmarks.load();
		load(current)
			.then((r) => {
				if (tab !== current) return; // switched tabs while loading
				routes = r;
			})
			.catch((e) => {
				console.error('Feed failed to load:', e);
				failed = true;
			});
	});
</script>

{#if auth.member}
	<PillTabs tabs={TABS} bind:value={tab} />
{/if}

<div class="feed">
	{#if !supabase}
		<p class="empty">Accounts aren't set up yet.</p>
	{:else if auth.ready && !auth.member}
		<p class="empty">
			<a href={resolve('/login')}>Log in</a> to see routes shared by the community.
		</p>
	{:else if failed}
		<LoadError message="Couldn't load the feed." onretry={() => attempt++} />
	{:else if routes && routes.length === 0}
		<p class="empty">
			{#if tab === 'following'}
				No shared routes from people you follow yet.
				<a href={resolve('/profile/friends')}>Find people to follow</a>
			{:else}
				No shared routes yet. Record a ride or plan a route, then choose “Community” under “Who can
				see this route”.
			{/if}
		</p>
	{:else if routes}
		<RouteFilters {routes} bind:filter shown={shown.length} />
		{#each shown as route (route.id)}
			<FeedCard {route} />
		{:else}
			<p class="empty">No routes match these filters.</p>
		{/each}
	{/if}
</div>

<style>
	.feed {
		flex: 1;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
		padding: var(--sp-3);
	}
	.empty {
		margin: auto;
		max-width: 280px;
		text-align: center;
		color: var(--text-muted);
	}
	.empty a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
