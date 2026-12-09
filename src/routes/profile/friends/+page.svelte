<script lang="ts">
	// Friends and Followers — Friends (follow each other), Followers, Following,
	// plus a username search to find people to follow.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Bike, Search } from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import PillTabs from '#lib/components/PillTabs.svelte';
	import {
		follow,
		listFollowers,
		listFollowing,
		searchPeople,
		unfollow,
		type Person
	} from '#lib/services/follows.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	type Tab = 'friends' | 'followers' | 'following';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'friends', label: 'Friends' },
		{ id: 'followers', label: 'Followers' },
		{ id: 'following', label: 'Following' }
	];
	const EMPTY: Record<Tab, string> = {
		friends: 'Friends are people you follow who follow you back.',
		followers: 'No one follows you yet.',
		following: "You're not following anyone yet. Search for people above."
	};

	let tab = $state<Tab>('friends');
	let followers = $state<Person[] | null>(null);
	let following = $state<Person[] | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);
	/** ids with a follow/unfollow request in flight */
	let pending = $state(new Set<string>());

	let query = $state('');
	let results = $state<Person[] | null>(null);

	const followingIds = $derived(new Set(following?.map((p) => p.id)));
	const followerIds = $derived(new Set(followers?.map((p) => p.id)));
	const lists = $derived({
		friends: followers?.filter((p) => followingIds.has(p.id)) ?? null,
		followers,
		following
	});
	const shown = $derived(query.trim() ? results : lists[tab]);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		failed = false;
		Promise.all([listFollowers(), listFollowing()])
			.then(([a, b]) => {
				followers = a;
				following = b;
			})
			.catch((e) => {
				console.error('Follows failed to load:', e);
				failed = true;
			});
	});

	// Search as you type, after a short pause.
	$effect(() => {
		const q = query.trim();
		if (!q) return;
		const t = setTimeout(() => {
			searchPeople(q)
				.then((r) => {
					if (query.trim() === q) results = r;
				})
				.catch((e) => console.error('People search failed:', e));
		}, 300);
		return () => clearTimeout(t);
	});

	async function toggle(person: Person) {
		const on = !followingIds.has(person.id);
		pending = new Set([...pending, person.id]);
		try {
			if (on) {
				await follow(person.id);
				following = [person, ...(following ?? [])];
			} else {
				await unfollow(person.id);
				following = (following ?? []).filter((p) => p.id !== person.id);
			}
		} catch (e) {
			console.error('Follow failed:', e);
			toast.show(on ? 'Could not follow' : 'Could not unfollow');
		} finally {
			pending = new Set([...pending].filter((id) => id !== person.id));
		}
	}

	function buttonLabel(p: Person) {
		if (followingIds.has(p.id)) return 'Following';
		return followerIds.has(p.id) ? 'Follow back' : 'Follow';
	}
</script>

<div class="page">
	<PillTabs tabs={TABS} bind:value={tab} onback={() => goto(resolve('/profile'))} />

	<label class="search">
		<Search size={18} />
		<span class="visually-hidden">Search people by username</span>
		<input
			type="search"
			placeholder="Search people by username"
			autocomplete="off"
			autocapitalize="none"
			bind:value={query}
		/>
	</label>

	<div class="list">
		{#if failed}
			<LoadError message="Couldn't load your friends." onretry={() => attempt++} />
		{:else if shown && shown.length === 0}
			<p class="empty">{query.trim() ? `No one called “${query.trim()}”.` : EMPTY[tab]}</p>
		{:else if shown}
			<ul>
				{#each shown as person (person.id)}
					<li>
						<a class="person" href={resolve('/people/[id]', { id: person.id })}>
							<Avatar url={person.avatar_url} size={40} stroke={1.4} />
							<span class="who">
								<span class="name">{person.username}</span>
								<span class="km"><Bike size={14} /> {Math.round(person.total_km)} km</span>
							</span>
						</a>
						<button
							type="button"
							class="follow"
							class:on={followingIds.has(person.id)}
							disabled={pending.has(person.id)}
							onclick={() => toggle(person)}
						>
							{buttonLabel(person)}
						</button>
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
	.search {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: var(--sp-3);
		padding: 0 var(--sp-3);
		min-height: 44px;
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-muted);
	}
	.search input {
		flex: 1;
		min-width: 0;
		border: none;
		background: none;
		font: inherit;
		color: var(--text);
		outline: none;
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
		border-top: 1px solid var(--border);
	}
	li {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-4);
		border-bottom: 1px solid var(--border);
	}
	.person {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		color: inherit;
		text-decoration: none;
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.km {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.follow {
		flex: none;
		min-width: 104px;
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
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
