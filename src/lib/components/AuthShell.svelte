<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PwaInstallBanner from '#lib/components/PwaInstallBanner.svelte';

	let {
		role,
		title,
		intro = '',
		solo = false,
		children,
		footer
	}: {
		role: 'patient' | 'doctor';
		title: string;
		intro?: string;
		solo?: boolean;
		children: Snippet;
		footer?: Snippet;
	} = $props();

	const demoFrom = $derived(
		page.url.pathname === '/login' || page.url.pathname === '/doctors/login' || page.url.pathname === '/register'
			? page.url.pathname
			: role === 'doctor'
				? '/doctors/login'
				: '/login'
	);
	const demoHref = $derived(`/demo?from=${encodeURIComponent(demoFrom)}`);
	const demoLabel = $derived(
		role === 'doctor' ? 'Explore doctor features & walkthrough' : 'Explore patient features & walkthrough'
	);

	const tabs = [
		{ id: 'patient', label: 'Patient', href: '/login', icon: 'person' },
		{ id: 'doctor', label: 'Doctor', href: '/doctors/login', icon: 'stethoscope' }
	] as const;

	const panel = {
		patient: {
			kicker: 'Patient portal',
			headline: 'Your visits, prescriptions and results, kept in one record.',
			points: ['Book and reschedule visits', 'Tests, results and certificates', 'Choose which doctors can open your chart']
		},
		doctor: {
			kicker: 'Clinic',
			headline: "The clinic day, the patient's chart and every referral in one place.",
			points: ["Today's schedule and bookings", 'Charts opened with patient consent', 'Consults, orders and referrals']
		}
	};
	const soloDoctorPanel = {
		kicker: 'Private practice',
		headline: 'Your schedule, patient records and prescriptions in one private workspace.',
		points: [
			"Today's clinic schedule and upcoming appointments",
			'Your own alphabetical patient directory and charts',
			'Consultations, prescriptions, orders and certificates'
		]
	};
	const side = $derived(solo && role === 'doctor' ? soloDoctorPanel : panel[role]);
</script>

<main class="scheme-{role} grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
	<aside class="hidden flex-col justify-between border-r border-line bg-surface p-12 lg:flex xl:p-16">
		<p class="text-xl font-semibold tracking-tight text-ink">care<span class="font-mono font-medium text-brand">OS</span></p>
		<div class="max-w-md">
			<p class="kicker text-brand">{side.kicker}</p>
			<p class="display mt-3 text-3xl leading-snug text-ink">{side.headline}</p>
			<ul class="mt-8 border-t border-line">
				{#each side.points as point, index (point)}
					<li class="flex gap-4 border-b border-line py-3 text-[15px] text-ink-secondary">
						<span class="nums text-sm text-muted">0{index + 1}</span>{point}
					</li>
				{/each}
			</ul>
		</div>
		<p class="text-sm text-muted">Private practice</p>
	</aside>

	<div class="flex flex-col px-5 pt-6 pb-8 lg:items-center lg:justify-center lg:p-12">
		<div class="w-full max-w-[26rem]">
			<p class="text-xl font-semibold tracking-tight text-ink lg:hidden">care<span class="font-mono font-medium text-brand">OS</span></p>
			<PwaInstallBanner compact class="mt-4 lg:mt-0 lg:mb-5" />

			{#if !solo}
				<nav class="mt-6 grid grid-cols-2 border-b border-line lg:mt-0" aria-label="Who is signing in">
					{#each tabs as tab (tab.id)}
						<a
							href={tab.href}
							aria-current={role === tab.id ? 'page' : undefined}
							class={[
								`scheme-${tab.id}`,
								'-mb-px flex min-h-12 items-center justify-center gap-2 border-b-2 text-[15px] font-semibold transition-colors motion-reduce:transition-none',
								role === tab.id
									? 'border-brand text-brand'
									: 'border-transparent text-muted hover:text-ink'
							]}
						>
							<Icon name={tab.icon} class="text-[20px]" />
							{tab.label}
						</a>
					{/each}
				</nav>
			{/if}

			<h1 class={['display text-[1.75rem] text-ink', solo ? 'mt-6 lg:mt-0' : 'mt-8']}>{title}</h1>
			{#if intro}<p class="mt-1 text-[15px] text-muted">{intro}</p>{/if}

			<div class="mt-6">
				{@render children()}
			</div>

			{#if footer}
				<div class="mt-6 border-t border-line pt-5 text-sm text-muted">
					{@render footer()}
				</div>
			{/if}

			{#if !solo}
				<div class="mt-5 border-t border-line pt-4">
					<a
						class="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand hover:underline"
						href={demoHref}
					>
						<Icon name="play_circle" class="text-[18px]" />
						{demoLabel}
					</a>
				</div>
			{/if}
		</div>
	</div>
</main>
