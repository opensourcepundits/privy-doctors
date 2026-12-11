<script lang="ts">
	import { goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import type { Snippet } from 'svelte';
	import Bell from '#lib/components/Bell.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import OfflineBanner from '#lib/components/OfflineBanner.svelte';
	import PwaInstallBanner from '#lib/components/PwaInstallBanner.svelte';
	import { pwa } from '#lib/pwa.svelte';

	let {
		path,
		nav,
		notice,
		query = '',
		who = '',
		role = '',
		scheme,
		theme,
		homeHref = '',
		brandLabel = '',
		circleBanner = null,
		notifications = [],
		markSeen = '',
		quickAction = null,
		children
	}: {
		path: string;
		notice?: string | null;
		query?: string;
		who?: string;
		role?: string;
		scheme: 'doctor' | 'patient';
		theme?: 'doctor' | 'patient' | 'circle';
		homeHref?: string;
		brandLabel?: string;
		circleBanner?: { ownerName: string; actorName: string; exitAction: string } | null;
		nav: { href: string; label: string; icon: string; fab?: boolean; badge?: number }[];
		notifications?: {
			id: number;
			title: string;
			body: string;
			created_at: Date | string;
			seen_at: Date | string | null;
			link?: string | null;
		}[];
		markSeen?: string;
		quickAction?: { href: string; label: string; shortLabel?: string; icon: string } | null;
		children: Snippet;
	} = $props();

	const activeTheme = $derived(theme ?? scheme);
	const isCircle = $derived(activeTheme === 'circle');
	const rootHref = $derived(homeHref || `/${scheme}`);
	const sidebarLabel = $derived(
		isCircle ? 'Circle chart' : brandLabel || (scheme === 'doctor' ? 'Clinic' : 'Patient portal')
	);

	const isNavigating = $derived(
		Boolean(navigating.to?.route.id) &&
			navigating.type !== 'leave' &&
			!pwa.silentRefreshing
	);
	const activePath = $derived((isNavigating ? navigating.to?.url.pathname : null) ?? path);
	const activeQuery = $derived((isNavigating ? navigating.to?.url.search : null) ?? query);

	function itemMatches(href: string) {
		const [target, search] = href.split('?');
		const onPath =
			target === '/doctor' || target === '/patient' || target === rootHref
				? activePath === target
				: activePath === target || activePath.startsWith(`${target}/`);
		if (!onPath) return false;
		if (!search) return true;
		const wanted = new URLSearchParams(search);
		const actual = new URLSearchParams(activeQuery);
		for (const [key, value] of wanted) {
			if (actual.get(key) !== value) return false;
		}
		return true;
	}

	let hidden = $state('');
	let noticePaused = $state(false);
	const shown = $derived(notice && notice !== hidden ? notice : '');

	function clearNotice() {
		const url = new URL(page.url.href);
		if (!url.searchParams.has('notice')) return;
		url.searchParams.delete('notice');
		goto(`${url.pathname}${url.search}${url.hash}`, { replace: true, shallow: true, state: page.state });
	}

	const monogram = $derived(
		who
			.replace(/^Dr\.?\s+/i, '')
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0] ?? '')
			.join('')
			.toUpperCase()
	);

	function dismiss() {
		hidden = notice ?? ' ';
		clearNotice();
	}

	$effect(() => {
		const currentNotice = notice ?? '';
		if (!currentNotice || noticePaused) return;
		const timer = setTimeout(() => {
			hidden = currentNotice;
			clearNotice();
		}, 6000);
		return () => clearTimeout(timer);
	});

	function current(href: string) {
		if (!itemMatches(href)) return false;
		if (href.includes('?')) return true;
		const [target] = href.split('?');
		const narrowed = nav.some(
			(item) => item.href.includes('?') && item.href.startsWith(`${target}?`) && itemMatches(item.href)
		);
		return !narrowed;
	}
</script>

