<script lang="ts">
	import { formatDate, liveCopy, money } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const open = $derived(data.invoices.filter((invoice) => invoice.status !== 'paid'));
	const paid = $derived(data.invoices.filter((invoice) => invoice.status === 'paid'));
</script>

<header class="px-4 pt-5 lg:px-0">
	<p class="kicker">Financial and billing services</p>
	<h1 class="display text-2xl font-bold text-ink">Statements</h1>
	<p class="text-sm text-muted">Insurance is filed automatically. This is your direct responsibility.</p>
	<p class="display nums mt-3 text-3xl font-bold text-ink">{money(data.outstanding)}</p>
	<p class="text-sm text-ink-secondary">Total outstanding</p>
</header>

<section class="cards-2 px-4 py-4 lg:px-0">
	{#each open as invoice (invoice.code)}
		<article class="card card-fill">
			<p class="nums font-semibold text-ink">{invoice.code}</p>
			<p class="text-ink">{invoice.title}</p>
			<p class="text-sm text-muted">{formatDate(invoice.issued_on)} · due {formatDate(invoice.due_on)}</p>
			<ul class="mt-2 space-y-1 text-sm text-ink-secondary">
				{#each invoice.lines as line, index (`${line.description}-${index}`)}
					<li class="flex justify-between gap-3">
						<span>{line.description}</span>
						<span class="nums shrink-0 text-ink">{money(line.amount)}</span>
					</li>
				{/each}
			</ul>
			{#if invoice.insurance_note && !invoice.insurance_note.startsWith('Paid via')}
				<p class="mt-2 text-sm text-ink-secondary">{liveCopy(invoice.insurance_note)}</p>
			{/if}
			<p class="nums mt-auto pt-3 font-semibold text-ink">Patient responsibility {money(invoice.patient_due)}</p>
		</article>
	{/each}
	<h2 class="display text-lg font-semibold text-ink">Past settled statements</h2>
	{#each paid as invoice (invoice.code)}
		<article class="card card-fill">
			<p class="nums font-semibold text-ink">{invoice.code} · Paid</p>
			<p class="text-ink">{invoice.title}</p>
			<p class="text-sm text-muted">
				{formatDate(invoice.issued_on)}{#if invoice.insurance_note && !invoice.insurance_note.startsWith('Paid via')} · {liveCopy(invoice.insurance_note)}{/if}
			</p>
			<p class="nums mt-auto pt-2 font-semibold text-ink">{money(invoice.patient_due)}</p>
		</article>
	{/each}
	<article class="card card-fill text-sm">
		<p class="font-semibold text-ink">{data.patient.insurance_name}</p>
		<p class="text-ink-secondary">Group {data.patient.insurance_group}</p>
		<p class="text-ink-secondary">Member {data.patient.insurance_member}</p>
		<div class="card-footer">
			<a class="btn" href="/patient/help">Questions about a bill</a>
		</div>
	</article>
</section>
