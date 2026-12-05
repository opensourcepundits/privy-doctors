<script lang="ts">
	import { enhance } from '$app/forms';
	import Icon from '#lib/components/Icon.svelte';

	let {
		inputId = 'prescription-photo',
		selected = $bindable(false),
		onsend
	}: { inputId?: string; selected?: boolean; onsend?: () => void } = $props();
	let input = $state<HTMLInputElement | null>(null);
	let preview = $state('');
	let ready = $state(false);
	let note = $state('');
	let sending = $state(false);

	function clearPreview() {
		if (preview) URL.revokeObjectURL(preview);
		preview = '';
	}

	function loadImage(url: string) {
		return new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image();
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Error('unreadable'));
			image.src = url;
		});
	}

	async function shrinkPhoto(file: File) {
		const url = URL.createObjectURL(file);
		try {
			const image = await loadImage(url);
			const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(image.width * scale));
			canvas.height = Math.max(1, Math.round(image.height * scale));
			const context = canvas.getContext('2d');
			if (!context) return null;
			context.drawImage(image, 0, 0, canvas.width, canvas.height);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
			if (!blob) return null;
			const base = file.name.replace(/\.[^.]+$/, '') || 'prescription';
			return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
		} catch {
			return null;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	async function chosen(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		clearPreview();
		ready = false;
		selected = false;
		note = '';
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			target.value = '';
			note = 'Choose a JPEG, PNG, or WebP photo.';
			return;
		}
		selected = true;
		const shrunk = await shrinkPhoto(file);
		if (!shrunk) {
			target.value = '';
			selected = false;
			note = 'This photo could not be read. Choose a JPEG or PNG.';
			return;
		}
		const transfer = new DataTransfer();
		transfer.items.add(shrunk);
		target.files = transfer.files;
		preview = URL.createObjectURL(shrunk);
		ready = true;
	}

	function remove() {
		if (input) input.value = '';
		clearPreview();
		ready = false;
		selected = false;
		note = '';
	}
</script>

<form
	class="space-y-2"
	method="POST"
	action="?/photo"
	enctype="multipart/form-data"
	use:enhance={() => {
		onsend?.();
		sending = true;
		note = '';
		return async ({ result, update }) => {
			sending = false;
			const message = result.type === 'success' && typeof result.data?.message === 'string' ? result.data.message : '';
			if (result.type === 'success' && !message) remove();
			else note = message || 'The photo could not be saved. Try again.';
			await update({ reset: false });
		};
	}}
>
	<div class="flex flex-wrap items-center gap-2">
		<label class="btn-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2" for={inputId}>
			Choose photo
			<input class="sr-only" id={inputId} name="photo" type="file" accept="image/*" bind:this={input} onchange={chosen} />
		</label>
		<button class="btn-sm" type="submit" disabled={!ready || sending}>{sending ? 'Uploading…' : 'Upload photo'}</button>
	</div>
	{#if note}<p class="text-sm text-danger-fg" role="alert">{note}</p>{/if}
	{#if preview}
		<div class="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface-subtle p-2.5">
			<img class="max-h-48 rounded-md border border-line bg-surface object-contain" src={preview} alt="Chosen prescription preview, not yet saved" loading="lazy" decoding="async" />
			<button class="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-danger-soft hover:text-danger-fg pointer-coarse:h-11 pointer-coarse:w-11" type="button" aria-label="Remove chosen photo" onclick={remove}>
				<Icon name="delete_outline" class="text-[18px]" />
			</button>
		</div>
	{/if}
</form>
