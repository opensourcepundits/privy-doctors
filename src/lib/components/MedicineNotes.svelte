<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate } from '#lib/format';

	type Note = {
		id: number;
		body: string;
		created_at: Date | string;
		code?: string;
	};

	let {
		itemId,
		notes,
		earlier = [],
		editable = false,
		message = ''
	}: {
		itemId: number;
		notes: Note[];
		earlier?: Note[];
		editable?: boolean;
		message?: string;
	} = $props();

	const prompts = ['Made me drowsy', 'Had an allergic reaction to this', 'Was not effective'];
	let draft = $state('');

	const heading = $derived(editable ? 'How this affected you' : 'Patient notes');
</script>

{#if editable || notes.length || earlier.length}
	<div class="mt-3 border-t border-[#E2E8F0] pt-3">
		<p class="text-xs font-semibold tracking-wide text-[#64748B] uppercase">{heading}</p>
		{#if editable}
			<p class="mt-1 text-xs text-[#64748B]">Saved for you and your doctors the next time this medicine or treatment comes up.</p>
		{/if}
		{#if notes.length}
			<ul class="mt-2 space-y-2">
				{#each notes as note (note.id)}
					<li class="rounded-lg bg-[#F8FAFC] px-3 py-2">
						<p class="text-sm whitespace-pre-wrap">{note.body}</p>
						<div class="mt-1 flex items-center justify-between gap-2">
							<p class="text-xs text-[#64748B]">{formatDate(note.created_at)}</p>
							{#if editable}
								<form method="POST" action="?/removeNote" use:enhance>
									<input type="hidden" name="id" value={note.id} />
									<button class="text-xs font-semibold text-[#64748B] hover:text-red-600" type="submit">Remove</button>
								</form>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{:else if !editable}
			<p class="mt-2 text-sm text-[#64748B]">No notes from the patient.</p>
		{/if}
		{#if earlier.length}
			<p class="mt-3 text-xs font-semibold text-[#64748B]">Earlier notes on this medicine</p>
			<ul class="mt-1 space-y-1">
				{#each earlier as note (note.id)}
					<li class="text-sm">
						<span class="whitespace-pre-wrap">{note.body}</span>
						<span class="text-xs text-[#64748B]">
							· {formatDate(note.created_at)}{#if note.code} · {note.code}{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if editable}
			<form
				class="mt-3 space-y-2"
				method="POST"
				action="?/note"
				use:enhance={() => {
					return async ({ result, update }) => {
						if (result.type === 'success') draft = '';
						await update({ reset: false });
					};
				}}
			>
				<input type="hidden" name="item" value={itemId} />
				<div class="flex flex-wrap gap-1.5">
					{#each prompts as prompt (prompt)}
						<button
							class="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] hover:border-brand hover:text-brand"
							type="button"
							onclick={() => (draft = prompt)}
						>
							{prompt}
						</button>
					{/each}
				</div>
				<label class="block text-sm font-semibold" for="medicine-note-{itemId}">
					Note
					<textarea
						id="medicine-note-{itemId}"
						class="field mt-1"
						name="body"
						maxlength="500"
						placeholder="Or describe it in your own words"
						bind:value={draft}
					></textarea>
				</label>
				{#if message}<p class="text-sm text-red-600">{message}</p>{/if}
				<button class="btn" type="submit">Save note</button>
			</form>
		{/if}
	</div>
{/if}
