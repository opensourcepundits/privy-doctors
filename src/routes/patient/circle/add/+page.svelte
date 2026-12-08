<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let treatmentOngoing = $state(false);
	let addingTreatment = $state(false);
	let addingScan = $state(false);
	const ownerName = $derived(`${data.patient.first_name} ${data.patient.last_name}`.trim());
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		Chart
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink">Add to {ownerName}&rsquo;s chart</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">
		Items you add are tagged as added by you. {ownerName} can review or remove them at any time.
	</p>
</header>

<section class="grid items-start gap-6 px-4 py-4 pb-8 lg:grid-cols-2 lg:px-0">
	{#if form?.message}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:col-span-2" role="alert">
			{form.message}
		</p>
	{/if}

	<form
		class="card space-y-3"
		method="POST"
		action="?/treatment"
		use:enhance={() => {
			addingTreatment = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					addingTreatment = false;
				}
			};
		}}
	>
		<div>
			<h2 class="display text-base font-semibold text-ink">Add a treatment</h2>
			<p class="mt-0.5 text-xs text-muted">Record a medication, therapy, or care routine for {ownerName}.</p>
		</div>
		<label class="block text-sm font-semibold text-ink" for="circle-treatment-title">
			Treatment
			<input id="circle-treatment-title" class="field mt-1" name="title" required maxlength="120" placeholder="Treatment" />
		</label>
		<div class="block">
			<label class="block text-sm font-semibold text-ink" for="circle-treatment-started">Started</label>
			<DatePicker id="circle-treatment-started" class="mt-1" name="occurred_on" required max={data.today} value={data.today} />
		</div>
		<label class="flex min-h-9 items-center gap-2 text-sm font-semibold text-ink pointer-coarse:min-h-11">
			<input type="checkbox" name="ongoing" value="yes" bind:checked={treatmentOngoing} />
			It is still going on
		</label>
		{#if !treatmentOngoing}
			<div class="block">
				<label class="block text-sm font-semibold text-ink" for="circle-treatment-ended">Ended</label>
				<DatePicker id="circle-treatment-ended" class="mt-1" name="ended_on" required max={data.today} />
			</div>
		{/if}
		<label class="block text-sm font-semibold text-ink" for="circle-treatment-notes">
			Notes <span class="font-normal text-muted">(optional)</span>
			<textarea id="circle-treatment-notes" class="field mt-1" name="detail" maxlength="1000" placeholder="Anything a clinician should know"></textarea>
		</label>
		<button class="btn" type="submit" disabled={addingTreatment}>
			{addingTreatment ? 'Adding treatment…' : 'Add treatment'}
		</button>
	</form>

	<form
		class="card space-y-3"
		method="POST"
		action="?/scan"
		enctype="multipart/form-data"
		use:enhance={() => {
			addingScan = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					addingScan = false;
				}
			};
		}}
	>
		<div>
			<h2 class="display text-base font-semibold text-ink">Add a scan</h2>
			<p class="mt-0.5 text-xs text-muted">Upload an imaging scan or PDF report to {ownerName}&rsquo;s timeline.</p>
		</div>
		<label class="block text-sm font-semibold text-ink" for="circle-scan-title">
			Scan name
			<input id="circle-scan-title" class="field mt-1" name="title" required maxlength="120" placeholder="Scan name" />
		</label>
		<div class="block">
			<label class="block text-sm font-semibold text-ink" for="circle-scan-date">Date performed</label>
			<DatePicker id="circle-scan-date" class="mt-1" name="performed_on" required max={data.today} value={data.today} />
		</div>
		<label class="block text-sm font-semibold text-ink" for="circle-scan-file">
			Scan file (image or PDF)
			<input
				id="circle-scan-file"
				class="mt-1 block w-full text-sm text-ink-secondary file:mr-3 file:rounded-md file:border file:border-field-border file:bg-surface file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink hover:file:border-brand"
				name="file"
				type="file"
				required
				accept="image/jpeg,image/png,image/gif,image/webp,application/pdf,.pdf"
			/>
		</label>
		<button class="btn" type="submit" disabled={addingScan}>
			{addingScan ? 'Adding scan…' : 'Add scan'}
		</button>
	</form>
</section>
