<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { extractCoordinates, formatCoordinates, googleMapsEmbedUrl } from '#lib/maps';

	let {
		url,
		label = '',
		compact = false,
		showMapByDefault = true
	}: {
		url: string;
		label?: string | null;
		compact?: boolean;
		showMapByDefault?: boolean;
	} = $props();

	let mapOverride = $state<boolean | null>(null);
	const coords = $derived(extractCoordinates(url));
	const embedUrl = $derived(googleMapsEmbedUrl(url, label));
	const mapOpen = $derived(mapOverride ?? showMapByDefault);
	const heading = $derived(label?.trim() || 'Pinned consultation location');
</script>

<div class="overflow-hidden rounded-lg border border-line bg-surface">
	<div class="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
		<div class="flex min-w-0 items-center gap-2.5">
			<span class="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-brand-soft text-brand" aria-hidden="true">
				<Icon name="location_on" class="text-[20px]" />
			</span>
			<div class="min-w-0">
				<p class="truncate text-sm font-semibold text-ink">{heading}</p>
				{#if coords}
					<p class="nums text-xs text-muted">{formatCoordinates(coords)} · Google Maps</p>
				{:else}
					<p class="text-xs text-muted">Google Maps location pin</p>
				{/if}
			</div>
		</div>
		<div class="flex flex-wrap items-center gap-2 print:hidden">
			{#if embedUrl}
				<button
					class="btn-sm-line"
					type="button"
					aria-expanded={mapOpen}
					onclick={() => (mapOverride = !mapOpen)}
				>
					<Icon name={mapOpen ? 'expand_less' : 'map'} class="text-[16px]" />
					{mapOpen ? 'Hide map' : 'Show map'}
				</button>
			{/if}
			<a
				class="btn-sm"
				href={url}
				target="_blank"
				rel="noopener noreferrer"
			>
				<Icon name="open_in_new" class="text-[16px]" />
				Open in Google Maps
			</a>
		</div>
	</div>
	{#if embedUrl && mapOpen}
		<div class="border-t border-line bg-surface-subtle print:hidden">
			<iframe
				class={['block w-full border-0', compact ? 'h-48' : 'h-56 sm:h-64']}
				src={embedUrl}
				title="Google Maps location: {heading}"
				loading="lazy"
				referrerpolicy="no-referrer-when-downgrade"
			></iframe>
		</div>
	{/if}
</div>
