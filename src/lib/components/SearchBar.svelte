<script lang="ts">
	import { ChevronLeft, Search, Settings } from '@lucide/svelte';

	interface Props {
		placeholder: string;
		value?: string;
		onback: () => void;
		onsubmit?: (value: string) => void;
		/** gear button; without it there's no gear */
		onsettings?: () => void;
	}

	let { placeholder, value = $bindable(''), onback, onsubmit, onsettings }: Props = $props();
</script>

<!-- ‹  [ 🔍 Where to? ]  ⚙  — the top row of sketches 2A and 2B -->
<form
	class="row"
	onsubmit={(e) => {
		e.preventDefault();
		onsubmit?.(value);
	}}
>
	<button class="icon-btn" type="button" aria-label="Back" onclick={onback}>
		<ChevronLeft size={30} strokeWidth={2.6} />
	</button>
	<label class="search">
		<Search size={18} />
		<span class="visually-hidden">{placeholder}</span>
		<input type="search" {placeholder} bind:value enterkeyhint="search" autocomplete="off" />
	</label>
	{#if onsettings}
		<button class="icon-btn" type="button" aria-label="Navigation settings" onclick={onsettings}>
			<Settings size={24} />
		</button>
	{/if}
</form>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--sp-1);
	}
	.icon-btn {
		width: 44px;
		height: 44px;
		flex: none;
		display: grid;
		place-items: center;
		border: none;
		background: none;
		cursor: pointer;
	}
	.search {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		height: 44px;
		padding: 0 var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: 999px;
		color: var(--text-muted);
	}
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: none;
		outline: none;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 16px; /* 16px+ stops iOS zooming on focus */
	}
</style>
