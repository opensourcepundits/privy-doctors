const BASE_URL = "https://careos.dot42.dev";

async function waitScheduleReady(page) {
	await page.waitForLoadState("networkidle").catch(() => {});
	await page
		.locator('section[aria-labelledby="upcoming-heading"] ol > li')
		.first()
		.waitFor({ state: "visible", timeout: 12000 });
	await page.waitForTimeout(350);
}

/**
 * Anchor zoom onto the full card/form panel at depth 2 (1.5x) so multi-step
 * interactions stay steady and never crop tightly onto individual buttons.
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
	name: "careos-upcoming-appointments",
	// 1440x900 CSS layout at 2x physical pixels (2880x1800) for razor-sharp zoomed text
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
		maxDepth: 2, // 1.5x magnification
		leadMs: 420,
		holdMs: 1200,
		mergeGapMs: 3200, // Steady zoom across multi-field form steps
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
		const upcomingSel = 'section[aria-labelledby="upcoming-heading"]';

		// Pre-load Doctor login cleanly before frame 0
		await page.goto(`${BASE_URL}/doctors/login`, { waitUntil: "networkidle" });
		await page.waitForTimeout(300);

		// =========================================================================
		// 1. DOCTOR SIGN-IN (steady 1.5x zoom across the full auth form)
		// =========================================================================
		await scene.caption("careOS — Sign in to the Doctor Portal", { duration: 2800 });
		await scene.pause(1500);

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
		await waitScheduleReady(page);
		await scene.pause(2000);

		// =========================================================================
		// 2. VIEW UPCOMING APPOINTMENTS ON CLINIC HOME
		// =========================================================================
		await clearAnchors(page);
		await scene.caption("Clinic Home — Today's schedule & Upcoming appointment requests", {
			duration: 3200,
		});
		await scene.pause(2000);

		await scene.highlight(
			{ css: upcomingSel },
			{ duration: 2200, badge: "Upcoming appointments", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		// =========================================================================
		// 3. APPROVE AN UPCOMING APPOINTMENT (Elena Vance — Fri Dec 18, 9:00 AM)
		// =========================================================================
		await scene.caption("Approve an upcoming appointment request", { duration: 3000 });
		await anchorCard(page, upcomingSel, 2);

		const elenaItem = `${upcomingSel} li:has-text("Elena Vance")`;
		await scene.click(
			{ css: `${elenaItem} summary` },
			{ label: "open Elena Vance details", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await scene.click(
			{ css: `${elenaItem} form[action="?/accept"] button[type="submit"]` },
			{ label: "approve Elena Vance visit", navigates: true, zoom: { depth: 2 } },
		);
		await waitScheduleReady(page);
		await scene.pause(2000);

		// =========================================================================
		// 4. RESCHEDULE AN UPCOMING APPOINTMENT (Marcus Patel — move to Mon Dec 21)
		// =========================================================================
		await scene.caption("Reschedule an upcoming appointment to a new day & time", {
			duration: 3400,
		});
		await anchorCard(page, upcomingSel, 2);

		const marcusItem = `${upcomingSel} li:has-text("Marcus Patel")`;
		await scene.click(
			{ css: `${marcusItem} summary` },
			{ label: "open Marcus Patel details", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await scene.click(
			{ css: `${marcusItem} button:has-text("Reschedule")` },
			{ label: "open reschedule form", zoom: { depth: 2 } },
		);
		await page
			.locator(`${marcusItem} form[action="?/reschedule"] button[data-select-trigger]`)
			.first()
			.waitFor({ state: "visible", timeout: 8000 });
		await scene.pause(2000);

		// Pick Day -> Monday, Dec 21 (keeps it inside Upcoming with Rescheduled badge)
		const dayTrigger = page
			.locator(`${marcusItem} form[action="?/reschedule"] button[data-select-trigger]`)
			.nth(0);
		await scene.click(dayTrigger, { label: "open day picker", zoom: { depth: 2 } });
		await scene.pause(1200);

		const monOption = page.locator('[role="option"]:has-text("Dec 21")').first();
		const pickedDayOpt = (await monOption.isVisible().catch(() => false))
			? monOption
			: page.locator('[role="option"]').nth(2);
		await scene.click(pickedDayOpt, { label: "select new day", zoom: { depth: 2 } });
		await scene.pause(2000);

		// Pick Time -> 2:00 PM (or another afternoon slot)
		const timeTrigger = page
			.locator(`${marcusItem} form[action="?/reschedule"] button[data-select-trigger]`)
			.nth(1);
		await scene.click(timeTrigger, { label: "open time picker", zoom: { depth: 2 } });
		await scene.pause(1200);

		const pmOption = page.locator('[role="option"]:has-text("2:00 PM")').first();
		const pickedTimeOpt = (await pmOption.isVisible().catch(() => false))
			? pmOption
			: page.locator('[role="option"]').nth(3);
		await scene.click(pickedTimeOpt, { label: "select new time", zoom: { depth: 2 } });
		await scene.pause(2000);

		await scene.click(
			{ css: `${marcusItem} form[action="?/reschedule"] button[type="submit"]` },
			{ label: "confirm move visit", navigates: true, zoom: { depth: 2 } },
		);
		await waitScheduleReady(page);
		await scene.pause(2000);

		// =========================================================================
		// 5. DECLINE AN UPCOMING APPOINTMENT WITH NOTE (Priya Nair — Fri Dec 25)
		// =========================================================================
		await scene.caption("Decline an upcoming appointment with a note for the patient", {
			duration: 3400,
		});
		await anchorCard(page, upcomingSel, 2);

		const priyaItem = `${upcomingSel} li:has-text("Priya Nair")`;
		await scene.click(
			{ css: `${priyaItem} summary` },
			{ label: "open Priya Nair details", zoom: { depth: 2 } },
		);
		await scene.pause(2000);

		await scene.click(
			{ css: `${priyaItem} button:has-text("Decline")` },
			{ label: "open decline form", zoom: { depth: 2 } },
		);
		await page
			.locator(`${priyaItem} form[action="?/decline"] textarea[name="note"]`)
			.waitFor({ state: "visible", timeout: 8000 });
		await scene.pause(1500);

		await scene.type(
			{ css: `${priyaItem} form[action="?/decline"] textarea[name="note"]` },
			"Clinic closed on Dec 25 — please pick an open slot on Dec 28.",
			{ clear: true, label: "decline note", zoom: { depth: 2 } },
		);
		await scene.pause(1500);

		await scene.click(
			{ css: `${priyaItem} form[action="?/decline"] button[type="submit"]` },
			{ label: "confirm decline visit", navigates: true, zoom: { depth: 2 } },
		);
		await waitScheduleReady(page);
		await scene.pause(2000);

		// Final clean full-frame overview showing Approved, Rescheduled, and updated Upcoming queue
		await clearAnchors(page);
		await scene.caption("Updated schedule — Approved, Rescheduled & Declined synced live", {
			duration: 3000,
		});
		await scene.pause(2500);
	},
};
