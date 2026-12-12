<script lang="ts">
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import DoseMarks from '#lib/components/DoseMarks.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MedicineNotes from '#lib/components/MedicineNotes.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import { eyesOn } from '#lib/eyes';
	import { formatDate, formatTime, isoDate, liveCopy, restDays } from '#lib/format';
	import { priorityClass, priorityOf } from '#lib/priority';
	import type { VisitRecord } from '#lib/server/clinic';

	let {
		record,
		pid,
		portal = 'doctor',
		solo = false,
		basePath = '/doctor',
		backHref = '',
		backLabel = 'Chart',
		reportHref = '',
		privacy = false,
		privacyBack = '',
		share,
		sharedToken = ''
	}: {
		record: VisitRecord;
		pid: string;
		portal?: 'doctor' | 'patient';
		solo?: boolean;
		basePath?: string;
		backHref?: string;
		backLabel?: string;
		reportHref?: string;
		privacy?: boolean;
		privacyBack?: string;
		share?: { kind: 'encounter' | 'consultation'; id: number; pid?: string };
		sharedToken?: string;
	} = $props();

	let deleteDialogOpen = $state(false);
	let pendingDeleteForm = $state<HTMLFormElement | null>(null);
	let confirmedDeleteForm: HTMLFormElement | null = null;

	const isSharedView = $derived(Boolean(sharedToken));
	const back = $derived(isSharedView ? '' : backHref || `${basePath}/patients/${pid}`);
	const eyesBack = $derived(privacyBack || back);
	const photoHref = (photoId: number) =>
		sharedToken
			? `/files/prescriptions/${photoId}?share=${encodeURIComponent(sharedToken)}`
			: solo
				? `/doctors/app/files/prescriptions/${photoId}`
				: `/files/prescriptions/${photoId}`;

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
	const deleteMessage = $derived(
		solo
			? record.keepsChartVisit
				? 'Prescriptions, orders, medical certificates, and files added for this consultation will be removed. The original visit note stays on the chart. This cannot be undone.'
				: 'Notes, prescriptions, orders, the medical certificate, the bill, and uploaded files will be removed. This cannot be undone.'
			: record.keepsChartVisit
				? 'Prescriptions, orders, tasks, referrals, medical certificates, and files added for this consultation will be removed. The original visit note stays on the chart. This cannot be undone.'
				: 'Notes, prescriptions, orders, tasks, referrals, the medical certificate, the bill, and uploaded files will be removed. This cannot be undone.'
	);
	const hasHeaderActions = $derived(
		!isSharedView &&
			Boolean(
				reportHref ||
					(portal === 'doctor' && (record.continueHref || record.editHref || record.deleteId))
			)
	);

	function handleDeleteSubmit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		if (confirmedDeleteForm === event.currentTarget) {
			confirmedDeleteForm = null;
			return;
		}
		event.preventDefault();
		pendingDeleteForm = event.currentTarget;
		deleteDialogOpen = true;
	}

	function confirmDelete() {
		const target = pendingDeleteForm;
		deleteDialogOpen = false;
		if (!target) return;
		confirmedDeleteForm = target;
		target.requestSubmit();
	}
</script>

