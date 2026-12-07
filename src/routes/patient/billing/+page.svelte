<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatDate, liveCopy, money } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type InvoiceItem = PageProps['data']['invoices'][number];

	const open = $derived(data.invoices.filter((invoice: InvoiceItem) => invoice.status !== 'paid'));
	const paid = $derived(data.invoices.filter((invoice: InvoiceItem) => invoice.status === 'paid'));

	let activeInvoice = $state<InvoiceItem | null>(null);
	let modalTab = $state<'breakdown' | 'linked'>('breakdown');
	let dialogEl = $state<HTMLDialogElement | null>(null);

	function openModal(invoice: InvoiceItem, tab: 'breakdown' | 'linked') {
		activeInvoice = invoice;
		modalTab = tab;
	}

	function closeModal() {
		activeInvoice = null;
	}

	$effect(() => {
		const el = dialogEl;
		if (!el) return;
		if (activeInvoice && !el.open) {
			el.showModal();
		} else if (!activeInvoice && el.open) {
			el.close();
		}
	});

	function onBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) closeModal();
	}

	function linkedCount(invoice: InvoiceItem) {
		const l = invoice.linked;
		return (
			(l.consultation ? 1 : 0) +
			l.prescriptions.length +
			l.certificates.length +
			l.imaging.length +
			l.labs.length +
			l.orders.length
		);
	}

	function breakdownTotals(invoice: InvoiceItem) {
		const amounts: number[] = (invoice.lines as { amount: string | number }[]).map((line) =>
			Number(line.amount)
		);
		const charges = amounts
			.filter((amount) => Number.isFinite(amount) && amount > 0)
			.reduce((sum, amount) => sum + amount, 0);
		const adjustments = amounts
			.filter((amount) => Number.isFinite(amount) && amount < 0)
			.reduce((sum, amount) => sum + amount, 0);
		return {
			charges: charges > 0 ? charges : Number(invoice.patient_due),
			adjustments
		};
	}

	function orderKindLabel(kind: string) {
		switch (kind) {
			case 'test':
				return 'Diagnostic order';
			case 'vaccine':
				return 'Vaccination';
			case 'referral':
				return 'Referral';
			case 'monitoring':
				return 'Monitoring plan';
			default:
				return 'Order';
		}
	}
</script>

