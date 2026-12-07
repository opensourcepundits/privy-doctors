<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import ShareEventButton from '#lib/components/ShareEventButton.svelte';
	import { formatDate, formatTime } from '#lib/format';
	import { reportChangeLines, type ReportEdit } from '#lib/history';
	import { parseBpReportTitle, parseDoctors, parseMeds, reportKindLabel, reportShows } from '#lib/report-form';

	let {
		report,
		backHref = '',
		backLabel = '',
		share,
		sharedToken = ''
	}: {
		report: {
			title: string;
			occurred_on: Date | string;
			created_at: Date | string;
			duration: string | null;
			ongoing: boolean;
			severity: string | null;
			meds_taken: string | null;
			kind?: string | null;
			location?: string | null;
			doctors_seen?: string | null;
			ended_on?: Date | string | null;
			detail: string | null;
			files: { id: number; file_name: string; content_type: string }[];
			alerted: string[];
			edits: ReportEdit[];
		};
		backHref?: string;
		backLabel?: string;
		share?: { id: number; pid?: string };
		sharedToken?: string;
	} = $props();

	const isSharedView = $derived(Boolean(sharedToken));
	const fileHref = (fileId: number, download = false) => {
		const params = new URLSearchParams();
		if (sharedToken) params.set('share', sharedToken);
		if (download) params.set('download', '');
		const qs = params.toString();
		return qs ? `/files/reports/${fileId}?${qs}` : `/files/reports/${fileId}`;
	};

	const modules = $derived(reportShows(report.kind, true));
	const bp = $derived(modules.bp ? parseBpReportTitle(report.title) : null);
	const strength = $derived(
		report.severity === 'mild' ? 'Mild' : report.severity === 'moderate' ? 'Moderate' : report.severity === 'severe' ? 'Severe' : 'Not sure'
	);
	const doctors = $derived(parseDoctors(report.doctors_seen));
	const meds = $derived(parseMeds(report.meds_taken));
	const lines = $derived(reportChangeLines(report.edits));
</script>

<header class="px-4 pt-5 lg:px-0">
	{#if backHref && !isSharedView}
		<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href={backHref}>
			<Icon name="arrow_back" class="text-base" />
			{backLabel}
		</a>
	{/if}
	<p class={['kicker', backHref && !isSharedView && 'mt-3']}>
		{reportKindLabel(report.kind) ? `Self report · ${reportKindLabel(report.kind)}` : 'Self report'} · Filed
		<span class="nums">{formatDate(report.created_at)} · {formatTime(report.created_at)}</span>
	</p>
	<div class="flex items-start justify-between gap-3">
		<h1 class="display text-2xl font-bold text-ink">{report.title}</h1>
		{#if !isSharedView && share}
			<ShareEventButton kind="report" id={share.id} pid={share.pid} title={report.title} />
		{/if}
	</div>
</header>

<section class="space-y-3 px-4 py-4 lg:px-0">
	<article class="card space-y-2 text-sm text-ink">
		<p><span class="text-muted">What you reported</span><br />{reportKindLabel(report.kind) || '—'}</p>
		{#if modules.bp && bp?.systolic && bp?.diastolic}
			<p><span class="text-muted">Blood pressure</span><br /><span class="nums font-semibold">{bp.systolic}/{bp.diastolic} mmHg</span></p>
			{#if bp.heartRate}
				<p><span class="text-muted">Heart rate</span><br /><span class="nums font-semibold">{bp.heartRate} bpm</span></p>
			{/if}
		{/if}
		{#if modules.range}
			<p><span class="text-muted">Started</span><br /><span class="nums">{formatDate(report.occurred_on)}</span></p>
			<p><span class="text-muted">Until when</span><br /><span class="nums">{report.ended_on ? formatDate(report.ended_on) : report.ongoing ? 'Still going on' : '—'}</span></p>
		{:else}
			<p><span class="text-muted">{modules.bp ? 'Date checked' : 'When it happened'}</span><br /><span class="nums">{formatDate(report.occurred_on)}</span></p>
		{/if}
		{#if doctors.length}
			<p>
				<span class="text-muted">Doctor(s)</span><br />
				{#each doctors as doc, index (`${doc}-${index}`)}
					<span class="mt-0.5 block">{doc}</span>
				{/each}
			</p>
		{/if}
		{#if report.location?.trim()}
			<p><span class="text-muted">Where it happened</span><br />{report.location}</p>
		{/if}
		{#if modules.symptom}
			<p><span class="text-muted">How long it lasted</span><br />{report.duration || '—'}</p>
			<p><span class="text-muted">Still going on</span><br />{report.ongoing ? 'Yes' : 'No'}</p>
			<p><span class="text-muted">How strong it felt</span><br />{strength}</p>
		{:else if !modules.range && modules.ongoing}
			<p><span class="text-muted">Still going on</span><br />{report.ongoing ? 'Yes' : 'No'}</p>
		{/if}
		{#if modules.meds || meds.length}
			<p>
				<span class="text-muted">{report.kind === 'third_party_consultation' ? 'Medicines prescribed' : 'Medicines taken'}</span><br />
				{#if meds.length}
					{#each meds as med, index (`${med.name}-${index}`)}
						<span class="mt-1 block">
							{med.name}{#if med.dose} · {med.dose}{/if}
							{#if med.instruction}
								<span class="block text-xs text-muted">{med.instruction}</span>
							{/if}
						</span>
					{/each}
				{:else}
					—
				{/if}
			</p>
		{/if}
		{#if report.detail}
			<p class="border-t border-line pt-2"><span class="text-muted">Notes</span><br />{report.detail}</p>
		{/if}
		{#if report.alerted.length}
			<p class="text-muted">Alerted {report.alerted.join(', ')}</p>
		{/if}
	</article>

	{#if report.files.length}
		<article class="card space-y-3">
			<p class="kicker">Files</p>
			{#each report.files as file (file.id)}
				{#if file.content_type.startsWith('image/')}
					<a class="block overflow-hidden rounded-lg border border-line" href={fileHref(file.id)} target="_blank" rel="noreferrer">
						<img class="max-h-80 w-full object-contain" src={fileHref(file.id)} alt={file.file_name} loading="lazy" decoding="async" />
					</a>
				{/if}
				<a class="btn-sm" href={fileHref(file.id, true)} download data-sveltekit-preload-data="off">{file.file_name}</a>
			{/each}
		</article>
	{/if}

	<article class="card">
		<p class="kicker">Change log</p>
		{#if lines.length}
			<ul class="mt-3 space-y-2 text-sm text-ink-secondary">
				{#each lines as line, index (index)}
					<li class="border-l border-brand-tint pl-3">{line}</li>
				{/each}
			</ul>
		{:else}
			<p class="mt-2 text-sm text-muted">No changes have been saved yet.</p>
		{/if}
	</article>
</section>
