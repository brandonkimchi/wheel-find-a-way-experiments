<script lang="ts">
	// "Couldn't load …" with a Try again button. Retries by itself when the
	// connection comes back, so riders don't have to notice and tap.
	import { RotateCw } from '@lucide/svelte';
	import { network } from '#lib/stores/network.svelte.ts';

	let { message, onretry }: { message: string; onretry: () => void } = $props();

	let wasOffline = !network.online;
	$effect(() => {
		const online = network.online;
		if (online && wasOffline) onretry();
		wasOffline = !online;
	});
</script>

<div class="error" role="alert">
	<p>{message}</p>
	<p class="hint">
		{network.online ? 'Check your connection and try again.' : "You're offline right now."}
	</p>
	<button type="button" onclick={onretry}><RotateCw size={16} /> Try again</button>
</div>

<style>
	.error {
		margin: var(--sp-5) auto;
		max-width: 280px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--sp-2);
		text-align: center;
		color: var(--text-muted);
	}
	p {
		margin: 0;
	}
	p:first-child {
		color: var(--text);
		font-weight: 600;
	}
	.hint {
		font-size: var(--fs-sm);
	}
	button {
		margin-top: var(--sp-1);
		min-height: 40px;
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		padding: 0 var(--sp-4);
		border: 1.5px solid var(--accent);
		border-radius: 999px;
		background: var(--surface);
		color: var(--accent);
		font-weight: 700;
		cursor: pointer;
	}
</style>
