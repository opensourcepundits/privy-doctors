<script lang="ts">
	import ClinicianView from '#lib/components/ClinicianView.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="px-4 pt-5 lg:px-0">
	<a class="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline pointer-coarse:min-h-11" href="/patient/book">
		<Icon name="arrow_back" class="text-[18px]" />
		All clinicians
	</a>
</div>
<ClinicianView doctor={data.profile} />
