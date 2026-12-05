<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { pwa } from '#lib/pwa.svelte';

	let { compact = false, class: className = '' }: { compact?: boolean; class?: string } = $props();
</script>

{#if pwa.showBanner}
	<aside
		class={[
			'rounded-lg border border-brand-tint bg-brand-wash text-ink',
			compact ? 'p-3.5' : 'mx-4 mt-3 p-3.5 lg:mx-0',
			className
		]}
		aria-label="Install careOS app"
	>
		<div class="flex items-start gap-3">
			<img
				class="mt-0.5 h-10 w-10 shrink-0 rounded-lg border border-line bg-surface"
				src="/icons/icon-192.png"
				width="40"
				height="40"
				alt=""
			/>
			<div class="min-w-0 flex-1">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<p class="kicker text-brand">Install app</p>
						<p class="mt-0.5 text-sm font-semibold text-ink">
							{#if pwa.platform === 'ios'}
								Add careOS to your Home Screen
							{:else}
								Install careOS on your device
							{/if}
						</p>
					</div>
					<button
						class="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted hover:bg-brand-soft hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
						type="button"
						aria-label="Dismiss install banner"
						onclick={() => pwa.dismissBanner()}
					>
						<Icon name="close" class="text-[18px]" />
					</button>
				</div>

				{#if pwa.platform === 'android'}
					<p class="mt-1 text-xs leading-relaxed text-muted">
						{#if pwa.canPromptInstall}
							Open careOS from your home screen and keep your records ready offline.
						{:else}
							Open your browser menu (<span class="font-semibold text-ink">⋮</span>) and tap
							<span class="font-semibold text-ink">Install app</span> or
							<span class="font-semibold text-ink">Add to Home screen</span> for offline access.
						{/if}
					</p>
					{#if pwa.canPromptInstall}
						<div class="mt-2.5 flex flex-wrap items-center gap-2">
							<button
								class="btn-sm"
								type="button"
								disabled={pwa.installing}
								onclick={() => pwa.promptInstall()}
							>
								<Icon name="download" class="text-[16px]" />
								{pwa.installing ? 'Installing…' : 'Install app'}
							</button>
							<button
								class="btn-sm-line"
								type="button"
								onclick={() => pwa.dismissBanner()}
							>
								Not now
							</button>
						</div>
					{/if}
				{:else if pwa.platform === 'ios'}
					<p class="mt-1 text-xs leading-relaxed text-muted">
						Get quick full-screen access and keep your records available offline:
					</p>
					<ol class="mt-2 space-y-1.5 text-xs text-ink">
						<li class="flex items-start gap-2">
							<span class="nums mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-sm bg-brand text-[10px] font-semibold text-surface">1</span>
							<span>
								Tap the
								<span class="inline-flex items-center gap-0.5 rounded border border-line bg-surface px-1.5 py-0.5 align-middle font-semibold text-brand">
									<svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
										<path d="M12 3v12" />
										<path d="m8 7 4-4 4 4" />
										<path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
									</svg>
									Share
								</span>
								button
								{#if pwa.isIosSafari}
									in Safari&apos;s toolbar.
								{:else}
									in your browser bar (or open this page in <span class="font-semibold">Safari</span>).
								{/if}
							</span>
						</li>
						<li class="flex items-start gap-2">
							<span class="nums mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-sm bg-brand text-[10px] font-semibold text-surface">2</span>
							<span>
								Scroll down and tap <span class="font-semibold">Add to Home Screen</span>, then tap <span class="font-semibold">Add</span>.
							</span>
						</li>
					</ol>
				{/if}
			</div>
		</div>
	</aside>
{/if}