{#snippet billCard(invoice: InvoiceItem)}
	{@const isPaid = invoice.status === 'paid'}
	{@const count = linkedCount(invoice)}
	<article class="card card-fill">
		<div class="flex items-center justify-between gap-2">
			<p class="nums text-xs font-semibold tracking-wide text-muted">{invoice.code}</p>
			<Badge tone={isPaid ? 'success' : 'warning'}>{isPaid ? 'Paid' : 'Pending'}</Badge>
		</div>

		<h3 class="display mt-1.5 line-clamp-1 text-base font-semibold text-ink" title={invoice.title}>
			{invoice.title}
		</h3>

		<p class="nums mt-1 line-clamp-1 text-xs text-muted">
			Issued {formatDate(invoice.issued_on)}{#if !isPaid && invoice.due_on} · Due {formatDate(invoice.due_on)}{:else if isPaid && invoice.paid_on} · Paid {formatDate(invoice.paid_on)}{/if}
		</p>

		<div class="mt-auto flex items-baseline justify-between gap-3 pt-4">
			<span class="text-xs text-muted">
				{isPaid ? 'Total settled' : 'Patient responsibility'}
			</span>
			<span class="display nums text-lg font-bold text-ink">{money(invoice.patient_due)}</span>
		</div>

		<div class="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
			<button
				class="btn-sm-line w-full"
				type="button"
				onclick={() => openModal(invoice, 'breakdown')}
			>
				<Icon name="receipt_long" class="text-[16px]" />
				Breakdown
			</button>
			<button
				class="btn-sm w-full"
				type="button"
				onclick={() => openModal(invoice, 'linked')}
			>
				<Icon name={invoice.linked.consultation ? 'stethoscope' : 'clinical_notes'} class="text-[16px]" />
				{invoice.linked.consultation ? 'Consultation' : count > 0 ? 'Linked info' : 'Details'}
			</button>
		</div>
	</article>
{/snippet}

<header class="px-4 pt-5 lg:px-0">
	<p class="kicker">Financial and billing services</p>
	<h1 class="display text-2xl font-bold text-ink">Statements</h1>
	<p class="text-sm text-muted">Insurance is filed automatically. This is your direct responsibility.</p>
	<p class="display nums mt-3 text-3xl font-bold text-ink">{money(data.outstanding)}</p>
	<p class="text-sm text-ink-secondary">Total outstanding</p>
</header>

<section class="cards-2 px-4 py-4 lg:px-0">
	{#if open.length}
		<h2 class="display text-lg font-semibold text-ink">Open statements</h2>
		{#each open as invoice (invoice.id)}
			{@render billCard(invoice)}
		{/each}
	{/if}

	{#if paid.length}
		<h2 class="display text-lg font-semibold text-ink">Past settled statements</h2>
		{#each paid as invoice (invoice.id)}
			{@render billCard(invoice)}
		{/each}
	{/if}

	{#if !data.invoices.length}
		<article class="card span-2 text-sm text-muted">
			No billing statements have been issued yet.
		</article>
	{/if}

	{#if data.patient.insurance_name || data.patient.insurance_group || data.patient.insurance_member}
		<article class="card span-2 text-sm">
			<p class="kicker">Insurance on file</p>
			{#if data.patient.insurance_name}
				<p class="mt-1 font-semibold text-ink">{data.patient.insurance_name}</p>
			{/if}
			<p class="mt-0.5 text-ink-secondary">
				{[
					data.patient.insurance_group ? `Group ${data.patient.insurance_group}` : '',
					data.patient.insurance_member ? `Member ${data.patient.insurance_member}` : ''
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
		</article>
	{/if}
</section>

<dialog
	bind:this={dialogEl}
	class="dialog-panel max-w-lg p-0"
	aria-labelledby="bill-dialog-title"
	onclick={onBackdropClick}
	oncancel={() => (activeInvoice = null)}
	onclose={() => (activeInvoice = null)}
>
	{#if activeInvoice}
		{@const isPaid = activeInvoice.status === 'paid'}
		{@const totals = breakdownTotals(activeInvoice)}
		{@const linked = activeInvoice.linked}
		{@const totalLinked = linkedCount(activeInvoice)}
		<div class="p-5">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<div class="flex flex-wrap items-center gap-2">
						<span class="nums text-xs font-semibold text-muted">{activeInvoice.code}</span>
						<Badge tone={isPaid ? 'success' : 'warning'}>{isPaid ? 'Paid' : 'Pending'}</Badge>
					</div>
					<h2 id="bill-dialog-title" class="display mt-1 text-xl font-bold text-ink">
						{activeInvoice.title}
					</h2>
				</div>
				<button
					class="btn-icon shrink-0"
					type="button"
					aria-label="Close bill details"
					onclick={closeModal}
				>
					<Icon name="close" class="text-[20px]" />
				</button>
			</div>

			<div class="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-line bg-surface-subtle p-1" role="tablist" aria-label="Bill detail views">
				<button
					class={[
						'flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
						modalTab === 'breakdown'
							? 'bg-surface text-brand shadow-sm'
							: 'text-muted hover:text-ink'
					]}
					type="button"
					role="tab"
					aria-selected={modalTab === 'breakdown'}
					onclick={() => (modalTab = 'breakdown')}
				>
					<Icon name="receipt_long" class="text-[16px]" />
					Summary &amp; breakdown
				</button>
				<button
					class={[
						'flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
						modalTab === 'linked'
							? 'bg-surface text-brand shadow-sm'
							: 'text-muted hover:text-ink'
					]}
					type="button"
					role="tab"
					aria-selected={modalTab === 'linked'}
					onclick={() => (modalTab = 'linked')}
				>
					<Icon name={linked.consultation ? 'stethoscope' : 'clinical_notes'} class="text-[16px]" />
					Consultation &amp; info
				</button>
			</div>

			{#if modalTab === 'breakdown'}
				<div class="mt-4 space-y-4 text-sm">
					<dl class="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface-subtle p-3">
						<div>
							<dt class="text-xs text-muted">Issued</dt>
							<dd class="nums mt-0.5 font-medium text-ink">{formatDate(activeInvoice.issued_on)}</dd>
						</div>
						{#if isPaid}
							<div>
								<dt class="text-xs text-muted">Paid on</dt>
								<dd class="nums mt-0.5 font-medium text-ink">
									{activeInvoice.paid_on ? formatDate(activeInvoice.paid_on) : 'Settled'}
								</dd>
							</div>
						{:else if activeInvoice.due_on}
							<div>
								<dt class="text-xs text-muted">Due date</dt>
								<dd class="nums mt-0.5 font-medium text-ink">{formatDate(activeInvoice.due_on)}</dd>
							</div>
						{/if}
						{#if activeInvoice.paid_via}
							<div>
								<dt class="text-xs text-muted">Payment method</dt>
								<dd class="mt-0.5 font-medium text-ink">{activeInvoice.paid_via}</dd>
							</div>
						{/if}
						{#if activeInvoice.insurance_note && !activeInvoice.insurance_note.startsWith('Paid via')}
							<div class="col-span-2">
								<dt class="text-xs text-muted">Coverage &amp; billing note</dt>
								<dd class="mt-0.5 text-ink-secondary">{liveCopy(activeInvoice.insurance_note)}</dd>
							</div>
						{/if}
					</dl>

					<div>
						<p class="kicker">Itemized breakdown</p>
						{#if activeInvoice.lines.length}
							<ul class="mt-2 divide-y divide-line rounded-lg border border-line bg-surface">
								{#each activeInvoice.lines as line (line.id)}
									<li class="flex items-start justify-between gap-3 px-3.5 py-2.5">
										<span class="text-ink-secondary">{liveCopy(line.description)}</span>
										<span
											class={[
												'nums shrink-0 font-medium',
												Number(line.amount) < 0 ? 'text-success-fg' : 'text-ink'
											]}
										>
											{money(line.amount)}
										</span>
									</li>
								{/each}
							</ul>
						{:else}
							<div class="mt-2 flex items-start justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5">
								<span class="text-ink-secondary">{activeInvoice.title}</span>
								<span class="nums shrink-0 font-medium text-ink">{money(activeInvoice.patient_due)}</span>
							</div>
						{/if}
					</div>

					<div class="space-y-1.5 rounded-lg border border-line bg-surface-subtle px-3.5 py-3">
						{#if totals.adjustments < 0}
							<div class="flex items-center justify-between gap-3 text-xs text-muted">
								<span>Billed charges</span>
								<span class="nums">{money(totals.charges)}</span>
							</div>
							<div class="flex items-center justify-between gap-3 text-xs text-success-fg">
								<span>Insurance &amp; credits</span>
								<span class="nums">{money(totals.adjustments)}</span>
							</div>
						{/if}
						<div class="flex items-baseline justify-between gap-3 pt-1">
							<span class="font-semibold text-ink">
								{isPaid ? 'Total settled' : 'Patient responsibility'}
							</span>
							<span class="display nums text-lg font-bold text-ink">
								{money(activeInvoice.patient_due)}
							</span>
						</div>
					</div>
				</div>
			{:else}
				<div class="mt-4 space-y-3 text-sm">
					{#if linked.consultation}
						{@const visit = linked.consultation}
						<article class="rounded-lg border border-brand-tint bg-brand-wash p-3.5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<p class="kicker text-brand">Linked consultation</p>
								<span class="nums text-xs text-muted">
									{formatDate(visit.occurredOn)}{#if visit.code} · {visit.code}{/if}
								</span>
							</div>
							<p class="mt-1 font-semibold text-ink">{visit.focus}</p>
							<p class="mt-0.5 text-xs text-ink-secondary">
								{visit.doctorName}{#if visit.doctorRole} · {visit.doctorRole}{/if}
							</p>
							{#if visit.practice || visit.location}
								<p class="text-xs text-muted">
									{[visit.practice, visit.location].filter(Boolean).join(' · ')}
								</p>
							{/if}
							{#if visit.findings}
								<p class="mt-2 line-clamp-3 text-xs leading-relaxed text-ink-secondary">
									{liveCopy(visit.findings)}
								</p>
							{/if}
							<div class="mt-3 flex flex-wrap gap-2">
								<a class="btn-sm" href="/patient/visits/{visit.encounterId}">
									<Icon name="open_in_new" class="text-[16px]" />
									Open consultation
								</a>
								<a
									class="btn-sm-line"
									href="/patient/visits/{visit.encounterId}/report"
									download
									data-sveltekit-preload-data="off"
								>
									<Icon name="download" class="text-[16px]" />
									Summary PDF
								</a>
							</div>
						</article>
					{/if}

					{#if linked.prescriptions.length}
						<div class="rounded-lg border border-line bg-surface p-3.5">
							<div class="flex items-center justify-between gap-2">
								<p class="kicker">Prescriptions</p>
								<a class="text-xs font-semibold text-brand hover:underline" href="/patient/prescriptions">
									Open prescriptions
								</a>
							</div>
							<ul class="mt-2 space-y-2">
								{#each linked.prescriptions as rx (rx.id)}
									<li class="border-l-2 border-brand-tint pl-2.5">
										<p class="nums text-xs font-semibold text-ink">
											{rx.code} · {rx.prescriber}
										</p>
										{#if rx.items.length}
											<p class="mt-0.5 text-xs text-muted">{rx.items.join(' · ')}</p>
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if linked.certificates.length}
						<div class="rounded-lg border border-line bg-surface p-3.5">
							<p class="kicker">Medical certificates</p>
							<ul class="mt-2 space-y-2">
								{#each linked.certificates as cert (cert.id)}
									<li class="flex flex-wrap items-center justify-between gap-2">
										<div class="min-w-0">
											<p class="nums text-xs font-semibold text-ink">{cert.code}</p>
											<p class="text-xs text-muted">
												{cert.reason} · {formatDate(cert.restFrom)} – {formatDate(cert.restUntil)}
											</p>
										</div>
										<a class="btn-sm-line shrink-0" href="/patient/certificates/{cert.id}">Open</a>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if linked.imaging.length}
						<div class="rounded-lg border border-line bg-surface p-3.5">
							<p class="kicker">Imaging &amp; scans</p>
							<ul class="mt-2 space-y-2.5">
								{#each linked.imaging as study (study.id)}
									<li class="space-y-1">
										<div class="flex flex-wrap items-start justify-between gap-2">
											<div class="min-w-0">
												<p class="font-semibold text-ink">{study.title}</p>
												<p class="text-xs text-muted">
													{[study.modality, study.facility, study.performedOn ? formatDate(study.performedOn) : '']
														.filter(Boolean)
														.join(' · ')}
												</p>
											</div>
											<a class="btn-sm shrink-0" href="/patient/imaging/{study.id}">Open scan</a>
										</div>
										{#if study.summary}
											<p class="line-clamp-2 text-xs text-ink-secondary">{liveCopy(study.summary)}</p>
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if linked.labs.length}
						<div class="rounded-lg border border-line bg-surface p-3.5">
							<p class="kicker">Lab reports</p>
							<ul class="mt-2 space-y-2">
								{#each linked.labs as lab (lab.id)}
									<li class="flex flex-wrap items-center justify-between gap-2">
										<div class="min-w-0">
											<p class="font-semibold text-ink">{lab.name}</p>
											<p class="text-xs text-muted">
												{[lab.facility, lab.orderingMd, lab.collectedOn ? formatDate(lab.collectedOn) : '']
													.filter(Boolean)
													.join(' · ')}
											</p>
										</div>
										<a class="btn-sm shrink-0" href="/patient/labs/{lab.id}">Open lab</a>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if linked.orders.length}
						<div class="rounded-lg border border-line bg-surface p-3.5">
							<p class="kicker">Orders from this visit</p>
							<ul class="mt-2 space-y-1.5">
								{#each linked.orders as order (order.id)}
									<li class="text-xs text-ink">
										<span class="font-semibold">{order.title}</span>
										<span class="text-muted"> · {orderKindLabel(order.kind)}{order.detail ? ` · ${order.detail}` : ''}</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if totalLinked === 0}
						<div class="rounded-lg border border-line bg-surface-subtle p-4 text-center">
							<p class="font-semibold text-ink">No consultation linked directly to this bill</p>
							<p class="mt-1 text-xs text-muted">
								This statement does not match a specific consultation, scan, or lab record on your chart.
							</p>
							<a class="btn-sm-line mt-3" href="/patient/history">Open full history</a>
						</div>
					{/if}
				</div>
			{/if}

			<div class="mt-5 border-t border-line pt-3">
				<button class="btn-line" type="button" onclick={closeModal}>Close</button>
			</div>
		</div>
	{/if}
</dialog>
