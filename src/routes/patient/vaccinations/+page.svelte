<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import VaxxList from '#lib/components/VaxxList.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let proofName = $state('');
	let adding = $derived(Boolean(form?.message));
	let submitting = $state(false);
</script>

<header class="px-4 pt-6 lg:px-0">
	<a
		class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11"
		href={data.circle ? '/patient/history?view=vaccinations' : '/patient/profile'}
	>
		<Icon name="arrow_back" class="text-[18px]" />
		{data.circle ? 'Timeline' : 'Profile'}
	</a>
	<div class="mt-1 flex items-center gap-2">
		<Icon name="vaccines" class="text-brand" />
		<h1 class="display text-2xl font-bold text-ink lg:text-3xl">Vaccination card</h1>
	</div>
	<p class="mt-1 max-w-2xl text-sm text-muted">
		Vaccinations given in clinic, ordered by a physician and then recorded, or added by you. A photo of the record is optional.
	</p>
</header>

{#await data.card}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={3} /></div>
{:then card}
	{#if !data.circle}
		<div class="mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 lg:mx-0 lg:max-w-xl">
			<div>
				<p class="text-sm font-semibold text-ink">{adding ? 'Add a vaccination' : 'Vaccinations done'}</p>
				<p class="text-xs text-muted">{adding ? 'Record a dose you received elsewhere.' : `${card.vaccinations.length} on this card`}</p>
			</div>
			<button
				class="inline-flex min-h-9 shrink-0 items-center justify-center rounded-full pointer-coarse:min-h-11"
				type="button"
				role="switch"
				aria-checked={adding}
				aria-label={adding ? 'Show vaccinations done' : 'Add a vaccination'}
				onclick={() => (adding = !adding)}
			>
				<span class="relative block h-7 w-12 rounded-full transition-colors motion-reduce:transition-none {adding ? 'bg-brand' : 'bg-line-strong'}">
					<span class="absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow-sm transition-all motion-reduce:transition-none {adding ? 'left-5' : 'left-0.5'}"></span>
				</span>
			</button>
		</div>
	{/if}

	{#if !adding}
		<section class="space-y-3 px-4 py-4 lg:px-0">
			<p class="text-sm font-semibold text-ink">All vaccinations done</p>
			<VaxxList shots={card.vaccinations} removable={!card.preview} />
		</section>
	{:else}
		<section class="mx-4 max-w-xl py-4 lg:mx-0">
			{#if card.preview}
				<article class="card text-sm text-ink-secondary">A vaccination is added when the patient is signed in.</article>
			{:else}
				<form
					class="card space-y-3"
					method="POST"
					action="?/report"
					enctype="multipart/form-data"
					use:enhance={() => {
						submitting = true;
						return async ({ result, update }) => {
							submitting = false;
							if (result.type === 'redirect' || result.type === 'success') {
								proofName = '';
								adding = false;
							}
							await update();
						};
					}}
				>
					<h2 class="display text-lg font-semibold text-ink">Add a vaccination</h2>
					<p class="text-sm text-muted">Use this when you received a vaccination outside a consultation here.</p>
					{#if form?.message}
						<p class="text-sm text-danger-fg" role="alert">{form.message}</p>
					{/if}
					<label class="block text-sm font-semibold text-ink" for="vax-name">
						Vaccination
						<input class="field mt-1" id="vax-name" name="name" required maxlength="120" autocomplete="off" value={form?.name ?? ''} placeholder="Influenza, COVID-19, Tdap" />
					</label>
					<div class="block">
						<label class="block text-sm font-semibold text-ink" for="vax-date">Date given</label>
						<DatePicker class="mt-1" id="vax-date" name="given_on" required max={data.today} value={form?.givenOn ?? data.today} />
					</div>
					<label class="block text-sm font-semibold text-ink" for="vax-site">
						Site <span class="font-normal text-muted">(optional)</span>
						<input class="field mt-1" id="vax-site" name="site" maxlength="80" autocomplete="off" value={form?.site ?? ''} placeholder="Left deltoid" />
					</label>
					<label class="block text-sm font-semibold text-ink" for="vax-lot">
						Lot <span class="font-normal text-muted">(optional)</span>
						<input class="field mt-1" id="vax-lot" name="lot" maxlength="40" autocomplete="off" value={form?.lot ?? ''} />
					</label>
					<label class="block text-sm font-semibold text-ink" for="vax-note">
						Note <span class="font-normal text-muted">(optional)</span>
						<input class="field mt-1" id="vax-note" name="note" maxlength="500" autocomplete="off" value={form?.note ?? ''} placeholder="Pharmacy, clinic, or anything else to remember" />
					</label>
					<div>
						<p class="text-sm font-semibold text-ink">
							Photo of the record <span class="font-normal text-muted">(optional)</span>
						</p>
						<label class="btn-line mt-1" for="vax-proof">Choose file</label>
						<input
							class="sr-only"
							id="vax-proof"
							name="proof"
							type="file"
							accept="image/jpeg,image/png,image/gif,image/webp"
							onchange={(event) => (proofName = event.currentTarget.files?.[0]?.name ?? '')}
						/>
						{#if proofName}<p class="mt-1 text-xs text-muted">{proofName}</p>{/if}
						<p class="mt-1 text-xs font-normal text-muted">JPEG, PNG, GIF, or WebP. 8 MB or smaller.</p>
					</div>
					<button class="btn" type="submit" disabled={submitting}>
						<Icon name="vaccines" class="text-lg" />
						{submitting ? 'Adding…' : 'Add to my card'}
					</button>
				</form>
			{/if}
		</section>
	{/if}
{:catch}
	<div class="px-4 py-4 lg:px-0">
		<article class="card flex flex-wrap items-center justify-between gap-3">
			<p class="text-sm text-muted">The vaccination card could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</article>
	</div>
{/await}
