<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import MonitoringChartStack from '#lib/components/MonitoringChartStack.svelte';
	import MonitoringPlanBuilder from '#lib/components/MonitoringPlanBuilder.svelte';
	import Select from '#lib/components/Select.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import { formatDate } from '#lib/format';
	import { describeMonitoringPlan } from '#lib/monitoring';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let editingPlanId = $state<number | null>(null);
	let linkOpen = $state(false);
	let chosenTarget = $state('');
	let chosenConsultId = $state('');
	let linking = $state(false);

	const unlinkedSelfPlans = $derived(
		data.plans.filter((plan) => plan.source === 'self' && plan.consultation_id == null)
	);

	const linkOptions = $derived([
		...unlinkedSelfPlans.map((plan) => ({
			value: `plan:${plan.id}`,
			label: `Monitoring task · ${plan.title}`
		})),
		...data.selfMedicines.map((item) => ({
			value: `report:${item.id}`,
			label: `${item.kind === 'treatment' ? 'Self-reported treatment' : 'Self-reported medicine'} · ${item.title}${item.meds ? ` (${item.meds})` : ''}`
		}))
	]);

	const consultOptions = $derived(
		data.completedConsults.map((consult) => ({
			value: String(consult.id),
			label: `${formatDate(consult.started_at)} · ${consult.title} (${consult.code})`
		}))
	);

	function openLinkFor(target = '') {
		chosenTarget = target || linkOptions[0]?.value || '';
		chosenConsultId = chosenConsultId || consultOptions[0]?.value || '';
		linkOpen = true;
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand pointer-coarse:min-h-11" href="/doctor/patients/{data.patient.pid}?tab=tasks">
		<Icon name="arrow_back" class="text-base" /> Back to tasks
	</a>
	<div class="mt-2 flex flex-wrap items-end justify-between gap-3">
		<div>
			<p class="kicker">Clinical monitoring · {data.patient.pid}</p>
			<h1 class="display text-2xl font-bold text-ink">{data.patient.first_name} {data.patient.last_name}</h1>
			<p class="mt-0.5 text-sm text-muted">
				Compare tracking data across ordered and shared self-tracking plans.
			</p>
		</div>
		<button
			class={linkOpen ? 'btn-sm-line' : 'btn-sm'}
			type="button"
			onclick={() => {
				if (linkOpen) linkOpen = false;
				else openLinkFor();
			}}
		>
			<Icon name={linkOpen ? 'close' : 'link'} class="text-[16px]" />
			{linkOpen ? 'Close link form' : 'Link to consultation'}
		</button>
	</div>
</header>

<section class="space-y-4 px-4 py-4 pb-8 lg:px-0">
	{#if form && 'linked' in form && form.linked}
		<p class="rounded-lg border border-success-border bg-success-soft px-3 py-2 text-sm font-medium text-success-fg" role="status">
			Linked to your completed consultation. It now appears on that visit record.
		</p>
	{/if}

	{#if linkOpen}
		<article class="card space-y-3">
			<div>
				<h2 class="display text-base font-semibold text-ink">Link self-reported task or medicine to a completed consultation</h2>
				<p class="mt-0.5 text-xs text-muted">
					Attach a patient’s self-reported monitoring task or medicine/treatment to one of your finalized consultations.
				</p>
			</div>

			{#if form && 'linkError' in form && form.linkError}
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.linkError}</p>
			{/if}

			{#if !data.completedConsults.length}
				<p class="text-sm text-muted">You do not have any completed consultations on file for this patient yet.</p>
			{:else if !linkOptions.length}
				<p class="text-sm text-muted">This patient has no unlinked self-reported monitoring tasks or medicines available to link.</p>
			{:else}
				<form
					class="space-y-3"
					method="POST"
					action="?/linkToConsult"
					use:enhance={() => {
						linking = true;
						return async ({ result, update }) => {
							linking = false;
							if (result.type === 'success') {
								linkOpen = false;
								chosenTarget = '';
							}
							await update();
						};
					}}
				>
					<label class="block text-sm font-semibold text-ink" for="link-target">
						Self-reported task or medicine
						<Select
							class="mt-1"
							id="link-target"
							name="target"
							required
							placeholder="Choose an item"
							bind:value={chosenTarget}
							options={linkOptions}
						/>
					</label>

					<label class="block text-sm font-semibold text-ink" for="link-consult">
						Your completed consultation
						<Select
							class="mt-1"
							id="link-consult"
							name="consultation_id"
							required
							placeholder="Choose a completed consultation"
							bind:value={chosenConsultId}
							options={consultOptions}
						/>
					</label>

					<div class="flex flex-wrap gap-2">
						<button class="btn-sm" type="submit" disabled={linking || !chosenTarget || !chosenConsultId}>
							<Icon name="link" class="text-[16px]" />
							{linking ? 'Linking…' : 'Link to consultation'}
						</button>
						<button class="btn-sm-line" type="button" onclick={() => (linkOpen = false)}>Cancel</button>
					</div>
				</form>
			{/if}
		</article>
	{/if}

	{#if data.plans.length}
		<div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
			{#each data.plans as plan (plan.id)}
				{@const count = data.entries.filter((entry) => entry.plan_id === plan.id).length}
				<article class="card space-y-2 {editingPlanId === plan.id ? 'sm:col-span-2 lg:col-span-3' : ''}">
					<div class="flex items-start justify-between gap-2">
						<p class="text-xs font-semibold text-muted">
							{#if plan.source === 'ordered'}
								Ordered plan
							{:else if plan.consultation_id != null}
								Self-tracking · Linked to {plan.consultation_uid ?? plan.consultation_code ?? 'consultation'}
							{:else}
								Patient self-tracking
							{/if}
						</p>
						<div class="flex flex-wrap items-center gap-1.5">
							<ShareEventButton kind="monitoring" id={plan.id} pid={data.patient.pid} title={plan.title} label="Share" />
							{#if plan.source === 'self' && plan.consultation_id == null && data.completedConsults.length}
								<button
									class="btn-sm-line"
									type="button"
									onclick={() => openLinkFor(`plan:${plan.id}`)}
								>
									<Icon name="link" class="text-[14px]" />
									Link
								</button>
							{/if}
							<button
								class="btn-sm-line"
								type="button"
								onclick={() => (editingPlanId = editingPlanId === plan.id ? null : plan.id)}
							>
								<Icon name={editingPlanId === plan.id ? 'close' : 'edit'} class="text-[14px]" />
								{editingPlanId === plan.id ? 'Close' : 'Edit'}
							</button>
							<span
								class={[
									'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
									plan.status === 'completed'
										? 'border-success-border bg-success-soft text-success-fg'
										: plan.status === 'paused'
											? 'border-line bg-surface-muted text-ink-secondary'
											: 'border-brand-tint bg-brand-soft text-brand'
								]}
							>
								{plan.status}
							</span>
						</div>
					</div>
					<div>
						<h2 class="text-sm font-semibold text-ink">{plan.title}</h2>
						<p class="mt-0.5 text-xs text-brand">{describeMonitoringPlan(plan.formula, plan.starts_on, plan.ends_on)}</p>
						{#if plan.instructions}
							<p class="mt-1 text-xs text-muted">{plan.instructions}</p>
						{/if}
						<p class="mt-2 text-xs text-muted">
							<strong class="nums text-ink">{count}</strong> {count === 1 ? 'reading' : 'readings'}
							{#if plan.doctor_name} · <Mention text={plan.doctor_name} />{/if}
							· Started {formatDate(plan.starts_on)}
						</p>
					</div>
					{#if editingPlanId === plan.id}
						<div class="pt-1">
							<MonitoringPlanBuilder
								action="?/updateMonitoring"
								today={data.today}
								role="doctor"
								initialPlan={plan}
								submitLabel="Save plan changes"
								oncancel={() => (editingPlanId = null)}
								onsaved={() => (editingPlanId = null)}
							/>
						</div>
					{/if}
				</article>
			{/each}
		</div>

		<MonitoringChartStack
			plans={data.plans}
			entries={data.entries}
			today={data.today}
			initialPlanIds={data.initialPlanIds}
		/>
	{:else}
		<article class="card space-y-2 text-sm text-muted">
			<p>No monitoring plans are on file for this patient yet.</p>
			{#if linkOptions.length && data.completedConsults.length}
				<button class="btn-sm" type="button" onclick={() => openLinkFor()}>
					<Icon name="link" class="text-[16px]" />
					Link self-reported medicine to a consultation
				</button>
			{/if}
		</article>
	{/if}
</section>
