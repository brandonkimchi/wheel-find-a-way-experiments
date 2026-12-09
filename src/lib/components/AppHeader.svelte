<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Bell } from '@lucide/svelte';
	import Logo from './Logo.svelte';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { notifications } from '#lib/stores/notifications.svelte.ts';

	// Re-count unread notifications as you move around the app (throttled in the store).
	$effect(() => {
		void page.url.pathname;
		if (auth.member) notifications.check();
	});
</script>

<header class="header">
	<a href={resolve('/')} class="home" aria-label="WheelFindAWay home"><Logo height={22} /></a>

	{#if auth.member}
		<a
			href={resolve('/notifications')}
			class="bell"
			aria-label={notifications.unread
				? `Notifications, ${notifications.unread} new`
				: 'Notifications'}
		>
			<Bell size={24} />
			{#if notifications.unread}
				<span class="badge">{notifications.unread > 9 ? '9+' : notifications.unread}</span>
			{/if}
		</a>
	{/if}
</header>

<style>
	.header {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: calc(var(--header-h) + var(--safe-top));
		padding: var(--safe-top) var(--sp-3) 0 var(--sp-4);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		z-index: 20;
	}
	.home {
		display: flex;
		text-decoration: none;
	}
	.bell {
		position: relative;
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		color: var(--text);
	}
	.badge {
		position: absolute;
		top: 4px;
		right: 2px;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		display: grid;
		place-items: center;
		border: 2px solid var(--surface);
		border-radius: 999px;
		background: var(--danger);
		color: #fff;
		font-size: 10px;
		font-weight: 800;
		line-height: 1;
	}
</style>
