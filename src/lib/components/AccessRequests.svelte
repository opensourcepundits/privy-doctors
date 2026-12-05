<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate, formatTime } from '#lib/format';

	let {
		requests,
		preview = false
	}: {
		requests: { id: number; created_at: Date | string; name: string; credentials: string; specialty: string }[];
		preview?: boolean;
	} = $props();

	let pendingId = $state<string | null>(null);
</script>

{#each requests as request (request.id)}
	{@const allowKey = `allow-${request.id}`}
	{@const denyKey = `deny-${request.id}`}
	{@const busy = pendingId === allowKey || pendingId === denyKey}
	<article class="card">
		<p class="kicker">Record access</p>
		<p class="mt-1 font-semibold text-ink">{request.name}{request.credentials ? `, ${request.credentials}` : ''}</p>
		<p class="text-sm text-muted">{request.specialty}</p>
		<p class="mt-2 text-sm text-ink-secondary">Wants to open your full medical history.</p>
		<p class="nums mt-1 text-xs text-muted">{formatDate(request.created_at)} · {formatTime(request.created_at)}</p>
		{#if !preview}
			<div class="mt-4 grid grid-cols-2 gap-2 sm:max-w-md">
				<form
					method="POST"
					action="?/allow"
					use:enhance={() => {
						pendingId = allowKey;
						return async ({ update }) => {
							try {
								await update();
							} finally {
								pendingId = null;
							}
						};
					}}
				>
					<input type="hidden" name="id" value={request.id} />
					<button class="btn btn-block" type="submit" disabled={busy}>
						{pendingId === allowKey ? 'Allowing…' : 'Allow'}
					</button>
				</form>
				<form
					method="POST"
					action="?/deny"
					use:enhance={() => {
						pendingId = denyKey;
						return async ({ update }) => {
							try {
								await update();
							} finally {
								pendingId = null;
							}
						};
					}}
				>
					<input type="hidden" name="id" value={request.id} />
					<button class="btn-line btn-block" type="submit" disabled={busy}>
						{pendingId === denyKey ? 'Denying…' : 'Deny'}
					</button>
				</form>
			</div>
		{/if}
	</article>
{/each}
