<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import {
		DOCTOR_DEMO_FEATURES,
		PATIENT_DEMO_FEATURES,
		resolveDemoMediaSrc,
		type DemoMediaChapter,
		type DemoPortal,
		type DemoViewport
	} from '#lib/demo-features';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let chosenPortal = $state<DemoPortal | null>(null);
	const activePortal = $derived<DemoPortal>(chosenPortal ?? data.initialPortal);

	const allFeatures = [...DOCTOR_DEMO_FEATURES, ...PATIENT_DEMO_FEATURES];

	let viewByFeature = $state<Record<string, DemoViewport>>(
		Object.fromEntries(allFeatures.map((feature) => [feature.id, 'web']))
	);

	const videoRefs: Record<string, HTMLVideoElement | null> = {};
	let currentTimeByKey = $state<Record<string, number>>({});

	const activeFeatures = $derived(
		activePortal === 'doctor' ? DOCTOR_DEMO_FEATURES : PATIENT_DEMO_FEATURES
	);

	let activeSectionId = $state('');
	const currentSectionId = $derived(
		activeFeatures.some((feature) => feature.id === activeSectionId)
			? activeSectionId
			: (activeFeatures[0]?.id ?? '')
	);

	let scrollSpyRaf = 0;

	function updateActiveSection() {
		scrollSpyRaf = 0;
		const ids = activeFeatures.map((feature) => feature.id);
		if (!ids.length) return;

		const activationOffset = 128;
		const atBottom =
			window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
		if (atBottom) {
			activeSectionId = ids[ids.length - 1];
			return;
		}

		let current = ids[0];
		for (const id of ids) {
			const el = document.getElementById(id);
			if (!el) continue;
			if (el.getBoundingClientRect().top <= activationOffset) {
				current = id;
			} else {
				break;
			}
		}
		activeSectionId = current;
	}

	function scheduleActiveSectionUpdate() {
		if (scrollSpyRaf) return;
		scrollSpyRaf = window.requestAnimationFrame(updateActiveSection);
	}

	onMount(() => {
		updateActiveSection();
		return () => {
			if (scrollSpyRaf) window.cancelAnimationFrame(scrollSpyRaf);
		};
	});

	const portalOptions = [
		{ value: 'doctor', label: 'Doctor portal', icon: 'stethoscope' },
		{ value: 'patient', label: 'Patient portal', icon: 'person' }
	] as const;

	const globalViewportOptions: readonly { value: DemoViewport | ''; label: string; icon: string }[] = [
		{ value: 'web', label: 'Web', icon: 'computer' },
		{ value: 'mobile', label: 'Mobile', icon: 'smartphone' }
	];

	const featureViewportOptions = [
		{ value: 'web', label: 'Web view', icon: 'computer' },
		{ value: 'mobile', label: 'Mobile view', icon: 'smartphone' }
	] as const;

	const portalCopy = $derived(
		activePortal === 'doctor'
			? {
					kicker: 'Doctor portal guide',
					title: 'Every clinical workflow, step by step on web and mobile.',
					summary:
						'Walk through daily schedule & booking controls, practice analytics, patient directory and chart timelines, live clinical intake, structured e-prescriptions, diagnostic & vaccination orders, itemized billing, medical certificates, sign-off review, and clinic/at-home visitation hours.',
					indexLabel: 'Doctor features index'
				}
			: {
					kicker: 'Patient portal guide',
					title: 'Your health record, care plan, and privacy controls on web and mobile.',
					summary:
						'Explore how patients book visits, follow daily prescriptions, upload test results, track stackable monitoring graphs, share controlled access via QR code or My Circle, and keep their complete medical timeline in one place.',
					indexLabel: 'Patient features index'
				}
	);

	function getView(id: string): DemoViewport {
		return viewByFeature[id] ?? 'web';
	}

	function setView(id: string, next: DemoViewport) {
		viewByFeature[id] = next;
	}

	function setAllViews(next: DemoViewport) {
		for (const feature of activeFeatures) {
			viewByFeature[feature.id] = next;
		}
	}

	function mediaKey(featureId: string, view: DemoViewport): string {
		return `${featureId}:${view}`;
	}

	function bindVideo(key: string) {
		return (node: HTMLVideoElement) => {
			videoRefs[key] = node;
			return () => {
				if (videoRefs[key] === node) {
					delete videoRefs[key];
				}
			};
		};
	}

	function seekToChapter(key: string, offsetSec: number) {
		const video = videoRefs[key];
		if (!video) return;
		video.currentTime = offsetSec;
		currentTimeByKey[key] = offsetSec;
		void video.play().catch(() => {});
	}

	function getActiveChapterIndex(chapters: DemoMediaChapter[], currentTime: number): number {
		let activeIndex = 0;
		for (let i = 0; i < chapters.length; i += 1) {
			if (currentTime + 0.15 >= chapters[i].offsetSec) {
				activeIndex = i;
			}
		}
		return activeIndex;
	}

	const allView = $derived<DemoViewport | ''>(
		activeFeatures.every((feature) => getView(feature.id) === 'web')
			? 'web'
			: activeFeatures.every((feature) => getView(feature.id) === 'mobile')
				? 'mobile'
				: ''
	);
