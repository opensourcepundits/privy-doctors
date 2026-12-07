<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { formatDate } from '#lib/format';
	import type { ConsultHistoryItem } from '#lib/server/clinic';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let exporting = $state('');
	let exportError = $state('');

	async function exportReport(visit: ConsultHistoryItem) {
		if (exporting) return;
		const key = `${visit.kind}-${visit.id}`;
		exporting = key;
		exportError = '';
		try {
			const response = await fetch(`/doctor/history/${visit.kind}/${visit.id}/report`);
			if (!response.ok) {
				exportError = 'The consultation report could not be exported.';
				return;
			}
			const blob = await response.blob();
			const href = URL.createObjectURL(blob);
			const link = document.createElement('a');
			const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '');
			link.href = href;
			link.download = match?.[1] || 'consultation-report.pdf';
			document.body.appendChild(link);
			link.click();
			link.remove();
			URL.revokeObjectURL(href);
		} catch {
			exportError = 'The consultation report could not be exported.';
		} finally {
			exporting = '';
		}
	}
</script>

<header class="px-4 pt-6 lg:px-0">
	<p class="kicker">Clinic</p>
	<h1 class="display text-2xl font-bold text-ink lg:text-3xl">History</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">Consultations you have finished. Open one to review the visit, or export a PDF report.</p>
</header>

<section class="px-4 py-4 lg:px-0">
	{#if exportError}
		<p class="mb-3 rounded-xl border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{exportError}</p>
	{/if}
	{#await data.history}
		<Skeleton count={4} />
	{:then history}
		{#if history.length}
			<div class="grid gap-3 lg:grid-cols-2">
				{#each history as visit (`${visit.kind}-${visit.id}`)}
					{@const key = `${visit.kind}-${visit.id}`}
					<article class="card hover:border-brand">
						<div class="flex items-start justify-between gap-3">
							<a class="min-w-0" href={visit.href}>
								<h2 class="font-semibold text-ink">{visit.first_name} {visit.last_name}</h2>
								<p class="nums text-sm text-muted">{visit.pid}{#if visit.code} · {visit.code}{/if}</p>
							</a>
							<div class="flex shrink-0 items-center gap-1.5">
								<p class="text-xs text-muted">{formatDate(visit.when)}</p>
								<button
									class="grid h-8 w-8 place-items-center rounded-lg border border-line bg-surface text-brand hover:bg-brand-soft disabled:cursor-wait pointer-coarse:min-h-11 pointer-coarse:min-w-11"
									type="button"
									title="Export PDF"
									aria-label="Export PDF report for {visit.first_name} {visit.last_name}"
									aria-busy={exporting === key}
									disabled={Boolean(exporting)}
									onclick={() => exportReport(visit)}
								>
									<Icon
										name={exporting === key ? 'progress_activity' : 'ios_share'}
										class={['text-[18px]', exporting === key && 'animate-spin motion-reduce:animate-none']}
									/>
								</button>
							</div>
						</div>
						<a class="mt-2 block" href={visit.href}>
							<p class="text-sm font-medium text-ink">{visit.title}</p>
							{#if visit.specialty}<p class="mt-1 text-sm text-muted">{visit.specialty}</p>{/if}
						</a>
						<div class="mt-3 flex flex-wrap items-center gap-2">
							<a class="btn-sm" href={visit.href}>Open consultation</a>
							<ShareEventButton
								kind={visit.kind === 'consult' ? 'consultation' : 'encounter'}
								id={visit.id}
								pid={visit.pid}
								title={visit.title}
							/>
						</div>
					</article>
				{/each}
			</div>
		{:else}
			<p class="text-sm text-muted">No finished consultations yet.</p>
		{/if}
	{:catch}
		<div class="card space-y-2">
			<p class="text-sm text-danger-fg" role="alert">Could not load consultation history.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</div>
	{/await}
</section>
