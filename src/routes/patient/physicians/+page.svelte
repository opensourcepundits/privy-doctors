<script lang="ts">
	import { enhance } from '$app/forms';
	import AccessRequests from '#lib/components/AccessRequests.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let chosen = $state<Record<number, boolean>>({});
	let saved = $state('');

	function isOn(doctor: { id: number; status: string }) {
		return doctor.id in chosen ? chosen[doctor.id] : doctor.status === 'granted';
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/sharing">
		<Icon name="arrow_back" class="text-[18px]" />
		Sharing
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink lg:text-3xl">My physicians</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">
		Turn a switch off to close that clinician’s view of your record. Scanning your QR code, entering your access code, or turning the switch back on opens it again.
	</p>
</header>

<section class="cards-2 px-4 py-4 lg:px-0">
	{#if saved}
		<p class="span-2 rounded-lg bg-ink px-4 py-3 text-sm text-surface" role="status">{saved}</p>
	{/if}
	{#if form?.message}
		<p class="span-2 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg" role="alert">
			{form.message}
		</p>
	{/if}
	{#if data.requests.length}
		<div class="span-2 grid scroll-mt-16 gap-3" id="requests">
			<AccessRequests requests={data.requests} preview={data.preview} />
		</div>
	{/if}
	{#each data.physicians as doctor (doctor.id)}
		{@const on = isOn(doctor)}
		<article class="card flex items-center justify-between gap-4">
			<a class="min-w-0 hover:underline" href="/patient/doctors/{doctor.id}">
				<p class="font-semibold text-ink">{doctor.name}{doctor.credentials ? `, ${doctor.credentials}` : ''}</p>
				<p class="text-sm text-muted">{doctor.specialty} · {doctor.practice}</p>
				<p class="mt-2 text-sm {on ? 'text-success-fg' : 'text-muted'}">
					{on ? 'Can view your full history' : 'Record access is off'}
				</p>
			</a>
			{#if data.preview}
				<span class="relative mt-1 h-7 w-12 shrink-0 rounded-full {on ? 'bg-brand' : 'bg-line-strong'}" aria-hidden="true">
					<span class="absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow-sm {on ? 'left-5' : 'left-0.5'}"></span>
				</span>
			{:else}
				<form
					method="POST"
					action="?/access"
					use:enhance={() => {
						const next = !on;
						chosen[doctor.id] = next;
						return async ({ result, update }) => {
							if (result.type === 'success') {
								const name = String(result.data?.name ?? doctor.name);
								saved = next ? `Record access on for ${name}` : `Record access off for ${name}`;
								await update({ invalidateAll: false });
								return;
							}
							delete chosen[doctor.id];
							chosen = { ...chosen };
							await update();
						};
					}}
				>
					<input type="hidden" name="doctor_id" value={doctor.id} />
					<input type="hidden" name="allow" value={on ? 'no' : 'yes'} />
					<button
						class="inline-flex min-h-9 shrink-0 items-center justify-center rounded-full pointer-coarse:min-h-11"
						type="submit"
						role="switch"
						aria-checked={on}
						aria-label={on ? `Turn off record access for ${doctor.name}` : `Turn on record access for ${doctor.name}`}
					>
						<span class="relative block h-8 w-14 rounded-full transition-colors motion-reduce:transition-none {on ? 'bg-brand' : 'bg-line-strong'}">
							<span class="absolute top-1 h-6 w-6 rounded-full bg-surface shadow-sm transition-all motion-reduce:transition-none {on ? 'left-7' : 'left-1'}"></span>
						</span>
					</button>
				</form>
			{/if}
		</article>
	{:else}
		<p class="text-sm text-muted">No clinician has access yet. Your QR code and access code are on your Sharing tab.</p>
	{/each}
</section>
