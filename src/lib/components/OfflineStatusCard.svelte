<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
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
	const canReopenInstall = $derived(
		pwa.ready &&
			!pwa.installed &&
			pwa.dismissed &&
			(pwa.platform === 'android' || pwa.platform === 'ios')
	);
</script>

<article class={['card', scheme === 'patient' ? 'span-2' : 'lg:col-span-2']}>
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0 flex-1">
			<p class="kicker">Offline access</p>
			<p class="mt-1 text-sm font-semibold text-ink">
				{#if scheme === 'patient'}
					Your medical record on this device
				{:else}
					Upcoming clinic schedule &amp; patient charts
				{/if}
			</p>
			<p class="mt-1 text-xs leading-relaxed text-muted">
				{#if !pwa.online}
					Currently offline. Showing your saved snapshot from this device.
				{:else if pwa.syncing}
					Downloading your offline copy to this device…
				{:else if meta}
					{#if meta.summary.role === 'doctor'}
						Saved {meta.summary.todayCount} today, {meta.summary.upcomingCount} upcoming, and {meta.summary.patientChartsCount} patient {meta.summary.patientChartsCount === 1 ? 'chart' : 'charts'}{#if syncedLabel} · Last synced {syncedLabel}{/if}.
					{:else}
						Saved {meta.routeCount} pages{#if meta.fileCount} and {meta.fileCount} {meta.fileCount === 1 ? 'file' : 'files'}{/if}{#if syncedLabel} · Last synced {syncedLabel}{/if}.
					{/if}
					Cleared automatically when you sign out.
				{:else}
					{#if scheme === 'patient'}
						Download a copy of your visits, prescriptions, labs, imaging, tasks, and profile to this device whenever you want offline access.
					{:else}
						Download today&apos;s visits, upcoming appointments, incoming referrals, and upcoming patient charts to this device whenever you want offline access.
					{/if}
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<button
				class="btn-sm-line"
				type="button"
				disabled={!pwa.online || pwa.syncing}
				onclick={() => void pwa.syncOfflineData()}
			>
				<Icon name="sync" class="text-[16px]" />
				{pwa.syncing ? 'Syncing…' : meta ? 'Refresh offline copy' : 'Download offline copy'}
			</button>
			{#if canReopenInstall}
				<button
					class="btn-sm"
					type="button"
					onclick={() => {
						if (pwa.platform === 'android' && pwa.canPromptInstall) {
							void pwa.promptInstall();
						} else {
							pwa.reopenBanner();
						}
					}}
				>
					<Icon name="install_mobile" class="text-[16px]" />
					{pwa.platform === 'ios' ? 'Add to Home Screen' : 'Install app'}
				</button>
			{/if}
		</div>
	</div>
</article>
