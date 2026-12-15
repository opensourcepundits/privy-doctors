<script lang="ts">
	import { enhance } from '$app/forms';
	import Badge from '#lib/components/Badge.svelte';
	import CollapsibleCard from '#lib/components/CollapsibleCard.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		DOCTOR_SHARING_MODULES,
		enabledColleagueModuleCount,
		isBareEhrMode,
		type DoctorSharingModule,
		type DoctorSharingSettings
	} from '#lib/doctor-sharing';

	let {
		settings,
		formMessage = '',
		open = $bindable(false)
	}: {
		settings: DoctorSharingSettings;
		formMessage?: string;
		open?: boolean;
	} = $props();

	let saving = $state(false);

	let shareWithPatients = $derived(settings.shareWithPatients);
	let consultNotes = $derived(settings.consultNotes);
	let prescriptions = $derived(settings.prescriptions);
	let treatments = $derived(settings.treatments);
	let diagnostics = $derived(settings.diagnostics);
	let vaccinations = $derived(settings.vaccinations);
	let certificates = $derived(settings.certificates);

	const draft = $derived<DoctorSharingSettings>({
		shareWithPatients,
		consultNotes,
		prescriptions,
		treatments,
		diagnostics,
		vaccinations,
		certificates
	});

	const bareMode = $derived(isBareEhrMode(draft));
	const colleagueCount = $derived(enabledColleagueModuleCount(draft));
	const totalModules = DOCTOR_SHARING_MODULES.length;

	const dirty = $derived(
		shareWithPatients !== settings.shareWithPatients ||
			consultNotes !== settings.consultNotes ||
			prescriptions !== settings.prescriptions ||
			treatments !== settings.treatments ||
			diagnostics !== settings.diagnostics ||
			vaccinations !== settings.vaccinations ||
			certificates !== settings.certificates
	);

	function moduleValue(key: DoctorSharingModule): boolean {
		if (key === 'consultNotes') return consultNotes;
		if (key === 'prescriptions') return prescriptions;
		if (key === 'treatments') return treatments;
		if (key === 'diagnostics') return diagnostics;
		if (key === 'vaccinations') return vaccinations;
		return certificates;
	}

	function setModule(key: DoctorSharingModule, value: boolean) {
		if (key === 'consultNotes') consultNotes = value;
		else if (key === 'prescriptions') prescriptions = value;
		else if (key === 'treatments') treatments = value;
		else if (key === 'diagnostics') diagnostics = value;
		else if (key === 'vaccinations') vaccinations = value;
		else certificates = value;
	}

	function applyPreset(preset: 'bare' | 'patients' | 'all') {
		if (preset === 'bare') {
			shareWithPatients = false;
			consultNotes = false;
			prescriptions = false;
			treatments = false;
			diagnostics = false;
			vaccinations = false;
			certificates = false;
			return;
		}
		if (preset === 'patients') {
			shareWithPatients = true;
			consultNotes = false;
			prescriptions = false;
			treatments = false;
			diagnostics = false;
			vaccinations = false;
			certificates = false;
			return;
		}
		shareWithPatients = true;
		consultNotes = true;
		prescriptions = true;
		treatments = true;
		diagnostics = true;
		vaccinations = true;
		certificates = true;
	}

	const badgeInfo = $derived.by(() => {
		if (bareMode) return { tone: 'muted' as const, label: 'Private EHR' };
		if (shareWithPatients && colleagueCount === totalModules) {
			return { tone: 'success' as const, label: 'Full sharing' };
		}
		if (shareWithPatients && colleagueCount === 0) {
			return { tone: 'brand' as const, label: 'Patients only' };
		}
		if (!shareWithPatients) {
			return {
				tone: 'warning' as const,
				label: `${colleagueCount} colleague ${colleagueCount === 1 ? 'module' : 'modules'}`
			};
		}
		return {
			tone: 'brand' as const,
			label: `Patients · ${colleagueCount}/${totalModules} modules`
		};
	});

	const subtitle = $derived.by(() => {
		if (bareMode) {
			return 'All sharing off — bare private EHR (only you see records you create)';
		}
		const parts: string[] = [];
		parts.push(shareWithPatients ? 'Visible to patients' : 'Hidden from patients');
		if (colleagueCount === 0) parts.push('Hidden from other practitioners');
		else if (colleagueCount === totalModules) parts.push('All modules shared with practitioners');
		else parts.push(`${colleagueCount} of ${totalModules} modules shared with practitioners`);
		return parts.join(' · ');
	});
</script>

<CollapsibleCard
	as="article"
	class="lg:col-span-2"
	kicker="Chart privacy"
	title="EHR & sharing visibility"
	{subtitle}
	bodyClass="space-y-4 text-sm"
	bind:open
