<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import type { TimelineEvent } from '#lib/history';

	let {
		events,
		back = '',
		emptyHref = '',
		removeAction = ''
	}: {
		events: TimelineEvent[];
		back?: string;
		emptyHref?: string;
		removeAction?: string;
	} = $props();

	let confirmOpen = $state(false);
	let removing = $state(false);
	let pendingItem = $state<{ kind: string; id: number; label: string } | null>(null);
	let removeForm = $state<HTMLFormElement | null>(null);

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
	<ol class="max-w-3xl">
		{#each events as event, index (`${event.kind}-${event.at}-${event.href}-${index}`)}
			<li class="relative grid grid-cols-[3.25rem_0.7rem_minmax(0,1fr)] gap-x-1.5 sm:grid-cols-[6.5rem_1.25rem_minmax(0,1fr)] sm:gap-x-4">
				{#if event.href}
					<a class="absolute inset-0 z-base" href={event.href} aria-label={event.link || event.title}></a>
				{/if}
				<div class="pointer-events-none pt-0.5 text-left sm:text-right">
					<p class="nums text-xs leading-4 font-semibold whitespace-nowrap text-ink sm:text-sm sm:leading-5">{event.day}</p>
					{#if event.year}<p class="nums text-[10px] text-muted sm:text-xs">{event.year}</p>{/if}
				</div>
				<div class="pointer-events-none relative flex justify-center">
					<span class={['absolute w-px bg-brand/25', index === events.length - 1 ? 'top-0 h-3' : 'inset-y-0']}></span>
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
