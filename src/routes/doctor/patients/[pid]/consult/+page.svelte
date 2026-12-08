<script lang="ts">
	import { enhance } from '$app/forms';
	import { beforeNavigate, goto } from '$app/navigation';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import ConsultTimer from '#lib/components/ConsultTimer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LocationPinCard from '#lib/components/LocationPinCard.svelte';
	import Select from '#lib/components/Select.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SignupLink from '#lib/components/SignupLink.svelte';
	import { ageOn, formatDate } from '#lib/format';
	import { googleMapsUrlForCoords, parseGoogleMapsPin } from '#lib/maps';
	import type { PageProps } from './$types';

	type Modality = 'in_person' | 'telehealth';
	type LocalDraft = {
		narrative?: string;
		modality?: Modality;
		pinUrl?: string;
		pinLabel?: string;
		savedAt?: number;
	};

	let { data, form }: PageProps = $props();
	let modality = $state<Modality>('in_person');
	let kind = $state('Vital Sign');
	let narrative = $state('');
	let pinUrl = $state('');
	let pinLabel = $state('');
	let locating = $state(false);
	let savingPin = $state(false);
	let pinStatus = $state('');
	let pinClientError = $state('');
	let loadedId = 0;
	let hydratedDraftId = 0;
	let modalityToast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	let draftStatus = $state<'clean' | 'saved' | 'restored'>('clean');
	let addingEntry = $state(false);
	let removingEntryId = $state<number | null>(null);
	let continuing = $state(false);

	let cancelDialogOpen = $state(false);
	let pendingCancelForm = $state<HTMLFormElement | null>(null);
	let confirmedCancelForm: HTMLFormElement | null = null;

	let leaveDialogOpen = $state(false);
	let pendingNavHref = $state('');
	let bypassGuard = false;

	const serverModality = $derived<Modality>(data.consult.modality === 'telehealth' ? 'telehealth' : 'in_person');
	const serverNarrative = $derived(data.consult.narrative ?? '');
	const serverPinUrl = $derived(data.consult.location_pin_url ?? '');
	const serverPinLabel = $derived(data.consult.location_pin_label ?? '');
	const parsedPin = $derived(parseGoogleMapsPin(pinUrl));
	const pinErrorMessage = $derived(
		pinClientError || (form && 'pinError' in form && typeof form.pinError === 'string' ? form.pinError : '')
	);
	const dirty = $derived(
		narrative !== serverNarrative ||
			modality !== serverModality ||
			pinUrl.trim() !== serverPinUrl ||
			pinLabel.trim() !== serverPinLabel
	);

	function draftKey(consultId: number) {
		return `careos:consult-draft:${consultId}`;
	}

	function readDraft(consultId: number): LocalDraft | null {
		try {
			const raw = window.localStorage.getItem(draftKey(consultId));
			if (!raw) return null;
			const parsed = JSON.parse(raw) as unknown;
			if (!parsed || typeof parsed !== 'object') return null;
			const candidate = parsed as Record<string, unknown>;
			return {
				narrative: typeof candidate.narrative === 'string' ? candidate.narrative : undefined,
				modality: candidate.modality === 'telehealth' || candidate.modality === 'in_person' ? candidate.modality : undefined,
				pinUrl: typeof candidate.pinUrl === 'string' ? candidate.pinUrl : undefined,
				pinLabel: typeof candidate.pinLabel === 'string' ? candidate.pinLabel : undefined,
				savedAt: typeof candidate.savedAt === 'number' ? candidate.savedAt : undefined
			};
		} catch {
			return null;
		}
	}

	function writeDraft(
		consultId: number,
		nextNarrative: string,
		nextModality: Modality,
		nextPinUrl = pinUrl,
		nextPinLabel = pinLabel
	) {
		try {
			if (
				nextNarrative === serverNarrative &&
				nextModality === serverModality &&
				nextPinUrl.trim() === serverPinUrl &&
				nextPinLabel.trim() === serverPinLabel
			) {
				window.localStorage.removeItem(draftKey(consultId));
				draftStatus = 'clean';
				return;
			}
			const payload: LocalDraft = {
				narrative: nextNarrative,
				modality: nextModality,
				pinUrl: nextPinUrl,
				pinLabel: nextPinLabel,
				savedAt: Date.now()
			};
			window.localStorage.setItem(draftKey(consultId), JSON.stringify(payload));
			draftStatus = 'saved';
		} catch {
			/* Storage may be unavailable in private browsing or quota-limited contexts. */
		}
	}

	function clearDraft(consultId: number) {
		try {
			window.localStorage.removeItem(draftKey(consultId));
		} catch {
			/* Ignore storage errors on cleanup. */
		}
		draftStatus = 'clean';
	}

	function revertLocalDraft() {
		narrative = serverNarrative;
		modality = serverModality;
		pinUrl = serverPinUrl;
		pinLabel = serverPinLabel;
		pinClientError = '';
		pinStatus = '';
		clearDraft(data.consult.id);
	}

	function handlePinInput() {
		pinClientError = '';
		pinStatus = '';
		writeDraft(data.consult.id, narrative, modality, pinUrl, pinLabel);
	}

	function useCurrentLocation() {
		if (locating) return;
		pinClientError = '';
		pinStatus = '';
		if (!navigator.geolocation) {
			pinClientError = 'Location services are not available in this browser. Paste a Google Maps link instead.';
			return;
		}
		locating = true;
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				locating = false;
				pinUrl = googleMapsUrlForCoords(pos.coords.latitude, pos.coords.longitude);
				pinStatus = 'Current location captured. Save pin or continue to orders to keep it.';
				writeDraft(data.consult.id, narrative, modality, pinUrl, pinLabel);
			},
			(err) => {
				locating = false;
				if (err.code === err.PERMISSION_DENIED) {
					pinClientError = 'Location permission was blocked. Allow location access or paste a Google Maps link.';
				} else {
					pinClientError = 'Could not read your current location. Try again or paste a Google Maps link.';
				}
			},
			{ enableHighAccuracy: true, timeout: 10000 }
		);
	}

	function chooseModality(value: Modality) {
		if (modality === value) return;
		modality = value;
		writeDraft(data.consult.id, narrative, value);
		modalityToast =
			value === 'telehealth'
				? 'Telehealth selected — saves when you continue to orders'
				: 'In-person selected — saves when you continue to orders';
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			modalityToast = '';
		}, 2600);
	}

	function handleNarrativeInput() {
		writeDraft(data.consult.id, narrative, modality);
	}

	function handleCancelSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		if (confirmedCancelForm === event.currentTarget) {
			confirmedCancelForm = null;
			return;
		}
		event.preventDefault();
		pendingCancelForm = event.currentTarget;
		cancelDialogOpen = true;
	}

	function confirmCancelConsult() {
		const target = pendingCancelForm;
		cancelDialogOpen = false;
		if (!target) return;
		bypassGuard = true;
		clearDraft(data.consult.id);
		confirmedCancelForm = target;
		target.requestSubmit();
	}

	function confirmLeavePage() {
		const next = pendingNavHref;
		leaveDialogOpen = false;
		if (!next) return;
		bypassGuard = true;
		void goto(next);
	}

	function handleBeforeUnload(event: BeforeUnloadEvent) {
		if (bypassGuard || !dirty) return;
		event.preventDefault();
		event.returnValue = '';
	}

	beforeNavigate(({ to, cancel, type }) => {
		if (bypassGuard || !dirty) return;
		if (type === 'leave') {
			cancel();
			return;
		}
		if (to?.url) {
			cancel();
			pendingNavHref = `${to.url.pathname}${to.url.search}${to.url.hash}`;
			leaveDialogOpen = true;
		}
	});

	$effect.pre(() => {
		if (loadedId === data.consult.id) return;
		loadedId = data.consult.id;
		modality = serverModality;
		narrative = serverNarrative;
		pinUrl = serverPinUrl;
		pinLabel = serverPinLabel;
		draftStatus = 'clean';
	});

	$effect(() => {
		const id = data.consult.id;
		if (hydratedDraftId === id) return;
		hydratedDraftId = id;
		const saved = readDraft(id);
		if (!saved) return;
		const hasNarrativeDiff = typeof saved.narrative === 'string' && saved.narrative.trim().length > 0 && saved.narrative !== serverNarrative;
		const hasModalityDiff = saved.modality != null && saved.modality !== serverModality;
		const hasPinDiff =
			(typeof saved.pinUrl === 'string' && saved.pinUrl.trim() !== serverPinUrl) ||
			(typeof saved.pinLabel === 'string' && saved.pinLabel.trim() !== serverPinLabel);
		if (hasNarrativeDiff || hasModalityDiff || hasPinDiff) {
			if (typeof saved.narrative === 'string') narrative = saved.narrative;
			if (saved.modality) modality = saved.modality;
			if (typeof saved.pinUrl === 'string') pinUrl = saved.pinUrl;
			if (typeof saved.pinLabel === 'string') pinLabel = saved.pinLabel;
			draftStatus = 'restored';
		} else {
			clearDraft(id);
		}
	});

	$effect(() => {
		return () => {
			clearTimeout(toastTimer);
		};
	});

	const modes = [
		['in_person', 'In-Person', 'stethoscope'],
		['telehealth', 'Telehealth', 'videocam']
	] as const;

	const chips = ['Symptom', 'Vital Sign', 'Observation'] as const;

	function tagClass(value: string) {
		if (value === 'Symptom') return 'border-warning-border bg-warning-soft text-warning-fg';
		if (value === 'Vital Sign') return 'border-brand-tint bg-brand-soft text-brand-strong';
		return 'border-line-strong bg-surface-muted text-ink-secondary';
	}

	function rowClass(value: string) {
		if (value === 'Symptom') return 'border-warning-border bg-warning-soft';
		return 'border-line bg-surface-subtle';
	}
