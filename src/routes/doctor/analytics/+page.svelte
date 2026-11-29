<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { formatMinutes, practiceSpan, practiceSpans, summarizePractice } from '#lib/practice';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const visibleUrl = $derived(page.shallow?.url ?? page.url);
	const span = $derived(practiceSpan(visibleUrl.searchParams.get('span')));
	const index = $derived(Math.max(0, practiceSpans.findIndex((item) => item.id === span)));
	const selected = $derived(practiceSpans[index] ?? practiceSpans[1]);
	const windowLabel = $derived(summarizePractice([], [], span).window);

	function choose(next: string) {
		const params = new URLSearchParams(visibleUrl.search);
		if (next === 'month') params.delete('span');
		else params.set('span', next);
		const search = params.toString();
		goto(search ? `${visibleUrl.pathname}?${search}` : visibleUrl.pathname, { replace: true, shallow: true, reset: false });
	}

	function slide(event: Event) {
		const control = event.currentTarget;
		if (!(control instanceof HTMLInputElement)) return;
		const next = practiceSpans[Number(control.value)];
		if (next) choose(next.id);
	}

	function times(count: number) {
		return `${count} ${count === 1 ? 'time' : 'times'}`;
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Data</p>
	<h1 class="display text-2xl font-bold">Practice data</h1>
	<p class="text-sm text-muted">Consultations, prescriptions, and time in clinic</p>
	<div class="action-row mt-4">
		<a class="btn" href="/doctor/analytics/patients">
			<span class="material-symbols-outlined text-lg">group</span>
			My patients
		</a>
	</div>
</header>

<section class="px-4 pt-4 lg:px-0" aria-labelledby="period-heading">
	<div class="card">
		<div class="flex items-end justify-between gap-3">
			<div>
				<p class="kicker" id="period-heading">Period</p>
				<p class="display text-lg font-semibold">{selected.label}</p>
			</div>
			<p class="nums text-sm text-muted">{windowLabel}</p>
		</div>
		<label class="mt-3 block">
			<span class="sr-only">Time period</span>
			<input
				class="period"
				type="range"
				min="0"
				max={practiceSpans.length - 1}
				step="1"
				value={index}
				aria-valuemin={0}
				aria-valuemax={practiceSpans.length - 1}
				aria-valuenow={index}
				aria-valuetext={selected.label}
				oninput={slide}
			/>
		</label>
		<div class="grid grid-cols-5 gap-1">
			{#each practiceSpans as item (item.id)}
				<button
					class="rounded-md px-0.5 py-1 text-center text-[11px] leading-tight font-semibold {item.id === span ? 'text-brand' : 'text-muted'}"
					type="button"
					aria-pressed={item.id === span}
					onclick={() => choose(item.id)}
				>
					{item.short}
				</button>
			{/each}
		</div>
	</div>
</section>

{#await data.activity}
	<div class="px-4 pt-4 lg:px-0">
		<Skeleton kind="stats" count={4} />
	</div>
{:then activity}
	{@const summary = summarizePractice(activity.visits, activity.scripts, span)}
	<section class="grid grid-cols-2 gap-3 px-4 pt-4 lg:grid-cols-4 lg:px-0">
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<span class="material-symbols-outlined text-base">stethoscope</span>
				Consultations
			</p>
			<p class="display nums mt-2 text-3xl font-bold">{summary.consultations}</p>
			<p class="text-xs text-muted">{summary.consultations === 1 ? 'Visit' : 'Visits'} in this period</p>
		</article>
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<span class="material-symbols-outlined text-base">medication</span>
				Most prescribed
			</p>
			<p class="display mt-2 line-clamp-3 text-xl leading-tight font-bold">{summary.top?.name ?? 'None yet'}</p>
			<p class="mt-1 text-xs text-muted">
				{#if summary.top}
					Prescribed {times(summary.top.count)}{summary.tied > 1 ? ' · tied' : ''}
				{:else}
					Nothing prescribed in this period
				{/if}
			</p>
		</article>
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<span class="material-symbols-outlined text-base">avg_pace</span>
				Average time
			</p>
			<p class="display nums mt-2 text-3xl font-bold">{formatMinutes(summary.average)}</p>
			<p class="text-xs text-muted">{summary.average == null ? 'No recorded length' : 'Per visit with a recorded length'}</p>
		</article>
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<span class="material-symbols-outlined text-base">schedule</span>
				Total time
			</p>
			<p class="display nums mt-2 text-3xl font-bold">{formatMinutes(summary.total)}</p>
			<p class="text-xs text-muted">
				{#if summary.total == null}
					No recorded length
				{:else if summary.timed < summary.consultations}
					From {summary.timed} of {summary.consultations} visits
				{:else}
					Across every visit in this period
				{/if}
			</p>
		</article>
	</section>

	{#if summary.ranked.length}
		<section class="px-4 pt-6 pb-8 lg:px-0" aria-labelledby="medicines-heading">
			<div class="mb-3 flex items-end justify-between gap-3">
				<h2 id="medicines-heading" class="display text-lg font-semibold">Prescribed medicines</h2>
				<p class="nums text-sm text-muted">{summary.ranked.length} {summary.ranked.length === 1 ? 'medicine' : 'medicines'}</p>
			</div>
			<div class="card space-y-3">
				{#each summary.ranked as medicine (medicine.key)}
					<div>
						<div class="mb-1 flex justify-between gap-3 text-sm">
							<span class="min-w-0 truncate font-medium">{medicine.name}</span>
							<span class="nums shrink-0 text-muted">{times(medicine.count)}</span>
						</div>
						<div class="h-2 overflow-hidden rounded-full bg-brand-soft">
							<div class="h-2 rounded-full bg-brand" style:width="{medicine.share}%"></div>
						</div>
					</div>
				{/each}
			</div>
		</section>
	{/if}
{:catch}
	<p class="px-4 pt-4 text-sm text-muted lg:px-0">The practice figures could not be loaded.</p>
{/await}

<style>
	.period {
		width: 100%;
		height: 1.75rem;
		margin: 0;
		appearance: none;
		background: transparent;
		cursor: pointer;
	}

	.period:focus-visible {
		outline: 2px solid var(--color-brand);
		outline-offset: 2px;
	}

	.period::-webkit-slider-runnable-track {
		height: 0.35rem;
		border-radius: 999px;
		background: var(--color-brand-soft);
	}

	.period::-webkit-slider-thumb {
		width: 1.15rem;
		height: 1.15rem;
		margin-top: -0.4rem;
		appearance: none;
		border: 2px solid white;
		border-radius: 999px;
		background: var(--color-brand);
		box-shadow: 0 0 0 1px var(--color-brand);
	}

	.period::-moz-range-track {
		height: 0.35rem;
		border: 0;
		border-radius: 999px;
		background: var(--color-brand-soft);
	}

	.period::-moz-range-thumb {
		width: 1.15rem;
		height: 1.15rem;
		border: 2px solid white;
		border-radius: 999px;
		background: var(--color-brand);
		box-shadow: 0 0 0 1px var(--color-brand);
	}
</style>
