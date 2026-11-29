<script lang="ts">
	import AuthShell from '#lib/components/AuthShell.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<AuthShell role="patient" title="Reset your password" intro="Enter the email on your account. If it matches, we send a link that expires in 10 minutes.">
	{#if form?.sent}
		<p class="text-sm">If an account uses that email, a reset link is on its way. It expires in 10 minutes.</p>
		{#if form.devLink}
			<p class="mt-3 text-sm text-muted">Email is not set up on this server. Open this reset link:</p>
			<p class="mt-2 break-all text-sm"><a class="font-semibold text-brand" href={form.devLink}>{form.devLink}</a></p>
		{/if}
	{:else}
		<form method="POST" class="space-y-2">
			<label class="block text-sm font-semibold" for="email">Email</label>
			<input class="field" id="email" name="email" type="email" autocomplete="email" required value={form?.email ?? data.email} />
			{#if form?.message}<p class="text-sm text-red-700" role="alert">{form.message}</p>{/if}
			<div class="pt-3"><button class="btn btn-block" type="submit">Send reset link</button></div>
		</form>
	{/if}
	{#snippet footer()}
		<a class="font-semibold text-brand" href="/login">Back to sign in</a>
	{/snippet}
</AuthShell>
