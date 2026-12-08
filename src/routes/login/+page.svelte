<script lang="ts">
	import { enhance } from '$app/forms';
	import AuthShell from '#lib/components/AuthShell.svelte';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const registerHref = $derived(data.next ? `/register?next=${encodeURIComponent(data.next)}` : '/register');

	function carryEmail(event: MouseEvent & { currentTarget: EventTarget & HTMLAnchorElement }) {
		const formEl = event.currentTarget.closest('form');
		const field = formEl instanceof HTMLFormElement ? formEl.elements.namedItem('email') : null;
		const value = field instanceof HTMLInputElement ? field.value.trim() : '';
		event.currentTarget.href =
			value && value.length <= 120 ? `/login/forgot?email=${encodeURIComponent(value)}` : '/login/forgot';
	}
</script>

<AuthShell role="patient" title="Sign in" intro="Use the email and password for your chart.">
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
		{#if data.next}
			<input type="hidden" name="next" value={data.next} />
		{/if}
		<label class="block text-sm font-semibold text-ink" for="email">Email</label>
		<input class="field" id="email" name="email" type="email" autocomplete="email" required value={form?.email ?? ''} />
		<label class="block pt-2 text-sm font-semibold text-ink" for="password">Password</label>
		<PasswordField id="password" name="password" autocomplete="current-password" required />
		<p class="text-right text-sm">
			<a class="inline-flex min-h-9 items-center font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/login/forgot" onclick={carryEmail}>
				Forgot password?
			</a>
		</p>
		{#if data.notice}<p class="text-sm text-brand">{data.notice}</p>{/if}
		{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
		<div class="pt-3">
			<button class="btn btn-block" type="submit" disabled={busy}>
				{busy ? 'Signing in…' : 'Sign in'}
			</button>
		</div>
	</form>
	{#snippet footer()}
		New here? <a class="font-semibold text-brand hover:underline" href={registerHref}>Create an account</a>
	{/snippet}
</AuthShell>
