<script lang="ts">
	import { enhance } from '$app/forms';
	import PasswordField from '#lib/components/PasswordField.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const preview = $derived(data.preview);
	const visits = $derived(
		!preview
			? ''
			: preview.consultations === 1
				? '1 consultation will be on your timeline, including any earlier visit recorded with this NIC or passport.'
				: preview.consultations > 1
					? `${preview.consultations} consultations will be on your timeline, including earlier visits recorded with this NIC or passport.`
					: 'Your clinic chart will be ready when you finish signing up.'
	);
</script>

<main class="scheme-patient flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
	<div class="w-full max-w-[480px] rounded-xl border border-line bg-surface px-6 py-8 shadow-lg lg:px-10 lg:py-10">
		<p class="kicker text-brand">Patient portal</p>
		<h1 class="display mt-2 text-3xl font-bold text-ink">Finish your account</h1>
		{#if !preview}
			<p class="mt-2 text-sm text-muted">This link is no longer valid. If you already created an account, sign in.</p>
			<p class="mt-6 text-sm text-muted">
				<a class="font-semibold text-brand hover:underline" href="/login">Sign in</a>
			</p>
		{:else}
			<p class="mt-2 text-sm text-muted">
				This chart is for {preview.firstName} {preview.lastName}{preview.dob ? `, born ${formatDate(preview.dob)}` : ''}. {visits}
			</p>
			{#if data.signedIn}
				<p class="mt-6 text-sm text-danger-fg" role="alert">Sign out of the current account, then open this link again.</p>
			{:else}
				<form
					method="POST"
					class="mt-8 space-y-3"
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
					<div>
						<label class="block text-sm font-semibold text-ink" for="email">Email</label>
						<input class="field mt-1" id="email" name="email" type="email" autocomplete="email" required value={form?.email ?? ''} />
					</div>
					<div>
						<label class="block text-sm font-semibold text-ink" for="password">Password</label>
						<PasswordField
							class="mt-1"
							id="password"
							name="password"
							autocomplete="new-password"
							minlength={8}
							required
							describedBy="join-password-hint"
						/>
						<p class="mt-1 text-xs text-muted" id="join-password-hint">At least 8 characters.</p>
					</div>
					<label class="block text-sm font-semibold text-ink" for="nic">
						NIC
						<input class="field mt-1" id="nic" name="nic" autocomplete="off" value={form?.nic ?? preview.nic} required={Boolean(preview.nic)} />
					</label>
					<label class="block text-sm font-semibold text-ink" for="passport">
						Passport number
						<input class="field mt-1" id="passport" name="passport" autocomplete="off" value={form?.passport ?? preview.passport} required={Boolean(preview.passport)} />
					</label>
					<div>
						<label class="block text-sm font-semibold text-ink" for="phone">
							Phone <span class="font-normal text-muted">(optional)</span>
						</label>
						<input class="field mt-1" id="phone" name="phone" type="tel" autocomplete="tel" value={form?.phone ?? preview.phone} />
					</div>
					{#if form?.message}<p class="text-sm text-danger-fg" role="alert">{form.message}</p>{/if}
					<div class="pt-1">
						<button class="btn btn-block" type="submit" disabled={busy}>
							{busy ? 'Creating account…' : 'Create account'}
						</button>
					</div>
				</form>
			{/if}
			<p class="mt-6 text-sm text-muted">
				Already finished this step? <a class="font-semibold text-brand hover:underline" href="/login">Sign in</a>
			</p>
		{/if}
	</div>
</main>
