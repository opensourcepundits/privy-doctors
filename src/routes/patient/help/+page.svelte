<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
</script>

<header class="px-4 pt-5 lg:px-0">
	<a class="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-strong pointer-coarse:min-h-11" href="/patient">
		<Icon name="arrow_back" class="text-[18px]" />
		Home
	</a>
	<h1 class="display mt-2 text-2xl font-bold text-ink">Help &amp; support</h1>
	<p class="mt-1 max-w-2xl text-sm text-muted">Where to go for urgent symptoms, clinician questions, billing, and record privacy.</p>
</header>

<section class="space-y-4 px-4 py-4 pb-8 text-sm lg:px-0">
	<article class="rounded-lg border border-danger-border bg-danger-soft p-4">
		<div class="flex items-start gap-3">
			<Icon name="emergency" class="mt-0.5 shrink-0 text-danger-fg" />
			<div class="min-w-0 space-y-1.5">
				<h2 class="display text-base font-semibold text-danger-fg">Medical emergencies</h2>
				<p class="text-ink-secondary">
					For chest pain, sudden shortness of breath, fainting, severe bleeding, or any life-threatening symptoms, call your local emergency services or go to the nearest emergency department immediately.
				</p>
				<p class="text-xs font-medium text-danger-fg">
					careOS is not monitored for emergency triage or real-time urgent care.
				</p>
			</div>
		</div>
	</article>

	<article class="card space-y-3">
		<div class="flex items-start gap-3">
			<Icon name="stethoscope" class="mt-0.5 shrink-0 text-brand" />
			<div class="min-w-0 space-y-1.5">
				<h2 class="display text-base font-semibold text-ink">Contacting your clinician or practice</h2>
				<p class="text-ink-secondary">
					Each private practice manages its own scheduling, refill requests, clinical follow-up questions, and billing statements. Open your care team list to see the clinic location and hours for the doctors listed on your visits.
				</p>
				<div class="flex flex-wrap gap-2 pt-1">
					<a class="btn-sm-line" href="/patient/physicians">
						<Icon name="group" class="text-[16px]" />
						My clinicians
					</a>
					<a class="btn-sm-line" href="/patient/book">
						<Icon name="calendar_month" class="text-[16px]" />
						Book a visit
					</a>
					<a class="btn-sm-line" href="/patient/billing">
						<Icon name="receipt_long" class="text-[16px]" />
						Billing statements
					</a>
				</div>
			</div>
		</div>
	</article>

	<article class="card space-y-3">
		<div class="flex items-start gap-3">
			<Icon name="shield_person" class="mt-0.5 shrink-0 text-brand" />
			<div class="min-w-0 space-y-1.5">
				<h2 class="display text-base font-semibold text-ink">Privacy, record access &amp; My Circle</h2>
				<p class="text-ink-secondary">
					Your medical record stays under your control. Review which clinicians have access, generate one-time access codes, or manage delegated family and caregiver permissions through My Circle.
				</p>
				<div class="flex flex-wrap gap-2 pt-1">
					<a class="btn-sm-line" href="/patient/profile">
						<Icon name="manage_accounts" class="text-[16px]" />
						Profile &amp; record access
					</a>
					<a class="btn-sm-line" href="/patient/circle">
						<Icon name="diversity_3" class="text-[16px]" />
						Manage My Circle
					</a>
				</div>
			</div>
		</div>
	</article>
</section>
