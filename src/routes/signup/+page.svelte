<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AuthForm from '#lib/components/AuthForm.svelte';
	import { supabase } from '#lib/supabase.ts';

	let email = $state('');
	let username = $state('');
	let password = $state('');
	let confirm = $state('');
	let busy = $state(false);
	let error = $state<string | null>(supabase ? null : 'Accounts are not set up yet.');
	let checkEmail = $state(false);

	function validate() {
		if (!/^[A-Za-z0-9_.]{3,20}$/.test(username))
			return 'Username must be 3–20 letters, numbers, dots or underscores.';
		if (password.length < 6) return 'Password must be at least 6 characters.';
		if (password !== confirm) return "Passwords don't match.";
		return null;
	}

	async function createAccount() {
		if (!supabase) return;
		error = validate();
		if (error) return;

		busy = true;
		const res = await supabase.auth.signUp({
			email: email.trim(),
			password,
			options: { data: { username } }
		});
		busy = false;

		if (res.error) {
			// The profile insert fails when the username is taken (unique index in schema.sql).
			error = /database error/i.test(res.error.message)
				? 'That username is taken.'
				: res.error.message;
			return;
		}
		// With email confirmation on (Supabase's default) there is no session until the link is clicked.
		if (res.data.session) await goto(resolve('/profile'), { replaceState: true });
		else checkEmail = true;
	}
</script>

{#if checkEmail}
	<div class="sent">
		<h2>Check your email</h2>
		<p>We sent a confirmation link to <strong>{email}</strong>. Open it, then log in.</p>
		<a href={resolve('/login')}>Go to login</a>
	</div>
{:else}
	<AuthForm submitLabel="Create Account" {busy} {error} onsubmit={createAccount}>
		<label class="visually-hidden" for="email">Email</label>
		<input
			id="email"
			type="email"
			placeholder="Email"
			autocomplete="email"
			required
			bind:value={email}
		/>
		<label class="visually-hidden" for="username">Username</label>
		<input
			id="username"
			placeholder="Username"
			autocomplete="username"
			autocapitalize="none"
			required
			bind:value={username}
		/>
		<label class="visually-hidden" for="password">Password</label>
		<input
			id="password"
			type="password"
			placeholder="Password"
			autocomplete="new-password"
			required
			bind:value={password}
		/>
		<label class="visually-hidden" for="confirm">Confirm Password</label>
		<input
			id="confirm"
			type="password"
			placeholder="Confirm Password"
			autocomplete="new-password"
			required
			bind:value={confirm}
		/>

		{#snippet footer()}
			Already have an account? <a href={resolve('/login')}>Log in</a>
		{/snippet}
	</AuthForm>
{/if}

<style>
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
