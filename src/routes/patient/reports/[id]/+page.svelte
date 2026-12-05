<script lang="ts">
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import ReportRecord from '#lib/components/ReportRecord.svelte';
	import SelfReportForm from '#lib/components/SelfReportForm.svelte';
	import { eyesOn } from '#lib/eyes';
	import { isoDate } from '#lib/format';
	import { parseBpReportTitle, parseDoctors, parseMeds } from '#lib/report-form';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const report = $derived(data.report);
	const parsedBp = $derived(report.kind === 'blood_pressure' ? parseBpReportTitle(report.title) : { systolic: '', diastolic: '', heartRate: '' });
	let editOverride = $state<boolean | null>(null);
	const editOpen = $derived(editOverride ?? Boolean(form?.message));
</script>

{#if !data.preview}
	<div class="flex justify-end px-4 pt-4 lg:px-0">
		<EyesOnly kind="report" id={report.id} on={eyesOn(report.eyes_only)} back="/patient/reports/{report.id}" />
	</div>
{/if}

<ReportRecord report={report} backHref="/patient/history?view=reports" backLabel="History" />

{#if report.added_by}
	<section class="mx-4 max-w-xl pb-2 lg:mx-0">
		<p class="text-sm text-[#64748B]">Added by {report.added_by}</p>
	</section>
{/if}

{#if !data.preview}
	<section class="mx-4 max-w-xl space-y-4 pb-6 lg:mx-0">
		<div class="flex flex-wrap items-center gap-2">
			<button
				class={editOpen ? 'btn-line' : 'btn'}
				type="button"
				aria-expanded={editOpen}
				onclick={() => (editOverride = !editOpen)}
			>
				<span class="material-symbols-outlined text-lg">{editOpen ? 'close' : 'edit'}</span>
				{editOpen ? 'Close edit' : 'Edit this report'}
			</button>
			<form
				method="POST"
				action="?/remove"
				onsubmit={(event) => {
					if (!confirm('Remove this self-reported item from your chart?')) event.preventDefault();
				}}
			>
				<button class="btn-danger" type="submit">
					<span class="material-symbols-outlined text-lg">delete_outline</span>
					Remove from chart
				</button>
			</form>
		</div>
		{#if editOpen}
			{#key report.id}
				<SelfReportForm
					today={data.today}
					message={form?.message ?? ''}
					kicker="Edit this report"
					submitLabel="Save changes"
					action="?/update"
					values={{
						kind: form?.kind ?? report.kind ?? '',
						title: form?.title ?? report.title,
						occurredOn: form?.occurredOn ?? isoDate(report.occurred_on),
						endedOn: form?.endedOn ?? isoDate(report.ended_on),
						location: form?.location ?? report.location ?? '',
						doctors: form?.doctors ?? parseDoctors(report.doctors_seen),
						duration: form?.duration ?? report.duration ?? '',
						severity: form?.severity ?? report.severity ?? '',
						meds: form?.meds ?? parseMeds(report.meds_taken),
						detail: form?.detail ?? report.detail ?? '',
						ongoing: form?.ongoing ?? report.ongoing,
						systolic: form?.systolic ?? parsedBp.systolic,
						diastolic: form?.diastolic ?? parsedBp.diastolic,
						heartRate: form?.heartRate ?? parsedBp.heartRate
					}}
				/>
			{/key}
		{/if}
	</section>
{/if}
