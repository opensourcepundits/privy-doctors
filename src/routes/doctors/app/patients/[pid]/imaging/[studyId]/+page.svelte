<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import StudyViewer from '#lib/components/StudyViewer.svelte';
	import { formatDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const vessels = $derived((data.study.vessels ?? []) as Array<{ name: string; status: string; note: string }>);
</script>

<header class="px-4 pt-5 lg:px-0">
	<a
		class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11"
		href="/doctors/app/patients/{data.patient.pid}?tab=images"
	>
		<Icon name="arrow_back" class="text-base" />
		Back to images
	</a>
	<p class="kicker mt-3">{data.study.status} · {formatDate(data.study.performed_on as Date | string | null)}</p>
	<h1 class="display text-2xl font-bold text-ink">{data.study.title}</h1>
	<p class="text-sm text-muted">{data.patient.first_name} {data.patient.last_name} · {data.patient.pid}</p>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<StudyViewer
		title={String(data.study.title ?? '')}
		image={data.study.image_path}
		report={typeof data.study.report_path === 'string' ? data.study.report_path : null}
		caption={typeof data.study.meta === 'string' ? data.study.meta : ''}
	/>
	<article class="card text-sm text-ink">
		<p>{data.study.facility}</p>
		{#if data.study.equipment}<p class="text-muted">{data.study.equipment}</p>{/if}
		{#if data.study.radiologist}<p class="mt-2">Interpreting physician: {data.study.radiologist}</p>{/if}
		{#if data.study.protocol}<p>Protocol: {data.study.protocol}</p>{/if}
		<p class="mt-2">{data.study.meta}</p>
	</article>
	{#if data.study.calcium_score != null}
		<article class="card">
			<p class="kicker">Agatston calcium score</p>
			<p class="display nums text-4xl font-bold text-ink">{data.study.calcium_score}</p>
			<p class="text-sm text-muted">Mild calcification · CAD-RADS 1</p>
			<div class="mt-3 h-2 rounded-full bg-brand-soft">
				<div class="h-2 rounded-full bg-warning-fg" style="width: 18%"></div>
			</div>
		</article>
	{/if}
	{#each vessels as vessel (vessel.name)}
		<article class="card">
			<p class="font-semibold text-ink">{vessel.name}</p>
			<p class="text-sm text-brand">{vessel.status}</p>
			<p class="mt-1 text-sm text-ink-secondary">{vessel.note}</p>
		</article>
	{/each}
	<article class="card">
		<p class="font-semibold text-ink">Official impression</p>
		<p class="mt-2 text-sm whitespace-pre-wrap text-ink-secondary">{data.study.impression}</p>
	</article>
</section>
