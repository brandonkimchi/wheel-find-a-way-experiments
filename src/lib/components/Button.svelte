<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Props extends HTMLButtonAttributes {
		variant?: 'primary' | 'secondary' | 'danger';
		block?: boolean;
		children: Snippet;
	}

	let { variant = 'primary', block = false, children, ...rest }: Props = $props();
</script>

<button class="btn {variant}" class:block type="button" {...rest}>
	{@render children()}
</button>

<style>
	.btn {
		min-height: var(--tap);
		padding: 0 var(--sp-5);
		border: none;
		border-radius: var(--radius);
		font-size: var(--fs-md);
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--sp-2);
		cursor: pointer;
		transition:
			transform 0.08s,
			opacity 0.15s;
	}
	.btn:active {
		transform: scale(0.97);
	}
	.btn:disabled {
		opacity: 0.5;
		pointer-events: none;
	}
	.block {
		width: 100%;
	}
	.primary {
		background: var(--accent);
		color: var(--accent-ink);
	}
	.secondary {
		background: var(--surface-2);
		color: var(--text);
		border: 1px solid var(--border);
	}
	.danger {
		background: var(--danger);
		color: #fff;
	}
</style>
