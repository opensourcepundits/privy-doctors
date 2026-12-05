<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import ScreenLoader from '#lib/components/ScreenLoader.svelte';
	import { pwa } from '#lib/pwa.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const isPatientRoute = $derived(
		page.url.pathname.startsWith('/patient') ||
			page.url.pathname === '/login' ||
			page.url.pathname.startsWith('/login/') ||
			page.url.pathname === '/register' ||
			page.url.pathname.startsWith('/join/')
	);
	const themeColor = $derived(isPatientRoute ? '#1d4f8a' : '#0e6b6b');
	const SW_UPDATE_INTERVAL_MS = 15 * 60 * 1000;
	let lastSwUpdateCheck = 0;

	$effect(() => {
		document.documentElement.classList.toggle('scheme-patient', isPatientRoute);
		document.documentElement.classList.toggle('scheme-doctor', !isPatientRoute);
	});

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

<ScreenLoader />
{@render children()}
