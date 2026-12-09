<script lang="ts">
	// A strip under the header while the phone has no connection.
	import { WifiOff } from '@lucide/svelte';
	import { network } from '#lib/stores/network.svelte.ts';
</script>

{#if !network.online}
	<div class="banner" role="status">
		<WifiOff size={16} />
		You're offline. Routes, posts and search come back when you reconnect.
	</div>
{/if}

<style>
	.banner {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-4);
		background: var(--text);
		color: var(--surface);
		font-size: var(--fs-xs);
		font-weight: 600;
		z-index: 25;
	}
	.banner :global(svg) {
		flex: none;
	}
</style>
