<script lang="ts">
	// Profile — iteration 2 sketch: avatar, name, km ridden, then a menu.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Bike,
		ChevronRight,
		CircleUser,
		ClipboardList,
		Route,
		Settings,
		Star,
		TriangleAlert,
		UserCheck
	} from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import { STUDY_UI } from '#lib/usability.ts';

	// TEMPORARY (study v1, old UI): a guest gets a bare profile with just "Reported
	// hazards", because that's the only place to remove a report in the old UI.
	const guestProfile = $derived(STUDY_UI === 1 && !auth.member);

	// Not signed in → send to the login screen.
	$effect(() => {
		if (supabase && auth.ready && !auth.member && !guestProfile)
			goto(resolve('/login'), { replaceState: true });
	});

	const fullMenu = [
		{
			label: 'Friends and Followers',
			icon: UserCheck,
			onclick: () => goto(resolve('/profile/friends'))
		},
		{ label: 'Saved routes', icon: Route, onclick: () => goto(resolve('/profile/saved')) },
		{ label: 'Plan a route', icon: ClipboardList, onclick: () => goto(resolve('/map/plan')) },
		{
			label: 'Reported hazards',
			icon: TriangleAlert,
			onclick: () => goto(resolve('/profile/hazards'))
		},
		{ label: 'My reviews', icon: Star, onclick: () => goto(resolve('/profile/reviews')) },
		{ label: 'Settings', icon: Settings, onclick: () => goto(resolve('/profile/settings')) }
	];

	const menu = $derived(
		guestProfile ? fullMenu.filter((m) => m.label === 'Reported hazards') : fullMenu
	);

	const km = $derived(Math.round(auth.profile?.total_km ?? 0));
</script>

{#if !supabase && !guestProfile}
	<div class="notice">
		<CircleUser size={72} strokeWidth={1.4} />
		<h2>Accounts aren't set up yet</h2>
		<p>Add the Supabase keys to the environment to enable login.</p>
	</div>
{:else if auth.member || guestProfile}
	<div class="profile">
		<header class="me">
			<button
				type="button"
				class="photo"
				aria-label="Change profile photo"
				disabled={guestProfile}
				onclick={() => goto(resolve('/profile/settings'))}
			>
				<Avatar url={auth.profile?.avatar_url} size={84} stroke={1.2} />
			</button>
			<div>
				<h2>{guestProfile ? 'Guest' : (auth.profile?.username ?? '…')}</h2>
				<p class="km"><Bike size={18} /> {km} km</p>
			</div>
		</header>

		<ul class="menu">
			{#each menu as item (item.label)}
				<li>
					<button type="button" onclick={item.onclick}>
						<item.icon size={24} strokeWidth={1.8} />
						<span>{item.label}</span>
						<ChevronRight size={20} class="chev" />
					</button>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	.notice {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		padding: var(--sp-5);
		text-align: center;
		color: var(--text-muted);
	}
	.notice h2 {
		margin: 0;
		color: var(--text);
	}
	.notice p {
		margin: 0;
		max-width: 260px;
	}

	.profile {
		flex: 1;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
	}
	.me {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		padding: var(--sp-5) var(--sp-4);
		background: var(--surface);
	}
	.photo {
		display: flex;
		padding: 0;
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.me h2 {
		margin: 0;
		font-size: var(--fs-lg);
	}
	.km {
		margin: var(--sp-1) 0 0;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		color: var(--text-muted);
	}

	.menu {
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--surface);
		border-top: 1px solid var(--border);
	}
	.menu li {
		border-bottom: 1px solid var(--border);
	}
	.menu button {
		width: 100%;
		min-height: var(--tap);
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		padding: var(--sp-2) var(--sp-4);
		border: none;
		background: none;
		text-align: left;
		font-size: var(--fs-md);
		cursor: pointer;
	}
	.menu button:active {
		background: var(--surface-2);
	}
	.menu span {
		flex: 1;
	}
	.menu :global(.chev) {
		color: var(--text-muted);
	}
</style>
