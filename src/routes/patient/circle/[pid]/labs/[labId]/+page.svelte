<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import StudyViewer from '#lib/components/StudyViewer.svelte';
	import { formatDate, gaugePercent } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/circle/{data.access.pid}?view=diagnostics">
		<Icon name="arrow_back" class="text-[18px]" />
		{data.access.name}
	</a>
	<p class="kicker mt-2">{formatDate(data.lab.collected_on)} · {data.lab.facility}</p>
	<h1 class="display text-2xl font-bold text-ink">{data.lab.name}</h1>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<StudyViewer title={data.lab.name} report={data.lab.report_path} caption={data.lab.panel_id} />
	<article class="card text-sm">
		<p class="font-semibold text-ink">Ordering physician</p>
		<p class="text-ink-secondary"><Mention text={data.lab.ordering_md} /></p>
		{#if data.lab.specimen}<p class="mt-2 text-muted">{data.lab.specimen}</p>{/if}
		{#if data.lab.note}<p class="mt-3 text-ink-secondary">{data.lab.note}</p>{/if}
	</article>
	{#each data.lab.results as result (result.id ?? result.name)}
		{@const value = Number(result.value_num)}
		{@const low = Number(result.ref_low)}
		{@const high = Number(result.ref_high)}
		<article class="card">
			<p class="font-semibold text-ink">{result.name}</p>
			<p class="display nums mt-1 text-2xl font-bold text-ink">
				{result.value_text ?? result.value_num}
				<span class="text-base font-medium text-muted">{result.unit}</span>
			</p>
			<p class="text-sm text-success-fg">{result.flag}</p>
			{#if result.ref_low != null && result.ref_high != null && result.value_num != null}
				<p class="nums text-xs text-muted">Ref {result.ref_low} – {result.ref_high}</p>
				<div class="mt-2 h-2 rounded-full bg-brand-soft">
					<div class="h-2 rounded-full bg-brand-accent" style="width: {gaugePercent(value, low, high)}%"></div>
				</div>
			{/if}
		</article>
	{/each}
</section>
