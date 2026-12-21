<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { formatDate, formatTime } from '#lib/format';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const patient = $derived(data.patient);
	let generatingCode = $state(false);
	let censored = $state(false);

	const privacyLinks = $derived([
		{ href: '/patient/physicians', icon: 'stethoscope', label: 'My physicians', detail: 'Control clinician chart access' },
		{ href: '/patient/circle', icon: 'diversity_3', label: 'My circle', detail: 'Trusted caregivers & family access' },
		...(!data.preview
			? [{ href: '/demo?from=/patient/sharing', icon: 'play_circle', label: 'Feature walkthrough', detail: 'Explore patient portal guides' }]
			: [])
	]);

	onMount(() => {
		censored = localStorage.getItem('careos-profile-censor') === '1';
	});

	function toggleCensor() {
		censored = !censored;
		localStorage.setItem('careos-profile-censor', censored ? '1' : '0');
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="min-w-0">
			<h1 class="display text-2xl font-bold text-ink lg:text-3xl">Sharing</h1>
			<p class="mt-1 max-w-2xl text-sm text-muted">
				Manage who can open your medical record, connect trusted family in My circle, or share your check-in code at the clinic.
			</p>
		</div>
		<button
			class={[
				'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
				censored
					? 'border-brand bg-brand-wash text-brand-strong'
					: 'border-field-border bg-surface text-ink-secondary hover:border-brand hover:bg-brand-wash hover:text-brand'
			]}
			type="button"
			aria-pressed={censored}
			onclick={toggleCensor}
		>
			<Icon name={censored ? 'visibility_off' : 'visibility'} class="text-[18px]" />
			{censored ? 'Show screen' : 'Hide screen'}
		</button>
	</div>
</header>

<section class="cards-2 px-4 py-4 text-sm lg:items-start lg:px-0">
	<nav class="card span-2 overflow-hidden p-0" aria-labelledby="dir-privacy-heading">
		<div class="border-b border-line px-4 py-3.5">
			<h2 id="dir-privacy-heading" class="display text-base font-semibold text-ink">Privacy &amp; sharing</h2>
			<p class="mt-0.5 text-xs text-muted">
				{data.preview ? 'Physicians and My circle' : 'Physicians, My circle, and walkthrough'}
			</p>
		</div>
		<ul class="divide-y divide-line">
			{#each privacyLinks as item (item.href)}
				<li>
					<a
						class="flex min-h-12 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-subtle pointer-coarse:min-h-12"
						href={item.href}
					>
						<div class="flex min-w-0 items-center gap-3">
							<Icon name={item.icon} class="shrink-0 text-[20px] text-brand" />
							<div class="min-w-0">
								<p class="font-semibold text-ink">{item.label}</p>
								<p class="text-xs text-muted">{item.detail}</p>
							</div>
						</div>
						<Icon name="chevron_right" class="shrink-0 text-[20px] text-muted" />
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<article class="card span-2" aria-labelledby="check-in-heading">
		<div class="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
			<div class="min-w-0">
				<h2 id="check-in-heading" class="display text-base font-semibold text-ink">Clinic check-in &amp; record access</h2>
				<p class="mt-0.5 text-xs text-muted">QR code and one-time code for clinicians or My circle.</p>
			</div>
			{#await data.pass then pass}
				{#if pass.code && !censored}
					<Badge tone="brand">Code active</Badge>
				{/if}
			{:catch}
				<!-- Pass failed to load; error state shown below -->
			{/await}
		</div>

		<div class="pt-4">
			{#await data.pass}
				<p class="text-muted">
					Show this code at reception, to a clinician, or to someone adding you to My circle. Scanning it for clinic care adds them to My physicians and opens your full history.
				</p>
				<div class="mt-4"><Skeleton count={1} /></div>
			{:then pass}
				<div class="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
					<div class="min-w-0 flex-1">
						<p class="max-w-xl text-muted">
							Show this code at reception, to a clinician, or to someone adding you to My circle. Scanning it for clinic care adds them to My physicians and opens your full history. You are notified when that happens.
						</p>

						{#if !data.preview}
							<div class="mt-4 rounded-lg border border-line bg-surface-subtle p-3.5">
								{#if censored && pass.code}
									<p class="text-xs font-medium text-muted">One-time access code</p>
									<p class="nums mt-1 font-mono text-2xl font-semibold tracking-widest text-ink">••••••</p>
								{:else if pass.code}
									<p class="text-xs font-medium text-muted">One-time access code</p>
									<p class="nums mt-1 font-mono text-2xl font-semibold tracking-widest text-ink">{pass.code.code}</p>
									<p class="mt-1 text-xs text-muted">
										Expires {formatDate(pass.code.expires_at)} · {formatTime(pass.code.expires_at)}. Works once.
									</p>
								{:else}
									<p class="text-sm text-muted">
										If a camera is not available, generate a one-time code to type instead. It expires in 24 hours.
									</p>
								{/if}

								<form
									class="mt-3"
									method="POST"
									action="?/code"
									use:enhance={() => {
										generatingCode = true;
										return async ({ update }) => {
											generatingCode = false;
											await update();
										};
									}}
								>
									<button class="btn-sm" type="submit" disabled={generatingCode}>
										{generatingCode ? 'Generating…' : pass.code ? 'Generate a new code' : 'Generate code'}
									</button>
								</form>
								{#if pass.code}
									<p class="mt-2 text-xs text-muted">Generating a new code replaces the one above.</p>
								{/if}
							</div>
						{/if}
					</div>

					<div class="shrink-0 self-center sm:self-start">
						{#if censored}
							<p class="grid h-48 w-48 place-items-center rounded-lg border border-line bg-surface-subtle text-center text-sm text-muted">
								Hidden on this screen
							</p>
						{:else if pass.qr}
							<img
								class="h-48 w-48 rounded-lg border border-line bg-surface p-2"
								src={pass.qr}
								width="192"
								height="192"
								loading="lazy"
								decoding="async"
								alt="QR code for {patient.first_name} {patient.last_name}'s medical record"
							/>
						{/if}
					</div>
				</div>
			{:catch}
				<p class="text-sm text-muted">Could not load your check-in QR code right now. Refresh the page to try again.</p>
			{/await}
		</div>
	</article>
</section>
