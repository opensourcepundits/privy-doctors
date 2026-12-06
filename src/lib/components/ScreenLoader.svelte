<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { navigating } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { pwa } from '#lib/pwa.svelte';

	const MESSAGES = [
		'Decrypting your records safely…',
		'Unsealing your private vault…',
		'Turning the cipher keys…',
		'Unscrambling your encrypted chart…',
		'Decoding secret doctor handwriting…',
		'Unlocking your health vault…',
		'Verifying your privacy seal…',
		'Unwrapping your encrypted notes…'
	] as const;

	const MAX_VISIBLE_MS = 15_000;

	let visible = $state(false);
	let messageIndex = $state(0);
	let shownAt = 0;

	const isNavigating = $derived(
		Boolean(navigating.to?.route.id) &&
			navigating.type !== 'leave' &&
			!pwa.silentRefreshing
	);
	const label = $derived(MESSAGES[messageIndex]);

	function nextMessageIndex(current: number) {
		if (MESSAGES.length <= 1) return 0;
		let next = Math.floor(Math.random() * MESSAGES.length);
		if (next === current) next = (current + 1) % MESSAGES.length;
		return next;
	}

	afterNavigate(() => {
		visible = false;
	});

	onMount(() => {
		const reset = () => {
			visible = false;
		};
		window.addEventListener('pageshow', reset);
		return () => {
			window.removeEventListener('pageshow', reset);
		};
	});

	$effect(() => {
		if (isNavigating) {
			let rotateTimer: ReturnType<typeof setInterval> | null = null;
			let safetyTimer: ReturnType<typeof setTimeout> | null = null;
			const showTimer = setTimeout(() => {
				shownAt = Date.now();
				messageIndex = nextMessageIndex(untrack(() => messageIndex));
				visible = true;
				rotateTimer = setInterval(() => {
					messageIndex = nextMessageIndex(untrack(() => messageIndex));
				}, 2200);
				safetyTimer = setTimeout(() => {
					visible = false;
					if (rotateTimer) {
						clearInterval(rotateTimer);
						rotateTimer = null;
					}
				}, MAX_VISIBLE_MS);
			}, 180);
			return () => {
				clearTimeout(showTimer);
				if (rotateTimer) clearInterval(rotateTimer);
				if (safetyTimer) clearTimeout(safetyTimer);
			};
		}

		if (!untrack(() => visible)) return;
		const elapsed = Date.now() - shownAt;
		const remaining = Math.max(0, 220 - elapsed);
		const hideTimer = setTimeout(() => {
			visible = false;
		}, remaining);
		return () => clearTimeout(hideTimer);
	});
</script>

{#if visible}
	<div
		class="screen-loader-backdrop pointer-events-none fixed inset-0 z-toast flex items-center justify-center bg-canvas/40 backdrop-blur-[1.5px] print:hidden"
		role="status"
		aria-live="polite"
		aria-label={label}
	>
		<div class="screen-loader-card flex max-w-[calc(100vw-2rem)] flex-col items-center gap-2.5 rounded-xl border border-line bg-surface/95 px-6 py-4 shadow-lg">
			<div class="relative flex items-center justify-center">
				<svg
					class="h-11 w-40 overflow-visible"
					viewBox="0 0 160 44"
					fill="none"
					aria-hidden="true"
				>
					<!-- Faint clinical monitor baseline -->
					<path
						d="M 0 24 L 42 24 L 50 24 L 56 18 L 62 24 L 70 24 L 76 31 L 83 7 L 91 37 L 97 24 L 106 24 L 113 17 L 120 24 L 160 24"
						stroke="var(--color-brand-tint)"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
					<!-- Animated ECG heartbeat pulse trace -->
					<path
						class="ecg-trace"
						d="M 0 24 L 42 24 L 50 24 L 56 18 L 62 24 L 70 24 L 76 31 L 83 7 L 91 37 L 97 24 L 106 24 L 113 17 L 120 24 L 160 24"
						stroke="var(--color-brand)"
						stroke-width="2.25"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				</svg>
			</div>
			<div class="flex items-center justify-center gap-2 text-center">
				<span class="ecg-dot h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden="true"></span>
				<span class="font-mono text-[11px] font-medium tracking-[0.06em] text-muted uppercase">
					{label}
				</span>
			</div>
		</div>
	</div>
{/if}

<style>
	.screen-loader-backdrop {
		animation: loader-fade-in 140ms var(--ease-clinical) both;
	}

	.screen-loader-card {
		animation: loader-scale-in 180ms var(--ease-clinical) both;
	}

	.ecg-trace {
		stroke-dasharray: 72 190;
		stroke-dashoffset: 262;
		animation: ecg-sweep 1.25s cubic-bezier(0.35, 0, 0.25, 1) infinite;
	}

	.ecg-dot {
		animation: ecg-pulse 1.25s ease-in-out infinite;
	}

	@keyframes loader-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes loader-scale-in {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@keyframes ecg-sweep {
		0% {
			stroke-dashoffset: 262;
		}
		100% {
			stroke-dashoffset: 0;
		}
	}

	@keyframes ecg-pulse {
		0%,
		100% {
			opacity: 0.45;
			transform: scale(0.9);
		}
		50% {
			opacity: 1;
			transform: scale(1.15);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.screen-loader-backdrop,
		.screen-loader-card,
		.ecg-trace,
		.ecg-dot {
			animation: none;
		}

		.ecg-trace {
			stroke-dasharray: none;
			stroke-dashoffset: 0;
		}
	}
</style>
