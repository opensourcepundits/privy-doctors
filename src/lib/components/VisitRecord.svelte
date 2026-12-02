<script lang="ts">
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { eyesOn } from '#lib/eyes';
	import { formatDate, formatTime, isoDate, liveCopy, restDays } from '#lib/format';
	import { priorityClass, priorityOf } from '#lib/priority';
	import type { VisitRecord } from '#lib/server/clinic';

	let {
		record,
		pid,
		portal = 'doctor',
		backHref = '',
		backLabel = 'Chart',
		reportHref = '',
		privacy = false,
		privacyBack = ''
	}: {
		record: VisitRecord;
		pid: string;
		portal?: 'doctor' | 'patient';
		backHref?: string;
		backLabel?: string;
		reportHref?: string;
		privacy?: boolean;
		privacyBack?: string;
	} = $props();
	const back = $derived(backHref || `/doctor/patients/${pid}`);
	const eyesBack = $derived(privacyBack || back);

	const modes: Record<string, string> = {
		in_person: 'In person',
		telehealth: 'Telehealth',
		follow_up: 'Follow-up'
	};
	const statusLabel = (value: string) => {
		if (value === 'in_session') return 'In progress';
		if (value === 'signed') return 'Signed';
		if (value === 'finalized') return 'Finalized';
		if (value === 'incoming') return 'Incoming';
		if (value === 'completed') return 'Completed';
		return value;
	};
	const sameNote = $derived(record.narrative.trim() && record.narrative.trim() === record.findings.trim());
	const medicines = $derived(record.orders.filter((order) => order.kind === 'medication'));
	const tests = $derived(record.orders.filter((order) => order.kind === 'test'));
	const vaccines = $derived(record.orders.filter((order) => order.kind === 'vaccine'));
	const monitoringOrders = $derived(record.orders.filter((order) => order.kind === 'monitoring'));
	const linkedMedicines = $derived(record.orders.filter((order) => order.kind === 'linked_medicine'));
	const referralOrders = $derived(record.orders.filter((order) => order.kind === 'referral'));
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand" href={back}>
		<span class="material-symbols-outlined text-base">arrow_back</span> {backLabel}
	</a>
	<p class="kicker mt-3">{statusLabel(record.status)} · {formatDate(record.when)}{#if record.code} · {record.code}{/if}</p>
	<div class="flex items-start justify-between gap-3">
		<h1 class="display text-2xl font-bold">{record.focus}</h1>
		{#if privacy && record.encounterId}
			<EyesOnly kind="encounter" id={record.encounterId} on={Boolean(record.eyesOnly)} back={eyesBack} />
		{/if}
	</div>
	<p class="text-sm text-[#64748B]"><Mention text={record.doctor} />{#if record.role} · {record.role}{/if}</p>
	{#if record.practice || record.location}
		<p class="text-sm text-[#64748B]">{[record.practice, record.location].filter(Boolean).join(' · ')}</p>
	{/if}
	{#if record.modality}
		<p class="mt-1 text-sm">{modes[record.modality] ?? record.modality}</p>
	{/if}
	{#if reportHref}
		<a class="btn mt-4" href={reportHref}>
			<span class="material-symbols-outlined text-lg">download</span>
			Generate report
		</a>
	{/if}
	{#if portal === 'doctor' && record.continueHref}
		<a class="btn mt-4" href={record.continueHref}>Continue consultation</a>
	{/if}
	{#if portal === 'doctor' && record.editHref}
		<a class="btn mt-4" href={record.editHref}>Edit prescription</a>
	{/if}
	{#if portal === 'doctor' && record.deleteId}
		<form
			method="POST"
			action="/doctor/patients/{pid}/consults/{record.deleteId}?/delete"
			onsubmit={(event) => {
				const message = record.keepsChartVisit
					? 'Delete this consultation? Prescriptions, orders, tasks, referrals, medical certificates, and files added for it will be removed. The original visit note stays on the chart. This cannot be undone.'
					: 'Delete this consultation and everything filed with it? Notes, prescriptions, orders, tasks, referrals, the medical certificate, the bill, and uploaded files will be removed. This cannot be undone.';
				if (!confirm(message)) event.preventDefault();
			}}
		>
			<button class="btn-danger mt-4" type="submit">Delete consultation</button>
		</form>
	{/if}
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	{#if record.findings}
		<article class="card">
			<p class="kicker">Findings</p>
			<p class="mt-2 text-sm"><Mention text={record.findings} /></p>
		</article>
	{/if}
	{#if record.plan}
		<article class="card">
			<p class="kicker">Plan</p>
			<p class="mt-2 text-sm"><Mention text={record.plan} /></p>
		</article>
	{/if}
	{#if record.narrative.trim() && !sameNote}
		<article class="card">
			<p class="kicker">Notes</p>
			<p class="mt-2 text-sm whitespace-pre-wrap"><Mention text={record.narrative} /></p>
		</article>
	{/if}
	{#if !record.findings && !record.plan && !record.narrative.trim()}
		<article class="card">
			<p class="kicker">Notes</p>
			<p class="mt-2 text-sm text-[#64748B]">No notes are filed on this consultation.</p>
		</article>
	{/if}

	<article class="card">
		<p class="kicker">Entries</p>
		{#if record.entries.length}
			<ul class="mt-3 space-y-2">
				{#each record.entries as entry (entry.id)}
					<li class="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
						<p class="text-[11px] font-semibold tracking-wide text-[#64748B] uppercase">{entry.kind}</p>
						<p class="font-semibold">{entry.label}</p>
						{#if entry.detail}<p class="text-sm text-[#64748B]">{entry.detail}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-[#64748B]">No vitals, symptoms, or observations were logged.</p>
		{/if}
	</article>

	<article class="card">
		<p class="kicker">Prescriptions</p>
		{#if record.prescriptions.length}
			<ul class="mt-3 space-y-3">
				{#each record.prescriptions as order (order.id)}
					<li class="rounded-xl border border-[#E2E8F0] p-3">
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="font-semibold">Order #{order.code}</p>
								<p class="text-xs text-[#64748B]">{formatDate(order.ordered_at)} · {formatTime(order.ordered_at)} · {order.status}{#if order.completes_on} · Completes {formatDate(order.completes_on)}{/if}</p>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								{#if privacy}
									<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back={eyesBack} />
								{/if}
								{#if portal === 'doctor'}
									<a class="btn-sm shrink-0" href="/doctor/patients/{pid}/prescriptions/{order.id}">Open</a>
								{/if}
							</div>
						</div>
						<p class="mt-2 text-sm"><Mention text={order.prescriber} />{#if order.specialty} · {order.specialty}{/if}</p>
						{#if order.facility}<p class="text-sm text-[#64748B]">{order.facility}</p>{/if}
						{#if order.course_label}<p class="mt-1 text-sm">{liveCopy(order.course_label)}</p>{/if}
						<ul class="mt-2 space-y-2">
							{#each order.items as item (item.id)}
								<li class="text-sm">
									<p class="font-semibold">{item.name}{item.strength ? ` ${item.strength}` : ''}</p>
									<p class="text-[#64748B]">{[item.form, item.route, item.frequency].filter(Boolean).join(' · ')}</p>
									<DoseMarks {item} />
									{#if item.sig}<p>{item.sig}</p>{/if}
									<p class="text-xs text-[#64748B]">
										{[item.quantity != null ? `Dispense ${item.quantity}` : '', item.supply_label, item.refills, item.completes_on ? `Completes ${formatDate(item.completes_on)}` : ''].filter(Boolean).join(' · ')}
									</p>
									<MedicineNotes itemId={item.id} notes={item.notes} earlier={item.earlier} />
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ul>
		{:else if medicines.length}
			<ul class="mt-3 space-y-2">
				{#each medicines as order (order.id)}
					<li class="rounded-xl border border-[#E2E8F0] p-3 text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p>{order.detail}</p>{/if}
						{#if order.note}<p class="text-[#64748B]">{order.note}</p>{/if}
						{#if order.completes_on}<p class="text-xs text-[#64748B]">Completes {formatDate(order.completes_on)}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else if !record.photos.length}
			<p class="mt-2 text-sm text-[#64748B]">No prescriptions were filed with this consultation.</p>
		{/if}
		{#if record.photos.length}
			<ul class="mt-3 space-y-2">
				{#each record.photos as photo (photo.id)}
					<li>
						<a class="block overflow-hidden rounded-xl border border-[#E2E8F0]" href="/files/prescriptions/{photo.id}" target="_blank" rel="noreferrer">
							<img class="max-h-64 w-full bg-white object-contain" src="/files/prescriptions/{photo.id}" alt={photo.file_name} />
							<span class="block px-3 py-2 text-xs text-[#64748B]">{photo.file_name}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</article>

	{#if record.certificates.length}
		<article class="card">
			<p class="kicker">Medical certificate</p>
			<ul class="mt-3 space-y-3">
				{#each record.certificates as certificate (certificate.id)}
					{@const days = restDays(isoDate(certificate.rest_from), isoDate(certificate.rest_until))}
					<li class="rounded-xl border border-[#E2E8F0] p-3 text-sm">
						<p class="font-semibold">{certificate.code || 'Draft certificate'}</p>
						<p class="mt-1">{certificate.reason}</p>
						<p class="mt-1 text-[#64748B]">
							Certified rest {formatDate(certificate.rest_from)} – {formatDate(certificate.rest_until)}
							{#if days} · {days} {days === 1 ? 'day' : 'days'}{/if}
						</p>
						<p class="text-[#64748B]">Certificate date {formatDate(certificate.issued_on)}</p>
						{#if certificate.status === 'issued'}
							<a
								class="btn-sm mt-2"
								href={portal === 'patient'
									? `/patient/certificates/${certificate.id}`
									: `/doctor/patients/${pid}/certificates/${certificate.id}`}
							>
								Open certificate
							</a>
						{:else}
							<p class="mt-2 text-xs text-[#64748B]">Draft. It is issued when this consultation is finalized.</p>
						{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	<article class="card">
		<p class="kicker">Referrals</p>
		{#if record.referrals.length}
			<ul class="mt-3 space-y-2">
				{#each record.referrals as referral (referral.id)}
					<li class="rounded-xl border border-[#E2E8F0] p-3 text-sm">
						<p class="font-semibold"><Mention text={referral.from_name} /> to <Mention text={referral.to_name} /></p>
						<p class="text-[#64748B]">{referral.to_specialty}{#if referral.to_credentials} · {referral.to_credentials}{/if}</p>
						<p class="mt-1">{statusLabel(referral.status)} · {formatDate(referral.created_at)} · {formatTime(referral.created_at)}</p>
						{#if referral.note}<p class="mt-1"><Mention text={referral.note} /></p>{/if}
					</li>
				{/each}
			</ul>
		{:else if referralOrders.length}
			<ul class="mt-3 space-y-2">
				{#each referralOrders as order (order.id)}
					<li class="rounded-xl border border-[#E2E8F0] p-3 text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p>{order.detail}</p>{/if}
						{#if order.note}<p class="text-[#64748B]"><Mention text={order.note} /></p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-[#64748B]">No referral was made from this consultation.</p>
		{/if}
	</article>

	{#if vaccines.length}
		<article class="card">
			<p class="kicker">Vaccinations</p>
			<ul class="mt-3 space-y-2">
				{#each vaccines as order (order.id)}
					<li class="text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p>{order.detail}</p>{/if}
						{#if order.note}<p class="text-[#64748B]">{order.note}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if tests.length}
		<article class="card">
			<p class="kicker">Tests ordered</p>
			<ul class="mt-3 space-y-2">
				{#each tests as order (order.id)}
					<li class="text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if priorityOf(order.detail)}
							<span class="mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold {priorityClass(order.detail)}">{priorityOf(order.detail)}</span>
						{:else if order.detail}
							<p>{order.detail}</p>
						{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if monitoringOrders.length}
		<article class="card">
			<div class="flex items-center justify-between gap-2">
				<p class="kicker">Monitoring plans</p>
				<a
					class="text-xs font-semibold text-brand hover:underline"
					href={portal === 'patient' ? '/patient/monitoring' : `/doctor/patients/${pid}/monitoring`}
				>
					Open graphs
				</a>
			</div>
			<ul class="mt-3 space-y-2">
				{#each monitoringOrders as order (order.id)}
					<li class="rounded-lg border border-line bg-[#F8FAFC] p-2.5 text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p class="text-xs text-brand">{order.detail}</p>{/if}
						{#if order.note}<p class="mt-0.5 text-xs text-[#64748B]">{order.note}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if linkedMedicines.length}
		<article class="card">
			<p class="kicker">Linked self-reported medicines &amp; treatments</p>
			<ul class="mt-3 space-y-2">
				{#each linkedMedicines as order (order.id)}
					<li class="rounded-lg border border-line bg-[#F8FAFC] p-2.5 text-sm">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p class="text-xs text-brand">{order.detail}</p>{/if}
						{#if order.note}<p class="mt-0.5 text-xs text-[#64748B]">{order.note}</p>{/if}
						{#if order.completes_on}<p class="mt-0.5 text-xs text-[#64748B]">Until {formatDate(order.completes_on)}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if record.tasks.length}
		<article class="card">
			<p class="kicker">Patient tasks</p>
			<ul class="mt-3 space-y-2">
				{#each record.tasks as task (task.id)}
					<li class="text-sm">
						<p class="font-semibold">{task.title}</p>
						<p class="text-xs text-[#64748B] uppercase">{task.status}</p>
						{#if task.detail}<p>{task.detail}</p>{/if}
						{#if task.note}<p class="text-[#64748B]">{task.note}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}
</section>
