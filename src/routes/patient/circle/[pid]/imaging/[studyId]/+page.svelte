<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import StudyViewer from '#lib/components/StudyViewer.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const vessels = $derived(data.study.vessels ?? []);
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/circle/{data.access.pid}?view=images">
		<Icon name="arrow_back" class="text-[18px]" />
		{data.access.name}
	</a>
	<p class="kicker mt-2">{data.study.added_by ? `Added by ${data.study.added_by}` : 'Clinically verified'} · {formatDate(data.study.performed_on)}</p>
	<h1 class="display text-2xl font-bold text-ink">{data.study.title}</h1>
	{#if data.study.facility}<p class="text-sm text-muted">{data.study.facility}</p>{/if}
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<StudyViewer title={data.study.title} image={data.study.image_path} report={data.study.report_path} caption={data.study.meta} />
	{#if data.study.radiologist}
		<p class="text-sm text-muted">Interpreted by <Mention text={data.study.radiologist} /></p>
	{/if}
	{#if data.study.patient_quote}
		<blockquote class="card text-sm text-ink-secondary">“{data.study.patient_quote}”</blockquote>
	{/if}
	{#if data.study.calcium_score != null}
		<article class="card">
			<p class="kicker">Agatston calcium score</p>
			<p class="display nums text-4xl font-bold text-ink">{data.study.calcium_score}</p>
			<p class="text-sm text-ink-secondary">1–99 is mild. Scores under 100 are a favorable long-term outlook.</p>
		</article>
	{/if}
	{#each vessels as vessel (vessel.name)}
		<article class="card">
			<p class="font-semibold text-ink">{vessel.name}</p>
			<p class="text-sm text-brand">{vessel.status}</p>
			<p class="text-sm text-ink-secondary">{vessel.note}</p>
		</article>
	{/each}
	{#if data.study.impression || data.study.outlook}
		<article class="card text-sm">
			<p class="font-semibold text-ink">What this means</p>
			{#if data.study.impression}<p class="mt-2 text-ink-secondary">{data.study.impression}</p>{/if}
			{#if data.study.outlook}<p class="mt-2 text-ink-secondary">{data.study.outlook}</p>{/if}
		</article>
	{/if}
</section>
