<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import {
		DOCTOR_DEMO_FEATURES,
		PATIENT_DEMO_FEATURES,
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

	const activeFeatures = $derived(
		activePortal === 'doctor' ? DOCTOR_DEMO_FEATURES : PATIENT_DEMO_FEATURES
	);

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
					title: 'Every clinical feature, side by side on web and mobile.',
					summary:
						'Explore how clinicians manage daily bookings, unlock consent-gated charts (including delegated approvals through My Circle), inspect the full medical timeline, run consultations, write e-prescriptions, and track patient follow-up tasks.',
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

	const allView = $derived<DemoViewport | ''>(
		activeFeatures.every((feature) => getView(feature.id) === 'web')
			? 'web'
			: activeFeatures.every((feature) => getView(feature.id) === 'mobile')
				? 'mobile'
				: ''
	);
</script>

<svelte:head>
	<title>Feature walkthrough · careOS</title>
</svelte:head>

<div class="scheme-{activePortal} min-h-dvh bg-canvas text-ink">
	<header class="sticky top-0 z-30 border-b border-line bg-surface">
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
						onchange={(next) => (chosenPortal = next)}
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

			<nav class="mt-6 flex gap-2 overflow-x-auto border-t border-line pt-4 lg:hidden" aria-label="Jump to feature">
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
						<li>
							<a
								class="group flex items-baseline gap-2.5 border-l-2 border-transparent py-2 pl-3 text-sm font-medium text-muted transition-colors hover:border-brand hover:bg-surface hover:text-ink"
								href="#{feature.id}"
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
					<section
						id={feature.id}
						aria-labelledby="heading-{feature.id}"
						class="scroll-mt-20 overflow-hidden rounded-lg border border-line bg-surface"
					>
						<div class="border-b border-line p-5 sm:p-6">
							<h2 id="heading-{feature.id}" class="display text-xl font-bold text-ink">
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
								<p class="min-w-0 text-sm font-semibold text-ink">{activeMedia.label}</p>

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

										<div
											class={[
												'relative flex aspect-video w-full flex-col items-center justify-center bg-brand-wash text-center',
												!activeMedia.src && 'p-6'
											]}
										>
											{#if activeMedia.src}
												<!-- svelte-ignore a11y_media_has_caption -->
												<video
													class="h-full w-full bg-ink object-contain"
													controls
													playsinline
													preload="metadata"
													src={activeMedia.src}
													poster={activeMedia.poster}
												></video>
											{:else}
												<div class="flex h-14 w-14 items-center justify-center rounded-full border border-brand-tint bg-surface text-brand shadow-sm">
													<Icon name="play_arrow" filled class="text-[30px]" />
												</div>
												<p class="mt-4 text-sm font-semibold text-ink">Web walkthrough video space</p>
												<p class="mt-1 max-w-md text-sm leading-relaxed text-muted">{activeMedia.caption}</p>
												<span class="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-muted">
													<span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true"></span>
													Recording not yet attached
												</span>
											{/if}
										</div>
									</div>
								{:else}
									<div class="flex justify-center rounded-lg border border-dashed border-line-strong bg-surface px-4 py-6 sm:py-8">
										<div class="w-full max-w-[17.5rem] overflow-hidden rounded-[2rem] border-[6px] border-ink bg-ink shadow-md">
											<div class="flex items-center justify-between bg-ink px-5 pt-2.5 pb-2 text-[11px] font-medium text-surface/75">
												<span class="nums">9:41</span>
												<span class="h-1.5 w-12 rounded-full bg-surface/20" aria-hidden="true"></span>
												<span class="w-6" aria-hidden="true"></span>
											</div>

											<div
												class={[
													'relative flex aspect-[9/17] w-full flex-col items-center justify-center overflow-hidden rounded-[1.4rem] bg-brand-wash text-center',
													!activeMedia.src && 'p-5'
												]}
											>
												{#if activeMedia.src}
													<!-- svelte-ignore a11y_media_has_caption -->
													<video
														class="h-full w-full rounded-[1.1rem] bg-ink object-cover"
														controls
														playsinline
														preload="metadata"
														src={activeMedia.src}
														poster={activeMedia.poster}
													></video>
												{:else}
													<div class="flex h-12 w-12 items-center justify-center rounded-full border border-brand-tint bg-surface text-brand shadow-sm">
														<Icon name="play_arrow" filled class="text-[26px]" />
													</div>
													<p class="mt-3.5 text-sm font-semibold text-ink">Mobile video space</p>
													<p class="mt-1 text-xs leading-relaxed text-muted">{activeMedia.caption}</p>
													<span class="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-muted">
														<span class="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true"></span>
														Recording pending
													</span>
												{/if}
											</div>

											<div class="flex justify-center bg-ink py-2" aria-hidden="true">
												<span class="h-1 w-20 rounded-full bg-surface/30"></span>
											</div>
										</div>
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
