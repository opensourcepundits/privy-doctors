const BASE_URL = "https://careos.dot42.dev";

async function waitStable(page, ms = 400) {
	await page.waitForLoadState("networkidle").catch(() => {});
	if (ms > 0) await page.waitForTimeout(ms);
}

/**
 * Tag a card/form/modal container with `data-demoreel-zoom="2"` (1.5x) so every
 * interaction inside it focuses on the FULL panel instead of cropping around a
 * single button, and multi-field forms stay under one steady zoom region.
 */
async function anchorCard(page, selector, depth = 2) {
	await page
		.evaluate(
			({ sel, d }) => {
				document.querySelectorAll("[data-demoreel-zoom]").forEach((el) => {
					el.removeAttribute("data-demoreel-zoom");
				});
				const el = document.querySelector(sel);
				if (el) el.setAttribute("data-demoreel-zoom", String(d));
			},
			{ sel: selector, d: depth },
		)
		.catch(() => {});
}

async function clearAnchors(page) {
	await page
		.evaluate(() => {
			document.querySelectorAll("[data-demoreel-zoom]").forEach((el) => {
				el.removeAttribute("data-demoreel-zoom");
			});
		})
		.catch(() => {});
}

export default {
	name: "careos-demo-final",
	// 1440x900 CSS layout rendered at 2x physical pixels (2880x1800 via cssZoom: 2)
	// so text and UI stay razor-sharp even when zoomed to 1.5x.
	viewport: { width: 2880, height: 1800 },
	cssZoom: 2,
	colorScheme: "light",
	seed: 42,
	pacing: {
		speed: 1,
		beforeAction: 220,
		afterClick: 350,
		afterType: 300,
		typeDelay: 32,
	},
	zoom: {
		maxDepth: 2, // 1.5x magnification ceiling (OpenScreen depth 2 = 1.5x)
		leadMs: 420,
		holdMs: 1200,
		mergeGapMs: 3200, // Keep multi-field form steps under one steady zoom
	},
	cursor: {
		size: 2.8,
		clickBounce: 1,
		smoothing: 0.76,
		motionBlur: 0.12,
		show: true,
	},
	clickRipple: {
		color: "rgba(14, 165, 233, 0.45)",
		size: 48,
		durationMs: 420,
	},
	// Trim genuine idle loading gaps (>2.6s) while preserving deliberate 2s pauses
	trimIdle: {
		minMs: 2600,
		keepMs: 1800,
	},
	look: {
		wallpaper: "linear-gradient(135deg, #0f172a 0%, #164e63 52%, #0e7490 100%)",
		padding: 36,
		borderRadius: 16,
		shadowIntensity: 0.45,
		captionPosition: "auto",
		captionFontSize: 24,
		captionAnimation: "fade",
	},
	async run(scene) {
		const { page } = scene;

		// Pre-load login cleanly before frame 0
		await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
		await page.waitForTimeout(300);

		// =========================================================================
		// ACT 1: DUAL-PORTAL ENTRY & DOCTOR SIGN-IN
		// =========================================================================
		await scene.caption("careOS — Dual-portal private practice & patient records", {
			duration: 3000,
		});
		await scene.pause(2000);

		// Anchor full auth form card at 1.5x for the entire login sequence
		await anchorCard(page, "main section:last-of-type, form", 2);
		await scene.click(
			{ role: "link", name: "Doctor" },
			{ label: "switch to doctor portal", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Doctor portal — sign in to the clinic", { duration: 2800 });
		await anchorCard(page, "form", 2);
		await scene.type(
			{ css: 'input[type="email"]' },
			"testdoctor1@clinica.privata",
			{ clear: true, label: "doctor email", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: 'input[type="password"]' },
			"testdoctor",
			{ clear: true, label: "doctor password", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: "Sign in" },
			{ label: "doctor sign in", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(2000);

		// =========================================================================
		// ACT 2: CLINIC HOME — TODAY'S QUEUE, LIVE APPROVAL & UPCOMING SCHEDULE
		// =========================================================================
		await scene.caption("Clinic home — today's schedule, live requests & upcoming visits", {
			duration: 3200,
		});
		await scene.pause(2000);

		// Frame the full Today visits card at 1.5x and approve Elena Vance's appointment if still requested
		await anchorCard(page, 'section[aria-labelledby="today-heading"]', 2);
		const approveBtn = page.locator('section[aria-labelledby="today-heading"] button:has-text("Approve")').first();
		if (await approveBtn.isVisible().catch(() => false)) {
			await scene.click(approveBtn, {
				label: "approve incoming appointment",
				navigates: true,
				zoom: { depth: 2 },
			});
			await waitStable(page);
			await scene.pause(2000);
		} else {
			await scene.zoom({ css: 'section[aria-labelledby="today-heading"]' }, { depth: 2, duration: 2600 });
			await scene.pause(2000);
		}

		// =========================================================================
		// ACT 3: CONSENT-GATED ACCESS (QR / 24h CODE) & WALK-IN ONBOARDING
		// =========================================================================
		await clearAnchors(page);
		await scene.click(
			{ role: "link", name: /Scan QR/i },
			{ label: "open QR scanner", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Consent-gated access — QR check-in or 24-hour code", {
			duration: 3000,
		});
		await anchorCard(page, "main section, main article, form", 2);
		await scene.highlight(
			{ css: 'input[name="code"], input[placeholder*="code" i], input[type="text"]' },
			{ duration: 2200, badge: "24-hour access code", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await clearAnchors(page);
		await scene.click(
			{ css: 'a[href*="/doctor/search?intent=consult"]' },
			{ label: "open consult directory", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Patient directory & walk-in onboarding", { duration: 2800 });
		const walkInBtn = page.getByRole("button", { name: /New patient without an account/i });
		if (await walkInBtn.isVisible().catch(() => false)) {
			await anchorCard(page, "main section, main article", 2);
			await scene.click(walkInBtn, {
				label: "open walk-in onboarding",
				zoom: { depth: 2 },
			});
			await scene.pause(2000);
		}

		// =========================================================================
		// ACT 4: LONGITUDINAL CHART, TIMELINE/CALENDAR, LABS & MONITORING GRAPHS
		// =========================================================================
		await clearAnchors(page);
		await scene.goto(`${BASE_URL}/doctor/patients/PID-1000`);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Complete medical timeline & medication calendar", {
			duration: 3000,
		});
		await anchorCard(page, "main", 2);
		await scene.click(
			{ role: "button", name: /^Calendar$/i },
			{ label: "chart calendar view", zoom: false },
		);
		await scene.pause(2000);
		await scene.click(
			{ role: "button", name: /^Timeline$/i },
			{ label: "chart timeline view", zoom: false },
		);
		await scene.pause(2000);

		await scene.caption("Filter consultations, prescriptions, labs & tasks", {
			duration: 3000,
		});
		await scene.click({ role: "button", name: /Labs/i }, { label: "filter labs", zoom: false });
		await scene.pause(2000);
		await scene.click({ role: "button", name: /Tasks/i }, { label: "filter tasks", zoom: false });
		await scene.pause(2000);

		const monLink = page.locator('a[href*="/monitoring"]').first();
		if (await monLink.isVisible().catch(() => false)) {
			await scene.caption("Interactive patient monitoring graphs & logbooks", {
				duration: 3000,
			});
			await scene.click(monLink, {
				label: "open monitoring graph",
				navigates: true,
				zoom: false,
			});
			await waitStable(page);
			await scene.pause(2000);

			const byTimeBtn = page.getByRole("button", { name: /By time/i });
			if (await byTimeBtn.isVisible().catch(() => false)) {
				await anchorCard(page, "main article, main section", 2);
				await scene.click(byTimeBtn, { label: "graph by time", zoom: { depth: 2 } });
				await scene.pause(2000);
			}
			const logbookBtn = page.getByRole("button", { name: /Show logbook/i });
			if (await logbookBtn.isVisible().catch(() => false)) {
				await scene.click(logbookBtn, { label: "show logbook", zoom: { depth: 2 } });
				await scene.pause(2000);
			}
		}

		// =========================================================================
		// ACT 5: FULL LIVE CONSULTATION (INTAKE -> ORDERS -> Rx -> LAB -> FINALIZE)
		// =========================================================================
		await clearAnchors(page);
		await scene.goto(`${BASE_URL}/doctor/patients/PID-1008`);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Full live consultation — Elena Vance (PID-1008)", {
			duration: 3200,
		});
		await scene.click(
			{ role: "link", name: /Start consultation|Continue consultation|Resume/i },
			{ label: "start consultation", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		// Toggle Telehealth / In-Person inside steady 1.5x patient header card
		await anchorCard(page, "section > article.card:first-of-type", 2);
		await scene.click(
			{ css: 'label:has-text("Telehealth")' },
			{ label: "toggle telehealth", zoom: { depth: 2 } },
		);
		await scene.pause(2000);
		await scene.click(
			{ css: 'label:has-text("In-Person")' },
			{ label: "toggle in-person", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		// Multi-field Consultation Entries in ONE steady 1.5x zoom on the entries card
		await scene.caption("Structured vitals, symptoms & clinical findings", {
			duration: 3200,
		});
		await anchorCard(page, "div.grid > article.card:first-of-type", 2);
		await scene.click(
			{ role: "button", name: /^Vital Sign$/i },
			{ label: "select vital sign", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: "#entry-label" },
			"BP 126/78 mmHg, HR 68 bpm",
			{ clear: true, label: "enter vital finding", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: "#entry-detail" },
			"Seated morning clinic reading, regular rhythm",
			{ clear: true, label: "enter vital context", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: /Add to log/i },
			{ label: "save vital entry", zoom: { depth: 2 } },
		);
		await page.waitForFunction(() => (document.querySelector("#entry-label")?.value ?? "") === "", null, { timeout: 10000 }).catch(() => {});
		await waitStable(page, 300);
		await scene.pause(2000);

		await anchorCard(page, "div.grid > article.card:first-of-type", 2);
		await scene.click(
			{ role: "button", name: /^Symptom$/i },
			{ label: "select symptom", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: "#entry-label" },
			"Mild seasonal wheezing & evening cough",
			{ clear: true, label: "enter symptom", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: "#entry-detail" },
			"SpO2 99% on room air, no chest tightness",
			{ clear: true, label: "enter symptom context", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: /Add to log/i },
			{ label: "save symptom entry", zoom: { depth: 2 } },
		);
		await page.waitForFunction(() => (document.querySelector("#entry-label")?.value ?? "") === "", null, { timeout: 10000 }).catch(() => {});
		await waitStable(page, 300);
		await scene.pause(2000);

		// Clinical impressions & notes card at steady 1.5x zoom
		await scene.caption("Clinical impressions & auto-saved local draft", {
			duration: 3000,
		});
		await anchorCard(page, "article.card:has(#narrative)", 2);
		await scene.type(
			{ css: "#narrative" },
			"Blood pressure well controlled on Amlodipine 5 mg (126/78 mmHg). Mild intermittent seasonal wheezing; lungs clear with SpO2 99%. Starting rescue bronchodilator and ordering fasting lipid panel.",
			{ clear: true, label: "clinical narrative", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		// Proceed to Orders & Disposition
		await clearAnchors(page);
		await scene.click(
			{ role: "button", name: /Proceed to orders and disposition/i },
			{ label: "proceed to orders", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		// --- e-Prescription Order (steady 1.5x zoom across the entire Rx card) ---
		await scene.caption("e-Prescription — smart autocomplete, frequency & meal tags", {
			duration: 3400,
		});
		await anchorCard(page, "#section-rx", 2);
		await scene.click(
			{ role: "button", name: /Add medication/i },
			{ label: "open medication form", zoom: { depth: 2 } },
		);
		await scene.pause(1500);
		await scene.type(
			{ css: "#med-title" },
			"Salbutamol 100 mcg Inhaler",
			{ clear: true, label: "medication name", zoom: { depth: 2 } },
		);
		await scene.click(
			{ css: 'label:has(input[name="frequency"][value="Twice a day"])' },
			{ label: "frequency twice a day", zoom: { depth: 2 } },
		);
		await scene.click(
			{ css: 'label:has(input[name="meal"][value="With or without food"])' },
			{ label: "meal tag", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: "#med-instruction" },
			"Inhale 1-2 puffs as needed for wheezing or before exertion",
			{ clear: true, label: "medication instruction", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: /Save medication/i },
			{ label: "save medication", zoom: { depth: 2 } },
		);
		await page.locator("#med-title").waitFor({ state: "hidden", timeout: 12000 }).catch(() => {});
		await waitStable(page, 300);
		await scene.pause(2000);

		// --- Diagnostic Test Order (steady 1.5x zoom on Diagnostics card) ---
		await scene.caption("Order diagnostics linked directly to patient checklist", {
			duration: 3000,
		});
		await scene.scroll({ css: "#section-diagnostics" });
		await scene.pause(800);
		await anchorCard(page, "#section-diagnostics", 2);
		await scene.click(
			{ role: "button", name: /Order diagnostic/i },
			{ label: "open diagnostic form", zoom: { depth: 2 } },
		);
		await page.locator("#test-title").waitFor({ state: "visible", timeout: 10000 });
		await scene.pause(1200);
		await scene.type(
			{ css: "#test-title" },
			"Fasting Lipid Panel & HbA1c",
			{ clear: true, label: "diagnostic test name", zoom: { depth: 2 } },
		);
		await scene.scroll({ css: "#section-diagnostics .picker-trigger" });
		await scene.click(
			{ css: "#section-diagnostics .picker-trigger" },
			{ label: "open priority menu", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "option", name: /^Medium$/i },
			{ label: "select medium priority", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: /Save diagnostic/i },
			{ label: "save diagnostic", zoom: { depth: 2 } },
		);
		await page.locator("#test-title").waitFor({ state: "hidden", timeout: 12000 }).catch(() => {});
		await waitStable(page, 300);
		await scene.pause(2000);

		// Briefly showcase Vaccinations & Monitoring order sections
		await clearAnchors(page);
		await scene.caption("Vaccinations, structured monitoring plans & referrals", {
			duration: 2800,
		});
		await scene.scroll({ css: "#section-monitoring" });
		await scene.pause(2000);

		// --- Billing & Final Sign-Off (steady 1.5x zoom on Bill + Finalize cards) ---
		await scene.caption("Consultation billing, medical certificates & cryptographic sign-off", {
			duration: 3200,
		});
		await scene.scroll({ css: "#section-billing" });
		await scene.pause(800);
		await anchorCard(page, "#section-billing", 2);
		await scene.type(
			{ css: "#bill-total" },
			"1500",
			{ clear: true, label: "consultation fee", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await scene.scroll({ css: "#section-finalize" });
		await scene.pause(800);
		await anchorCard(page, "#section-finalize", 2);
		await scene.type(
			{ css: "#consult-title" },
			"Cardiovascular & Respiratory Follow-up",
			{ clear: true, label: "consultation title", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: /Authorize orders and finalize consultation/i },
			{ label: "finalize consultation", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(2000);

		// Open the newly finalized consultation to show the signed summary & PDF export
		await clearAnchors(page);
		await scene.caption("Signed consultation summary — prescriptions, orders & PDF report", {
			duration: 3200,
		});
		const openConsultLink = page.locator('a[href*="/consults/"], a[href*="/visits/"]').first();
		await openConsultLink.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
		if (await openConsultLink.isVisible().catch(() => false)) {
			await scene.click(openConsultLink, {
				label: "open signed consultation",
				navigates: true,
				zoom: false,
			});
			await waitStable(page);
			await scene.pause(2000);
			await scene.scroll({ by: 360 });
			await scene.pause(2000);
		}

		// =========================================================================
		// ACT 6: HISTORY, PRACTICE ANALYTICS & CLINIC PROFILE
		// =========================================================================
		await clearAnchors(page);
		await scene.caption("Clinic history — searchable archive with PDF export", {
			duration: 2800,
		});
		await scene.click(
			{ role: "link", name: /^History$/i },
			{ label: "doctor history", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Practice analytics — consultation volume & top prescribed medicines", {
			duration: 3200,
		});
		await scene.click(
			{ role: "link", name: /^Data$/i },
			{ label: "practice analytics", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await anchorCard(page, 'section[aria-labelledby="period-heading"]', 2);
		await scene.click(
			{ role: "radio", name: /3 months/i },
			{ label: "analytics 3 months", zoom: { depth: 2 } },
		);
		await scene.pause(2000);
		await scene.click(
			{ role: "radio", name: /1 year/i },
			{ label: "analytics 1 year", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await clearAnchors(page);
		await scene.scroll({ by: 340 });
		await scene.pause(2000);
		await scene.scroll({ role: "link", name: /My patients/i });
		await scene.pause(600);

		await scene.click(
			{ role: "link", name: /My patients/i },
			{ label: "my patients directory", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Clinic hours, home visits & colleague invites", {
			duration: 2800,
		});
		await scene.click(
			{ role: "link", name: /^Profile$/i },
			{ label: "doctor profile", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		await anchorCard(page, "main section, main article", 2);
		const hoursBtn = page.getByRole("button", { name: /Clinic consultation hours/i });
		if (await hoursBtn.isVisible().catch(() => false)) {
			await scene.click(hoursBtn, { label: "expand clinic hours", zoom: { depth: 2 } });
			await scene.pause(2000);
		}

		await clearAnchors(page);
		await scene.click(
			{ role: "button", name: /Sign out/i },
			{ label: "doctor sign out", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		// =========================================================================
		// ACT 7: PATIENT PORTAL — REAL-TIME SYNC WITH ELENA VANCE'S RECORD
		// =========================================================================
		await scene.goto(`${BASE_URL}/login`);
		await waitStable(page);
		await scene.pause(1500);

		await scene.caption("Patient portal — Elena sees her new prescription & orders instantly", {
			duration: 3200,
		});
		await anchorCard(page, "form", 2);
		await scene.type(
			{ css: 'input[type="email"]' },
			"elena.vance.demo@example.com",
			{ clear: true, label: "patient email", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: 'input[type="password"]' },
			"demopatient1",
			{ clear: true, label: "patient password", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: "Sign in" },
			{ label: "patient sign in", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(2000);

		await scene.caption("Patient home — approved visit, daily doses & pending tasks", {
			duration: 3000,
		});
		const listTab = page.locator('button:has-text("List")').first();
		if (await listTab.isVisible().catch(() => false)) {
			await scene.click(listTab, { label: "medicines list tab", zoom: false });
			await scene.pause(2000);
		}
		const calTab = page.locator('button:has-text("Calendar")').first();
		if (await calTab.isVisible().catch(() => false)) {
			await scene.click(calTab, { label: "medicines calendar tab", zoom: false });
			await scene.pause(2000);
		}

		// Same-day & upcoming appointment booking
		await scene.caption("Book same-day or upcoming clinic & home visits", {
			duration: 3000,
		});
		await scene.click(
			{ role: "link", name: /^Book$/i },
			{ label: "open booking", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		const openTimesBtn = page.getByRole("button", { name: /View open times/i }).first();
		await openTimesBtn.waitFor({ state: "visible", timeout: 8000 }).catch(() => {});
		if (await openTimesBtn.isVisible().catch(() => false)) {
			await scene.click(openTimesBtn, { label: "view open booking slots", zoom: false });
			await scene.pause(2000);
			await anchorCard(page, "aside article", 2);
			await scene.zoom({ css: "aside article" }, { depth: 2, duration: 2400 });
			await scene.pause(2000);
		}

		// To-do checklist & Med graphs
		await clearAnchors(page);
		await scene.caption("Patient to-do checklist & stackable medication graphs", {
			duration: 3000,
		});
		await scene.click(
			{ role: "link", name: /^To do$/i },
			{ label: "open to do list", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		const viewDataLink = page.getByRole("link", { name: /View data/i }).first();
		if (await viewDataLink.isVisible().catch(() => false)) {
			await scene.click(viewDataLink, {
				label: "open patient tracking",
				navigates: true,
				zoom: false,
			});
			await waitStable(page);
			await scene.pause(2000);
			const medGraphsBtn = page.locator('button:has-text("Med graphs")').first();
			if (await medGraphsBtn.isVisible().catch(() => false)) {
				await scene.click(medGraphsBtn, { label: "med graphs tab", zoom: false });
				await scene.pause(2000);
			}
		}

		// Vitals & Self-reporting
		await scene.goto(`${BASE_URL}/patient/vitals`);
		await waitStable(page);
		await scene.caption("At-home blood pressure & heart rate tracking", {
			duration: 2800,
		});
		await scene.pause(2000);

		await scene.goto(`${BASE_URL}/patient/report`);
		await waitStable(page);
		await scene.caption("Self-report symptoms, treatments & outside scans", {
			duration: 2800,
		});
		await scene.pause(2000);

		// Medical history
		await scene.click(
			{ role: "link", name: /^History$/i },
			{ label: "patient medical history", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.caption("Longitudinal medical history with instant filters", {
			duration: 2800,
		});
		await scene.pause(2000);

		await scene.click(
			{ role: "button", name: /Consultations/i },
			{ label: "history consultations filter", zoom: false },
		);
		await scene.pause(2000);

		// Sharing, Privacy Screen Toggle, My Physicians & My Circle
		await scene.caption("QR check-in, screen privacy mode & clinician access", {
			duration: 3000,
		});
		await scene.click(
			{ role: "link", name: /^Sharing$/i },
			{ label: "open sharing & privacy", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		const hideBtn = page.getByRole("button", { name: /Hide screen/i });
		if (await hideBtn.isVisible().catch(() => false)) {
			await scene.click(hideBtn, { label: "toggle screen privacy on", zoom: false });
			await scene.pause(2000);
			await scene.click(
				{ role: "button", name: /Show screen|Hide screen/i },
				{ label: "toggle screen privacy off", zoom: false },
			);
			await scene.pause(2000);
		}

		await scene.caption("My Circle — delegated family chart permissions", {
			duration: 2800,
		});
		await scene.goto(`${BASE_URL}/patient/circle`);
		await waitStable(page);
		await scene.pause(2000);

		// Prescriptions, Billing & Profile
		await scene.caption("Active prescriptions, statements & vaccination records", {
			duration: 3000,
		});
		await scene.goto(`${BASE_URL}/patient/prescriptions`);
		await waitStable(page);
		await scene.pause(2000);

		await scene.goto(`${BASE_URL}/patient/billing`);
		await waitStable(page);
		await scene.pause(2000);

		const breakdownBtn = page.getByRole("button", { name: /Breakdown/i }).first();
		if (await breakdownBtn.isVisible().catch(() => false)) {
			await anchorCard(page, "dialog, [role='dialog'], main article", 2);
			await scene.click(breakdownBtn, { label: "open billing breakdown", zoom: { depth: 2 } });
			await scene.pause(2000);
			await scene.press("Escape");
			await scene.pause(1500);
		}

		await clearAnchors(page);
		await scene.click(
			{ role: "link", name: /^Profile$/i },
			{ label: "patient profile", navigates: true, zoom: false },
		);
		await waitStable(page);
		await scene.pause(2000);

		const recordsBtn = page.getByRole("button", { name: /Records & care/i });
		if (await recordsBtn.isVisible().catch(() => false)) {
			await anchorCard(page, "main section, main article", 2);
			await scene.click(recordsBtn, { label: "expand records and care", zoom: { depth: 2 } });
			await scene.pause(2000);
		}
	},
};