</script>

<svelte:window onscroll={scheduleActiveSectionUpdate} onresize={scheduleActiveSectionUpdate} />

<svelte:head>
	<title>Feature walkthrough · careOS</title>
</svelte:head>

<div class="scheme-{activePortal} min-h-dvh bg-canvas text-ink">
	<header class="sticky top-0 z-header border-b border-line bg-surface">
		<div class="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 lg:h-16 lg:px-8">
			<div class="flex min-w-0 items-center gap-3">
				<a class="text-lg font-semibold tracking-tight text-ink" href={data.backHref}>
					care<span class="font-mono font-medium text-brand">OS</span>
				</a>
				<span class="hidden h-4 w-px bg-line sm:inline-block" aria-hidden="true"></span>
				<span class="kicker hidden sm:inline-block">Feature walkthrough</span>
			</div>
			<a class="btn-sm-line shrink-0" href={data.backHref}>
				<Icon name="arrow_back" class="text-[16px]" />
				{data.backLabel}
			</a>
		</div>
	</header>

	<div class="mx-auto max-w-6xl px-4 pt-6 pb-16 lg:px-8 lg:pt-10">
		<section class="rounded-lg border border-line bg-surface p-5 sm:p-7 lg:p-8">
			<div class="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
				<div class="max-w-2xl">
					<p class="kicker text-brand">{portalCopy.kicker}</p>
					<h1 class="display mt-2 text-2xl font-bold text-ink lg:text-3xl">
						{portalCopy.title}
					</h1>
					<p class="mt-2 text-sm leading-relaxed text-muted">
						{portalCopy.summary}
					</p>
				</div>

				<div class="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
					<SegmentedControl
						mode="tablist"
						tone="brand"
						size="md"
						ariaLabel="Portal guide"
						options={portalOptions}
						value={activePortal}
						onchange={(next) => {
							chosenPortal = next;
							activeSectionId = '';
							scheduleActiveSectionUpdate();
						}}
					/>

					<div class="flex items-center gap-2 text-xs text-muted">
						<span class="font-medium">Preview all:</span>
						<SegmentedControl
							mode="group"
							tone="brand"
							size="sm"
							ariaLabel="Preview all features viewport"
							options={globalViewportOptions}
							value={allView}
							onchange={(next) => {
								if (next === 'web' || next === 'mobile') setAllViews(next);
							}}
						/>
					</div>
				</div>
			</div>

			<nav class="no-scrollbar mt-6 flex gap-2 overflow-x-auto border-t border-line pt-4 lg:hidden" aria-label="Jump to feature">
				{#each activeFeatures as feature (feature.id)}
					<a
						class="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand hover:text-brand pointer-coarse:min-h-11"
						href="#{feature.id}"
					>
						{feature.title}
					</a>
				{/each}
			</nav>
		</section>

		<div class="mt-8 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:items-start lg:gap-8">
			<aside class="sticky top-24 hidden lg:block" aria-label={portalCopy.indexLabel}>
				<p class="kicker px-2 pb-2">On this page</p>
				<ol class="space-y-0.5 border-l border-line">
					{#each activeFeatures as feature (feature.id)}
						{@const isActive = currentSectionId === feature.id}
						<li>
							<a
								class={[
									'group flex items-baseline gap-2.5 border-l-2 py-2 pr-2 pl-3 text-sm transition-colors motion-reduce:transition-none hover:border-brand hover:bg-surface hover:text-ink',
									isActive
										? 'border-brand bg-surface font-bold text-ink'
										: 'border-transparent font-medium text-muted'
								]}
								aria-current={isActive ? 'location' : undefined}
								href="#{feature.id}"
								onclick={() => (activeSectionId = feature.id)}
							>
								<span class="leading-snug">{feature.title}</span>
							</a>
						</li>
					{/each}
				</ol>
			</aside>

			<main class="space-y-8">
				{#each activeFeatures as feature (feature.id)}
					{@const activeView = getView(feature.id)}
					{@const activeMedia = feature.media[activeView]}
					{@const key = mediaKey(feature.id, activeView)}
					{@const videoSrc = resolveDemoMediaSrc(activeMedia, data.videoCdnBase)}
					{@const chapters = activeMedia.chapters ?? []}
					{@const activeChapterIdx = chapters.length > 0 ? getActiveChapterIndex(chapters, currentTimeByKey[key] ?? 0) : -1}
					<section
						id={feature.id}
						aria-labelledby="heading-{feature.id}"
						class="scroll-mt-20 overflow-hidden rounded-lg border border-line bg-surface"
					>
						<div class="border-b border-line p-5 sm:p-6">
							<div class="flex flex-wrap items-center gap-2">
								<span class="kicker text-muted">{feature.category}</span>
							</div>

							<h2 id="heading-{feature.id}" class="display mt-1.5 text-xl font-bold text-ink">
								{feature.title}
							</h2>

							<p class="mt-2.5 max-w-3xl text-sm leading-relaxed text-muted">
								{feature.summary}
							</p>

							<ul class="mt-5 grid gap-3 sm:grid-cols-2">
								{#each feature.highlights as item (item.label)}
									<li
										class={[
											'rounded-md border px-3.5 py-3',
											item.wide && 'sm:col-span-2',
											item.note ? 'border-brand-tint bg-brand-wash' : 'border-line bg-surface-subtle'
										]}
									>
										<p class="text-sm font-semibold text-ink">{item.label}</p>
										<p class="mt-1 text-sm leading-relaxed text-muted">{item.detail}</p>
										{#if item.note}
											<div class="mt-3 flex items-start gap-2.5 border-t border-brand-tint pt-3">
												<Icon name="diversity_3" class="mt-0.5 shrink-0 text-[18px] text-brand" />
												<div class="min-w-0">
													<p class="text-sm font-semibold text-brand-strong">{item.note.title}</p>
													<p class="mt-0.5 text-sm leading-relaxed text-ink-secondary">{item.note.body}</p>
												</div>
											</div>
										{/if}
									</li>
								{/each}
							</ul>
						</div>

						<div class="bg-surface-subtle p-5 sm:p-6">
							<div class="flex flex-wrap items-center justify-between gap-3">
								<div class="flex min-w-0 flex-wrap items-center gap-2">
									<p class="min-w-0 text-sm font-semibold text-ink">{activeMedia.label}</p>
									{#if activeMedia.duration}
										<span class="nums inline-flex items-center rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted">
											{activeMedia.duration}
										</span>
									{/if}
								</div>

								<SegmentedControl
									mode="group"
									tone="brand"
									size="sm"
									ariaLabel="Choose viewport preview for {feature.title}"
									options={featureViewportOptions}
									value={activeView}
									onchange={(next) => setView(feature.id, next)}
								/>
							</div>

							<div class="mt-4">
								{#if videoSrc}
									{#if activeView === 'web'}
										<div class="overflow-hidden rounded-lg border border-line-strong bg-surface shadow-sm">
											<div class="flex items-center justify-between border-b border-line bg-surface-subtle px-3.5 py-2">
												<div class="flex items-center gap-1.5" aria-hidden="true">
													<span class="h-2.5 w-2.5 rounded-full bg-line-strong"></span>
													<span class="h-2.5 w-2.5 rounded-full bg-line-strong"></span>
													<span class="h-2.5 w-2.5 rounded-full bg-line-strong"></span>
												</div>
												<span class="rounded border border-line bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
													careOS · desktop
												</span>
												<span class="w-10" aria-hidden="true"></span>
											</div>

											<div class="relative flex aspect-video w-full items-center justify-center bg-brand-wash">
												<!-- svelte-ignore a11y_media_has_caption -->
												<video
													{@attach bindVideo(key)}
													class="h-full w-full bg-ink object-contain"
													controls
													playsinline
													preload="metadata"
													src={videoSrc}
													poster={activeMedia.poster}
													ontimeupdate={(e) => {
														currentTimeByKey[key] = e.currentTarget.currentTime;
													}}
												></video>
											</div>
										</div>
									{:else}
										<div class="flex justify-center rounded-lg border border-line bg-surface px-4 py-6 sm:py-8">
											<div class="w-full max-w-[17.5rem] overflow-hidden rounded-[2rem] border-[6px] border-ink bg-ink shadow-md">
												<div class="flex items-center justify-between bg-ink px-5 pt-2.5 pb-2 text-[11px] font-medium text-surface/75">
													<span class="nums">9:41</span>
													<span class="h-1.5 w-12 rounded-full bg-surface/20" aria-hidden="true"></span>
													<span class="w-6" aria-hidden="true"></span>
												</div>

												<div class="relative flex aspect-[9/17] w-full items-center justify-center overflow-hidden rounded-[1.4rem] bg-brand-wash">
													<!-- svelte-ignore a11y_media_has_caption -->
													<video
														{@attach bindVideo(key)}
														class="h-full w-full rounded-[1.1rem] bg-ink object-cover"
														controls
														playsinline
														preload="metadata"
														src={videoSrc}
														poster={activeMedia.poster}
														ontimeupdate={(e) => {
															currentTimeByKey[key] = e.currentTarget.currentTime;
														}}
													></video>
												</div>

												<div class="flex justify-center bg-ink py-2" aria-hidden="true">
													<span class="h-1 w-20 rounded-full bg-surface/30"></span>
												</div>
											</div>
										</div>
									{/if}
								{:else}
									<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-brand-wash px-4 py-3.5">
										<div class="flex min-w-0 items-start gap-3">
											<span class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-brand-tint bg-surface text-brand">
												<Icon name={activeView === 'web' ? 'computer' : 'smartphone'} class="text-[20px]" />
											</span>
											<div class="min-w-0">
												<p class="text-sm font-semibold text-ink">
													{activeView === 'web' ? 'Desktop walkthrough video' : 'Mobile walkthrough video'}
												</p>
												<p class="mt-0.5 text-xs leading-relaxed text-muted">{activeMedia.caption}</p>
												{#if activeMedia.filename}
													<p class="mt-1.5 font-mono text-[11px] text-ink-secondary">
														Clip: <span class="rounded bg-surface px-1.5 py-0.5">{activeMedia.filename}</span>
													</p>
												{/if}
											</div>
										</div>
										<span class="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-muted">
											<span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true"></span>
											{activeMedia.filename ? 'Ready for CDN upload' : 'Recording coming soon'}
										</span>
									</div>
								{/if}

								{#if chapters.length > 1}
									<div class="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Video chapters for {feature.title}">
										<span class="mr-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
											In this clip
										</span>
										{#each chapters as chapter, idx (chapter.offsetSec)}
											{#if videoSrc}
												<button
													type="button"
													onclick={() => seekToChapter(key, chapter.offsetSec)}
													class={[
														'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
														idx === activeChapterIdx
															? 'border-brand bg-brand-wash text-brand-strong'
															: 'border-line bg-surface text-muted hover:border-brand hover:text-ink'
													]}
												>
													<span class="nums font-mono text-[11px] text-brand">{chapter.timestamp}</span>
													<span>{chapter.label}</span>
												</button>
											{:else}
												<span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted">
													<span class="nums font-mono text-[11px] text-brand">{chapter.timestamp}</span>
													<span>{chapter.label}</span>
												</span>
											{/if}
										{/each}
									</div>
								{/if}
							</div>

							<p class="mt-3 text-xs text-muted">{activeMedia.caption}</p>
						</div>
					</section>
				{/each}
			</main>
		</div>
	</div>
</div>