<header class="px-4 pt-5 lg:px-0">
	{#if back}
		<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href={back}>
			<Icon name="arrow_back" class="text-base" />
			{backLabel}
		</a>
	{/if}
	<p class={['kicker', back && 'mt-3']}>
		{statusLabel(record.status)} · <span class="nums">{formatDate(record.when)}</span>{#if record.code} · <span class="nums">{record.code}</span>{/if}
	</p>
	<div class="flex items-start justify-between gap-3">
		<h1 class="display text-2xl font-bold text-ink">{record.focus}</h1>
		{#if !isSharedView && ((!solo && share) || (privacy && record.encounterId))}
			<div class="flex shrink-0 items-center gap-2">
				{#if !solo && share}
					<ShareEventButton kind={share.kind} id={share.id} pid={share.pid} title={record.focus} />
				{/if}
				{#if privacy && record.encounterId}
					<EyesOnly kind="encounter" id={record.encounterId} on={Boolean(record.eyesOnly)} back={eyesBack} />
				{/if}
			</div>
		{/if}
	</div>
	<p class="text-sm text-muted"><Mention text={record.doctor} />{#if record.role} · {record.role}{/if}</p>
	{#if record.practice || record.location}
		<p class="text-sm text-muted">{[record.practice, record.location].filter(Boolean).join(' · ')}</p>
	{/if}
	{#if record.modality}
		<p class="mt-1 text-sm text-ink-secondary">{modes[record.modality] ?? record.modality}</p>
	{/if}
	{#if hasHeaderActions}
		<div class="action-row mt-4">
			{#if reportHref}
				<a class="btn" href={reportHref} download data-sveltekit-preload-data="off">
					<Icon name="download" class="text-lg" />
					Generate report
				</a>
			{/if}
			{#if portal === 'doctor' && record.continueHref}
				<a class="btn" href={record.continueHref}>Continue consultation</a>
			{/if}
			{#if portal === 'doctor' && record.editHref}
				<a class="btn-line" href={record.editHref}>Edit prescription</a>
			{/if}
			{#if portal === 'doctor' && record.deleteId}
				<form
					method="POST"
					action="{basePath}/patients/{pid}/consults/{record.deleteId}?/delete"
					onsubmit={handleDeleteSubmit}
				>
					<button class="btn-danger btn-block" type="submit">Delete consultation</button>
				</form>
			{/if}
		</div>
	{/if}
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	{#if record.findings}
		<article class="card">
			<p class="kicker">Findings</p>
			<p class="mt-2 text-sm text-ink"><Mention text={record.findings} /></p>
		</article>
	{/if}
	{#if record.plan}
		<article class="card">
			<p class="kicker">Plan</p>
			<p class="mt-2 text-sm text-ink"><Mention text={record.plan} /></p>
		</article>
	{/if}
	{#if record.narrative.trim() && !sameNote}
		<article class="card">
			<p class="kicker">Notes</p>
			<p class="mt-2 text-sm whitespace-pre-wrap text-ink"><Mention text={record.narrative} /></p>
		</article>
	{/if}
	{#if !record.findings && !record.plan && !record.narrative.trim()}
		<article class="card">
			<p class="kicker">Notes</p>
			<p class="mt-2 text-sm text-muted">No notes are filed on this consultation.</p>
		</article>
	{/if}

	<article class="card">
		<p class="kicker">Entries</p>
		{#if record.entries.length}
			<ul class="mt-3 space-y-2">
				{#each record.entries as entry (entry.id)}
					<li class="rounded-lg border border-line bg-surface-subtle p-3">
						<p class="kicker">{entry.kind}</p>
						<p class="font-semibold text-ink">{entry.label}</p>
						{#if entry.detail}<p class="text-sm text-muted">{entry.detail}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-muted">No vitals, symptoms, or observations were logged.</p>
		{/if}
	</article>

	<article class="card">
		<p class="kicker">Prescriptions</p>
		{#if record.prescriptions.length}
			<ul class="mt-3 space-y-3">
				{#each record.prescriptions as order (order.id)}
					<li class="rounded-lg border border-line p-3">
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="nums font-semibold text-ink">Order #{order.code}</p>
								<p class="nums text-xs text-muted">
									{formatDate(order.ordered_at)} · {formatTime(order.ordered_at)} · {order.status}{#if order.completes_on} · Completes {formatDate(order.completes_on)}{/if}
								</p>
							</div>
							{#if !isSharedView}
								<div class="flex shrink-0 items-center gap-2">
									{#if privacy}
										<EyesOnly kind="prescription" id={Number(order.id)} on={eyesOn(order.eyes_only)} back={eyesBack} />
									{/if}
									{#if portal === 'doctor'}
										<a class="btn-sm shrink-0" href="{basePath}/patients/{pid}/prescriptions/{order.id}">Open</a>
									{/if}
								</div>
							{/if}
						</div>
						<p class="mt-2 text-sm text-ink"><Mention text={order.prescriber} />{#if order.specialty} · {order.specialty}{/if}</p>
						{#if order.facility}<p class="text-sm text-muted">{order.facility}</p>{/if}
						{#if order.course_label}<p class="mt-1 text-sm text-ink">{liveCopy(order.course_label)}</p>{/if}
						<ul class="mt-2 space-y-2">
							{#each order.items as item (item.id)}
								<li class="text-sm text-ink">
									<p class="font-semibold">{item.name}{item.strength ? ` ${item.strength}` : ''}</p>
									<p class="text-muted">{[item.form, item.route, item.frequency].filter(Boolean).join(' · ')}</p>
									<DoseMarks {item} />
									{#if item.sig}<p>{item.sig}</p>{/if}
									<p class="nums text-xs text-muted">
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
					<li class="rounded-lg border border-line p-3 text-sm text-ink">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p>{order.detail}</p>{/if}
						{#if order.note}<p class="text-muted">{order.note}</p>{/if}
						{#if order.completes_on}<p class="nums text-xs text-muted">Completes {formatDate(order.completes_on)}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else if !record.photos.length}
			<p class="mt-2 text-sm text-muted">No prescriptions were filed with this consultation.</p>
		{/if}
		{#if record.photos.length}
			<ul class="mt-3 space-y-2">
				{#each record.photos as photo (photo.id)}
					<li>
						<a class="block overflow-hidden rounded-lg border border-line" href={photoHref(photo.id)} target="_blank" rel="noreferrer">
							<img class="max-h-64 w-full bg-surface object-contain" src={photoHref(photo.id)} alt={photo.file_name} loading="lazy" decoding="async" />
							<span class="block px-3 py-2 text-xs text-muted">{photo.file_name}</span>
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
					<li class="rounded-lg border border-line p-3 text-sm text-ink">
						<p class="nums font-semibold">{certificate.code || 'Draft certificate'}</p>
						<p class="mt-1">{certificate.reason}</p>
						<p class="nums mt-1 text-muted">
							Certified rest {formatDate(certificate.rest_from)} – {formatDate(certificate.rest_until)}
							{#if days} · {days} {days === 1 ? 'day' : 'days'}{/if}
						</p>
						<p class="nums text-muted">Certificate date {formatDate(certificate.issued_on)}</p>
						{#if !isSharedView}
							{#if certificate.status === 'issued'}
								<a
									class="btn-sm mt-2"
									href={portal === 'patient'
										? `/patient/certificates/${certificate.id}`
										: `${basePath}/patients/${pid}/certificates/${certificate.id}`}
								>
									Open certificate
								</a>
							{:else}
								<p class="mt-2 text-xs text-muted">Draft. It is issued when this consultation is finalized.</p>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if !solo}
		<article class="card">
			<p class="kicker">Referrals</p>
			{#if record.referrals.length}
				<ul class="mt-3 space-y-2">
					{#each record.referrals as referral (referral.id)}
						<li class="rounded-lg border border-line p-3 text-sm text-ink">
							<p class="font-semibold"><Mention text={referral.from_name} /> to <Mention text={referral.to_name} /></p>
							<p class="text-muted">{referral.to_specialty}{#if referral.to_credentials} · {referral.to_credentials}{/if}</p>
							<p class="nums mt-1">{statusLabel(referral.status)} · {formatDate(referral.created_at)} · {formatTime(referral.created_at)}</p>
							{#if referral.note}<p class="mt-1"><Mention text={referral.note} /></p>{/if}
						</li>
					{/each}
				</ul>
			{:else if referralOrders.length}
				<ul class="mt-3 space-y-2">
					{#each referralOrders as order (order.id)}
						<li class="rounded-lg border border-line p-3 text-sm text-ink">
							<p class="font-semibold">{order.title}</p>
							{#if order.detail}<p>{order.detail}</p>{/if}
							{#if order.note}<p class="text-muted"><Mention text={order.note} /></p>{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="mt-2 text-sm text-muted">No referral was made from this consultation.</p>
			{/if}
		</article>
	{/if}

	{#if vaccines.length}
		<article class="card">
			<p class="kicker">Vaccinations</p>
			<ul class="mt-3 space-y-2">
				{#each vaccines as order (order.id)}
					<li class="text-sm text-ink">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p>{order.detail}</p>{/if}
						{#if order.note}<p class="text-muted">{order.note}</p>{/if}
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
					<li class="text-sm text-ink">
						<p class="font-semibold">{order.title}</p>
						{#if priorityOf(order.detail)}
							<span class={['mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold', priorityClass(order.detail)]}>{priorityOf(order.detail)}</span>
						{:else if order.detail}
							<p>{order.detail}</p>
						{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if !solo && monitoringOrders.length}
		<article class="card">
			<div class="flex items-center justify-between gap-2">
				<p class="kicker">Monitoring plans</p>
				{#if !isSharedView}
					<a
						class="text-xs font-semibold text-brand hover:underline"
						href={portal === 'patient' ? '/patient/monitoring' : `${basePath}/patients/${pid}/monitoring`}
					>
						Open graphs
					</a>
				{/if}
			</div>
			<ul class="mt-3 space-y-2">
				{#each monitoringOrders as order (order.id)}
					<li class="rounded-lg border border-line bg-surface-subtle p-2.5 text-sm text-ink">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p class="text-xs text-brand">{order.detail}</p>{/if}
						{#if order.note}<p class="mt-0.5 text-xs text-muted">{order.note}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if !solo && linkedMedicines.length}
		<article class="card">
			<p class="kicker">Linked self-reported medicines &amp; treatments</p>
			<ul class="mt-3 space-y-2">
				{#each linkedMedicines as order (order.id)}
					<li class="rounded-lg border border-line bg-surface-subtle p-2.5 text-sm text-ink">
						<p class="font-semibold">{order.title}</p>
						{#if order.detail}<p class="text-xs text-brand">{order.detail}</p>{/if}
						{#if order.note}<p class="mt-0.5 text-xs text-muted">{order.note}</p>{/if}
						{#if order.completes_on}<p class="nums mt-0.5 text-xs text-muted">Until {formatDate(order.completes_on)}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}

	{#if record.tasks.length}
		<article class="card">
			<p class="kicker">{solo ? 'Follow-up orders' : 'Patient tasks'}</p>
			<ul class="mt-3 space-y-2">
				{#each record.tasks as task (task.id)}
					<li class="text-sm text-ink">
						<p class="font-semibold">{task.title}</p>
						<p class="kicker">{task.status}</p>
						{#if task.detail}<p>{task.detail}</p>{/if}
						{#if task.note}<p class="text-muted">{task.note}</p>{/if}
					</li>
				{/each}
			</ul>
		</article>
	{/if}
</section>

<ConfirmDialog
	bind:open={deleteDialogOpen}
	title="Delete consultation?"
	description={deleteMessage}
	confirmLabel="Delete consultation"
	cancelLabel="Keep consultation"
	tone="danger"
	onconfirm={confirmDelete}
	oncancel={() => (pendingDeleteForm = null)}
/>
