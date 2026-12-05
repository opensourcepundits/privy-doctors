<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
</script>

<AuthShell role="doctor" title="Reset your password" intro="Enter the email on your clinic account. If it matches, we send a link that expires in 10 minutes.">
	{#if form?.sent}
		<p class="text-sm text-ink">If an account uses that email, a reset link is on its way. It expires in 10 minutes.</p>
		{#if form.devLink}
			<p class="mt-3 text-sm text-muted">Email is not set up on this server. Open this reset link:</p>
			<p class="mt-2 break-all text-sm"><a class="font-semibold text-brand hover:underline" href={form.devLink}>{form.devLink}</a></p>
		{/if}
	{:else}
		<form
			method="POST"
			class="space-y-2"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					try {
						await update();
					} finally {
						busy = false;
					}
				};
			}}
		>
			<label class="block text-sm font-semibold text-ink" for="email">Clinic email</label>
			<input class="field" id="email" name="email" type="email" autocomplete="username" required value={form?.email ?? data.email} />
			{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
			<div class="pt-3">
				<button class="btn btn-block" type="submit" disabled={busy}>
					{busy ? 'Sending reset link…' : 'Send reset link'}
				</button>
			</div>
		</form>
	{/if}
	{#snippet footer()}
		<a class="font-semibold text-brand hover:underline" href="/doctors/login">Back to sign in</a>
	{/snippet}
</AuthShell>
