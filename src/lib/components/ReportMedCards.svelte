<script lang="ts">
	import type { MedEntry } from '#lib/report-form';

	let {
		cards = $bindable(),
		prescribed = false
	}: {
		cards: (MedEntry & { id: number })[];
		prescribed?: boolean;
	} = $props();

	function addMedicine() {
		if (cards.length >= 12) return;
		const id = cards.reduce((max, card) => Math.max(max, card.id), 0) + 1;
		cards.push({ id, name: '', dose: '', instruction: '' });
	}

	function removeMedicine(id: number) {
		const index = cards.findIndex((card) => card.id === id);
		if (index >= 0) cards.splice(index, 1);
	}
</script>

<fieldset>
	<legend class="text-sm font-semibold">{prescribed ? 'Medicines prescribed' : 'Medicines taken'}</legend>
	<p class="mt-1 text-xs font-normal text-[#64748B]">
		{prescribed
			? 'Add each prescribed medicine on its own card. Dose and instruction are optional.'
			: 'Add each medicine on its own card. Dose is optional.'}
	</p>
	{#if cards.length}
		<div class="mt-2 space-y-2">
			{#each cards as card (card.id)}
				<article class="card space-y-2">
					<div class="flex items-center justify-between gap-2">
						<p class="text-xs font-semibold text-[#64748B]">Medicine</p>
						<button class="text-sm font-semibold text-[#A35D58]" type="button" onclick={() => removeMedicine(card.id)}>Remove</button>
					</div>
					<label class="block text-sm font-semibold">
						Name
						<input class="field mt-1" name="med_name" maxlength="80" autocomplete="off" bind:value={card.name} placeholder="Ibuprofen" />
					</label>
					<label class="block text-sm font-semibold">
						Dose
						<input class="field mt-1" name="med_dose" maxlength="80" autocomplete="off" bind:value={card.dose} placeholder="200 mg" />
					</label>
					{#if prescribed || card.instruction}
						<label class="block text-sm font-semibold">
							Instruction <span class="font-normal text-[#64748B]">optional</span>
							<input
								class="field mt-1"
								name="med_instruction"
								maxlength="240"
								autocomplete="off"
								bind:value={card.instruction}
								placeholder="e.g. 1 tab 3 times a day before food"
							/>
						</label>
					{:else}
						<input type="hidden" name="med_instruction" value="" />
					{/if}
				</article>
			{/each}
		</div>
	{/if}
	{#if cards.length < 12}
		<button class="btn-line mt-2" type="button" onclick={addMedicine}>
			<span class="material-symbols-outlined text-lg">add</span>
			Add a medicine
		</button>
	{/if}
</fieldset>
