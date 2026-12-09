<script lang="ts">
	// What you see when you tap a hazard pin: the reporter's photo, the type,
	// their description, and how fresh the report is.
	import { Pencil, Trash2, X } from '@lucide/svelte';
	import HazardBadge from '#lib/components/HazardBadge.svelte';
	import HazardDescriptionEdit from '#lib/components/HazardDescriptionEdit.svelte';
	import HazardPhoto from '#lib/components/HazardPhoto.svelte';
	import { CLEARABLE_KINDS } from '#lib/hazardPasses.ts';
	import { deleteHazard, kindInfo, type Hazard } from '#lib/services/hazards.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { reportTimer, STUDY_UI } from '#lib/usability.ts';

	let { hazard, onclose }: { hazard: Hazard; onclose: () => void } = $props();

	const info = $derived(kindInfo(hazard.kind));
	const mine = $derived(hazard.user_id === auth.user?.id);
	let editing = $state(false);
	/** the description as saved here, so an edit shows straight away */
	let said = $derived(hazard.description);
	let removing = $state(false);

	/**
	 * Take back your own report from its pin: the way to undo once the toast's Undo
	 * has gone (and the only one for a guest, who has no Profile → Reported hazards).
	 */
	async function remove() {
		removing = true;
		try {
			await deleteHazard(hazard.id);
			hazards.withdrawn(hazard.id);
			toast.show('Report removed');
			reportTimer.undone(hazard.id, 'pin card');
			onclose();
		} catch (e) {
			console.error('Remove failed:', e);
			toast.show("Couldn't remove the report. Check your signal and try again", 3500);
		} finally {
			removing = false;
		}
	}

	function ago(iso: string) {
		const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins} min ago`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `${hours} h ago`;
		const days = Math.round(hours / 24);
		return days === 1 ? 'yesterday' : `${days} days ago`;
	}
</script>

<div class="backdrop" role="presentation" onclick={onclose}></div>
<div class="card" role="dialog" aria-modal="true" aria-labelledby="hazard-card-title">
	<div class="head">
		<h2 id="hazard-card-title"><HazardBadge kind={hazard.kind} /> {info.label}</h2>
		<button type="button" class="close" aria-label="Close" onclick={onclose}>
			<X size={22} />
		</button>
	</div>
	{#if hazard.photo_url}
		<HazardPhoto url={hazard.photo_url} label={info.label} height={200} />
	{/if}
	{#if editing}
		<HazardDescriptionEdit
			hazard={{ ...hazard, description: said }}
			onsaved={(d) => {
				said = d;
				editing = false;
			}}
			oncancel={() => (editing = false)}
		/>
	{:else}
		{#if said}<p class="desc">{said}</p>{/if}
		{#if mine}
			<button type="button" class="edit-btn" onclick={() => (editing = true)}>
				<Pencil size={15} />
				{said ? 'Edit description' : 'Add a description'}
			</button>
			<!-- old UI (study v1): no remove here; it's under Profile → Reported hazards -->
			{#if STUDY_UI === 2}
				<button type="button" class="remove-btn" disabled={removing} onclick={remove}>
					<Trash2 size={15} />
					{removing ? 'Removing…' : 'Remove my report'}
				</button>
			{/if}
		{/if}
	{/if}
	<p class="meta">
		Reported {ago(hazard.created_at)}
		{#if hazard.yes_votes}· confirmed by {hazard.yes_votes}
			{hazard.yes_votes === 1 ? 'rider' : 'riders'}{/if}
	</p>
	{#if CLEARABLE_KINDS.has(hazard.kind) && hazard.passed_since}
		<!-- the pass-through signal: one more and it's taken off the map -->
		<p class="meta">
			{hazard.passed_since}
			{hazard.passed_since === 1 ? 'rider has' : 'riders have'} ridden straight through since — it may
			be cleared
		</p>
	{/if}
</div>

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		background: rgb(18 26 22 / 0.35);
		z-index: 30;
	}
	.card {
		position: absolute;
		left: var(--sp-3);
		right: var(--sp-3);
		bottom: var(--sp-3);
		display: flex;
		flex-direction: column;
		gap: var(--sp-2);
		padding: var(--sp-4);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--shadow);
		z-index: 31;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		margin: 0;
		font-size: var(--fs-md);
	}
	.close {
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		margin: calc(-1 * var(--sp-2));
		border: none;
		background: none;
		cursor: pointer;
	}
	.desc {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.edit-btn {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: var(--sp-1) 0;
		border: none;
		background: none;
		color: var(--accent);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.remove-btn {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: var(--sp-1) 0;
		border: none;
		background: none;
		color: var(--danger);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 700;
		cursor: pointer;
	}
	.remove-btn:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.meta {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
</style>
