<script lang="ts">
	import type { Component } from 'svelte';

	interface Props {
		label: string;
		icon: Component<{ size?: number }>;
		onclick?: () => void;
	}

	let { label, icon: Icon, onclick }: Props = $props();
</script>

<button class="chip" type="button" {onclick}>
	<Icon size={18} />
	{label}
</button>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-2);
		height: 40px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-size: var(--fs-sm);
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}
	.chip:active {
		background: var(--surface-2);
	}
</style>
