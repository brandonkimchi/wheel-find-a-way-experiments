<script lang="ts">
	import { toast } from '#lib/stores/toast.svelte.ts';
</script>

{#if toast.message}
	<div
		class="toast"
		role="status"
		style:--lift={toast.lift ? `calc(${toast.lift}px + var(--tap) + var(--sp-3))` : undefined}
	>
		<span>{toast.message}</span>
		{#if toast.action}
			<button type="button" onclick={() => toast.act()}>{toast.action.label}</button>
		{/if}
	</div>
{/if}

<style>
	.toast {
		position: absolute;
		left: 50%;
		bottom: calc(var(--tabbar-h) + var(--safe-bottom) + var(--lift, 0px) + var(--sp-4));
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: var(--sp-3);
		max-width: calc(100% - 32px);
		padding: var(--sp-3) var(--sp-4);
		border-radius: var(--radius);
		background: var(--text);
		color: var(--surface);
		font-size: var(--fs-sm);
		font-weight: 600;
		box-shadow: var(--shadow);
		z-index: 50;
		animation: pop 0.18s ease-out;
	}
	.toast button {
		flex: none;
		min-height: 32px;
		padding: 0 var(--sp-3);
		border: none;
		border-radius: 999px;
		background: var(--surface);
		color: var(--text);
		font-weight: 800;
		cursor: pointer;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
	}
</style>
