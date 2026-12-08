<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Mention from '#lib/components/Mention.svelte';
	import { certificateActive, formatDate, isoDate, restDays } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const active = $derived(data.certificates.filter((item) => certificateActive(item.rest_from, item.rest_until)));
	const others = $derived(data.certificates.filter((item) => !certificateActive(item.rest_from, item.rest_until)));
</script>

<header class="px-4 pt-5 lg:px-0">
	<a
		class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11"
		href={data.circle ? '/patient' : '/patient/profile'}
	>
		<Icon name="arrow_back" class="text-[18px]" />
		{data.circle ? 'Chart' : 'Profile'}
	</a>
	<h1 class="display mt-2 text-2xl font-bold text-ink">My certificates</h1>
	<p class="nums text-sm text-muted">{data.certificates.length} {data.certificates.length === 1 ? 'certificate' : 'certificates'}</p>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	{#each [...active, ...others] as certificate (certificate.id)}
		{@const current = certificateActive(certificate.rest_from, certificate.rest_until)}
		{@const days = restDays(isoDate(certificate.rest_from), isoDate(certificate.rest_until))}
		<a class="card block transition-colors hover:border-brand" href="/patient/certificates/{certificate.id}">
			<div class="flex items-start justify-between gap-3">
				<div class="min-w-0">
					<p class="nums font-semibold text-ink">{certificate.code || 'Medical certificate'}</p>
					<p class="mt-1 text-sm text-ink-secondary">{certificate.reason}</p>
				</div>
				<Badge tone={current ? 'success' : 'muted'}>{current ? 'Active' : 'Ended'}</Badge>
			</div>
			<p class="mt-2 text-sm text-muted">
				Certified rest {formatDate(certificate.rest_from)} – {formatDate(certificate.rest_until)}
				{#if days} · {days} {days === 1 ? 'day' : 'days'}{/if}
			</p>
			<p class="text-sm text-muted">
				Dated {formatDate(certificate.issued_on)} · <Mention text={certificate.doctor_name} />{certificate.credentials ? `, ${certificate.credentials}` : ''}
			</p>
		</a>
	{:else}
		<article class="card">
			<p class="font-semibold text-ink">No medical certificates yet</p>
			<p class="mt-1 text-sm text-muted">A certificate appears here after your doctor issues one at the end of a consultation.</p>
		</article>
	{/each}
</section>
