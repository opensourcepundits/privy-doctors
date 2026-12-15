<script lang="ts">
	import { browser } from '$app/environment';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import ReportRecord from '#lib/components/ReportRecord.svelte';
	import VisitRecord from '#lib/components/VisitRecord.svelte';
	import { formatDate, formatExactDate, liveDay } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let promptDismissed = $state(false);

	const shared = $derived(data.status === 'ok' && data.patient && data.share ? data : null);
	const patient = $derived(shared?.patient ?? null);
	const share = $derived(shared?.share ?? null);
	const access = $derived(shared?.viewerAccess ?? null);
	const scheme = $derived(data.role === 'doctor' ? 'scheme-doctor' : 'scheme-patient');
	const sharePath = $derived(share ? `/share/${share.token}` : '');
	const nextQuery = $derived(sharePath ? `?next=${encodeURIComponent(sharePath)}` : '');
	const eventKindLabel = $derived(
		!share
			? 'event'
			: share.kind === 'report'
				? 'self report'
				: share.kind === 'monitoring'
					? 'tracking task'
					: 'consultation'
	);
	const patientName = $derived(
		patient ? `${patient.firstName} ${patient.lastName}`.trim() : ''
	);
	const activeToday = $derived(browser ? liveDay() : shared?.monitoring?.today ?? liveDay());
</script>

<svelte:head>
	<title>
		{shared ? `Shared ${eventKindLabel} · careOS` : 'Shared event · careOS'}
	</title>
</svelte:head>

