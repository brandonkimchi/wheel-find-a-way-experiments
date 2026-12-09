<script lang="ts">
	// Shared layout for the Login and Create Account screens (iteration 2 sketches).
	import type { Snippet } from 'svelte';
	import Logo from './Logo.svelte';

	interface Props {
		submitLabel: string;
		busy: boolean;
		error: string | null;
		onsubmit: () => void;
		children: Snippet;
		footer: Snippet;
	}

	let { submitLabel, busy, error, onsubmit, children, footer }: Props = $props();
</script>

<div class="auth">
	<h1><Logo height={30} /></h1>

	<form
		onsubmit={(e) => {
			e.preventDefault();
			onsubmit();
		}}
	>
		<div class="fields">{@render children()}</div>

		{#if error}
			<p class="error" role="alert">{error}</p>
		{/if}

		<button class="submit" type="submit" disabled={busy}>
			{busy ? 'Please wait…' : submitLabel}
		</button>
	</form>

	<p class="footer">{@render footer()}</p>
</div>

<style>
	.auth {
		flex: 1;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		justify-content: center;
		padding: var(--sp-5);
	}
	h1 {
		display: flex;
		justify-content: center;
		margin: 0 0 var(--sp-6);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: var(--sp-4);
	}
	.fields {
		display: flex;
		flex-direction: column;
		gap: var(--sp-3);
	}
	.fields :global(input) {
		width: 100%;
		min-height: var(--tap);
		padding: 0 var(--sp-4);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		background: var(--surface);
		font: inherit;
		color: var(--text);
	}
	.fields :global(input:focus) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.submit {
		min-height: var(--tap);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 700;
		cursor: pointer;
	}
	.submit:disabled {
		opacity: 0.6;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: var(--fs-sm);
		text-align: center;
	}
	.footer {
		margin: var(--sp-4) 0 0;
		text-align: center;
		color: var(--text-muted);
	}
	.footer :global(a) {
		color: var(--accent);
		font-weight: 600;
	}
</style>
