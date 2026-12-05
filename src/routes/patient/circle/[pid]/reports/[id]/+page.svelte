<script lang="ts">
	import ReportRecord from '#lib/components/ReportRecord.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<ReportRecord
	report={data.report}
	backHref="/patient/circle/{data.access.pid}?view=reports"
	backLabel={data.access.name}
/>
