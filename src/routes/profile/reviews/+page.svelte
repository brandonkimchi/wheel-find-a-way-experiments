<script lang="ts">
	// My reviews — routes you rated, with your stars and comment. Tap one to open the route.
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ChevronLeft, Trash2 } from '@lucide/svelte';
	import StarRating from '#lib/components/StarRating.svelte';
	import { deleteReview, myReviews, type MyReview } from '#lib/services/reviews.ts';
	import LoadError from '#lib/components/LoadError.svelte';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';
	import { supabase } from '#lib/supabase.ts';

	let list = $state<MyReview[] | null>(null);
	let failed = $state(false);
	/** bumped by "Try again" to load again */
	let attempt = $state(0);

	$effect(() => {
		if (supabase && auth.ready && !auth.member) goto(resolve('/login'), { replaceState: true });
	});

	$effect(() => {
		if (!auth.member) return;
		void attempt; // reload on "Try again"
		failed = false;
		myReviews()
			.then((r) => (list = r))
			.catch((e) => {
				console.error('Reviews failed to load:', e);
				failed = true;
			});
	});

	const when = (iso: string) =>
		new Date(iso).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });

	async function remove(r: MyReview) {
		if (!confirm('Delete this review?')) return;
		try {
			await deleteReview(r.route_id);
			list = list?.filter((x) => x.route_id !== r.route_id) ?? null;
		} catch (e) {
			console.error('Delete failed:', e);
			toast.show('Could not delete the review');
		}
	}
</script>

<div class="page">
	<div class="top">
		<button type="button" class="icon" aria-label="Back" onclick={() => goto(resolve('/profile'))}>
			<ChevronLeft size={26} />
		</button>
		<span>Rate routes from their page in the Home Feed or Saved routes.</span>
	</div>

	<div class="list">
		{#if failed}
			<LoadError message="Couldn't load your reviews." onretry={() => attempt++} />
		{:else if list && list.length === 0}
			<p class="empty">You haven't reviewed any routes yet.</p>
		{:else if list}
			<ul>
				{#each list as r (r.route_id)}
					<li>
						<a class="text" href={resolve('/map/routes/[id]', { id: r.route_id })}>
							<span class="name">{r.route?.name ?? 'Route no longer shared'}</span>
							<span class="rating">
								<StarRating value={r.rating} size={14} />
								<span class="date">{when(r.updated_at)}</span>
							</span>
							{#if r.comment}<span class="comment">{r.comment}</span>{/if}
						</a>
						<button type="button" class="icon" aria-label="Delete review" onclick={() => remove(r)}>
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
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: inherit;
		text-decoration: none;
	}
	.name {
		font-weight: 700;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.rating {
		display: flex;
		align-items: center;
		gap: var(--sp-2);
	}
	.date {
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	.comment {
		font-size: var(--fs-sm);
	}
	.empty {
		margin: var(--sp-6) auto;
		max-width: 260px;
		text-align: center;
		color: var(--text-muted);
	}
</style>
