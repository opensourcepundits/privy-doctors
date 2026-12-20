<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import SelfReportForm from '#lib/components/SelfReportForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<header class="px-4 pt-6 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		Home
	</a>
	<h1 class="display mt-1 text-2xl font-bold text-ink lg:text-3xl">Report something</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">
		File an outside clinic visit, symptom, blood pressure check, treatment, medicine, scan, or another event. You can attach a document and tell a physician who already has access to your record.
	</p>
</header>

<section class="mx-4 max-w-xl space-y-4 py-4 lg:mx-0">
	<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-tint bg-brand-wash px-4 py-3">
		<div class="min-w-0 flex-1">
			<p class="text-xs font-semibold text-brand">Ongoing treatment or tracking?</p>
			<p class="mt-0.5 text-sm font-semibold text-ink">Following a routine like blood pressure or medicine 3× a day?</p>
			<p class="text-xs text-muted">Set up a structured tracking task with daily check-in slots, date ranges, and My tracking graphs.</p>
		</div>
		<a class="btn-sm shrink-0" href="/patient/tasks/new">
			<Icon name="monitoring" class="text-[16px]" />
			Start tracking task
		</a>
	</div>

	<SelfReportForm
		today={data.today}
		message={form?.message ?? ''}
		clinicians={data.clinicians}
		attachments
		action="?/submit"
		submitLabel="Add to my history"
		submitIcon="personal_injury"
		values={{
			kind: form?.kind ?? 'third_party_consultation',
			title: form?.title ?? '',
			occurredOn: form?.occurredOn ?? data.today,
			endedOn: form?.endedOn ?? '',
			location: form?.location ?? '',
			doctors: form?.doctors ?? [],
			duration: form?.duration ?? '',
			severity: form?.severity ?? '',
			meds: form?.meds ?? [],
			detail: form?.detail ?? '',
			ongoing: form?.ongoing ?? false,
			systolic: form?.systolic ?? '',
			diastolic: form?.diastolic ?? '',
			heartRate: form?.heartRate ?? ''
		}}
	/>
</section>
