<script lang="ts">
	import { browser } from '$app/environment';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LocationPinCard from '#lib/components/LocationPinCard.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import Select from '#lib/components/Select.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { appointmentStatus, dayRelation, formatLongDate, formatTime, isoDate, toLive } from '#lib/format';
	import { WEEKDAYS, formatClock, groupByWeekday, type OpenSlot } from '#lib/schedule';
	import type { PageProps } from './$types';

	const BOOKING_STORAGE_KEY = 'careos:patient-book-selection';
	const VISIT_KIND_OPTIONS = [
		{ value: 'clinic', label: 'Clinic' },
		{ value: 'home', label: 'At home' }
	] as const;

	type StoredBookingState = {
		chosenId?: number | null;
		kindByDoctor?: Record<number, 'clinic' | 'home'>;
		dateByDoctor?: Record<number, string>;
		monthByDoctor?: Record<number, string>;
		slotByDoctor?: Record<number, string>;
		reasonByDoctor?: Record<number, string>;
	};

	function doctorParamId(): number | null {
		const focus = Number(page.url.searchParams.get('doctor'));
		return Number.isInteger(focus) && focus >= 1 ? focus : null;
	}

	let { data, form }: PageProps = $props();
	let query = $state('');
	let specialty = $state('All');
	let gender = $state('All');
	let chosenId = $state<number | null>(doctorParamId());
	let bookingsOpen = $state(false);
	let booking = $state(false);
	let kindByDoctor = $state<Record<number, 'clinic' | 'home'>>({});
	let dateByDoctor = $state<Record<number, string>>({});
	let monthByDoctor = $state<Record<number, string>>({});
	let slotByDoctor = $state<Record<number, string>>({});
	let reasonByDoctor = $state<Record<number, string>>({});

	const filtering = $derived(query.trim() !== '' || specialty !== 'All' || gender !== 'All');

	function saveSelection() {
		if (!browser) return;
		const payload: StoredBookingState = {
			chosenId,
			kindByDoctor: { ...kindByDoctor },
			dateByDoctor: { ...dateByDoctor },
			monthByDoctor: { ...monthByDoctor },
			slotByDoctor: { ...slotByDoctor },
			reasonByDoctor: { ...reasonByDoctor }
		};
		try {
			window.sessionStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(payload));
		} catch {
			// Ignore storage errors in restricted browsing modes
		}
	}

	function clearSavedSelection() {
		if (!browser) return;
		try {
			window.sessionStorage.removeItem(BOOKING_STORAGE_KEY);
		} catch {
			// Ignore storage errors in restricted browsing modes
		}
	}

	onMount(() => {
		let restored: StoredBookingState | null = null;
		try {
			const raw = window.sessionStorage.getItem(BOOKING_STORAGE_KEY);
			if (raw) restored = JSON.parse(raw) as StoredBookingState;
		} catch {
			restored = null;
		}
		if (!restored) return;
		if (restored.kindByDoctor) kindByDoctor = restored.kindByDoctor;
		if (restored.dateByDoctor) dateByDoctor = restored.dateByDoctor;
		if (restored.monthByDoctor) monthByDoctor = restored.monthByDoctor;
		if (restored.slotByDoctor) slotByDoctor = restored.slotByDoctor;
		if (restored.reasonByDoctor) reasonByDoctor = restored.reasonByDoctor;
		if (chosenId === null && typeof restored.chosenId === 'number' && Number.isInteger(restored.chosenId) && restored.chosenId > 0) {
			chosenId = restored.chosenId;
		}
	});

	function scrollPanelOnChange(_doctorId: number) {
		return (node: HTMLElement) => {
			node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		};
	}

	function monogram(name: string) {
		const parts = name.replace(/^Dr\.\s+/i, '').split(/\s+/).filter(Boolean);
		return `${parts[0]?.[0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase();
	}

	function kindFor(doctorId: number, hasClinic: boolean) {
		return kindByDoctor[doctorId] ?? (hasClinic ? 'clinic' : 'home');
	}

	function setKind(doctorId: number, kind: 'clinic' | 'home') {
		kindByDoctor[doctorId] = kind;
		dateByDoctor[doctorId] = '';
		slotByDoctor[doctorId] = '';
		saveSelection();
	}

	function choose(doctorId: number) {
		chosenId = chosenId === doctorId ? null : doctorId;
		saveSelection();
	}

	function clearSearch() {
		query = '';
		specialty = 'All';
		gender = 'All';
	}

	function liveIso(seed: string) {
		return isoDate(toLive(seed));
	}

	function monthTitle(month: string) {
		const [year, index] = month.split('-').map(Number);
		return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(year, index - 1, 1));
	}

	function calendarCells(month: string) {
		const [year, index] = month.split('-').map(Number);
		const first = new Date(year, index - 1, 1).getDay();
		const count = new Date(year, index, 0).getDate();
		const cells: (string | null)[] = Array.from({ length: first }, () => null);
		const pad = (part: number) => String(part).padStart(2, '0');
		for (let day = 1; day <= count; day += 1) cells.push(`${year}-${pad(index)}-${pad(day)}`);
		return cells;
	}

	function viewedMonth(doctorId: number, slots: OpenSlot[]) {
		const keys = slots.map((slot) => liveIso(slot.date)).sort();
		const first = keys[0]?.slice(0, 7) ?? '';
		const last = keys.at(-1)?.slice(0, 7) ?? first;
		const stored = monthByDoctor[doctorId];
		const month = stored && stored >= first && stored <= last ? stored : first;
		return { month, first, last };
	}

	function moveMonth(doctorId: number, month: string, delta: number, first: string, last: string) {
		const [year, index] = month.split('-').map(Number);
		const date = new Date(year, index - 1 + delta, 1);
		const pad = (part: number) => String(part).padStart(2, '0');
		const next = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
		if (next < first || next > last) return;
		monthByDoctor[doctorId] = next;
		saveSelection();
	}

	function pickDate(doctorId: number, seed: string) {
		dateByDoctor[doctorId] = seed;
		slotByDoctor[doctorId] = '';
		saveSelection();
	}

	function pickSlot(doctorId: number, startsAt: string) {
		slotByDoctor[doctorId] = startsAt;
		saveSelection();
	}

	function setReason(doctorId: number, value: string) {
		reasonByDoctor[doctorId] = value;
		saveSelection();
	}

	function nextOpen(slots: OpenSlot[]) {
		const slot = slots[0];
		return slot ? `${slot.dateLabel} · ${slot.timeLabel}` : 'No open times in the next three weeks';
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		Home
	</a>
	<h1 class="display mt-2 text-2xl font-bold text-ink lg:text-3xl">Book an appointment</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">Search the clinicians, choose a date, then a time. Visits are 30 minutes.</p>
</header>

{#if form?.message}
	<p class="mx-4 mt-4 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:mx-0" role="alert">{form.message}</p>
{/if}

{#await data.board}
	<div class="px-4 py-4 lg:px-0"><Skeleton count={4} /></div>
{:then board}
	{@const specialties = [...new Set(board.doctors.map((doctor) => doctor.specialty))].sort()}
	{@const filtered = board.doctors.filter((doctor) => {
		const needle = query.trim().toLowerCase().replace(/\./g, '');
		const name = doctor.name.toLowerCase().replace(/\./g, '');
		const nameOk = !needle || name.includes(needle);
		const specialtyOk = specialty === 'All' || doctor.specialty === specialty;
		const genderOk = gender === 'All' || doctor.gender === gender;
		return nameOk && specialtyOk && genderOk;
	})}
	{@const chosen = filtered.find((doctor) => doctor.id === chosenId) ?? null}

	{#if board.today.length || board.upcoming.length}
		<section class="px-4 pt-4 lg:px-0">
			<button
				class="flex min-h-11 w-full items-center justify-between rounded-lg border border-line bg-surface px-4 py-3 text-left lg:hidden"
				type="button"
				aria-expanded={bookingsOpen}
				onclick={() => (bookingsOpen = !bookingsOpen)}
			>
				<span>
					<span class="display block text-lg font-semibold text-ink">Already booked</span>
					<span class="text-sm text-muted">{board.today.length} today · {board.upcoming.length} upcoming</span>
				</span>
				<Icon name={bookingsOpen ? 'expand_less' : 'expand_more'} class="text-brand" />
			</button>
			<div class="{bookingsOpen ? 'mt-3 grid' : 'hidden'} gap-3 lg:mt-0 lg:grid lg:grid-cols-2">
				{#each [...board.today, ...board.upcoming] as visit (visit.id)}
					{@const marker = appointmentStatus(visit.status)}
					<article class="card py-3!">
						<p class="kicker">{dayRelation(visit.starts_at)} · {visit.title}</p>
						<p class="mt-1 font-semibold text-ink">{formatLongDate(visit.starts_at)}</p>
						<p class="text-sm text-ink-secondary">{formatTime(visit.starts_at)} · {visit.duration_min} min · <Mention text={visit.doctor_name} /></p>
						<p class="mt-2"><Badge tone={marker.tone}>{marker.label}</Badge></p>
						<p class="text-sm text-muted">{visit.location}</p>
						{#if visit.response_note}<p class="mt-1 text-sm text-muted">{visit.response_note}</p>{/if}
					</article>
				{/each}
			</div>
		</section>
	{/if}

	<section class="px-4 py-4 pb-8 lg:px-0">
		<div class="card lg:flex lg:items-end lg:gap-3 lg:p-4">
			<label class="relative block lg:min-w-0 lg:flex-1">
				<span class="sr-only">Search by doctor name</span>
				<Icon name="search" class="field-icon text-muted" />
				<input class="field field-search pr-3!" bind:value={query} placeholder="Search by doctor name" autocomplete="off" />
			</label>
			<div class="mt-3 grid gap-3 sm:grid-cols-2 lg:mt-0 lg:w-112 lg:shrink-0">
				<label class="block min-w-0" for="specialty">
					<span class="sr-only">Specialty</span>
					<Select
						id="specialty"
						bind:value={specialty}
						options={[{ value: 'All', label: 'All specialties' }, ...specialties.map((item) => ({ value: item, label: item }))]}
					/>
				</label>
				<label class="block min-w-0" for="gender">
					<span class="sr-only">Gender</span>
					<Select
						id="gender"
						bind:value={gender}
						options={[{ value: 'All', label: 'All genders' }, { value: 'Female', label: 'Female' }, { value: 'Male', label: 'Male' }]}
					/>
				</label>
			</div>
		</div>
		<div class="mt-3 flex items-center justify-between gap-3 text-sm">
			<p class="text-muted">{filtered.length} {filtered.length === 1 ? 'clinician' : 'clinicians'}</p>
			{#if filtering}
				<button class="btn-sm" type="button" onclick={clearSearch}>Clear search</button>
			{/if}
		</div>

		<div class="mt-3 {chosen ? 'lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-6' : ''}">
			{#if filtered.length}
				<div class={chosen ? 'grid gap-2' : 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3'}>
					{#each filtered as doctor (doctor.id)}
						{@const picked = chosen?.id === doctor.id}
						<article
							class={chosen
								? `flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${picked ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`
								: `card flex flex-col justify-between gap-4 ${picked ? 'border-brand ring-2 ring-brand/15' : ''}`}
						>
							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-3">
									<div class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">
										{monogram(doctor.name)}
									</div>
									<div class="min-w-0">
										<a
											class="display block truncate text-base font-bold text-ink underline decoration-brand/30 underline-offset-2 hover:text-brand"
											href="/patient/doctors/{doctor.id}"
										>
											{doctor.name}
										</a>
										<p class="truncate text-sm text-muted">{chosen ? doctor.specialty : doctor.credentials}</p>
									</div>
								</div>
								{#if !chosen}
									<p class="mt-3 text-sm font-semibold text-brand">{doctor.specialty}</p>
									<p class="text-sm text-muted">{doctor.gender}</p>
									<p class="mt-2 text-sm text-ink-secondary">{nextOpen(doctor.slots)}</p>
								{/if}
							</div>
							<button
								type="button"
								aria-pressed={picked}
								aria-controls={picked ? `booking-panel-${doctor.id}` : undefined}
								onclick={() => choose(doctor.id)}
								class={chosen
									? `shrink-0 ${picked ? 'btn-sm' : 'btn-sm-line'}`
									: `min-h-11 pointer-coarse:min-h-11 ${picked ? 'btn' : 'btn-line'}`}
							>
								{#if chosen}
									{picked ? 'Selected' : 'Select'}<span class="sr-only"> {doctor.name}</span>
								{:else}
									{picked ? 'Selected' : 'View open times'}<span class="sr-only"> for {doctor.name}</span>
								{/if}
							</button>
						</article>
					{/each}
				</div>
			{:else}
				<p class="card text-sm text-muted">No clinicians match that search.</p>
			{/if}

			{#if chosen}
				{@const clinic = chosen.hours.filter((row) => row.kind === 'clinic')}
				{@const home = chosen.hours.filter((row) => row.kind === 'home')}
				{@const kind = kindFor(chosen.id, clinic.length > 0)}
				{@const slots = chosen.slots.filter((slot) => slot.kind === kind)}
				{@const openDays = new Map(slots.map((slot) => [liveIso(slot.date), slot.date]))}
				{@const calendar = viewedMonth(chosen.id, slots)}
				{@const pickedDate = dateByDoctor[chosen.id] ?? ''}
				{@const daySlots = slots.filter((slot) => slot.date === pickedDate)}
				{@const selected = daySlots.find((slot) => slot.startsAt === slotByDoctor[chosen.id])}
				<aside id="booking-panel-{chosen.id}" class="mt-4 lg:sticky lg:top-4 lg:mt-0" {@attach scrollPanelOnChange(chosen.id)}>
					<article class="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
						<div class="space-y-5 p-4 lg:p-6">
							<div class="flex items-start gap-4">
								<div class="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand text-lg font-bold text-surface">
									{monogram(chosen.name)}
								</div>
								<div class="min-w-0">
									<p class="kicker">{chosen.specialty} · {chosen.gender}</p>
									<h2 class="display mt-1 text-2xl font-bold text-ink">
										<a class="underline decoration-brand/30 underline-offset-2 hover:text-brand" href="/patient/doctors/{chosen.id}">{chosen.name}</a>
									</h2>
									<p class="text-sm text-ink-secondary">{chosen.credentials}</p>
									<p class="mt-1 text-sm text-muted">{chosen.practice}</p>
									<p class="text-sm text-muted">{chosen.location}</p>
								</div>
							</div>

							{#if chosen.location_pin_url}
								<LocationPinCard
									url={chosen.location_pin_url}
									label={chosen.practice || chosen.location}
									compact
									showMapByDefault={false}
								/>
							{/if}

							<div class="grid gap-4 rounded-lg border border-line bg-surface-subtle p-3 sm:grid-cols-2">
								<div>
									<p class="kicker">Clinic hours</p>
									<ul class="mt-2 space-y-1 text-sm text-ink-secondary">
										{#each groupByWeekday(clinic) as day (day.weekday)}
											<li>{WEEKDAYS[day.weekday].slice(0, 3)} · {day.rows.map((row) => `${formatClock(row.start_time)}–${formatClock(row.end_time)}`).join(', ')}</li>
										{:else}
											<li class="text-muted">None published.</li>
										{/each}
									</ul>
								</div>
								<div>
									<p class="kicker">At-home visits</p>
									<ul class="mt-2 space-y-1 text-sm text-ink-secondary">
										{#each groupByWeekday(home) as day (day.weekday)}
											<li>{WEEKDAYS[day.weekday].slice(0, 3)} · {day.rows.map((row) => `${formatClock(row.start_time)}–${formatClock(row.end_time)}`).join(', ')}</li>
										{:else}
											<li class="text-muted">None published.</li>
										{/each}
									</ul>
								</div>
							</div>

							<form
								class="grid gap-4"
								method="POST"
								action="?/book"
								use:enhance={() => {
									booking = true;
									return async ({ result, update }) => {
										booking = false;
										if (result.type === 'redirect') {
											clearSavedSelection();
										}
										await update();
									};
								}}
							>
								<input type="hidden" name="doctor_id" value={chosen.id} />
								<input type="hidden" name="kind" value={kind} />
								<input type="hidden" name="starts_at" value={selected?.startsAt ?? ''} />

								{#if clinic.length && home.length}
									<SegmentedControl
										options={VISIT_KIND_OPTIONS}
										value={kind}
										onchange={(next) => setKind(chosen.id, next)}
										ariaLabel="Visit type"
										mode="group"
										tone="brand"
										size="md"
										fullWidth
									/>
								{:else}
									<p class="font-semibold text-ink">{kind === 'home' ? 'At-home times' : 'Clinic times'}</p>
								{/if}

								{#if calendar.month}
									<div>
										<div class="mb-3 flex items-center justify-between">
											<button
												class="grid min-h-10 min-w-10 place-items-center rounded-lg text-brand hover:bg-brand-wash disabled:cursor-not-allowed disabled:text-disabled-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
												type="button"
												aria-label="Previous month"
												disabled={calendar.month <= calendar.first}
												onclick={() => moveMonth(chosen.id, calendar.month, -1, calendar.first, calendar.last)}
											>
												<Icon name="chevron_left" />
											</button>
											<p class="text-sm font-semibold text-ink">{monthTitle(calendar.month)}</p>
											<button
												class="grid min-h-10 min-w-10 place-items-center rounded-lg text-brand hover:bg-brand-wash disabled:cursor-not-allowed disabled:text-disabled-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
												type="button"
												aria-label="Next month"
												disabled={calendar.month >= calendar.last}
												onclick={() => moveMonth(chosen.id, calendar.month, 1, calendar.first, calendar.last)}
											>
												<Icon name="chevron_right" />
											</button>
										</div>
										<div class="grid grid-cols-7 gap-1 text-center text-[0.68rem] font-bold tracking-wide text-muted uppercase">
											{#each WEEKDAYS as weekday (weekday)}
												<span>{weekday.slice(0, 2)}</span>
											{/each}
										</div>
										<div class="mt-1 grid grid-cols-7 gap-1">
											{#each calendarCells(calendar.month) as cell, idx (cell ?? `empty-${idx}`)}
												{#if cell}
													{@const seed = openDays.get(cell)}
													<button
														class="min-h-11 min-w-0 rounded-lg px-1 text-sm font-semibold transition-colors pointer-coarse:min-h-11 {seed && pickedDate === seed
															? 'bg-brand text-surface'
															: seed
																? 'bg-brand-soft text-brand-strong hover:bg-brand hover:text-surface'
																: 'text-line-strong'}"
														type="button"
														disabled={!seed}
														aria-pressed={Boolean(seed && pickedDate === seed)}
														aria-label={seed ? formatLongDate(seed) : undefined}
														onclick={() => seed && pickDate(chosen.id, seed)}
													>
														{Number(cell.slice(8))}
													</button>
												{:else}
													<span></span>
												{/if}
											{/each}
										</div>
									</div>
									{#if daySlots.length}
										<div>
											<p class="text-sm font-semibold text-ink">{formatLongDate(pickedDate)}</p>
											<div class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
												{#each daySlots as slot (slot.startsAt)}
													{@const slotPicked = slotByDoctor[chosen.id] === slot.startsAt}
													<button
														class="min-h-11 rounded-lg px-2 py-2 text-sm font-semibold transition-colors pointer-coarse:min-h-11 {slotPicked
															? 'bg-brand text-surface'
															: 'bg-surface-muted text-ink hover:bg-brand-soft hover:text-brand-strong'}"
														type="button"
														aria-pressed={slotPicked}
														onclick={() => pickSlot(chosen.id, slot.startsAt)}
													>
														{slot.timeLabel}
													</button>
												{/each}
											</div>
										</div>
									{:else}
										<p class="text-sm text-muted">Choose a highlighted date. Open days are shown for the next three weeks.</p>
									{/if}
									<label class="block text-sm font-semibold text-ink" for="reason-{chosen.id}">
										A note for your doctor
										<textarea
											class="field mt-1 min-h-24!"
											id="reason-{chosen.id}"
											name="reason"
											value={reasonByDoctor[chosen.id] ?? ''}
											oninput={(event) => setReason(chosen.id, event.currentTarget.value)}
											placeholder="Share how you’ve been feeling, or what you’d like to talk about."
										></textarea>
									</label>
									<div class="flex flex-col gap-3 border-t border-line pt-4 lg:flex-row lg:items-center lg:justify-between">
										<p class="text-sm text-muted">{selected ? `${selected.dateLabel} · ${selected.timeLabel}` : pickedDate ? 'Choose a time to continue' : 'Choose a date to continue'}</p>
										<button class="btn" type="submit" disabled={!selected || booking} aria-busy={booking}>
											{booking ? 'Booking…' : 'Book this time'}
										</button>
									</div>
								{:else}
									<p class="text-sm text-muted">No open times in the next three weeks.</p>
								{/if}
							</form>
						</div>
					</article>
				</aside>
			{/if}
		</div>
	</section>
{:catch}
	<div class="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-sm text-danger-fg lg:mx-0" role="alert">
		<p>The clinicians could not be loaded.</p>
		<button class="btn-sm-line" type="button" onclick={() => void invalidateAll()}>Try again</button>
	</div>
{/await}
