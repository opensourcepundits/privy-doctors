<script lang="ts">
	import { pwa } from '#lib/pwa.svelte';

	let { scheme }: { scheme: 'doctor' | 'patient' } = $props();

	function formatSyncTime(iso: string) {
		try {
			return new Intl.DateTimeFormat('en-US', {
				month: 'short',
				day: 'numeric',
				hour: 'numeric',
				minute: '2-digit'
			}).format(new Date(iso));
		} catch {
			return '';
		}
	}

	const meta = $derived(pwa.offlineMeta?.role === scheme ? pwa.offlineMeta : null);
	const syncedLabel = $derived(meta?.syncedAt ? formatSyncTime(meta.syncedAt) : '');
</script>

{#if !pwa.online}
	<div
		class="mx-4 mt-3 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 lg:mx-0"
		role="status"
	>
		<span class="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-amber-800">cloud_off</span>
		<div class="min-w-0 flex-1">
			<p class="font-semibold">
				{#if scheme === 'patient'}
					Offline mode · Viewing your saved medical record
				{:else}
					Offline mode · Viewing your upcoming schedule
				{/if}
			</p>
			<p class="mt-0.5 text-xs text-amber-900">
				{#if meta?.summary.role === 'doctor'}
					{meta.summary.todayCount} today · {meta.summary.upcomingCount} upcoming · {meta.summary.patientChartsCount} patient {meta.summary.patientChartsCount === 1 ? 'chart' : 'charts'} saved{#if syncedLabel} · Updated {syncedLabel}{/if}.
				{:else if meta?.summary.role === 'patient'}
					{meta.routeCount} pages saved on this device{#if syncedLabel} · Updated {syncedLabel}{/if}.
				{:else if scheme === 'patient'}
					Reconnect to save changes, book visits, or upload documents.
				{:else}
					Reconnect to update bookings, search all patients, or start a consultation.
				{/if}
			</p>
		</div>
	</div>
{/if}
