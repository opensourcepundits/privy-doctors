<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { formatDate, isoDate, restDays } from '#lib/format';
	import type { CertificateDocument } from '#lib/server/clinic';

	let { certificate, backHref, backLabel }: { certificate: CertificateDocument; backHref: string; backLabel: string } = $props();

	const days = $derived(restDays(isoDate(certificate.rest_from), isoDate(certificate.rest_until)));
	const patientName = $derived(`${certificate.first_name} ${certificate.last_name}`.trim());
	const clinician = $derived(
		certificate.credentials ? `${certificate.doctor_name}, ${certificate.credentials}` : certificate.doctor_name
	);
	const identity = $derived(
		[
			certificate.pid,
			certificate.dob ? `DOB ${formatDate(certificate.dob)}` : '',
			certificate.sex,
			certificate.nic ? `NIC ${certificate.nic}` : '',
			certificate.passport ? `Passport ${certificate.passport}` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<header class="certificate-chrome px-4 pt-5 print:hidden lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href={backHref}>
		<Icon name="arrow_back" class="text-base" />
		{backLabel}
	</a>
</header>

<section class="px-4 py-4 lg:px-0">
	<article class="mx-auto max-w-2xl rounded-lg border border-line bg-surface p-6 shadow-sm">
		<div class="flex items-start justify-between gap-4 border-b border-line pb-4">
			<div>
				<p class="kicker text-brand">{certificate.practice}</p>
				<h1 class="display mt-1 text-2xl font-bold text-ink">Medical certificate</h1>
				<p class="mt-1 text-sm text-muted">{certificate.location}</p>
			</div>
			<div class="text-right">
				<p class="kicker">Certificate</p>
				<p class="nums text-sm font-bold text-ink">{certificate.code || 'Pending issue'}</p>
				{#if certificate.consult_code}
					<p class="nums text-[11px] text-muted">Visit {certificate.consult_code}</p>
				{/if}
			</div>
		</div>

		<p class="mt-5 text-sm leading-6 text-ink">
			This is to certify that <span class="font-semibold">{patientName}</span> was examined at {certificate.practice}
			and is certified for rest from duties for the period stated below.
		</p>
		<p class="nums mt-1 text-xs text-muted">{identity}</p>

		<dl class="mt-5 space-y-3 text-sm">
			<div class="rounded-lg border border-line bg-surface-subtle p-3">
				<dt class="kicker">Reason</dt>
				<dd class="mt-1 whitespace-pre-wrap text-ink">{certificate.reason}</dd>
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="rounded-lg border border-line bg-surface-subtle p-3">
					<dt class="kicker">Certified rest</dt>
					<dd class="nums mt-1 font-semibold text-ink">
						{formatDate(certificate.rest_from)} – {formatDate(certificate.rest_until)}
					</dd>
					{#if days}
						<dd class="nums text-xs text-muted">{days} {days === 1 ? 'day' : 'days'}, including both dates</dd>
					{/if}
				</div>
				<div class="rounded-lg border border-line bg-surface-subtle p-3">
					<dt class="kicker">Certificate date</dt>
					<dd class="nums mt-1 font-semibold text-ink">{formatDate(certificate.issued_on)}</dd>
				</div>
			</div>
		</dl>

		<div class="mt-8 border-t border-line pt-4">
			<p class="kicker text-brand">Electronically signed</p>
			<p class="mt-1 font-semibold text-ink">{clinician}</p>
			<p class="text-sm text-muted">{[certificate.specialty, certificate.practice].filter(Boolean).join(' · ')}</p>
			{#if certificate.npi || certificate.phone}
				<p class="nums text-xs text-muted">{[certificate.npi ? `NPI ${certificate.npi}` : '', certificate.phone].filter(Boolean).join(' · ')}</p>
			{/if}
		</div>
	</article>

	<button class="certificate-chrome btn mx-auto mt-4 flex print:hidden" type="button" onclick={() => window.print()}>
		<Icon name="print" class="text-[18px]" />
		Print certificate
	</button>
</section>
