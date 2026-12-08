<script lang="ts">
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import EyesOnly from '#lib/components/EyesOnly.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ReportRecord from '#lib/components/ReportRecord.svelte';
	import SelfReportForm from '#lib/components/SelfReportForm.svelte';
	import { eyesOn } from '#lib/eyes';
	import { isoDate } from '#lib/format';
	import { parseBpReportTitle, parseDoctors, parseMeds } from '#lib/report-form';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const report = $derived(data.report);
	const parsedBp = $derived(
		report.kind === 'blood_pressure' ? parseBpReportTitle(report.title) : { systolic: '', diastolic: '', heartRate: '' }
	);
	let editOverride = $state<boolean | null>(null);
	const editOpen = $derived(editOverride ?? Boolean(form?.message));

	let removeOpen = $state(false);
	let removing = $state(false);
	let removeForm = $state<HTMLFormElement | null>(null);

	function confirmRemove() {
		removeForm?.requestSubmit();
	}

	afterNavigate(() => {
		editOverride = null;
	});
</script>

{#if !data.readOnly}
	<div class="flex justify-end px-4 pt-4 lg:px-0">
		<EyesOnly kind="report" id={report.id} on={eyesOn(report.eyes_only)} back="/patient/reports/{report.id}" />
	</div>
{/if}

<ReportRecord
	report={report}
	backHref="/patient/history?view=reports"
	backLabel="History"
	share={!data.readOnly ? { id: report.id } : undefined}
/>

{#if report.added_by}
	<section class="mx-4 max-w-xl pb-2 lg:mx-0">
		<p class="text-sm text-muted">Added by {report.added_by}</p>
	</section>
{/if}

{#if !data.readOnly}
	<section class="mx-4 max-w-xl space-y-4 pb-6 lg:mx-0">
		<div class="flex flex-wrap items-center gap-2">
			<button
				class={editOpen ? 'btn-line' : 'btn'}
				type="button"
				aria-expanded={editOpen}
				onclick={() => (editOverride = !editOpen)}
			>
				<Icon name={editOpen ? 'close' : 'edit'} class="text-lg" />
				{editOpen ? 'Close edit' : 'Edit this report'}
			</button>
			<button
				class="btn-icon-danger h-12 w-12"
				type="button"
				aria-label="Remove from chart"
				title="Remove from chart"
				onclick={() => (removeOpen = true)}
			>
				<Icon name="delete_outline" class="text-[20px]" />
			</button>
			<form
				bind:this={removeForm}
				class="hidden"
				method="POST"
				action="?/remove"
				use:enhance={() => {
					removing = true;
					return async ({ update }) => {
						try {
							await update();
						} finally {
							removing = false;
							removeOpen = false;
						}
					};
				}}
			></form>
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

	<ConfirmDialog
		bind:open={removeOpen}
		title="Remove this self-reported item?"
		description="This removes the self-reported item from your medical chart."
		confirmLabel="Remove from chart"
		tone="danger"
		busy={removing}
		onconfirm={confirmRemove}
	/>
{/if}
