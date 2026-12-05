<script lang="ts">
	import { Calendar as BitsCalendar } from 'bits-ui';
	import {
		CalendarDate,
		getLocalTimeZone,
		parseDate,
		today as localToday,
		type DateValue
	} from '@internationalized/date';
	import type { ClassValue } from 'svelte/elements';
	import Icon from '#lib/components/Icon.svelte';

	let {
		value = $bindable(''),
		min = '',
		max = '',
		disabled = false,
		onselect,
		class: className = ''
	}: {
		value?: string;
		min?: string;
		max?: string;
		disabled?: boolean;
		onselect?: (iso: string) => void;
		class?: ClassValue;
	} = $props();

	function safeParse(iso: string | undefined | null): CalendarDate | undefined {
		if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return undefined;
		try {
			return parseDate(iso.trim());
		} catch {
			return undefined;
		}
	}

	const parsedValue = $derived(safeParse(value));
	const minValue = $derived(safeParse(min));
	const maxValue = $derived(safeParse(max));

	const currentYear = new Date().getFullYear();
	const years = $derived.by(() => {
		let start = minValue ? minValue.year : 1900;
		let end = maxValue ? maxValue.year : currentYear + 10;
		if (parsedValue) {
			if (parsedValue.year < start) start = parsedValue.year;
			if (parsedValue.year > end) end = parsedValue.year;
		}
		if (end < start) end = start;
		const list: number[] = [];
		for (let y = end; y >= start; y -= 1) list.push(y);
		return list;
	});

	let placeholder = $derived.by<DateValue>(() => {
		if (parsedValue) return parsedValue;
		const now = localToday(getLocalTimeZone());
		if (maxValue && maxValue.compare(now) < 0) return maxValue;
		if (minValue && minValue.compare(now) > 0) return minValue;
		return now;
	});

	function handleValueChange(next: DateValue | undefined) {
		const iso = next ? next.toString() : '';
		value = iso;
		if (iso) onselect?.(iso);
	}
</script>

<BitsCalendar.Root
	type="single"
	value={parsedValue}
	onValueChange={handleValueChange}
	bind:placeholder
	{minValue}
	{maxValue}
	{disabled}
	weekdayFormat="short"
	fixedWeeks
	class={['w-full max-w-[19rem] select-none bg-surface p-3 text-ink', className]}
>
	{#snippet children({ months, weekdays })}
		<BitsCalendar.Header class="mb-2.5 flex items-center justify-between gap-1.5">
			<BitsCalendar.PrevButton
				class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:border-field-border hover:bg-surface-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11"
				aria-label="Previous month"
			>
				<Icon name="chevron_left" class="text-[20px]" />
			</BitsCalendar.PrevButton>

			<div class="flex min-w-0 items-center gap-1">
				<BitsCalendar.MonthSelect
					aria-label="Month"
					monthFormat="short"
					class="min-h-9 rounded-md border border-line bg-surface px-1.5 py-1 text-xs font-semibold text-ink hover:border-field-border focus-visible:border-brand pointer-coarse:min-h-11"
				/>
				<BitsCalendar.YearSelect
					aria-label="Year"
					{years}
					class="nums min-h-9 rounded-md border border-line bg-surface px-1.5 py-1 text-xs font-semibold text-ink hover:border-field-border focus-visible:border-brand pointer-coarse:min-h-11"
				/>
			</div>

			<BitsCalendar.NextButton
				class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-surface text-ink-secondary transition-colors hover:border-field-border hover:bg-surface-subtle hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-11"
				aria-label="Next month"
			>
				<Icon name="chevron_right" class="text-[20px]" />
			</BitsCalendar.NextButton>
		</BitsCalendar.Header>

		{#each months as month (month.value.toString())}
			<BitsCalendar.Grid class="w-full border-collapse">
				<BitsCalendar.GridHead>
					<BitsCalendar.GridRow class="mb-1 grid grid-cols-7">
						{#each weekdays as day, dayIdx (dayIdx)}
							<BitsCalendar.HeadCell class="py-1 text-center font-mono text-[11px] font-medium text-muted">
								{day.slice(0, 2)}
							</BitsCalendar.HeadCell>
						{/each}
					</BitsCalendar.GridRow>
				</BitsCalendar.GridHead>

				<BitsCalendar.GridBody class="space-y-0.5">
					{#each month.weeks as weekDates, weekIdx (weekIdx)}
						<BitsCalendar.GridRow class="grid grid-cols-7">
							{#each weekDates as date (date.toString())}
								<BitsCalendar.Cell {date} month={month.value} class="p-0.5 text-center">
									<BitsCalendar.Day
										class="nums inline-flex h-9 w-9 items-center justify-center rounded-md text-xs font-medium text-ink transition-colors hover:bg-brand-wash hover:text-brand-strong focus-visible:outline-2 focus-visible:outline-ring data-[today]:border data-[today]:border-brand-tint data-[today]:font-semibold data-[today]:text-brand data-[selected]:bg-brand data-[selected]:font-semibold data-[selected]:text-surface data-[selected]:hover:bg-brand-strong data-[outside-month]:text-muted/75 data-[disabled]:cursor-not-allowed data-[disabled]:text-disabled-fg data-[disabled]:opacity-45 data-[unavailable]:line-through pointer-coarse:h-10 pointer-coarse:w-10"
									/>
								</BitsCalendar.Cell>
							{/each}
						</BitsCalendar.GridRow>
					{/each}
				</BitsCalendar.GridBody>
			</BitsCalendar.Grid>
		{/each}
	{/snippet}
</BitsCalendar.Root>
