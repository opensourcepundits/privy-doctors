<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import PatientAccessDialog from '#lib/components/PatientAccessDialog.svelte';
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

	function move(event: KeyboardEvent) {
		const direction =
			event.key === 'ArrowRight' || event.key === 'ArrowDown'
				? 1
				: event.key === 'ArrowLeft' || event.key === 'ArrowUp'
					? -1
					: event.key === 'Home'
						? -index
						: event.key === 'End'
							? practiceSpans.length - 1 - index
							: 0;
		if (!direction) return;
		event.preventDefault();
		const next = practiceSpans[index + direction];
		if (!next) return;
		choose(next.id);
		queueMicrotask(() => document.getElementById(`period-${next.id}`)?.focus());
	}

	function times(count: number) {
		return `${count} ${count === 1 ? 'time' : 'times'}`;
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Data</p>
	<h1 class="display text-2xl font-bold text-ink">Practice data</h1>
	<p class="text-sm text-muted">Consultations, prescriptions, and time in clinic</p>
	<div class="action-row mt-4">
		<a class="btn" href="/doctor/analytics/patients">
			<Icon name="group" class="text-lg" />
			My patients
		</a>
		<PatientAccessDialog variant="line" />
	</div>
</header>

<section class="px-4 pt-4 lg:px-0" aria-labelledby="period-heading">
	<div class="card">
		<div class="flex items-end justify-between gap-3">
			<div>
				<p class="kicker" id="period-heading">Period</p>
				<p class="display text-lg font-semibold text-ink">{selected.label}</p>
			</div>
			<p class="nums text-sm text-muted">{windowLabel}</p>
		</div>
		<div class="picker" style:--index={index} style:--count={practiceSpans.length}>
			<div class="rail" aria-hidden="true"></div>
			<div class="thumb" aria-hidden="true"></div>
			<div class="stops" role="radiogroup" aria-labelledby="period-heading" tabindex="-1" onkeydown={move}>
				{#each practiceSpans as item (item.id)}
					<button
						id="period-{item.id}"
						class={['stop', item.id === span && 'on']}
						type="button"
						role="radio"
						aria-checked={item.id === span}
						tabindex={item.id === span ? 0 : -1}
						onclick={() => choose(item.id)}
					>
						<span class="tick" aria-hidden="true"></span>
						<span class="name">{item.short}</span>
					</button>
				{/each}
			</div>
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
				<Icon name="stethoscope" class="text-base" />
				Consultations
			</p>
			<p class="display nums mt-2 text-3xl font-bold text-ink">{summary.consultations}</p>
			<p class="text-xs text-muted">{summary.consultations === 1 ? 'Visit' : 'Visits'} in this period</p>
		</article>
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<Icon name="medication" class="text-base" />
				Most prescribed
			</p>
			<p class="display mt-2 line-clamp-3 text-xl leading-tight font-bold text-ink">{summary.top?.name ?? 'None yet'}</p>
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
				<Icon name="avg_pace" class="text-base" />
				Average time
			</p>
			<p class="display nums mt-2 text-3xl font-bold text-ink">{formatMinutes(summary.average)}</p>
			<p class="text-xs text-muted">{summary.average == null ? 'No recorded length' : 'Per visit with a recorded length'}</p>
		</article>
		<article class="card">
			<p class="flex items-center gap-1.5 text-xs font-semibold text-brand">
				<Icon name="schedule" class="text-base" />
				Total time
			</p>
			<p class="display nums mt-2 text-3xl font-bold text-ink">{formatMinutes(summary.total)}</p>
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
				<h2 id="medicines-heading" class="display text-lg font-semibold text-ink">Prescribed medicines</h2>
				<p class="nums text-sm text-muted">{summary.ranked.length} {summary.ranked.length === 1 ? 'medicine' : 'medicines'}</p>
			</div>
			<div class="card space-y-3">
				{#each summary.ranked as medicine (medicine.key)}
					<div>
						<div class="mb-1 flex justify-between gap-3 text-sm">
							<span class="min-w-0 truncate font-medium text-ink">{medicine.name}</span>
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
	<div class="mx-4 mt-4 card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:mx-0" role="alert">
		<p>The practice figures could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}

<style>
	.picker {
		position: relative;
		margin-top: 0.9rem;
	}

	.rail,
	.thumb {
		position: absolute;
		pointer-events: none;
	}

	.rail {
		z-index: 0;
		top: calc(0.25rem - 1px);
		left: calc(100% / var(--count) / 2);
		right: calc(100% / var(--count) / 2);
		height: 2px;
		border-radius: 999px;
		background: var(--color-brand-tint);
	}

	.thumb {
		z-index: 2;
		top: 0.25rem;
		left: calc(
			(100% / var(--count) / 2) + ((100% - 100% / var(--count)) * var(--index) / (var(--count) - 1))
		);
		width: 0.95rem;
		height: 0.95rem;
		border: 2px solid var(--color-surface);
		border-radius: 999px;
		background: var(--color-brand);
		box-shadow: 0 0 0 1px var(--color-brand);
		transform: translate(-50%, -50%);
	}

	.stops {
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: repeat(var(--count), minmax(0, 1fr));
	}

	.stop {
		display: flex;
		min-width: 0;
		min-height: 2.75rem;
		flex-direction: column;
		align-items: center;
		gap: 0.7rem;
		padding: 0 0.1rem 0.25rem;
		border: 0;
		background: transparent;
		color: var(--color-muted);
		cursor: pointer;
	}

	.stop:focus-visible {
		outline: 2px solid var(--color-brand);
		outline-offset: 3px;
		border-radius: 0.375rem;
	}

	.tick {
		width: 0.5rem;
		height: 0.5rem;
		flex: none;
		border: 2px solid var(--color-surface);
		border-radius: 999px;
		background: var(--color-brand-tint);
		box-shadow: 0 0 0 1px var(--color-brand-tint);
	}

	.name {
		font-size: 0.7rem;
		font-weight: 600;
		line-height: 1.15;
		text-align: center;
	}

	.on {
		color: var(--color-brand);
	}

	.on .tick {
		opacity: 0;
	}

	@media (prefers-reduced-motion: no-preference) {
		.thumb {
			transition: left 0.18s ease;
		}
	}
</style>
