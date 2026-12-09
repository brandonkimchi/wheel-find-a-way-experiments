<script lang="ts">
	// Saved Routes — Community (bookmarked), Recorded (your rides), Planned (your plans)
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Plus } from '@lucide/svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import PillTabs from '#lib/components/PillTabs.svelte';
	import RouteListItem from '#lib/components/RouteListItem.svelte';
	import { listBookmarked, listMine, type SavedRoute } from '#lib/services/routes.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	type Tab = 'community' | 'recorded' | 'planned';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'community', label: 'Community' },
		{ id: 'recorded', label: 'Recorded' },
		{ id: 'planned', label: 'Planned' }
	];
	const EMPTY: Record<Tab, string> = {
		community: 'Bookmark routes in the Home Feed to see them here.',
		recorded: 'Rides you record with Ride & Record show up here.',
		planned: 'Routes you plan show up here.'
	};

	let tab = $state<Tab>('community');
	let routes = $state<SavedRoute[] | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		const current = tab;
		routes = null;
		failed = false;
		(current === 'community' ? listBookmarked() : listMine(current))
			.then((r) => {
				if (tab === current) routes = r;
			})
			.catch((e) => {
				console.error('Saved routes failed to load:', e);
				failed = true;
			});
	});
</script>

<div class="page">
	<PillTabs tabs={TABS} bind:value={tab} onback={() => goto(resolve('/profile'))} />

	<div class="list">
		{#if tab === 'planned'}
			<a class="new" href={resolve('/map/plan')}><Plus size={18} /> Plan a new route</a>
		{/if}

		{#if failed}
			<LoadError message="Couldn't load your routes." onretry={() => attempt++} />
		{:else if routes && routes.length === 0}
			<p class="empty">{EMPTY[tab]}</p>
		{:else if routes}
			{#each routes as route (route.id)}
				<RouteListItem {route} />
			{/each}
		{/if}
	</div>
</div>

<style>
	.page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.list {
		flex: 1;
		overflow-y: auto;
	}
	.new {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-4);
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		color: var(--accent);
		font-weight: 700;
		text-decoration: none;
	}
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
