<script lang="ts">
	// Forgot password: email yourself a link that opens /reset-password.
	import { resolve } from '$app/paths';
	import AuthForm from '#lib/components/AuthForm.svelte';
	import { supabase } from '#lib/supabase.ts';

	let email = $state('');
	let busy = $state(false);
	let error = $state<string | null>(supabase ? null : 'Accounts are not set up yet.');
	let sent = $state(false);

	async function send() {
		if (!supabase) return;
		busy = true;
		error = null;
		const res = await supabase.auth.resetPasswordForEmail(email.trim(), {
			redirectTo: new URL(resolve('/reset-password'), location.origin).href
		});
		busy = false;
		if (res.error) {
			error =
				res.error.status === 429
					? 'Too many requests. Please wait a few minutes and try again.'
					: 'Could not send the email. Check the address and try again.';
			return;
		}
		// Shown whether or not the address has an account, so this page
		// can't be used to find out who's signed up.
		sent = true;
	}
</script>

{#if sent}
	<div class="sent">
		<h2>Check your email</h2>
		<p>
			If <strong>{email.trim()}</strong> has an account, we've sent a link to reset your password. It
			can take a minute to arrive, so check your spam folder too.
		</p>
		<a href={resolve('/login')}>Back to login</a>
	</div>
{:else}
	<AuthForm submitLabel="Send reset link" {busy} {error} onsubmit={send}>
		<p class="intro">Enter your email and we'll send you a link to set a new password.</p>
		<label class="visually-hidden" for="email">Email</label>
		<input
			id="email"
			type="email"
			placeholder="Email"
			autocomplete="email"
			required
			bind:value={email}
		/>

		{#snippet footer()}
			Remembered it? <a href={resolve('/login')}>Log in</a>
		{/snippet}
	</AuthForm>
{/if}

<style>
	.intro {
		margin: 0;
		color: var(--text-muted);
		font-size: var(--fs-sm);
		text-align: center;
	}
	.sent {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--sp-3);
		padding: var(--sp-5);
		text-align: center;
	}
	h2,
	p {
		margin: 0;
	}
	a {
		color: var(--accent);
		font-weight: 600;
	}
</style>
