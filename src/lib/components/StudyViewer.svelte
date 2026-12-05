<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	let {
		title,
		image = null,
		report = null,
		caption = ''
	}: {
		title: string;
		image?: string | null;
		report?: string | null;
		caption?: string | null;
	} = $props();

	let lightboxOpen = $state(false);
	let zoom = $state<1 | 1.5 | 2>(1);
	let dialogEl = $state<HTMLDialogElement | null>(null);
	const uid = $props.id();

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		if (lightboxOpen && !el.open) el.showModal();
		else if (!lightboxOpen && el.open) el.close();
	});

	function openLightbox() {
		zoom = 1;
		lightboxOpen = true;
	}

	function closeLightbox() {
		lightboxOpen = false;
	}

	function onBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) closeLightbox();
	}
</script>

{#if image || report}
	<div class="space-y-3">
		{#if image}
			<figure class="overflow-hidden rounded-lg border border-line-strong bg-ink">
				<button
					class="group relative block w-full cursor-zoom-in bg-ink"
					type="button"
					onclick={openLightbox}
					aria-label="Inspect {title} full screen"
				>
					<img
						class="mx-auto max-h-[32rem] w-full object-contain"
						src={image}
						alt={title}
						loading="lazy"
						decoding="async"
					/>
					<span class="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-md bg-ink/85 px-2.5 py-1 text-xs font-semibold text-surface">
						<Icon name="search" class="text-[16px]" />
						Zoom
					</span>
				</button>
				<figcaption class="flex flex-wrap items-center justify-between gap-3 border-t border-surface/15 px-3.5 py-2.5 text-xs text-surface/85">
					<span>{caption || title}</span>
					<div class="flex items-center gap-2">
						<button class="btn-sm-line" type="button" onclick={openLightbox}>Full screen</button>
						<a class="btn-sm" href={image} download>Download image</a>
					</div>
				</figcaption>
			</figure>

			<dialog
				bind:this={dialogEl}
				class="dialog-panel max-w-5xl bg-ink p-0 text-surface"
				aria-labelledby="{uid}-title"
				onclick={onBackdropClick}
				oncancel={() => (lightboxOpen = false)}
				onclose={() => (lightboxOpen = false)}
			>
				<div class="flex flex-wrap items-center justify-between gap-2 border-b border-surface/15 px-4 py-3">
					<h2 id="{uid}-title" class="display truncate text-base text-surface">{caption || title}</h2>
					<div class="flex items-center gap-1.5">
						{#each [1, 1.5, 2] as level (level)}
							<button
								class={[
									'nums min-h-9 rounded-md border px-2.5 text-xs font-semibold pointer-coarse:min-h-11',
									zoom === level
										? 'border-brand bg-brand text-surface'
										: 'border-surface/25 bg-transparent text-surface/85 hover:bg-surface/10'
								]}
								type="button"
								aria-pressed={zoom === level}
								onclick={() => (zoom = level as 1 | 1.5 | 2)}
							>
								{level}×
							</button>
						{/each}
						<button
							class="grid h-9 w-9 place-items-center rounded-md border border-surface/25 text-surface hover:bg-surface/10 pointer-coarse:h-11 pointer-coarse:w-11"
							type="button"
							aria-label="Close full-screen viewer"
							onclick={closeLightbox}
						>
							<Icon name="close" class="text-[18px]" />
						</button>
					</div>
				</div>
				<div class="max-h-[80dvh] overflow-auto p-4 touch-pan-x touch-pan-y">
					<img
						class="mx-auto origin-top object-contain transition-transform motion-reduce:transition-none"
						style:width="{zoom * 100}%"
						src={image}
						alt={title}
					/>
				</div>
			</dialog>
		{/if}
		{#if report}
			<iframe
				class="h-[28rem] w-full rounded-lg border border-line bg-surface"
				title="{title} report"
				src={report}
				loading="lazy"
			></iframe>
			<div class="action-row">
				<a class="btn" href={report} target="_blank" rel="noreferrer">Open PDF report</a>
				<a class="btn-line" href={report} download>Download PDF</a>
			</div>
		{/if}
	</div>
{/if}
