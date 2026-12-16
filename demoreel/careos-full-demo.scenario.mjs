const BASE_URL = "https://careos.dot42.dev";

async function waitStable(page, ms = 350) {
	await page.waitForLoadState("networkidle").catch(() => {});
	if (ms > 0) await page.waitForTimeout(ms);
}

export default {
	name: "careos-full-demo",
	viewport: { width: 1440, height: 900 },
	colorScheme: "light",
	seed: 42,
	pacing: {
		speed: 1.25,
		beforeAction: 180,
		afterClick: 320,
		typeDelay: 38,
	},
	zoom: {
		maxDepth: 3,
		leadMs: 380,
		holdMs: 850,
		mergeGapMs: 650,
	},
	cursor: {
		size: 2.6,
		clickBounce: 1,
		smoothing: 0.72,
		motionBlur: 0.14,
		show: true,
	},
	clickRipple: {
		color: "rgba(14, 165, 233, 0.48)",
		size: 46,
		durationMs: 420,
	},
	trimIdle: {
		minMs: 1400,
		keepMs: 550,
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

		// Pre-load login page cleanly before frame 0 starts recording
		await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });

		// --- ACT 1: PORTAL SWITCH & DOCTOR SIGN-IN ---
		await scene.caption("careOS: Dual-portal private practice & patient records", {
			duration: 2800,
		});
		await scene.pause(500);

		await scene.click(
			{ role: "link", name: "Doctor" },
			{ label: "switch to doctor login", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		await scene.caption("Doctor portal: sign in to the clinic", { duration: 2400 });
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

		// --- ACT 2: CLINIC HOME, QR SCAN & PATIENT DIRECTORY ---
		await scene.caption("Clinic home: daily queue, referrals, and quick actions", {
			duration: 2600,
		});
		await scene.pause(700);

		await scene.click(
			{ role: "link", name: /Scan QR/i },
			{ label: "open QR scanner", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		await scene.caption("Consent-gated access: QR scan or 24-hour code", {
			duration: 2600,
		});
		await scene.highlight(
			{ css: 'input[name="code"], input[placeholder*="code" i], input[type="text"]' },
			{ duration: 1500, badge: "One-time access code", zoom: { depth: 2 } },
		);

		await scene.click(
			{ role: "link", name: /Consult/i },
			{ label: "open consult search", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		await scene.caption("Patient directory & walk-in onboarding", {
			duration: 2800,
		});
		await scene.click(
			{ role: "button", name: /New patient without an account/i },
			{ label: "open walk-in onboarding", zoom: { depth: 2 } },
		);
		await scene.pause(850);

		// Open Noor Yadallee's chart (PID-1000) via the patient directory
		await scene.goto(`${BASE_URL}/doctor/search`);
		await waitStable(page);
		await scene.click(
			{ css: 'a[href*="/doctor/patients/PID-1000"]' },
			{ label: "open Noor chart", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		// --- ACT 3: COMPLETE MEDICAL TIMELINE, LABS & MONITORING GRAPHS ---
		await scene.caption("Complete medical timeline & medication calendar", {
			duration: 2600,
		});
		await scene.click(
			{ role: "button", name: /^Calendar$/i },
			{ label: "chart calendar view", zoom: { depth: 2 } },
		);
		await scene.pause(900);
		await scene.click(
			{ role: "button", name: /^Timeline$/i },
			{ label: "chart timeline view", zoom: { depth: 2 } },
		);
		await scene.pause(500);

		await scene.caption("Filter consults, prescriptions, labs, and tasks", {
			duration: 3000,
		});
		await scene.click(
			{ role: "button", name: /Consults/i },
			{ label: "filter consults", zoom: { depth: 2 } },
		);
		await scene.pause(550);

		await scene.click(
			{ role: "button", name: /Prescript/i },
			{ label: "filter prescriptions", zoom: { depth: 2 } },
		);
		await scene.pause(550);

		await scene.click(
			{ role: "button", name: /Labs/i },
			{ label: "filter labs", zoom: { depth: 2 } },
		);
		await scene.pause(650);

		await scene.click(
			{ role: "button", name: /Tasks/i },
			{ label: "filter tasks", zoom: { depth: 2 } },
		);
		await scene.pause(650);

		// Open interactive monitoring graph from Tasks
		await scene.caption("Interactive patient monitoring plans & logbooks", {
			duration: 2600,
		});
		await scene.click(
			{ css: 'a[href*="/monitoring"]' },
			{ label: "open monitoring graph", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "button", name: /By time/i },
			{ label: "graph by time", zoom: { depth: 2 } },
		);
		await scene.pause(700);
		await scene.click(
			{ role: "button", name: /Show logbook/i },
			{ label: "show logbook", zoom: { depth: 2 } },
		);
		await scene.pause(750);

		// --- ACT 4: LIVE CONSULTATION WORKSPACE ---
		await scene.goto(`${BASE_URL}/doctor/patients/PID-1000`);
		await waitStable(page);
		await scene.caption("Live consultation with timer & Telehealth", {
			duration: 2800,
		});
		await scene.click(
			{ role: "link", name: /Start consultation/i },
			{ label: "start consultation", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		await scene.click(
			{ css: 'label:has-text("Telehealth")' },
			{ label: "toggle telehealth", zoom: { depth: 2 } },
		);
		await scene.pause(500);
		await scene.click(
			{ css: 'label:has-text("In-Person")' },
			{ label: "toggle in-person", zoom: { depth: 2 } },
		);

		await scene.caption("Log vitals, symptoms, and clinical notes", {
			duration: 2800,
		});
		await scene.click(
			{ role: "button", name: /Vital Sign/i },
			{ label: "add vital sign tag", zoom: { depth: 3 } },
		);
		await scene.type(
			{ css: "#entry-label" },
			"BP 122/78 mmHg, HR 68 bpm",
			{ clear: true, label: "enter vital finding", zoom: { depth: 2 } },
		);
		await scene.pause(550);

		// Cancel cleanly so live demo DB stays spotless
		await scene.click(
			{ role: "button", name: /Cancel consultation/i },
			{ label: "cancel demo consultation", zoom: { depth: 2 } },
		);
		await page.waitForTimeout(350);
		await scene.click(
			{ css: 'dialog[open] button:has-text("Cancel consultation")' },
			{ label: "confirm cancel consultation", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		// --- ACT 5: HISTORY, PRACTICE ANALYTICS & DOCTOR PROFILE ---
		await scene.caption("Consultation history with one-click PDF export", {
			duration: 2500,
		});
		await scene.click(
			{ role: "link", name: /^History$/i },
			{ label: "doctor history", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(800);

		await scene.caption("Practice analytics: volume & top medicines", {
			duration: 2800,
		});
		await scene.click(
			{ role: "link", name: /^Data$/i },
			{ label: "practice analytics", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "radio", name: /3 months/i },
			{ label: "analytics 3 months", zoom: { depth: 2 } },
		);
		await scene.pause(600);
		await scene.click(
			{ role: "radio", name: /1 year/i },
			{ label: "analytics 1 year", zoom: { depth: 2 } },
		);
		await scene.pause(600);

		await scene.click(
			{ role: "link", name: /My patients/i },
			{ label: "my patients directory", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(650);

		await scene.caption("Clinic hours, home visits & colleague invites", {
			duration: 2600,
		});
		await scene.click(
			{ role: "link", name: /^Profile$/i },
			{ label: "doctor profile", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "button", name: /Clinic consultation hours/i },
			{ label: "expand clinic hours", zoom: { depth: 2 } },
		);
		await scene.pause(750);

		await scene.click(
			{ role: "button", name: /Sign out/i },
			{ label: "doctor sign out", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		// --- ACT 6: PATIENT PORTAL — HOME, BOOKING & TRACKING ---
		await scene.goto(`${BASE_URL}/login`);
		await waitStable(page);

		await scene.caption("Patient portal: your record in your control", {
			duration: 2800,
		});
		await scene.type(
			{ css: 'input[type="email"]' },
			"test.patient@clinica.privata",
			{ clear: true, label: "patient email", zoom: { depth: 2 } },
		);
		await scene.type(
			{ css: 'input[type="password"]' },
			"testdoctor",
			{ clear: true, label: "patient password", zoom: { depth: 2 } },
		);
		await scene.click(
			{ role: "button", name: "Sign in" },
			{ label: "patient sign in", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);

		await scene.caption("Patient home: visits, to-dos, vitals & doses", {
			duration: 2700,
		});
		await scene.click(
			{ css: 'button:has-text("List")' },
			{ label: "medicines list tab", zoom: { depth: 2 } },
		);
		await scene.pause(550);
		await scene.click(
			{ css: 'button:has-text("Calendar")' },
			{ label: "medicines calendar tab", zoom: { depth: 2 } },
		);
		await scene.pause(600);

		await scene.caption("Book appointments by specialty & open hours", {
			duration: 2600,
		});
		await scene.click(
			{ role: "link", name: /^Book$/i },
			{ label: "open booking", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "button", name: /View open times/i },
			{ label: "view open booking slots", zoom: { depth: 2 } },
		);
		await scene.pause(900);

		await scene.caption("To-do checklist & stackable health graphs", {
			duration: 2700,
		});
		await scene.click(
			{ role: "link", name: /^To do$/i },
			{ label: "open to do list", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "link", name: /View data/i },
			{ label: "open patient tracking graphs", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ css: 'button:has-text("Med graphs")' },
			{ label: "med graphs tab", zoom: { depth: 2 } },
		);
		await scene.pause(650);

		// --- ACT 7: VITALS, SELF-REPORTING & MEDICAL HISTORY ---
		await scene.goto(`${BASE_URL}/patient/vitals`);
		await waitStable(page);
		await scene.caption("Log at-home blood pressure & heart rate", {
			duration: 2600,
		});
		await scene.click(
			{ role: "button", name: /^30 days$/i },
			{ label: "vitals 30 days", zoom: { depth: 2 } },
		);
		await scene.pause(650);

		await scene.goto(`${BASE_URL}/patient/report`);
		await waitStable(page);
		await scene.caption("Self-report symptoms, treatments & scans", {
			duration: 2600,
		});
		await scene.scroll({ by: 260 });
		await scene.pause(700);

		await scene.click(
			{ role: "link", name: /^History$/i },
			{ label: "patient medical history", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.caption("Longitudinal patient history with focused filters", {
			duration: 2600,
		});
		await scene.click(
			{ role: "button", name: /Consultations/i },
			{ label: "history consultations filter", zoom: { depth: 2 } },
		);
		await scene.pause(550);
		await scene.click(
			{ role: "button", name: /Diagnostics/i },
			{ label: "history diagnostics filter", zoom: { depth: 2 } },
		);
		await scene.pause(550);

		// --- ACT 8: PRIVACY, QR CODE, MY PHYSICIANS, MY CIRCLE & RECORDS ---
		await scene.caption("QR check-in, privacy mode & clinician access", {
			duration: 2800,
		});
		await scene.click(
			{ role: "link", name: /^Sharing$/i },
			{ label: "open sharing & privacy", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "button", name: /Hide screen/i },
			{ label: "toggle screen privacy on", zoom: { depth: 2 } },
		);
		await scene.pause(950);
		await scene.click(
			{ role: "button", name: /Show screen|Hide screen/i },
			{ label: "toggle screen privacy off", zoom: { depth: 2 } },
		);
		await scene.pause(500);

		await scene.click(
			{ role: "link", name: /My physicians/i },
			{ label: "open my physicians", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.pause(750);

		await scene.caption("My Circle: delegated family chart permissions", {
			duration: 2800,
		});
		await scene.goto(`${BASE_URL}/patient/circle`);
		await waitStable(page);
		await scene.scroll({ by: 220 });
		await scene.pause(850);

		await scene.caption("Prescriptions, billing, vaxx card & privacy", {
			duration: 3000,
		});
		await scene.goto(`${BASE_URL}/patient/prescriptions`);
		await waitStable(page);
		await scene.click(
			{ css: 'button:has-text("Orders")' },
			{ label: "prescription orders tab", zoom: { depth: 2 } },
		);
		await scene.pause(600);

		await scene.goto(`${BASE_URL}/patient/billing`);
		await waitStable(page);
		const breakdownBtn = page.getByRole("button", { name: /Breakdown/i }).first();
		if (await breakdownBtn.isVisible().catch(() => false)) {
			await scene.click(breakdownBtn, {
				label: "open billing breakdown",
				zoom: { depth: 2 },
			});
			await scene.pause(850);
			await scene.press("Escape");
			await scene.pause(300);
		}

		await scene.click(
			{ role: "link", name: /^Profile$/i },
			{ label: "patient profile", navigates: true, zoom: { depth: 2 } },
		);
		await waitStable(page);
		await scene.click(
			{ role: "button", name: /Records & care/i },
			{ label: "expand records and care", zoom: { depth: 2 } },
		);
		await scene.pause(1100);
	},
};