<div class="scheme-{activeTheme}">
	<a class="skip-link" href="#main-content">Skip to main content</a>
	<div class="min-h-dvh bg-canvas">
		<div class="min-h-dvh w-full bg-canvas lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
			<aside
				class={[
					'sticky top-0 hidden h-dvh flex-col border-r border-line lg:flex',
					isCircle ? 'bg-brand-wash' : 'bg-surface'
				]}
			>
				<a
					class="flex min-h-16 items-center border-b border-line px-5 text-lg font-semibold tracking-tight text-ink"
					href={rootHref}
					data-sveltekit-preload-data="hover"
				>
					care<span class="font-mono font-medium text-brand">OS</span>
				</a>
				<p class="kicker px-5 pt-5 pb-2">
					{sidebarLabel}
				</p>
				<nav class="flex flex-1 flex-col gap-0.5 px-2.5" aria-label="Primary navigation" data-sveltekit-preload-data="hover">
					{#each nav as item (item.href)}
						{@const active = current(item.href)}
						<a
							href={item.href}
							aria-current={active ? 'page' : undefined}
							class={[
								'flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors active:bg-brand-soft motion-reduce:transition-none',
								active
									? isCircle
										? 'bg-brand-soft font-semibold text-brand-strong'
										: 'bg-brand-wash font-semibold text-brand-strong'
									: 'font-medium text-muted hover:bg-surface-subtle hover:text-ink'
							]}
						>
							<Icon name={item.icon} filled={active} class={['text-[20px]', active && 'text-brand']} />
							<span class="min-w-0 truncate">{item.label}</span>
							{#if item.badge}
								<span class="nums ml-auto rounded-sm bg-brand px-1.5 text-[10px] leading-4 font-semibold text-surface">{item.badge}</span>
							{/if}
						</a>
					{/each}
				</nav>
				{#if who}
					<div class="flex items-center gap-3 border-t border-line px-5 py-4">
						<span
							class={[
								'grid h-9 w-9 shrink-0 place-items-center rounded-md font-mono text-xs font-medium text-surface',
								isCircle ? 'bg-brand' : 'bg-ink'
							]}
							aria-hidden="true">{monogram}</span
						>
						<span class="min-w-0">
							<span class="block truncate text-sm font-semibold text-ink">{who}</span>
							<span class="block truncate text-xs text-muted">{role}</span>
						</span>
					</div>
				{/if}
			</aside>
			<div class="relative pb-24 lg:min-h-dvh lg:pb-12">
				{#if circleBanner}
					<header class="sticky top-0 z-header border-b border-brand-tint bg-brand-soft/95 backdrop-blur print:hidden">
						{#if isNavigating}
							<div class="nav-progress" aria-hidden="true"></div>
						{/if}
						<div class="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-2 lg:min-h-16 lg:px-8">
							<div class="flex min-w-0 items-center gap-2 text-brand-strong">
								<Icon name="diversity_3" class="shrink-0 text-[20px] text-brand" />
								<p class="min-w-0 truncate text-sm font-medium">
									<span class="hidden sm:inline">Viewing </span><strong class="font-semibold text-ink">{circleBanner.ownerName}</strong><span class="hidden sm:inline">&rsquo;s chart</span>
								</p>
							</div>
							<div class="flex min-w-0 items-center justify-end gap-2">
								{#if shown}
									<div
										class="flex min-w-0 max-w-[min(100%,18rem)] items-center gap-2 rounded-md bg-ink py-1.5 pl-3 pr-1.5 text-sm text-surface"
										role="status"
										onmouseenter={() => (noticePaused = true)}
										onmouseleave={() => (noticePaused = false)}
										onfocusin={() => (noticePaused = true)}
										onfocusout={() => (noticePaused = false)}
									>
										<span class="line-clamp-2">{shown}</span>
										<button
											class="grid h-8 w-8 shrink-0 place-items-center rounded text-surface/85 hover:bg-surface/15 pointer-coarse:h-10 pointer-coarse:w-10"
											type="button"
											aria-label="Dismiss notice"
											onclick={dismiss}
										>
											<Icon name="close" class="text-[16px]" />
										</button>
									</div>
								{/if}
								{#if quickAction}
									<a
										class={['btn-sm-line shrink-0', activePath === quickAction.href && 'ring-2 ring-brand/25']}
										href={quickAction.href}
										data-sveltekit-preload-data="hover"
										aria-current={activePath === quickAction.href ? 'page' : undefined}
									>
										<Icon name={quickAction.icon} class="text-[16px]" />
										<span class="hidden sm:inline">{quickAction.label}</span>
										<span class="sm:hidden">{quickAction.shortLabel ?? quickAction.label}</span>
									</a>
								{/if}
								<form method="POST" action={circleBanner.exitAction} class="shrink-0">
									<button class="btn-sm shrink-0" type="submit">
										<Icon name="arrow_back" class="text-[16px]" />
										Back to own account
									</button>
								</form>
							</div>
						</div>
					</header>
				{:else}
					<header class="sticky top-0 z-header flex min-h-14 items-center justify-between gap-2 border-b border-line bg-surface/95 px-4 py-1.5 backdrop-blur print:hidden lg:min-h-16 lg:justify-end lg:px-8">
						{#if isNavigating}
							<div class="nav-progress" aria-hidden="true"></div>
						{/if}
						<a class="text-lg font-semibold tracking-tight text-ink lg:hidden" href={rootHref} data-sveltekit-preload-data="hover">care<span class="font-mono font-medium text-brand">OS</span></a>
						<div class="flex min-w-0 items-center justify-end gap-2">
							{#if shown}
								<div
									class="flex min-w-0 max-w-[min(100%,20rem)] items-center gap-2 rounded-md bg-ink py-1.5 pl-3 pr-1.5 text-sm text-surface"
									role="status"
									onmouseenter={() => (noticePaused = true)}
									onmouseleave={() => (noticePaused = false)}
									onfocusin={() => (noticePaused = true)}
									onfocusout={() => (noticePaused = false)}
								>
									<span class="line-clamp-2">{shown}</span>
									<button
										class="grid h-8 w-8 shrink-0 place-items-center rounded text-surface/85 hover:bg-surface/15 pointer-coarse:h-10 pointer-coarse:w-10"
										type="button"
										aria-label="Dismiss notice"
										onclick={dismiss}
									>
										<Icon name="close" class="text-[16px]" />
									</button>
								</div>
							{/if}
							{#if quickAction}
								<a
									class={['btn-sm shrink-0', activePath === quickAction.href && 'ring-2 ring-brand/25']}
									href={quickAction.href}
									data-sveltekit-preload-data="hover"
									aria-current={activePath === quickAction.href ? 'page' : undefined}
								>
									<Icon name={quickAction.icon} class="text-[16px]" />
									<span class="hidden sm:inline">{quickAction.label}</span>
									<span class="sm:hidden">{quickAction.shortLabel ?? quickAction.label}</span>
								</a>
							{/if}
							<Bell notes={notifications} {markSeen} />
						</div>
					</header>
				{/if}
				<main id="main-content" tabindex="-1" class="mx-auto w-full max-w-4xl outline-none lg:max-w-6xl lg:px-8 lg:pt-2">
					<OfflineBanner {scheme} />
					<PwaInstallBanner />
					{@render children()}
				</main>
			</div>
		</div>
	</div>

	<nav
		class={[
			'fixed inset-x-0 bottom-0 z-nav border-t border-line pb-[max(0.35rem,env(safe-area-inset-bottom))] lg:hidden',
			isCircle ? 'bg-brand-wash' : 'bg-surface'
		]}
		aria-label="Mobile navigation"
		data-sveltekit-preload-data="hover"
	>
		<div
			class="mx-auto grid max-w-2xl items-stretch px-1"
			style:grid-template-columns="repeat({Math.max(1, nav.length)}, minmax(0, 1fr))"
		>
			{#each nav as item (item.href)}
				{@const active = current(item.href)}
				<a
					href={item.href}
					aria-current={active ? 'page' : undefined}
					class={[
						'relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-[11px] font-medium transition-transform active:scale-[0.96] motion-reduce:transition-none',
						item.fab
							? active
								? 'my-1 rounded-lg bg-brand-strong font-semibold text-surface'
								: 'my-1 rounded-lg bg-brand font-semibold text-surface hover:bg-brand-strong'
							: active
								? 'font-semibold text-brand before:absolute before:inset-x-3 before:top-0 before:h-[2px] before:bg-brand'
								: 'text-muted hover:text-ink'
					]}
				>
					<span class="relative grid h-7 place-items-center">
						<Icon name={item.icon} filled={active || item.fab} class={item.fab ? 'text-[22px]' : ''} />
						{#if item.badge}
							<span class="nums absolute -top-0.5 -right-3 grid min-w-4 place-items-center rounded-sm bg-brand px-1 text-[9px] leading-4 font-semibold text-surface">{item.badge}</span>
						{/if}
					</span>
					<span class="max-w-full truncate px-0.5">{item.label}</span>
				</a>
			{/each}
		</div>
	</nav>
</div>
