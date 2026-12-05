<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { pwa } from '#lib/pwa.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const themeColor = $derived(page.url.pathname.startsWith('/patient') ? '#1d4f8a' : '#0e6b6b');
	const SW_UPDATE_INTERVAL_MS = 15 * 60 * 1000;
	let lastSwUpdateCheck = 0;

	onMount(() => {
		pwa.init();
	});

	afterNavigate(async (navigation) => {
		const pathname = navigation.to?.url.pathname ?? page.url.pathname;
		if (navigator.onLine && (pathname === '/login' || pathname === '/doctors/login')) {
			void pwa.clearOfflineData();
		}
		const now = Date.now();
		if ('serviceWorker' in navigator && navigator.onLine && now - lastSwUpdateCheck >= SW_UPDATE_INTERVAL_MS) {
			lastSwUpdateCheck = now;
			try {
				const registration = await navigator.serviceWorker.getRegistration();
				await registration?.update();
			} catch {
				// Ignore transient update check failures
			}
		}
	});
</script>

<svelte:head>
	<title>careOS</title>
	<link rel="icon" href={favicon} />
	<meta name="theme-color" content={themeColor} />
</svelte:head>

{@render children()}
