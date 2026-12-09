<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { House, MapPin, User } from '@lucide/svelte';
	import { ride } from '#lib/stores/ride.svelte.ts';

	const path = $derived(page.url.pathname);

	// While a ride is recording, the Map tab goes back to the map screen you were
	// last on (usually Ride & Record), not the "What would you like to do?" menu.
	let lastMapScreen = $state<string>(resolve('/map/record'));
	$effect(() => {
		if (path.startsWith('/map/')) lastMapScreen = path + page.url.search;
	});
	const mapHref = $derived(ride.recording ? lastMapScreen : resolve('/map'));
</script>

<nav class="tabbar" aria-label="Main">
	<a
		href={resolve('/')}
		class:active={path === '/'}
		aria-current={path === '/' ? 'page' : undefined}
	>
		<House size={26} strokeWidth={2.2} />
		<span class="label">Home</span>
	</a>
	<!-- mapHref is resolve('/map') or a path the router already resolved -->
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		href={mapHref}
		class:active={path.startsWith('/map')}
		aria-current={path.startsWith('/map') ? 'page' : undefined}
	>
		<MapPin size={26} strokeWidth={2.2} />
		<span class="label">Map</span>
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<a
		href={resolve('/profile')}
		class:active={path.startsWith('/profile') || path.startsWith('/people')}
		aria-current={path.startsWith('/profile') || path.startsWith('/people') ? 'page' : undefined}
	>
		<User size={26} strokeWidth={2.2} />
		<span class="label">Profile</span>
	</a>
</nav>

<style>
	.tabbar {
		flex: none;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		height: calc(var(--tabbar-h) + var(--safe-bottom));
		padding-bottom: var(--safe-bottom);
		background: var(--surface);
		border-top: 1px solid var(--border);
		z-index: 20;
	}
	a {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		color: var(--text-muted);
		text-decoration: none;
		position: relative;
		isolation: isolate;
	}
	.label {
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	/* active tab: tinted pill behind the icon (the hatched cell in the sketches) */
	a.active {
		color: var(--accent);
	}
	a.active::before {
		content: '';
		position: absolute;
		inset: 6px 18%;
		border-radius: var(--radius);
		background: var(--accent-soft);
		z-index: -1;
	}
</style>