<div class={[scheme, 'min-h-dvh bg-canvas text-ink']}>
	<header class="sticky top-0 z-header border-b border-line bg-surface/95 backdrop-blur-sm">
		<div class="mx-auto flex min-h-14 max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-2">
			<div class="flex items-center gap-2.5">
				<a
					class="text-lg font-semibold tracking-tight text-ink"
					href={data.signedIn ? (data.role === 'doctor' ? '/doctor' : '/patient') : '/login'}
				>
					care<span class="font-mono font-medium text-brand">OS</span>
				</a>
				<Badge tone="brand">{share?.kind === 'monitoring' ? 'Shared tracking data' : 'Shared event'}</Badge>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#if !data.signedIn}
					<a class="btn-sm-line" href="/login{nextQuery}">Sign in</a>
					<a class="btn-sm" href="/register{nextQuery}">Create account</a>
				{:else if access?.kind === 'owner'}
					<a class="btn-sm" href={access.historyHref}>
						<Icon name="history" class="text-[16px]" />
						Full history
					</a>
				{:else if access?.kind === 'doctor_granted'}
					<a class="btn-sm" href={access.chartHref}>
						<Icon name="folder_shared" class="text-[16px]" />
						Open full chart
					</a>
				{:else if access?.kind === 'doctor_request'}
					<a class="btn-sm" href={access.requestHref}>
						<Icon name="lock_open" class="text-[16px]" />
						Request full access
					</a>
				{:else if access?.kind === 'trustee'}
					<a class="btn-sm" href={access.circleHref}>
						<Icon name="history" class="text-[16px]" />
						Full history
					</a>
				{:else}
					<a class="btn-sm-line" href={data.role === 'doctor' ? '/doctor' : '/patient/history'}>
						Open careOS
					</a>
				{/if}
			</div>
		</div>
	</header>

	<main class="mx-auto max-w-3xl pb-12">
		{#if !shared || !patient || !share}
			<section class="px-4 pt-8 lg:px-0">
				<article class="card max-w-lg space-y-3 p-6">
					<p class="kicker">Shared link</p>
					<h1 class="display text-2xl font-bold text-ink">
						{data.status === 'deleted'
							? 'This medical record was deleted'
							: 'This share link is no longer valid'}
					</h1>
					<p class="text-sm text-muted">
						{#if data.status === 'deleted'}
							The patient permanently deleted this medical record, so shared events from it can no longer be opened.
						{:else}
							This link may have expired or been revoked by the person who shared it. Ask them to share a fresh link, or sign in to careOS.
						{/if}
					</p>
					<div class="flex flex-wrap gap-2 pt-2">
						{#if !data.signedIn}
							<a class="btn" href="/register">Create an account</a>
							<a class="btn-line" href="/login">Sign in</a>
						{:else}
							<a class="btn" href={data.role === 'doctor' ? '/doctor' : '/patient/history'}>
								Return to careOS
							</a>
						{/if}
					</div>
				</article>
			</section>
		{:else}
			<section class="px-4 pt-5 lg:px-0">
				{#if !data.signedIn && !promptDismissed}
					<aside
						class="rounded-xl border border-brand-tint bg-brand-wash p-4 shadow-sm sm:p-5"
						aria-labelledby="share-account-prompt-heading"
					>
						<div class="flex items-start justify-between gap-3">
							<div class="flex min-w-0 items-start gap-3">
								<span
									class="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand text-surface"
									aria-hidden="true"
								>
									<Icon name="history" class="text-[20px]" />
								</span>
								<div class="min-w-0">
									<p class="kicker text-brand">Single shared event · Limited preview</p>
									<h2 id="share-account-prompt-heading" class="display mt-0.5 text-lg font-bold text-ink">
										Create an account to access the full history
									</h2>
									<p class="mt-1 text-sm text-ink-secondary">
										You are viewing one shared {eventKindLabel} for <span class="font-semibold text-ink">{patientName}</span>.
										Create a careOS account to unlock full medical history, follow-ups, and shared care records.
									</p>
								</div>
							</div>
							<button
								class="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-brand-soft hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
								type="button"
								aria-label="Dismiss account prompt"
								onclick={() => (promptDismissed = true)}
							>
								<Icon name="close" class="text-[18px]" />
							</button>
						</div>
						<div class="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
							<a class="btn sm:w-auto" href="/register{nextQuery}">
								<Icon name="person_add" class="text-[18px]" />
								Create an account
							</a>
							<a class="btn-line sm:w-auto" href="/login{nextQuery}">Sign in</a>
							<a
								class="inline-flex min-h-9 items-center px-1 text-xs font-semibold text-brand hover:underline sm:ml-auto"
								href="/doctors/login{nextQuery}"
							>
								Clinician sign in
							</a>
						</div>
					</aside>
				{:else if access?.kind === 'owner'}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
						<p class="text-ink-secondary">
							Shared link preview for your chart{share.expiresAt
								? ` · Expires ${formatExactDate(share.expiresAt)}`
								: ''}.
						</p>
						<a class="font-semibold text-brand hover:underline" href={access.historyHref}>
							View full history
						</a>
					</div>
				{:else if access?.kind === 'doctor_granted'}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-tint bg-brand-wash px-4 py-3 text-sm">
						<p class="text-ink-secondary">
							Shared {eventKindLabel} for <span class="font-semibold text-ink">{patientName}</span> ({patient.pid}).
						</p>
						<a class="font-semibold text-brand hover:underline" href={access.chartHref}>
							Open full patient chart
						</a>
					</div>
				{:else if access?.kind === 'doctor_request'}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-tint bg-brand-wash px-4 py-3 text-sm">
						<p class="text-ink-secondary">
							Viewing one shared {eventKindLabel} for <span class="font-semibold text-ink">{patientName}</span>. Request chart access to view full history.
						</p>
						<a class="btn-sm" href={access.requestHref}>Request full history access</a>
					</div>
				{:else if access?.kind === 'trustee'}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-tint bg-brand-wash px-4 py-3 text-sm">
						<p class="text-ink-secondary">
							Shared {eventKindLabel} for <span class="font-semibold text-ink">{patientName}</span>.
						</p>
						<a class="font-semibold text-brand hover:underline" href={access.circleHref}>
							Open full chart in My Circle
						</a>
					</div>
				{:else if access?.kind === 'patient_other'}
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
						<p class="text-ink-secondary">
							Viewing one shared {eventKindLabel} for <span class="font-semibold text-ink">{patientName}</span>. Ask them to add you to My Circle for full history access.
						</p>
						<a class="font-semibold text-brand hover:underline" href={access.circleHref}>
							Open My Circle
						</a>
					</div>
				{/if}
			</section>

			<div class="px-4 pt-3 lg:px-0">
				<p class="text-xs text-muted">
					Patient: <span class="font-semibold text-ink">{patientName}</span>
					{#if share.expiresAt}
						· Link expires <span class="nums">{formatExactDate(share.expiresAt)}</span>
					{/if}
				</p>
			</div>

			{#if shared.record}
				<VisitRecord
					record={shared.record}
					pid={patient.pid}
					portal="patient"
					sharedToken={share.token}
				/>
			{:else if shared.report}
				<ReportRecord report={shared.report} sharedToken={share.token} />
			{:else if shared.monitoring}
				{@const plan = shared.monitoring.plan}
				{@const planEntries = shared.monitoring.entries}
				<section class="space-y-4 px-4 pt-4 lg:px-0">
					<article class="card space-y-2">
						<div class="flex flex-wrap items-start justify-between gap-2">
							<div class="min-w-0">
								<p class="kicker">
									{plan.source === 'ordered' ? 'Ordered by clinician' : 'Self-started tracking'}
								</p>
								<h1 class="display mt-0.5 text-2xl font-bold text-ink">{plan.title}</h1>
							</div>
							<Badge
								tone={plan.status === 'completed'
									? 'success'
									: plan.status === 'paused'
										? 'muted'
										: 'brand'}
							>
								{plan.status}
							</Badge>
						</div>
						<p class="text-sm text-brand">
							{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}
						</p>
						{#if plan.instructions}
							<p class="text-sm text-ink-secondary">{plan.instructions}</p>
						{/if}
						<p class="text-xs text-muted">
							<strong class="nums text-ink">{planEntries.length}</strong>
							{planEntries.length === 1 ? 'reading' : 'readings'} logged
							{#if plan.doctor_name} · <Mention text={plan.doctor_name} />{/if}
							· Started {formatDate(plan.starts_on)}
						</p>
					</article>

					<MonitoringChartStack
						plans={[plan]}
						entries={planEntries}
						today={activeToday}
						initialPlanIds={[plan.id]}
						allowDeleteEntry={false}
					/>
				</section>
			{/if}

			{#if !data.signedIn}
				<section class="px-4 pt-4 lg:px-0">
					<article class="card flex flex-col gap-3 border-brand-tint bg-surface sm:flex-row sm:items-center sm:justify-between">
						<div class="min-w-0">
							<p class="kicker text-brand">Full medical history</p>
							<p class="mt-0.5 text-sm font-semibold text-ink">
								Need access to the complete timeline, labs, prescriptions, and follow-ups?
							</p>
							<p class="mt-0.5 text-xs text-muted">
								Create a careOS account or sign in to view full history with patient consent.
							</p>
						</div>
						<div class="flex shrink-0 flex-wrap items-center gap-2">
							<a class="btn-sm" href="/register{nextQuery}">Create account</a>
							<a class="btn-sm-line" href="/login{nextQuery}">Sign in</a>
						</div>
					</article>
				</section>
			{/if}
		{/if}
	</main>
</div>
