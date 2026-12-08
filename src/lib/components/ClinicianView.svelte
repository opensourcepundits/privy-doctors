<script lang="ts">
	import LocationPinCard from '#lib/components/LocationPinCard.svelte';
	import { WEEKDAYS, formatClock, groupByWeekday } from '#lib/schedule';

	let {
		doctor
	}: {
		doctor: {
			name: string;
			credentials: string;
			specialty: string;
			gender: string;
			practice: string;
			location: string;
			location_pin_url?: string | null;
			phone: string | null;
			hours: { kind: string; weekday: number; start_time: string; end_time: string }[];
		};
	} = $props();

	const clinic = $derived(doctor.hours.filter((row) => row.kind === 'clinic'));
	const home = $derived(doctor.hours.filter((row) => row.kind === 'home'));
</script>

<header class="px-4 pt-5 lg:px-0">
	<p class="kicker">{doctor.specialty} · {doctor.gender}</p>
	<h1 class="display mt-1 text-2xl font-bold lg:text-3xl">{doctor.name}</h1>
	<p class="text-sm text-muted">{doctor.credentials}</p>
</header>

<section class="grid gap-4 px-4 py-4 lg:grid-cols-2 lg:px-0">
	<article class="card space-y-2 text-sm lg:col-span-2">
		<p><span class="text-muted">Practice</span><br />{doctor.practice}</p>
		<p><span class="text-muted">Location</span><br />{doctor.location}</p>
		{#if doctor.location_pin_url}
			<div class="pt-1">
				<LocationPinCard
					url={doctor.location_pin_url}
					label={doctor.practice || doctor.location}
					showMapByDefault={false}
				/>
			</div>
		{/if}
		<p><span class="text-muted">Phone</span><br />{doctor.phone || 'Not published'}</p>
	</article>
	<article class="card">
		<p class="kicker">Clinic hours</p>
		<ul class="mt-2 space-y-1 text-sm">
			{#each groupByWeekday(clinic) as day (day.weekday)}
				<li>{WEEKDAYS[day.weekday]} · {day.rows.map((row) => `${formatClock(row.start_time)}–${formatClock(row.end_time)}`).join(', ')}</li>
			{:else}
				<li class="text-muted">No clinic hours published.</li>
			{/each}
		</ul>
	</article>
	<article class="card">
		<p class="kicker">At-home visits</p>
		<ul class="mt-2 space-y-1 text-sm">
			{#each groupByWeekday(home) as day (day.weekday)}
				<li>{WEEKDAYS[day.weekday]} · {day.rows.map((row) => `${formatClock(row.start_time)}–${formatClock(row.end_time)}`).join(', ')}</li>
			{:else}
				<li class="text-muted">No at-home hours published.</li>
			{/each}
		</ul>
	</article>
</section>
