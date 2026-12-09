<script lang="ts">
	// Reviews on the route detail screen: your rating + comment form, then everyone's reviews.
	import { resolve } from '$app/paths';
	import {} from '@lucide/svelte';
	import Avatar from './Avatar.svelte';
	import StarRating from './StarRating.svelte';
	import { deleteReview, listReviews, saveReview, type Review } from '#lib/services/reviews.ts';
	import { auth } from '#lib/stores/auth.svelte.ts';
	import { toast } from '#lib/stores/toast.svelte.ts';

	interface Props {
		routeId: string;
		/** your own route: no form, you can't review it */
		mine: boolean;
		/** a review was added, changed or removed (the route's average changed) */
		onchange: () => void;
	}

	let { routeId, mine, onchange }: Props = $props();

	let reviews = $state<Review[] | null>(null);
	let rating = $state(0);
	let comment = $state('');
	let saving = $state(false);

	const own = $derived(reviews?.find((r) => r.user_id === auth.user?.id) ?? null);
	const others = $derived(reviews?.filter((r) => r !== own) ?? []);

	async function load() {
		try {
			reviews = await listReviews(routeId);
			// start the form from your existing review, if any
			rating = own?.rating ?? 0;
			comment = own?.comment ?? '';
		} catch (e) {
			console.error('Reviews failed to load:', e);
			reviews = [];
		}
	}

	$effect(() => {
		if (routeId && auth.member) load();
	});

	async function save() {
		if (!rating) return toast.show('Tap the stars to rate this route');
		saving = true;
		try {
			await saveReview(routeId, rating, comment);
			toast.show(own ? 'Review updated' : 'Thanks for your review!');
			await load();
			onchange();
		} catch (e) {
			console.error('Saving review failed:', e);
			toast.show('Could not save your review');
		} finally {
			saving = false;
		}
	}

	async function remove() {
		if (!confirm('Delete your review?')) return;
		try {
			await deleteReview(routeId);
			await load();
			onchange();
		} catch (e) {
			console.error('Deleting review failed:', e);
			toast.show('Could not delete your review');
		}
	}

	const when = (iso: string) =>
		new Date(iso).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
</script>

<section class="reviews" id="reviews" aria-labelledby="reviews-title">
	<h3 id="reviews-title">Reviews</h3>

	{#if !mine}
		<div class="form">
			<span class="label">{own ? 'Your review' : 'Rate this route'}</span>
			<StarRating value={rating} onpick={(n) => (rating = n)} />
			<label class="visually-hidden" for="review-comment">Comment</label>
			<textarea
				id="review-comment"
				rows="2"
				maxlength="500"
				placeholder="Add a comment (optional)"
				bind:value={comment}></textarea>
			<div class="buttons">
				<button type="button" class="post" disabled={saving || !rating} onclick={save}>
					{saving ? 'Saving…' : own ? 'Update' : 'Post'}
				</button>
				{#if own}
					<button type="button" class="link" onclick={remove}>Delete</button>
				{/if}
			</div>
		</div>
	{/if}

	{#if reviews === null}
		<p class="note">Loading reviews…</p>
	{:else if others.length === 0 && (mine || !own)}
		<p class="note">{mine ? 'No reviews of your route yet.' : 'No reviews yet. Be the first!'}</p>
	{:else}
		<ul>
			{#each others as r (r.user_id)}
				<li>
					<div class="who">
						<Avatar url={r.author?.avatar_url} size={22} />
						<a class="reviewer" href={resolve('/people/[id]', { id: r.user_id })}>
							{r.author?.username ?? 'Unknown'}
						</a>
						<StarRating value={r.rating} size={13} />
						<span class="date">{when(r.updated_at)}</span>
					</div>
					{#if r.comment}<p>{r.comment}</p>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.reviews {
		margin-top: var(--sp-4);
	}
	h3 {
		margin: 0 0 var(--sp-2);
		padding-bottom: var(--sp-2);
		border-bottom: 1.5px solid var(--border-strong);
		font-size: var(--fs-md);
	}
	.form {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--sp-2);
		padding-bottom: var(--sp-3);
		border-bottom: 1px solid var(--border);
	}
	.label {
		font-weight: 700;
		font-size: var(--fs-sm);
	}
	textarea {
		width: 100%;
		padding: var(--sp-2) var(--sp-3);
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius-sm);
		font: inherit;
		resize: none;
	}
	.buttons {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}
	.post {
		min-height: 40px;
		padding: 0 var(--sp-5);
		border: none;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		font-weight: 700;
		cursor: pointer;
	}
	.post:disabled {
		opacity: 0.5;
	}
	.link {
		border: none;
		background: none;
		color: var(--danger);
		font-weight: 600;
		cursor: pointer;
	}
	.note {
		margin: var(--sp-3) 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		padding: var(--sp-3) 0;
		border-bottom: 1px solid var(--border);
	}
	.who {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
	}
	.reviewer {
		color: inherit;
		font-weight: 700;
		text-decoration: none;
	}
	.date {
		margin-left: auto;
		color: var(--text-muted);
		font-size: var(--fs-xs);
	}
	li p {
		margin: var(--sp-1) 0 0;
		font-size: var(--fs-sm);
	}
</style>
