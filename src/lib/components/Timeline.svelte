<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import { liveDay } from '#lib/format';
	import type { TimelineEvent } from '#lib/history';

	let {
		events,
		back = '',
		emptyHref = '',
		removeAction = '',
		today = ''
	}: {
		events: TimelineEvent[];
		back?: string;
		emptyHref?: string;
		removeAction?: string;
		today?: string;
	} = $props();

	type TimelineRange = 'all' | '30d' | '90d' | '1y';

	let searchQuery = $state('');
	let rangeFilter = $state<TimelineRange>('all');
	let confirmOpen = $state(false);
	let removing = $state(false);
	let pendingItem = $state<{ kind: string; id: number; label: string } | null>(null);
	let removeForm = $state<HTMLFormElement | null>(null);

	const rangeOptions: readonly { id: TimelineRange; label: string; days: number }[] = [
		{ id: 'all', label: 'All time', days: 0 },
		{ id: '30d', label: '30 days', days: 30 },
		{ id: '90d', label: '90 days', days: 90 },
		{ id: '1y', label: '1 year', days: 365 }
	];

	const anchorMs = $derived.by(() => {
		const refDay = today || liveDay();
		const parsed = Date.parse(`${refDay}T23:59:59`);
		return Number.isNaN(parsed) ? Date.now() : parsed;
	});

	const hasActiveFilters = $derived(searchQuery.trim().length > 0 || rangeFilter !== 'all');

	const visibleEvents = $derived.by(() => {
		const needle = searchQuery.trim().toLowerCase();
		const selectedRange = rangeOptions.find((opt) => opt.id === rangeFilter);
		const cutoffMs = selectedRange && selectedRange.days > 0 ? anchorMs - selectedRange.days * 86_400_000 : null;

		return events.filter((event) => {
			if (cutoffMs != null && event.at < cutoffMs) return false;
			if (!needle) return true;
			const haystack = [
				event.kind,
				event.title,
				event.meta,
				event.body,
				event.note,
				event.day,
				event.year,
				...(event.log ?? [])
			]
				.filter(Boolean)
				.join(' ')
				.toLowerCase();
			return haystack.includes(needle);
		});
	});

	function clearFilters() {
		searchQuery = '';
		rangeFilter = 'all';
	}

	function askRemove(item: { kind: string; id: number; label: string }) {
		pendingItem = item;
		confirmOpen = true;
	}

	function confirmRemove() {
		if (!pendingItem) return;
		removeForm?.requestSubmit();
	}
</script>

