<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import CollapsibleCard from '#lib/components/CollapsibleCard.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import DoctorSharingCard from '#lib/components/DoctorSharingCard.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InviteColleague from '#lib/components/InviteColleague.svelte';
	import LocationPinCard from '#lib/components/LocationPinCard.svelte';
	import NotificationSettingsCard from '#lib/components/NotificationSettingsCard.svelte';
	import OfflineStatusCard from '#lib/components/OfflineStatusCard.svelte';
	import Select from '#lib/components/Select.svelte';
	import { googleMapsUrlForCoords, parseGoogleMapsPin } from '#lib/maps';
	import { pwa } from '#lib/pwa.svelte';
	import { WEEKDAYS, formatClock, groupByWeekday } from '#lib/schedule';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let hours = $state<null | Awaited<PageProps['data']['week']>>(null);
	let hoursFailed = $state(false);
	const clinicHours = $derived((hours ?? []).filter((row) => row.kind === 'clinic'));
	const homeHours = $derived((hours ?? []).filter((row) => row.kind === 'home'));
	const clinicDays = $derived(groupByWeekday(clinicHours));
	const homeDays = $derived(groupByWeekday(homeHours));

	function blankRanges(rows: typeof clinicHours, weekday: number) {
		const saved = rows.filter((row) => row.weekday === weekday);
		return {
			shown: Math.min(3, Math.max(1, saved.length)),
			starts: [0, 1, 2].map((index) => saved[index]?.start_time.slice(0, 5) ?? ''),
			ends: [0, 1, 2].map((index) => saved[index]?.end_time.slice(0, 5) ?? '')
		};
	}

	let clinicDay = $state(1);
	let clinicShown = $state(1);
	let clinicStarts = $state(['', '', '']);
	let clinicEnds = $state(['', '', '']);
	let homeDay = $state(2);
	let homeShown = $state(1);
	let homeStarts = $state(['', '', '']);
	let homeEnds = $state(['', '', '']);
	let editing = $state(false);
	let savingDetails = $state(false);
	let savingClinic = $state(false);
	let savingHome = $state(false);
	let pinDraft = $state<string | null>(null);
	let locating = $state(false);
	let pinNotice = $state('');
	let pinClientError = $state('');
	const pinValue = $derived(pinDraft ?? (form && 'locationPinUrl' in form && typeof form.locationPinUrl === 'string' ? form.locationPinUrl : data.doctor.location_pin_url ?? ''));
	const parsedPin = $derived(parseGoogleMapsPin(pinValue));

	function startEditingDetails() {
		pinDraft = data.doctor.location_pin_url ?? '';
		pinNotice = '';
		pinClientError = '';
		editing = true;
	}

	function cancelEditingDetails() {
		pinDraft = null;
		pinNotice = '';
		pinClientError = '';
		editing = false;
	}

	function useCurrentPracticeLocation() {
		if (locating) return;
		pinClientError = '';
		pinNotice = '';
		if (!navigator.geolocation) {
			pinClientError = 'Location services are not available in this browser. Paste a Google Maps link instead.';
			return;
		}
		locating = true;
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				locating = false;
				pinDraft = googleMapsUrlForCoords(pos.coords.latitude, pos.coords.longitude);
				pinNotice = 'Current location captured. Save details to publish this pin on your profile.';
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
	let sharingOpen = $derived(
		page.url.searchParams.get('notice') === 'Chart visibility settings saved' ||
			Boolean(form && 'sharing' in form && form.sharing)
	);
	let notificationsOpen = $derived(
		page.url.searchParams.get('notice') === 'Notification preferences saved' ||
			Boolean(form && 'notifications' in form && form.notifications)
	);
	let detailsOpen = $derived(
		page.url.searchParams.get('notice') === 'Profile saved' || Boolean(form?.details)
	);
	let clinicHoursOpen = $derived(Boolean(form && 'kind' in form && form.kind === 'clinic'));
	let homeHoursOpen = $derived(Boolean(form && 'kind' in form && form.kind === 'home'));

	let removeDialogOpen = $state(false);
	let removeDescription = $state('');
	let pendingRemoveForm = $state<HTMLFormElement | null>(null);
	let confirmedRemoveForm: HTMLFormElement | null = null;

	function confirmRemoveRange(
		event: SubmitEvent & { currentTarget: HTMLFormElement },
		label: string
	) {
		if (confirmedRemoveForm === event.currentTarget) {
			confirmedRemoveForm = null;
			return;
		}
		event.preventDefault();
		pendingRemoveForm = event.currentTarget;
		removeDescription = `Remove ${label}? Patients will no longer be able to book during this time range.`;
		removeDialogOpen = true;
	}

	function executeRemoveRange() {
		const target = pendingRemoveForm;
		removeDialogOpen = false;
		pendingRemoveForm = null;
		if (!target) return;
		confirmedRemoveForm = target;
		target.requestSubmit();
	}

	$effect(() => {
		if (form?.details) editing = true;
	});

	$effect(() => {
		let on = true;
		hours = null;
		hoursFailed = false;
		data.week.then(
			(rows) => {
				if (on) hours = rows;
			},
			() => {
				if (on) hoursFailed = true;
			}
		);
		return () => {
			on = false;
		};
	});

	$effect(() => {
		if (!hours) return;
		const next = blankRanges(clinicHours, Number(clinicDay));
		clinicShown = next.shown;
		clinicStarts = next.starts;
		clinicEnds = next.ends;
	});

	$effect(() => {
		if (!hours) return;
		const next = blankRanges(homeHours, Number(homeDay));
		homeShown = next.shown;
		homeStarts = next.starts;
		homeEnds = next.ends;
	});
</script>

<header class="flex items-start justify-between gap-3 px-4 pt-6 lg:px-0">
	<div class="min-w-0">
		<p class="kicker">Clinician</p>
		<h1 class="display text-2xl font-bold text-ink">{data.doctor.name}</h1>
		<p class="text-sm text-muted">{data.doctor.credentials} · {data.doctor.specialty}</p>
	</div>
	<form
		method="POST"
		action="/logout"
		onsubmit={() => {
			void pwa.clearOfflineData();
			void pwa.unsubscribePush();
		}}
	>
		<button class="btn-sm-line shrink-0" type="submit">
			<Icon name="logout" class="text-[16px]" />
			Sign out
		</button>
	</form>
</header>

<div class="flex flex-col gap-2 px-4 pt-4 sm:flex-row sm:flex-wrap sm:items-center lg:px-0">
	<InviteColleague name={data.doctor.name} />
	<a class="btn-line" href="/demo?from=/doctor/profile">
		<Icon name="play_circle" class="text-lg" />
		Feature walkthrough
	</a>
</div>

{#if form && 'message' in form && form.message && !('notifications' in form && form.notifications) && !('sharing' in form && form.sharing)}
	<p class="mx-4 mt-4 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:mx-0" role="alert">{form.message}</p>
{/if}

<section class="grid items-start gap-4 px-4 py-4 lg:grid-cols-2 lg:px-0">
	<DoctorSharingCard
		settings={data.doctor.sharing_settings}
		formMessage={form && 'sharing' in form && form.sharing && 'message' in form && typeof form.message === 'string' ? form.message : ''}
		bind:open={sharingOpen}
	/>

	{#await data.pushSettings}
		<CollapsibleCard
			as="article"
			class="lg:col-span-2"
			kicker="Notifications"
			title="Push notification settings"
			bind:open={notificationsOpen}
		>
			<Skeleton count={2} />
		</CollapsibleCard>
	{:then pushSettings}
		{#if pushSettings}
			<NotificationSettingsCard
				scheme="doctor"
				settings={pushSettings}
				formMessage={form && 'notifications' in form && form.notifications && 'message' in form && typeof form.message === 'string' ? form.message : ''}
				bind:open={notificationsOpen}
			/>
		{/if}
	{:catch}
		<CollapsibleCard
			as="article"
			class="lg:col-span-2"
			kicker="Notifications"
			title="Push notification settings"
			bind:open={notificationsOpen}
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="text-sm text-muted">Notification settings could not be loaded.</p>
				<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
			</div>
		</CollapsibleCard>
	{/await}

	<OfflineStatusCard scheme="doctor" />

	<CollapsibleCard
		as="article"
		class="lg:col-span-2"
		title="Practice details"
		subtitle="{data.doctor.practice} · {data.doctor.location}"
		bodyClass="space-y-2 text-sm"
		bind:open={detailsOpen}
	>
		<p><span class="text-muted">Practice</span><br />{data.doctor.practice}</p>
		<p><span class="text-muted">Location</span><br />{data.doctor.location}</p>
		{#if !editing && data.doctor.location_pin_url}
			<div class="pt-1">
				<LocationPinCard
					url={data.doctor.location_pin_url}
					label={data.doctor.practice || data.doctor.location}
					compact
					showMapByDefault={false}
				/>
			</div>
		{/if}
		<p><span class="text-muted">Concierge line</span><br />{data.doctor.phone || '—'}</p>
		{#if !editing}
			<button class="btn mt-3" type="button" onclick={startEditingDetails}>Edit details</button>
		{:else}
			<form
				class="mt-3 grid gap-3 border-t border-line pt-3"
				method="POST"
				action="?/save"
				use:enhance={() => {
					savingDetails = true;
					return async ({ result, update }) => {
						savingDetails = false;
						if (result.type === 'redirect' || result.type === 'success') {
							pinDraft = null;
							pinNotice = '';
							pinClientError = '';
							editing = false;
						}
						await update();
					};
				}}
			>
				<div class="grid gap-3 sm:grid-cols-2">
					<label class="block font-semibold text-ink" for="profile-name">
						Name
						<input class="field mt-1" id="profile-name" name="name" required value={form?.name ?? data.doctor.name} />
					</label>
					<label class="block font-semibold text-ink" for="profile-credentials">
						Credentials
						<input class="field mt-1" id="profile-credentials" name="credentials" required value={form?.credentials ?? data.doctor.credentials} />
					</label>
				</div>
				<label class="block font-semibold text-ink" for="profile-specialty">
					Specialty
					<input class="field mt-1" id="profile-specialty" name="specialty" required value={form?.specialty ?? data.doctor.specialty} />
				</label>
				<label class="block font-semibold text-ink" for="profile-practice">
					Practice
					<input class="field mt-1" id="profile-practice" name="practice" required value={form?.practice ?? data.doctor.practice} />
				</label>
				<label class="block font-semibold text-ink" for="profile-location">
					Location
					<input class="field mt-1" id="profile-location" name="location" required value={form?.location ?? data.doctor.location} />
				</label>
				<div class="space-y-2 rounded-lg border border-line bg-surface-subtle p-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<label class="block font-semibold text-ink" for="profile-location-pin">
							Google Maps pin <span class="font-normal text-muted">(optional)</span>
						</label>
						<div class="flex flex-wrap items-center gap-2">
							<button
								class="btn-sm-line"
								type="button"
								disabled={locating}
								onclick={useCurrentPracticeLocation}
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
					<input
						class="field"
						id="profile-location-pin"
						name="location_pin_url"
						type="text"
						autocomplete="off"
						value={pinValue}
						oninput={(event) => {
							pinDraft = event.currentTarget.value;
							pinClientError = '';
							pinNotice = '';
						}}
						placeholder="https://maps.app.goo.gl/... or 25.2048, 55.2708"
					/>
					<p class="text-xs text-muted">
						Paste your clinic&rsquo;s Google Maps share link or coordinates so patients can navigate directly to where consultations are held.
					</p>
					{#if pinClientError}
						<p class="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-fg" role="alert">
							{pinClientError}
						</p>
					{:else if pinValue.trim() && parsedPin.error}
						<p class="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-fg" role="status">
							{parsedPin.error}
						</p>
					{:else if pinNotice}
						<p class="text-xs font-semibold text-success-fg" role="status">{pinNotice}</p>
					{/if}
					{#if parsedPin.url}
						<LocationPinCard
							url={parsedPin.url}
							label={data.doctor.practice || data.doctor.location}
							compact
							showMapByDefault={false}
						/>
					{/if}
					{#if pinValue.trim()}
						<div>
							<button
								class="btn-sm-line"
								type="button"
								onclick={() => {
									pinDraft = '';
									pinClientError = '';
									pinNotice = '';
								}}
							>
								Clear pin
							</button>
						</div>
					{/if}
				</div>
				<label class="block font-semibold text-ink" for="profile-phone">
					Phone number
					<input class="field mt-1" id="profile-phone" name="phone" type="tel" autocomplete="tel" value={form?.phone ?? data.doctor.phone ?? ''} />
				</label>
				<div class="flex flex-col gap-3 sm:flex-row">
					<button
						class="btn"
						type="submit"
						disabled={savingDetails || (Boolean(pinValue.trim()) && Boolean(parsedPin.error))}
					>
						{savingDetails ? 'Saving…' : 'Save details'}
					</button>
					<button class="btn-line" type="button" onclick={cancelEditingDetails}>Cancel</button>
				</div>
			</form>
		{/if}
	</CollapsibleCard>

	{#if hoursFailed}
		<div class="card flex flex-wrap items-center justify-between gap-3 text-sm text-muted lg:col-span-2" role="alert">
			<p>The hours could not be loaded.</p>
			<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
		</div>
	{:else if !hours}
		<div class="lg:col-span-2"><Skeleton count={2} /></div>
	{:else}
		<CollapsibleCard
			as="article"
			kicker="Schedule"
			title="Clinic consultation hours"
			subtitle="Office visit availability (30-minute slots)"
			bind:open={clinicHoursOpen}
		>
			{#snippet badge()}
				<Badge tone={clinicDays.length ? 'brand' : 'muted'}>
					{clinicDays.length} {clinicDays.length === 1 ? 'day' : 'days'}
				</Badge>
			{/snippet}

			<p class="text-sm text-muted">Patients book office visits inside these hours. A day can have one, two, or three separate ranges, such as 8:00–12:00, 2:00–5:00, and 8:00–9:00. Each visit is 30 minutes.</p>
			<ul class="mt-3 space-y-2 text-sm">
				{#each clinicDays as day (day.weekday)}
					<li class="rounded-xl border border-line bg-surface-subtle px-3 py-2">
						<p class="font-semibold text-ink">{WEEKDAYS[day.weekday]}</p>
						<ul class="mt-1 space-y-1.5">
							{#each day.rows as row (row.id)}
								<li class="flex items-center justify-between gap-3">
									<span class="nums text-ink-secondary">{formatClock(row.start_time)} to {formatClock(row.end_time)}</span>
									<form
										method="POST"
										action="?/remove"
										onsubmit={(event) => confirmRemoveRange(event, `${WEEKDAYS[day.weekday]} clinic hours (${formatClock(row.start_time)} to ${formatClock(row.end_time)})`)}
									>
										<input type="hidden" name="id" value={row.id} />
										<button class="btn-sm-danger" type="submit">Remove</button>
									</form>
								</li>
							{/each}
						</ul>
					</li>
				{:else}
					<li class="text-muted">No clinic hours yet.</li>
				{/each}
			</ul>
			<form
				class="mt-4 grid gap-3"
				method="POST"
				action="?/add"
				use:enhance={() => {
					savingClinic = true;
					return async ({ update }) => {
						savingClinic = false;
						await update();
					};
				}}
			>
				<input type="hidden" name="kind" value="clinic" />
				<label class="block text-sm font-semibold text-ink" for="clinic-day">
					Day
					<Select class="mt-1" id="clinic-day" name="weekday" bind:value={clinicDay} options={WEEKDAYS.map((day, index) => ({ value: index, label: day }))} />
				</label>
				{#each [0, 1, 2] as index (index)}
					{#if index < clinicShown}
						<fieldset class="grid grid-cols-2 gap-2">
							<legend class="col-span-2 text-sm font-semibold text-ink">Range {index + 1}</legend>
							<label class="block text-sm font-semibold text-ink" for="clinic-start-{index}">
								From
								<input class="field mt-1" id="clinic-start-{index}" name="start" type="time" required bind:value={clinicStarts[index]} />
							</label>
							<label class="block text-sm font-semibold text-ink" for="clinic-end-{index}">
								To
								<input class="field mt-1" id="clinic-end-{index}" name="end" type="time" required bind:value={clinicEnds[index]} />
							</label>
						</fieldset>
					{/if}
				{/each}
				<div class="flex flex-wrap gap-3 text-sm font-semibold">
					{#if clinicShown < 3}
						<button class="btn-sm" type="button" onclick={() => (clinicShown += 1)}>Add another range</button>
					{/if}
					{#if clinicShown > 1}
						<button class="btn-sm-line" type="button" onclick={() => (clinicShown -= 1)}>Remove last range</button>
					{/if}
				</div>
				<p class="text-xs text-muted">Saving replaces the ranges already stored for this day.</p>
				<button class="btn btn-block" type="submit" disabled={savingClinic}>{savingClinic ? 'Saving…' : 'Save clinic hours'}</button>
			</form>
		</CollapsibleCard>

		<CollapsibleCard
			as="article"
			kicker="Schedule"
			title="At-home visitation"
			subtitle="Home visit booking ranges"
			bind:open={homeHoursOpen}
		>
			{#snippet badge()}
				<Badge tone={homeDays.length ? 'brand' : 'muted'}>
					{homeDays.length} {homeDays.length === 1 ? 'day' : 'days'}
				</Badge>
			{/snippet}

			<p class="text-sm text-muted">A day can have one, two, or three separate ranges for home visits.</p>
			<ul class="mt-3 space-y-2 text-sm">
				{#each homeDays as day (day.weekday)}
					<li class="rounded-xl border border-line bg-surface-subtle px-3 py-2">
						<p class="font-semibold text-ink">{WEEKDAYS[day.weekday]}</p>
						<ul class="mt-1 space-y-1.5">
							{#each day.rows as row (row.id)}
								<li class="flex items-center justify-between gap-3">
									<span class="nums text-ink-secondary">{formatClock(row.start_time)} to {formatClock(row.end_time)}</span>
									<form
										method="POST"
										action="?/remove"
										onsubmit={(event) => confirmRemoveRange(event, `${WEEKDAYS[day.weekday]} at-home hours (${formatClock(row.start_time)} to ${formatClock(row.end_time)})`)}
									>
										<input type="hidden" name="id" value={row.id} />
										<button class="btn-sm-danger" type="submit">Remove</button>
									</form>
								</li>
							{/each}
						</ul>
					</li>
				{:else}
					<li class="text-muted">No at-home days yet.</li>
				{/each}
			</ul>
			<form
				class="mt-4 grid gap-3"
				method="POST"
				action="?/add"
				use:enhance={() => {
					savingHome = true;
					return async ({ update }) => {
						savingHome = false;
						await update();
					};
				}}
			>
				<input type="hidden" name="kind" value="home" />
				<label class="block text-sm font-semibold text-ink" for="home-day">
					Day
					<Select class="mt-1" id="home-day" name="weekday" bind:value={homeDay} options={WEEKDAYS.map((day, index) => ({ value: index, label: day }))} />
				</label>
				{#each [0, 1, 2] as index (index)}
					{#if index < homeShown}
						<fieldset class="grid grid-cols-2 gap-2">
							<legend class="col-span-2 text-sm font-semibold text-ink">Range {index + 1}</legend>
							<label class="block text-sm font-semibold text-ink" for="home-start-{index}">
								From
								<input class="field mt-1" id="home-start-{index}" name="start" type="time" required bind:value={homeStarts[index]} />
							</label>
							<label class="block text-sm font-semibold text-ink" for="home-end-{index}">
								To
								<input class="field mt-1" id="home-end-{index}" name="end" type="time" required bind:value={homeEnds[index]} />
							</label>
						</fieldset>
					{/if}
				{/each}
				<div class="flex flex-wrap gap-3 text-sm font-semibold">
					{#if homeShown < 3}
						<button class="btn-sm" type="button" onclick={() => (homeShown += 1)}>Add another range</button>
					{/if}
					{#if homeShown > 1}
						<button class="btn-sm-line" type="button" onclick={() => (homeShown -= 1)}>Remove last range</button>
					{/if}
				</div>
				<p class="text-xs text-muted">Saving replaces the ranges already stored for this day.</p>
				<button class="btn btn-block" type="submit" disabled={savingHome}>{savingHome ? 'Saving…' : 'Save visitation hours'}</button>
			</form>
		</CollapsibleCard>
	{/if}
</section>

<ConfirmDialog
	bind:open={removeDialogOpen}
	title="Remove scheduled hours?"
	description={removeDescription}
	confirmLabel="Remove hours"
	cancelLabel="Keep hours"
	tone="danger"
	onconfirm={executeRemoveRange}
	oncancel={() => (pendingRemoveForm = null)}
/>
