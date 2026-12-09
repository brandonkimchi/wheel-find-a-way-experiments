<script lang="ts">
	// Notifications: who followed you and who reviewed your routes (last 30 days).
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronLeft } from '@lucide/svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import StarRating from '#lib/components/StarRating.svelte';
	import {
		listNotifications,
		markSeen,
		seenAt,
		type Notification
	} from '#lib/services/notifications.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { notifications } from '#lib/stores/notifications.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	let list = $state<Notification[] | null>(null);
	/** anything newer than this is highlighted as new */
	let lastSeen = $state('');
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		failed = false;
		list = null;
		Promise.all([listNotifications(), seenAt()])
			.then(async ([items, seen]) => {
				list = items;
				lastSeen = seen;
				// opening the page reads them: clear the bell's count
				await markSeen();
				notifications.check(true);
			})
			.catch((e) => {
				console.error('Notifications failed to load:', e);
				failed = true;
			});
	});

	function ago(iso: string) {
		const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `${hours} h ago`;
		const days = Math.round(hours / 24);
		return days === 1 ? 'yesterday' : `${days} days ago`;
	}

	function back() {
		if (history.length > 1) history.back();
		else goto(resolve('/'));
	}
</script>

<div class="page">
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={back}>
			<ChevronLeft size={26} />
		</button>
		<h2>Notifications</h2>
	</div>

	<div class="list">
		{#if failed}
			<LoadError message="Couldn't load notifications." onretry={() => attempt++} />
		{:else if list === null}
			<p class="empty">Loading…</p>
		{:else if list.length === 0}
			<p class="empty">
				Nothing yet. You'll see new followers and reviews of your shared routes here.
			</p>
		{:else}
			<ul>
				{#each list as n (n.kind + n.who.id + n.at)}
					<li class:new={n.at > lastSeen}>
						<a class="who" href={resolve('/people/[id]', { id: n.who.id })}>
							<Avatar url={n.who.avatar_url} size={40} stroke={1.4} />
						</a>
						{#if n.kind === 'follow'}
							<a class="text" href={resolve('/people/[id]', { id: n.who.id })}>
								<span><strong>{n.who.username}</strong> started following you</span>
								<span class="when">{ago(n.at)}</span>
							</a>
						{:else}
							<a class="text" href={resolve('/map/routes/[id]', { id: n.route.id })}>
								<span>
									<strong>{n.who.username}</strong> reviewed <strong>{n.route.name}</strong>
								</span>
								<StarRating value={n.rating} size={13} />
								{#if n.comment}<span class="comment">“{n.comment}”</span>{/if}
								<span class="when">{ago(n.at)}</span>
							</a>
						{/if}
					</li>
				{/each}
			</ul>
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
	.top {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		padding: var(--sp-2) var(--sp-1);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.top h2 {
		margin: 0;
		font-size: var(--fs-md);
	}
	.icon {
		display: flex;
		padding: var(--sp-1);
		border: none;
		background: none;
		cursor: pointer;
	}
	.list {
		flex: 1;
		overflow-y: auto;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--surface);
	}
	li {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		border-bottom: 1px solid var(--border);
	}
	li.new {
		background: var(--accent-soft);
	}
	.who {
		flex: none;
		display: flex;
		color: inherit;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: inherit;
		text-decoration: none;
		font-size: var(--fs-sm);
	}
	.comment {
		color: var(--text);
	}
	.when {
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
