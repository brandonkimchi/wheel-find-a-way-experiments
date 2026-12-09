<script lang="ts">
	// Reported hazards — your reports, whether they're still on the map, and what others said.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronLeft, Pencil, Trash2 } from '@lucide/svelte';
	import { deleteHazard, kindInfo, myHazards, type Hazard } from '#lib/services/hazards.ts';
	import HazardDescriptionEdit from '#lib/components/HazardDescriptionEdit.svelte';
	import HazardPhoto from '#lib/components/HazardPhoto.svelte';
	import LoadError from '#lib/components/LoadError.svelte';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { hazards } from '#lib/stores/hazards.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';
	import { reportTimer, STUDY_UI } from '#lib/usability.ts';

	let list = $state<Hazard[] | null>(null);
	/** the report whose description is being edited */
	let editingId = $state<string | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);

	// TEMPORARY (study v1, old UI): guests can open this page too, since it's the
	// only place to remove a report once the Undo message has gone.
	const guestAllowed = STUDY_UI === 1;

	$effect(() => {
		if (supabase && auth.ready && !auth.member && !guestAllowed)
			goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		if (!auth.member && !guestAllowed) return;
		if (!auth.ready) return;
		void attempt; // reload on "Try again"
		failed = false;
		// a guest who hasn't reported anything has no session yet, so nothing to list
		(auth.user ? myHazards() : Promise.resolve([]))
			.then((r) => (list = r))
			.catch((e) => {
				console.error('Reports failed to load:', e);
				failed = true;
			});
	});

	const when = (iso: string) =>
		new Date(iso).toLocaleString('en-SG', {
			day: 'numeric',
			month: 'short',
			hour: 'numeric',
			minute: '2-digit'
		});

	async function remove(h: Hazard) {
		if (!confirm('Delete this report?')) return;
		try {
			await deleteHazard(h.id);
			list = list?.filter((x) => x.id !== h.id) ?? null;
			hazards.withdrawn(h.id);
			reportTimer.undone(h.id, 'profile page');
		} catch (e) {
			console.error('Delete failed:', e);
			toast.show('Could not delete the report');
		}
	}
</script>

<div class="page">
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={() => goto(resolve('/profile'))}>
			<ChevronLeft size={26} />
		</button>
		<span>Report a hazard with the Report button on the map.</span>
	</div>

	<div class="list">
		{#if failed}
			<LoadError message="Couldn't load your reports." onretry={() => attempt++} />
		{:else if list && list.length === 0}
			<p class="empty">You haven't reported any hazards yet.</p>
		{:else if list}
			<ul>
				{#each list as h (h.id)}
					{@const k = kindInfo(h.kind)}
					<li>
						{#if h.photo_url}
							<span class="thumb"
								><HazardPhoto url={h.photo_url} label={k.label} height={56} /></span
							>
						{:else}
							<span class="kind"><k.icon size={22} /></span>
						{/if}
						<div class="text">
							<span class="name">{k.label}</span>
							{#if editingId === h.id}
								<HazardDescriptionEdit
									hazard={h}
									onsaved={(d) => {
										h.description = d;
										editingId = null;
									}}
									oncancel={() => (editingId = null)}
								/>
							{:else if h.description}
								<span class="desc">{h.description}</span>
							{/if}
							<span class="meta">
								{when(h.created_at)} ·
								<span class:live={h.active}>{h.active ? 'On the map' : 'Cleared'}</span>
								{#if h.yes_votes || h.no_votes}
									· {h.yes_votes} still there, {h.no_votes} gone
								{/if}
								{#if h.passed_since}
									· {h.passed_since} rode through
								{/if}
							</span>
						</div>
						<button
							type="button"
							class="icon"
							aria-label={h.description ? 'Edit description' : 'Add a description'}
							onclick={() => (editingId = editingId === h.id ? null : h.id)}
						>
							<Pencil size={20} />
						</button>
						<button type="button" class="icon" aria-label="Delete report" onclick={() => remove(h)}>
							<Trash2 size={20} />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.top {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
		padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-1);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	.icon {
		flex: none;
		display: flex;
		padding: var(--sp-1);
		border: none;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.list {
		flex: 1;
		overflow-y: auto;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		background: var(--surface);
	}
	li {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
		padding: var(--sp-3) var(--sp-4);
		border-bottom: 1px solid var(--border);
	}
	.kind {
		flex: none;
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
	}
	.thumb {
		flex: none;
		width: 56px;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.name {
		font-weight: 700;
	}
	.desc {
		font-size: var(--fs-sm);
	}
	.meta {
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	.live {
		color: var(--accent);
		font-weight: 700;
	}
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
