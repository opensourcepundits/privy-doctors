<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import StudyViewer from '#lib/components/StudyViewer.svelte';
	import { formatDate, gaugePercent } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let acknowledging = $state(false);
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctor/patients/{data.patient.pid}?tab=labs">
		<Icon name="arrow_back" class="text-base" />
		Back to labs
	</a>
	<p class="kicker mt-3">{formatDate(data.lab.collected_on)} · {data.patient.first_name} {data.patient.last_name}</p>
	<h1 class="display text-2xl font-bold text-ink">{data.lab.name}</h1>
	<p class="text-sm text-muted">{data.lab.facility} · {data.lab.panel_id}</p>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<StudyViewer title={data.lab.name} report={data.lab.report_path} caption={data.lab.panel_id} />
	<article class="card text-sm text-ink">
		<p class="font-semibold">Ordering physician</p>
		<p><Mention text={data.lab.ordering_md} /></p>
		<p class="mt-2 text-muted">{data.lab.specimen}</p>
		<p class="mt-3 text-ink-secondary">{data.lab.note}</p>
	</article>
	{#each data.lab.results as result (result.name)}
		{@const value = Number(result.value_num)}
		{@const low = Number(result.ref_low)}
		{@const high = Number(result.ref_high)}
		<article class="card">
			<div class="flex items-start justify-between gap-3">
				<div>
					<p class="font-semibold text-ink">{result.name}</p>
					<p class="text-xs text-muted">{result.detail}</p>
				</div>
				<p class="text-right text-sm font-semibold text-success-fg">{result.flag}</p>
			</div>
			<p class="display nums mt-2 text-2xl font-bold text-ink">{result.value_text ?? result.value_num} <span class="text-base font-medium text-muted">{result.unit}</span></p>
			{#if result.ref_low != null && result.ref_high != null && result.value_num != null}
				<p class="text-xs text-muted">Ref {result.ref_low} – {result.ref_high}</p>
				<div class="mt-2 h-2 rounded-full bg-brand-soft">
					<div class="h-2 rounded-full bg-brand-accent" style="width: {gaugePercent(value, low, high)}%"></div>
				</div>
			{/if}
		</article>
	{/each}
	{#if form?.acknowledged || data.lab.acknowledged}
		<p class="rounded-xl border border-success-border bg-success-soft px-3 py-2 text-sm text-success-fg" role="status">Report signed and acknowledged.</p>
	{:else}
		<form
			method="POST"
			action="?/acknowledge"
			use:enhance={() => {
				acknowledging = true;
				return async ({ update }) => {
					acknowledging = false;
					await update();
				};
			}}
		>
			<button class="btn" type="submit" disabled={acknowledging}>
				{acknowledging ? 'Signing…' : 'Sign and acknowledge report'}
			</button>
		</form>
	{/if}
</section>