</script>

<svelte:window onbeforeunload={handleBeforeUnload} />

<header class="sticky top-14 z-sticky space-y-2 border-b border-line bg-canvas px-4 py-3 lg:top-16 lg:bg-shell-desk lg:px-0">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex min-w-0 items-center gap-2">
			<a
				class="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11"
				href="/doctor/patients/{data.patient.pid}"
				aria-label="Back to chart"
			>
				<Icon name="arrow_back" class="text-[22px]" />
			</a>
			<div class="min-w-0">
				<h1 class="display truncate text-base font-bold text-ink lg:text-xl">Clinical intake and notes</h1>
				<p class="text-[11px] font-medium text-muted">Active consultation session</p>
			</div>
		</div>
		<div class="flex items-center gap-2">
			<form method="POST" action="/doctor/session?/cancel" onsubmit={handleCancelSubmit}>
				<input type="hidden" name="id" value={data.consult.id} />
				<input type="hidden" name="return" value="/doctor/patients/{data.patient.pid}" />
				<button class="btn-sm-danger" type="submit">Cancel consultation</button>
			</form>
			<ConsultTimer startedAt={data.consult.started_at} />
		</div>
	</div>

	{#if data.patient.allergies.length}
		<div class="flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger-fg" role="status">
			<Icon name="warning" class="shrink-0 text-[16px]" />
			<p class="min-w-0 truncate sm:whitespace-normal">
				Allergies: <span class="font-normal">{data.patient.allergies.join(', ')}</span>
			</p>
		</div>
	{:else}
		<p class="flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary">
			<Icon name="verified_user" class="shrink-0 text-[15px] text-muted" />
			No known allergies on file
		</p>
	{/if}
</header>

<section class="space-y-4 px-4 py-4 lg:px-0">
	<SignupLink link={data.signupLink} name={data.patient.first_name} />
	<article class="card">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="display text-lg font-bold text-ink">{data.patient.first_name} {data.patient.last_name}</h2>
			<span class="nums rounded-full border border-brand-tint bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">{data.patient.pid}</span>
			<span class="nums rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">{data.consult.code}</span>
		</div>
		<p class="mt-1 text-xs font-medium text-muted">
			{[
				data.patient.dob ? `Age ${ageOn(data.patient.dob)}` : '',
				data.patient.sex,
				data.patient.dob ? `DOB ${formatDate(data.patient.dob)}` : '',
				data.patient.nic ? `NIC ${data.patient.nic}` : '',
				data.patient.passport ? `Passport ${data.patient.passport}` : ''
			]
				.filter(Boolean)
				.join(' · ')}
		</p>
		{#if data.referral}
			<p class="mt-3 rounded-xl border border-brand-tint bg-brand-wash px-3 py-2 text-sm text-ink">
				This visit follows a referral from <Mention text={data.referral.from_name} />.
				{#if data.referral.note}<span class="text-muted"> {data.referral.note}</span>{/if}
			</p>
		{/if}
		<fieldset class="mt-3">
			<legend class="sr-only">Consultation modality</legend>
			<div class="grid grid-cols-2 gap-2 text-center text-sm">
				{#each modes as [value, label, icon] (value)}
					<label
						class={[
							'flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-3 font-semibold transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
							modality === value
								? value === 'telehealth'
									? 'border-ink bg-ink text-surface shadow-sm'
									: 'border-brand-strong bg-brand text-surface shadow-sm'
								: 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
						]}
					>
						<input
							class="sr-only"
							type="radio"
							name="modality"
							value={value}
							form="continue"
							checked={modality === value}
							onchange={() => chooseModality(value)}
						/>
						<Icon name={icon} class="text-[18px]" />
						{label}
					</label>
				{/each}
			</div>
		</fieldset>
		{#if modalityToast}
			<p class="mt-2 rounded-full bg-ink px-3 py-1 text-center text-xs font-medium text-surface" role="status">{modalityToast}</p>
		{/if}
	</article>

	<article class="card space-y-3">
		<div class="flex flex-wrap items-start justify-between gap-2">
			<div>
				<h3 class="display flex items-center gap-1.5 text-[15px] font-bold text-ink">
					<Icon name="location_on" class="text-brand" />
					Consultation location pin
				</h3>
				<p class="mt-0.5 text-xs text-muted">
					Attach a Google Maps pin for this visit (clinic room, hospital wing, or house call).
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<button
					class="btn-sm-line"
					type="button"
					disabled={locating}
					onclick={useCurrentLocation}
				>
					<Icon name="my_location" class="text-[16px]" />
					{locating ? 'Locating…' : 'Use current location'}
				</button>
				<a
					class="btn-sm-line"
					href="https://www.google.com/maps"
					target="_blank"
					rel="noopener noreferrer"
				>
					<Icon name="map" class="text-[16px]" />
					Find on Google Maps
				</a>
			</div>
		</div>

		<form
			class="space-y-3"
			method="POST"
			action="?/pin"
			use:enhance={() => {
				savingPin = true;
				pinClientError = '';
				pinStatus = '';
				return async ({ result, update }) => {
					savingPin = false;
					if (result.type === 'success') {
						pinStatus = pinUrl.trim() ? 'Location pin saved to consultation.' : 'Location pin removed.';
						await update({ reset: false });
						writeDraft(data.consult.id, narrative, modality, pinUrl, pinLabel);
						return;
					}
					await update({ reset: false });
				};
			}}
		>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="block text-xs font-semibold text-ink" for="consult-pin-url">
					Google Maps link or coordinates
					<input
						class="field mt-1"
						id="consult-pin-url"
						name="location_pin_url"
						type="text"
						autocomplete="off"
						bind:value={pinUrl}
						oninput={handlePinInput}
						placeholder="https://maps.app.goo.gl/... or 25.2048, 55.2708"
					/>
				</label>
				<label class="block text-xs font-semibold text-ink" for="consult-pin-label">
					Place label <span class="font-normal text-muted">(optional)</span>
					<input
						class="field mt-1"
						id="consult-pin-label"
						name="location_pin_label"
						type="text"
						maxlength="120"
						autocomplete="off"
						bind:value={pinLabel}
						oninput={handlePinInput}
						placeholder="e.g. Patient's home, Clinic Suite 204"
					/>
				</label>
			</div>

			{#if pinErrorMessage}
				<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-fg" role="alert">
					{pinErrorMessage}
				</p>
			{:else if pinUrl.trim() && parsedPin.error}
				<p class="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-fg" role="status">
					{parsedPin.error}
				</p>
			{:else if pinStatus}
				<p class="text-xs font-semibold text-success-fg" role="status">{pinStatus}</p>
			{/if}

			{#if parsedPin.url}
				<LocationPinCard url={parsedPin.url} label={pinLabel} compact showMapByDefault={false} />
			{/if}

			<div class="flex flex-wrap items-center gap-2">
				<button
					class="btn-sm"
					type="submit"
					disabled={savingPin || (Boolean(pinUrl.trim()) && Boolean(parsedPin.error))}
				>
					<Icon name="pin_drop" class="text-[16px]" />
					{savingPin ? 'Saving pin…' : serverPinUrl ? 'Update location pin' : 'Save location pin'}
				</button>
				{#if serverPinUrl || pinUrl.trim()}
					<button
						class="btn-sm-line"
						type="button"
						disabled={savingPin}
						onclick={() => {
							pinUrl = '';
							pinLabel = '';
							pinClientError = '';
							pinStatus = serverPinUrl ? 'Pin cleared — save or continue to remove from chart.' : '';
							writeDraft(data.consult.id, narrative, modality, '', '');
						}}
					>
						Clear
					</button>
				{/if}
			</div>
		</form>
	</article>

	<div class="grid items-start gap-4 lg:grid-cols-2">
		<div class="space-y-4">
			<article class="card">
				<div class="flex items-start justify-between gap-3">
					<div>
						<h3 class="display text-[15px] font-bold text-ink">Consultation entries</h3>
						<p class="text-[11px] text-muted">Log vitals, symptoms, and exam findings</p>
					</div>
					<span class="nums shrink-0 rounded-full border border-brand-tint bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
						{data.consult.entries.length} items recorded
					</span>
				</div>
				<div class="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-0.5">
					{#each chips as chip (chip)}
						<button
							class={[
								'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-11',
								kind === chip
									? 'border-brand bg-brand-soft text-brand-strong'
									: 'border-line bg-surface-muted text-ink-secondary hover:border-line-strong hover:text-ink'
							]}
							type="button"
							aria-pressed={kind === chip}
							onclick={() => (kind = chip)}
						>
							<Icon name="add" class="text-[14px] text-brand" />
							{chip}
						</button>
					{/each}
				</div>
				<form
					class="mt-3 space-y-2.5 rounded-xl border border-line bg-surface-subtle p-3"
					method="POST"
					action="?/add"
					use:enhance={() => {
						addingEntry = true;
						return async ({ update }) => {
							addingEntry = false;
							await update();
						};
					}}
				>
					<p class="kicker">Add new log item</p>
					<div class="grid gap-2 sm:grid-cols-3">
						<label class="block text-xs font-semibold text-ink sm:col-span-1" for="entry-kind">
							Category
							<Select
								class="mt-1"
								id="entry-kind"
								name="kind"
								bind:value={kind}
								options={['Vital Sign', 'Symptom', 'Observation'].map((item) => ({ value: item, label: item }))}
							/>
						</label>
						<label class="block text-xs font-semibold text-ink sm:col-span-2" for="entry-label">
							Finding <span class="text-danger-fg" aria-hidden="true">*</span>
							<input class="field mt-1" id="entry-label" name="label" placeholder="e.g. SpO2 98% or mild dyspnea" required />
						</label>
					</div>
					<label class="block text-xs font-semibold text-ink" for="entry-detail">
						Context
						<span class="font-normal text-muted">optional</span>
						<input class="field mt-1" id="entry-detail" name="detail" placeholder="e.g. sitting or post-exertion" />
					</label>
					<div class="flex justify-end">
						<button class="btn" type="submit" disabled={addingEntry}>
							<Icon name="add" class="text-base" />
							{addingEntry ? 'Adding…' : 'Add to log'}
						</button>
					</div>
					{#if form?.message}
						<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-sm text-danger-fg" role="alert">{form.message}</p>
					{/if}
				</form>
			</article>

			<article class="card">
				<h4 class="kicker">Recorded entries</h4>
				<div class="mt-3 space-y-2">
					{#each data.consult.entries as entry (entry.id)}
						<div class="flex items-center justify-between gap-2 rounded-xl border p-2.5 {rowClass(entry.kind)}">
							<div class="flex min-w-0 items-center gap-2">
								<span class="shrink-0 rounded border px-2 py-0.5 text-[11px] font-semibold {tagClass(entry.kind)}">{entry.kind}</span>
								<div class="min-w-0">
									<p class="truncate text-sm font-semibold text-ink">{entry.label}</p>
									{#if entry.detail}<p class="truncate text-[11px] text-muted">{entry.detail}</p>{/if}
								</div>
							</div>
							<form
								method="POST"
								action="?/remove"
								use:enhance={() => {
									removingEntryId = entry.id;
									return async ({ update }) => {
										removingEntryId = null;
										await update();
									};
								}}
							>
								<input type="hidden" name="id" value={entry.id} />
								<button
									class="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger-fg disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
									type="submit"
									disabled={removingEntryId === entry.id}
									aria-label="Remove entry {entry.label}"
								>
									<Icon name="close" class="text-base" />
								</button>
							</form>
						</div>
					{:else}
						<p class="text-sm text-muted">Nothing recorded yet. Add a vital, symptom, or observation.</p>
					{/each}
				</div>
			</article>
		</div>

		<article class="card">
			<div class="flex items-center justify-between gap-3">
				<label class="display flex items-center gap-1.5 text-[15px] font-bold text-ink" for="narrative">
					<Icon name="edit_note" class="text-brand" />
					Clinical impressions and notes
				</label>
				{#if draftStatus === 'restored' || draftStatus === 'saved'}
					<button
						class="text-xs font-semibold text-brand hover:underline"
						type="button"
						onclick={revertLocalDraft}
					>
						Revert draft
					</button>
				{/if}
			</div>
			<textarea
				class="field mt-3"
				id="narrative"
				name="narrative"
				form="continue"
				rows="8"
				bind:value={narrative}
				oninput={handleNarrativeInput}
				placeholder="Enter the clinical narrative"
			></textarea>
			<div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
				<span role="status" aria-live="polite">
					{#if draftStatus === 'restored'}
						Unsaved local draft restored · Saved on continue
					{:else if draftStatus === 'saved'}
						Draft saved locally · Saved on continue
					{:else}
						Saved on continue
					{/if}
				</span>
				<span class="nums">{narrative.length} characters</span>
			</div>
		</article>
	</div>

	<form
		id="continue"
		method="POST"
		action="?/continue"
		use:enhance={() => {
			bypassGuard = true;
			continuing = true;
			return async ({ result, update }) => {
				if (result.type === 'redirect' || result.type === 'success') {
					clearDraft(data.consult.id);
				} else {
					bypassGuard = false;
					continuing = false;
				}
				await update();
			};
		}}
	>
		<input type="hidden" name="location_pin_url" value={pinUrl} />
		<input type="hidden" name="location_pin_label" value={pinLabel} />
		<button class="btn btn-block" type="submit" disabled={continuing}>
			{continuing ? 'Saving notes…' : 'Proceed to orders and disposition'}
			<Icon name="arrow_forward" class="text-xl" />
		</button>
	</form>
</section>

<ConfirmDialog
	bind:open={cancelDialogOpen}
	title="Cancel consultation?"
	description="Cancel this consultation with {data.patient.first_name} {data.patient.last_name}? Notes from this session will be discarded."
	confirmLabel="Cancel consultation"
	cancelLabel="Keep session"
	tone="danger"
	onconfirm={confirmCancelConsult}
	oncancel={() => (pendingCancelForm = null)}
/>

<ConfirmDialog
	bind:open={leaveDialogOpen}
	title="Leave with unsaved notes?"
	description="Your consultation notes are backed up locally on this device, but have not been saved to the chart yet. Continue to orders to save them, or leave anyway."
	confirmLabel="Leave page"
	cancelLabel="Stay on notes"
	tone="brand"
	onconfirm={confirmLeavePage}
	oncancel={() => (pendingNavHref = '')}
/>