{#if events.length}
	<div class="mb-5 max-w-3xl space-y-2.5 rounded-lg border border-line bg-surface p-3">
		<div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
			<div class="relative min-w-0 flex-1">
				<Icon name="search" class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[18px] text-muted" />
				<input
					class="field !h-10 !pr-9 !pl-9 text-sm"
					type="search"
					aria-label="Filter timeline records"
					placeholder="Search records, doctors, notes…"
					bind:value={searchQuery}
				/>
				{#if searchQuery}
					<button
						class="absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded text-muted hover:bg-surface-muted hover:text-ink"
						type="button"
						aria-label="Clear search"
						onclick={() => (searchQuery = '')}
					>
						<Icon name="close" class="text-[16px]" />
					</button>
				{/if}
			</div>
			<div class="grid grid-cols-4 gap-1.5 sm:shrink-0" role="group" aria-label="Filter timeline by date range">
				{#each rangeOptions as opt (opt.id)}
					<button
						class={[
							'flex h-10 w-full items-center justify-center rounded-lg border px-2 text-center text-xs font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none pointer-coarse:h-11 sm:min-w-[4.75rem]',
							rangeFilter === opt.id
								? 'border-ink bg-ink text-surface'
								: 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
						]}
						type="button"
						aria-pressed={rangeFilter === opt.id}
						onclick={() => (rangeFilter = opt.id)}
					>
						{opt.label}
					</button>
				{/each}
			</div>
		</div>
		{#if hasActiveFilters}
			<div class="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 pt-2 text-xs text-muted" role="status" aria-live="polite">
				<span>
					Showing <strong class="nums text-ink">{visibleEvents.length}</strong> of <strong class="nums text-ink">{events.length}</strong> {events.length === 1 ? 'record' : 'records'}
				</span>
				<button class="font-semibold text-brand hover:underline" type="button" onclick={clearFilters}>
					Clear filters
				</button>
			</div>
		{/if}
	</div>

	{#if visibleEvents.length}
		<ol class="max-w-3xl">
			{#each visibleEvents as event, index (`${event.kind}-${event.at}-${event.href}-${index}`)}
				<li class="relative grid grid-cols-[3.25rem_0.7rem_minmax(0,1fr)] gap-x-1.5 sm:grid-cols-[6.5rem_1.25rem_minmax(0,1fr)] sm:gap-x-4">
					{#if event.href}
						<a class="absolute inset-0 z-base" href={event.href} aria-label={event.link || event.title}></a>
					{/if}
					<div class="pointer-events-none pt-0.5 text-left sm:text-right">
						<p class="nums text-xs leading-4 font-semibold whitespace-nowrap text-ink sm:text-sm sm:leading-5">{event.day}</p>
						{#if event.year}<p class="nums text-[10px] text-muted sm:text-xs">{event.year}</p>{/if}
					</div>
					<div class="pointer-events-none relative flex justify-center">
						<span class={['absolute w-px bg-brand/25', index === visibleEvents.length - 1 ? 'top-0 h-3' : 'inset-y-0']}></span>
						<span class={['relative z-raised mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-canvas sm:mt-1.5 sm:h-3 sm:w-3', event.tone]}></span>
					</div>
				<div class="pointer-events-none relative z-raised pb-6 sm:pb-8">
					<div class="flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="kicker">{event.kind}</p>
							<h3 class="font-semibold text-ink">{event.title}</h3>
						</div>
						{#if event.privacy}
							<EyesOnly kind={event.privacy.kind} id={event.privacy.id ?? 0} year={event.privacy.year ?? ''} name={event.privacy.name ?? ''} on={event.privacy.on} {back} />
						{/if}
					</div>
					{#if event.meta}<p class="text-sm text-muted"><Mention text={event.meta} /></p>{/if}
					{#if event.body}<p class="mt-1 text-sm text-ink"><Mention text={event.body} /></p>{/if}
					{#if event.note}<p class="mt-1 text-sm text-muted"><Mention text={event.note} /></p>{/if}
					{#if event.files?.length}
						<ul class="pointer-events-auto relative z-raised mt-2 space-y-2">
							{#each event.files as file (file.href)}
								<li>
									{#if file.image}
										<a class="inline-block" href={file.href} aria-label="View attached image">
											<img class="h-28 max-w-xs rounded-lg border border-line object-contain" src={file.href} alt="" loading="lazy" decoding="async" />
										</a>
									{:else}
										<a class="btn-sm" href="{file.href}?download" download data-sveltekit-preload-data="off">{file.name}</a>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
					{#if event.log?.length}
						<ul class="mt-2 space-y-1 border-l border-line pl-2 text-xs text-muted">
							{#each event.log as line, lineIndex (`${lineIndex}-${line}`)}
								<li>{line}</li>
							{/each}
						</ul>
					{/if}
					{#if event.image}
						<a class="pointer-events-auto relative z-raised" href={event.href}>
							<img class="mt-2 h-28 w-full max-w-xs rounded-lg bg-ink object-contain" src={event.image} alt="" loading="lazy" decoding="async" />
						</a>
					{/if}
					{#if event.href && event.image}
						<div class="pointer-events-auto relative z-raised mt-2 flex flex-wrap items-center gap-2">
							<a class="btn-sm" href={event.href}>{event.link}</a>
							{#if removeAction && event.removable}
								{@const item = event.removable}
								<button
									class="btn-icon-danger"
									type="button"
									aria-label="Remove from chart"
									title="Remove from chart"
									onclick={() => askRemove(item)}
								>
									<Icon name="delete_outline" class="text-[18px]" />
								</button>
							{/if}
						</div>
					{:else if (event.href && event.link) || event.share || (removeAction && event.removable)}
						<div class="mt-2 flex flex-wrap items-center gap-2">
							{#if event.href && event.link}
								<span class="btn-sm">{event.link}</span>
							{/if}
							{#if event.download}
								<a
									class="pointer-events-auto relative z-raised grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-surface text-brand hover:bg-brand-soft pointer-coarse:h-11 pointer-coarse:w-11"
									href={event.download}
									download
									data-sveltekit-preload-data="off"
									aria-label="Download report"
									title="Download report"
								>
									<Icon name="download" class="text-[18px]" />
								</a>
							{/if}
							{#if event.share}
								<ShareEventButton
									kind={event.share.kind}
									id={event.share.id}
									pid={event.share.pid}
									title={event.share.title || event.title}
								/>
							{/if}
							{#if removeAction && event.removable}
								{@const item = event.removable}
								<button
									class="btn-icon-danger pointer-events-auto relative z-raised"
									type="button"
									aria-label="Remove from chart"
									title="Remove from chart"
									onclick={() => askRemove(item)}
								>
									<Icon name="delete_outline" class="text-[18px]" />
								</button>
							{/if}
						</div>
					{/if}
				</div>
			</li>
		{/each}
	</ol>
	{:else}
		<div class="max-w-3xl rounded-lg border border-dashed border-line-strong bg-surface p-4">
			<p class="font-semibold text-ink">No matching records</p>
			<p class="mt-0.5 text-sm text-muted">Try adjusting your search or date range filter.</p>
			<button class="btn-sm mt-3" type="button" onclick={clearFilters}>Clear filters</button>
		</div>
	{/if}
{:else}
	<div class="max-w-3xl border-l border-brand-tint py-2 pl-4 sm:pl-6">
		<p class="font-semibold text-ink">No records found</p>
		<p class="text-sm text-muted">There are no records filed under this category.</p>
		{#if emptyHref}
			<a class="btn-sm mt-3" href={emptyHref}>Show all history</a>
		{/if}
	</div>
{/if}

{#if removeAction}
	<form
		bind:this={removeForm}
		class="hidden"
		method="POST"
		action={removeAction}
		use:enhance={() => {
			removing = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					removing = false;
					confirmOpen = false;
					pendingItem = null;
				}
			};
		}}
	>
		<input type="hidden" name="kind" value={pendingItem?.kind ?? ''} />
		<input type="hidden" name="id" value={pendingItem?.id ?? ''} />
	</form>
{/if}

<ConfirmDialog
	bind:open={confirmOpen}
	title="Remove record from chart?"
	description={pendingItem ? `Remove "${pendingItem.label}" from your chart?` : 'Remove this record from your chart?'}
	confirmLabel="Remove from chart"
	cancelLabel="Keep"
	tone="danger"
	busy={removing}
	onconfirm={confirmRemove}
	oncancel={() => (pendingItem = null)}
/>