>
	{#snippet badge()}
		<Badge tone={badgeInfo.tone}>{badgeInfo.label}</Badge>
	{/snippet}

	{#if formMessage}
		<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">
			{formMessage}
		</p>
	{/if}

	<div class="rounded-lg border border-line bg-surface-subtle px-3.5 py-3 text-xs leading-relaxed text-ink-secondary">
		{#if bareMode}
			<p class="font-semibold text-ink">Bare private EHR mode active</p>
			<p class="mt-0.5 text-muted">
				Nothing you record is accessible to other practitioners or patients. Your workspace behaves like a standalone private EHR—enable individual modules below whenever you want to share them.
			</p>
		{:else}
			<p>
				You always see 100% of your own records. Use the toggles below to control whether patients can view your records and which modules other practitioners can access on shared charts.
			</p>
		{/if}
	</div>

	<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Visibility presets">
		<span class="text-xs font-semibold text-muted">Quick presets</span>
		<button
			class={[
				'btn-sm-line',
				bareMode && 'border-ink bg-ink text-surface hover:bg-ink hover:text-surface'
			]}
			type="button"
			onclick={() => applyPreset('bare')}
		>
			Private EHR (all off)
		</button>
		<button
			class={[
				'btn-sm-line',
				shareWithPatients && colleagueCount === 0 && 'border-brand bg-brand-soft text-brand'
			]}
			type="button"
			onclick={() => applyPreset('patients')}
		>
			Patients only
		</button>
		<button
			class={[
				'btn-sm-line',
				shareWithPatients && colleagueCount === totalModules && 'border-brand bg-brand-soft text-brand'
			]}
			type="button"
			onclick={() => applyPreset('all')}
		>
			Share all
		</button>
	</div>

	<form
		method="POST"
		action="?/sharing"
		class="space-y-4"
		use:enhance={() => {
			saving = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					saving = false;
				}
			};
		}}
	>
		<!-- Patient portal visibility toggle -->
		<div class="space-y-2">
			<p class="kicker">Patient portal</p>
			<label class="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-3 transition-colors hover:border-line-strong">
				<span class="flex min-w-0 items-start gap-2.5">
					<span class="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-soft text-brand" aria-hidden="true">
						<Icon name="person" class="text-[18px]" />
					</span>
					<span class="min-w-0">
						<span class="block text-sm font-semibold text-ink">Show my records to patients</span>
						<span class="mt-0.5 block text-xs text-muted">
							When off, consultations, prescriptions, treatments, orders, and certificates you create stay hidden from the patient portal.
						</span>
					</span>
				</span>
				<input
					type="checkbox"
					name="share_with_patients"
					value="yes"
					class="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-brand"
					bind:checked={shareWithPatients}
				/>
			</label>
		</div>

		<!-- Other practitioners modular toggles -->
		<div class="space-y-2">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<p class="kicker">Other practitioners</p>
				<span class="nums text-xs text-muted">
					{colleagueCount} of {totalModules} enabled
				</span>
			</div>
			<div class="grid gap-2 sm:grid-cols-2">
				{#each DOCTOR_SHARING_MODULES as mod (mod.key)}
					{@const checked = moduleValue(mod.key)}
					<label
						class={[
							'flex cursor-pointer items-start justify-between gap-3 rounded-lg border px-3.5 py-3 transition-colors',
							checked
								? 'border-brand-tint bg-brand-wash/60'
								: 'border-line bg-surface hover:border-line-strong'
						]}
					>
						<span class="flex min-w-0 items-start gap-2.5">
							<span
								class={[
									'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md',
									checked ? 'bg-brand text-surface' : 'bg-surface-muted text-muted'
								]}
								aria-hidden="true"
							>
								<Icon name={mod.icon} class="text-[16px]" />
							</span>
							<span class="min-w-0">
								<span class="block text-sm font-semibold text-ink">{mod.label}</span>
								<span class="mt-0.5 block text-xs text-muted">{mod.description}</span>
							</span>
						</span>
						<input
							type="checkbox"
							name={mod.field}
							value="yes"
							class="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-brand"
							checked={checked}
							onchange={(event) => setModule(mod.key, event.currentTarget.checked)}
						/>
					</label>
				{/each}
			</div>
		</div>

		<div class="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
			<p class="text-xs text-muted">
				Applies immediately across shared patient charts, visits, prescriptions, orders, and files.
			</p>
			<button class="btn-sm" type="submit" disabled={saving}>
				<Icon name="save" class="text-[16px]" />
				{saving ? 'Saving…' : dirty ? 'Save visibility settings' : 'Save settings'}
			</button>
		</div>
	</form>
</CollapsibleCard>
