<script lang="ts" generics="T extends string">
	// Back arrow (optional) + a row of pill tabs (Saved Routes, Friends and Followers sketches).
	import { ChevronLeft } from '@lucide/svelte';

	interface Props {
		tabs: { id: T; label: string }[];
		value: T;
		/** without it there's no back arrow (e.g. the Home Feed, a top-level tab) */
		onback?: () => void;
	}

	let { tabs, value = $bindable(), onback }: Props = $props();
</script>

<div class="tabs">
	{#if onback}
		<button type="button" class="back" aria-label="Back" onclick={onback}>
			<ChevronLeft size={26} />
		</button>
	{/if}
	{#each tabs as t (t.id)}
		<button
			type="button"
			class="tab"
			class:active={value === t.id}
			aria-pressed={value === t.id}
			onclick={() => (value = t.id)}
		>
			{t.label}
		</button>
	{/each}
</div>

<style>
	.tabs {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-3);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.back {
		display: flex;
		margin-left: calc(-1 * var(--sp-2));
		padding: var(--sp-1);
		border: none;
		background: none;
		cursor: pointer;
	}
	.tab {
		flex: 1;
		height: 36px;
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		background: var(--surface);
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.tab.active {
		background: var(--border-strong);
		color: var(--surface);
	}
</style>
