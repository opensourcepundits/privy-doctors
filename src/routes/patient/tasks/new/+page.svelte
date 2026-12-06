<script lang="ts">
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import { liveDay } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const activeToday = $derived(browser ? liveDay() : data.today);
</script>

<svelte:head>
	<title>Start tracking task · careOS</title>
</svelte:head>

<header class="px-4 pt-5 lg:px-0">
	<a
		class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11"
		href={data.returnTo}
	>
		<Icon name="arrow_back" class="text-[18px]" />
		{data.fromMonitoring ? 'Back to My tracking' : 'Back to To do'}
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink lg:text-3xl">Start a tracking task</h1>
	<p class="mt-1 max-w-xl text-sm text-muted">
		Pick what you are tracking, then confirm how often and how long. You can edit or pause it anytime.
	</p>
</header>

<section class="mx-4 max-w-2xl py-4 pb-10 lg:mx-0">
	{#if data.preview}
		<article class="card space-y-3">
			<p class="text-sm text-muted">
				You are viewing the patient portal in preview mode. Switch back to the clinic to create clinician-ordered plans.
			</p>
			<a class="btn-sm-line" href={data.returnTo}>
				<Icon name="arrow_back" class="text-[16px]" />
				Return
			</a>
		</article>
	{:else}
		<MonitoringPlanBuilder
			action={data.fromMonitoring ? '?/createMonitoring&from=monitoring' : '?/createMonitoring'}
			today={activeToday}
			role="patient"
			submitLabel="Start tracking task"
			message={form && 'message' in form && typeof form.message === 'string' ? form.message : ''}
			oncancel={() => void goto(data.returnTo)}
		/>
	{/if}
</section>
