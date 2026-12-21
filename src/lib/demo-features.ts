export type DemoPortal = 'doctor' | 'patient';
export type DemoViewport = 'web' | 'mobile';

export interface DemoMediaChapter {
	/** Offset in seconds from the start of this clip. */
	offsetSec: number;
	/** Display timestamp relative to this clip (e.g. '0:08'). */
	timestamp: string;
	/** Exact phase title shown in the video clip. */
	label: string;
}

export interface DemoMediaSlot {
	label: string;
	caption: string;
	/** Direct video URL override (e.g. a per-file CDN URL). Takes priority over `cdnBase + filename`. */
	src?: string;
	/** Expected filename when serving clips from a shared `DEMO_VIDEO_CDN_URL` base URL. */
	filename?: string;
	/** Formatted clip duration (e.g. '0:59'). */
	duration?: string;
	/** Chapters demonstrated inside this clip, with offsets relative to clip start. */
	chapters?: DemoMediaChapter[];
	poster?: string;
}

export interface DemoHighlight {
	label: string;
	detail: string;
	wide?: boolean;
	note?: {
		title: string;
		body: string;
	};
}

export interface DemoFeature {
	id: string;
	number: string;
	category: string;
	title: string;
	icon: string;
	summary: string;
	highlights: DemoHighlight[];
	media: {
		web: DemoMediaSlot;
		mobile: DemoMediaSlot;
	};
}

/**
 * Optional per-clip CDN URL overrides for the Doctor portal web walkthrough clips.
 * Either set `DEMO_VIDEO_CDN_URL` in your environment (when all uploaded clips share one base URL
 * and keep their generated filenames), or paste each uploaded clip's full CDN URL here.
 */
export const DOCTOR_DEMO_VIDEO_URLS: Record<string, string | undefined> = {
	schedule: undefined,
	'practice-analytics': undefined,
	'patient-directory-timeline': undefined,
	'clinical-intake': undefined,
	eprescriptions: undefined,
	'diagnostics-vaccinations': undefined,
	'billing-certificates-signoff': undefined,
	'saved-consultation': undefined,
	'clinic-visitation-hours': undefined
};

export const DOCTOR_DEMO_MOBILE_VIDEO_URLS: Record<string, string | undefined> = {
	schedule: undefined,
	'practice-analytics': undefined,
	'patient-directory-timeline': undefined,
	'clinical-intake': undefined,
	eprescriptions: undefined,
	'diagnostics-vaccinations': undefined,
	'billing-certificates-signoff': undefined,
	'saved-consultation': undefined,
	'clinic-visitation-hours': undefined
};

export const PATIENT_DEMO_VIDEO_URLS: Record<string, string | undefined> = {
	'patient-home': undefined,
	'patient-booking': undefined,
	'patient-timeline': undefined,
	'patient-prescriptions': undefined,
	'patient-tasks-monitoring': undefined,
	'patient-self-reports': undefined,
	'patient-access': undefined,
	'patient-circle': undefined,
	'patient-records-privacy': undefined
};

export const PATIENT_DEMO_MOBILE_VIDEO_URLS: Record<string, string | undefined> = {
	'patient-home': undefined,
	'patient-booking': undefined,
	'patient-timeline': undefined,
	'patient-prescriptions': undefined,
	'patient-tasks-monitoring': undefined,
	'patient-self-reports': undefined,
	'patient-access': undefined,
	'patient-circle': undefined,
	'patient-records-privacy': undefined
};

export function resolveDemoMediaSrc(slot: DemoMediaSlot, cdnBase: string): string | undefined {
	const direct = slot.src?.trim();
	if (direct) return direct;
	const base = cdnBase.trim().replace(/\/+$/, '');
	if (base && slot.filename) {
		return `${base}/${slot.filename}`;
	}
	return undefined;
}

export const DOCTOR_DEMO_FEATURES: DemoFeature[] = [
	{
		id: 'schedule',
		number: '01',
		category: 'Clinic home',
		title: 'Daily Schedule & Bookings',
		icon: 'calendar_today',
		summary:
			'Manage today’s visit queue and upcoming appointments from the clinic home screen. Reschedule same-day visits into open slots, cancel upcoming appointments with a note to the patient, or move future bookings directly onto today’s schedule.',
		highlights: [
			{
				label: 'Daily clinic schedule overview',
				detail:
					'See today’s visits with the next patient highlighted, visit reasons, one-click Open chart links, quick actions (+ Start consultation, Scan QR, Invite a Colleague), and instant patient search.'
			},
			{
				label: 'Same-day visit rescheduling',
				detail:
					'Open a visit’s booking controls, choose an open time slot from the dropdown, and click Move visit to update the queue immediately.'
			},
			{
				label: 'Cancel visits with a patient note',
				detail:
					'Expand any upcoming appointment’s details, click Cancel visit, and include a note explaining why follow-up is no longer needed.'
			},
			{
				label: 'Move upcoming appointments across days',
				detail:
					'Reschedule a future visit by picking a new day (including Today) and time slot so it shifts straight into your active clinic queue.'
			}
		],
		media: {
			web: {
				label: 'Daily schedule & bookings · Web view',
				caption:
					'Reviewing today’s visits, rescheduling a same-day slot, canceling an upcoming appointment with a patient note, and moving a future visit to today.',
				src: DOCTOR_DEMO_VIDEO_URLS.schedule,
				filename: 'doctor-01-daily-schedule.mp4',
				duration: '0:59',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Daily Clinic Schedule Overview' },
					{ offsetSec: 7.75, timestamp: '0:08', label: 'Rescheduling a Same-Day Visit' },
					{ offsetSec: 20, timestamp: '0:20', label: 'Canceling Visits with Patient Notes' },
					{ offsetSec: 47.75, timestamp: '0:48', label: 'Moving an Upcoming Appointment' }
				]
			},
			mobile: {
				label: 'Daily schedule & bookings · Mobile view',
				caption:
					'Reviewing today’s visits, rescheduling a same-day slot, canceling an upcoming appointment with a patient note, and moving a future visit to today on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS.schedule,
				filename: 'doctor-01-daily-schedule-mobile.mp4',
				duration: '0:35',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Daily Clinic Schedule Overview' },
					{ offsetSec: 6, timestamp: '0:06', label: 'Rescheduling a Same-Day Visit' },
					{ offsetSec: 14, timestamp: '0:14', label: 'Canceling Visits with Patient Notes' },
					{ offsetSec: 24, timestamp: '0:24', label: 'Moving an Upcoming Appointment' }
				]
			}
		}
	},
	{
		id: 'practice-analytics',
		number: '02',
		category: 'Practice data',
		title: 'Practice Analytics Overview',
		icon: 'monitoring',
		summary:
			'Track consultation volume, most prescribed medicines, average visit duration, and total clinic time from the Practice data dashboard, sliding smoothly across selectable reporting windows.',
		highlights: [
			{
				label: 'Interactive reporting period slider',
				detail:
					'Slide between Week, Month, 3 months, 6 months, and 1 year to inspect trends across any clinic timeframe.'
			},
			{
				label: 'Key clinical metrics at a glance',
				detail:
					'Monitor total consultations, your most prescribed medication, average time per recorded visit, and total clinic time.'
			},
			{
				label: 'Prescribed medicines breakdown',
				detail:
					'Compare prescribing frequency across medications with visual distribution bars, alongside one-click shortcuts to My patients and Find new patient.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Practice analytics overview · Web view',
				caption:
					'Sliding across Month and Past 3 months periods in Practice data to inspect consultation volume, average visit duration, and prescribed medicines.',
				src: DOCTOR_DEMO_VIDEO_URLS['practice-analytics'],
				filename: 'doctor-02-practice-analytics.mp4',
				duration: '0:06',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Practice Analytics Overview' }]
			},
			mobile: {
				label: 'Practice analytics overview · Mobile view',
				caption:
					'Switching reporting periods across 3 months and 6 months in Practice data and scrolling prescribed medicine bars on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['practice-analytics'],
				filename: 'doctor-02-practice-analytics-mobile.mp4',
				duration: '0:08',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Practice Analytics Overview' }]
			}
		}
	},
	{
		id: 'patient-directory-timeline',
		number: '03',
		category: 'Patient records',
		title: 'Patient Directory, Chart & Timeline',
		icon: 'group',
		summary:
			'Browse all patients who have granted you access in an alphabetical directory with expandable visit previews, then open any patient’s longitudinal chart to filter records by type or timeframe.',
		highlights: [
			{
				label: 'Searchable My patients directory',
				detail:
					'Find patients by surname, first name, PID, NIC, passport, or phone, with age/sex, contact details, visit counts, and a Find new patient shortcut.'
			},
			{
				label: 'Inline visit & lab history drawer',
				detail:
					'Expand any patient row right inside the directory to preview recent consultations and lab tests before opening the full chart.'
			},
			{
				label: 'Longitudinal patient chart & timeline',
				detail:
					'Switch between Timeline and Calendar views, filter across All, Consults, Prescriptions, Images, Labs, and Tasks, and narrow by All time, 30 days, 90 days, or 1 year.'
			},
			{
				label: 'Clinical safety header & quick launch',
				detail:
					'Demographics, PID, DOB, allergy alerts, and the Start consultation button stay pinned at the top of the chart.'
			}
		],
		media: {
			web: {
				label: 'Patient directory & timeline · Web view',
				caption:
					'Browsing My patients, expanding inline visit history, and opening the patient chart to filter longitudinal records and tasks.',
				src: DOCTOR_DEMO_VIDEO_URLS['patient-directory-timeline'],
				filename: 'doctor-03-patient-directory-timeline.mp4',
				duration: '0:16',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Patient Directory and Visit History' },
					{ offsetSec: 9.4, timestamp: '0:09', label: 'Patient Chart and Timeline' }
				]
			},
			mobile: {
				label: 'Patient directory & timeline · Mobile view',
				caption:
					'Expanding inline visit history in My patients, opening the patient chart, toggling Calendar/Timeline, and filtering records on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['patient-directory-timeline'],
				filename: 'doctor-03-patient-directory-timeline-mobile.mp4',
				duration: '0:17',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Patient Directory and Visit History' },
					{ offsetSec: 6, timestamp: '0:06', label: 'Patient Chart and Timeline' }
				]
			}
		}
	},
	{
		id: 'clinical-intake',
		number: '04',
		category: 'Active consultation',
		title: 'Clinical Intake & Consultation Notes',
		icon: 'stethoscope',
		summary:
			'Run structured In-Person or Telehealth consultations with a live session timer, rapidly tagging vital signs, symptoms, and observations alongside free-text clinical impressions.',
		highlights: [
			{
				label: 'Live timer & modality toggle',
				detail:
					'Switch between In-Person and Telehealth sessions at the top of the intake workspace while the live duration timer tracks consultation length.'
			},
			{
				label: 'Tagged consultation entries',
				detail:
					'Log structured Vital Sign, Symptom, and Observation findings with optional context (such as resting vs. post-exertion) into the live Recorded Entries panel.'
			},
			{
				label: 'Clinical impressions & narrative',
				detail:
					'Capture free-text clinical impressions and notes directly beneath your intake log before proceeding to orders and disposition.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Clinical intake & notes · Web view',
				caption:
					'Starting a consultation, logging tagged vital signs, observations, and symptoms into Recorded Entries, and writing clinical impressions.',
				src: DOCTOR_DEMO_VIDEO_URLS['clinical-intake'],
				filename: 'doctor-04-clinical-intake.mp4',
				duration: '0:20',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Clinical Intake and Notes' }]
			},
			mobile: {
				label: 'Clinical intake & notes · Mobile view',
				caption:
					'Logging tagged vital signs, observations, and symptoms alongside clinical impressions in a live consultation on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['clinical-intake'],
				filename: 'doctor-04-clinical-intake-mobile.mp4',
				duration: '0:24',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Clinical Intake and Notes' }]
			}
		}
	},
	{
		id: 'eprescriptions',
		number: '05',
		category: 'Medications',
		title: 'Structured e-Prescription Orders',
		icon: 'prescriptions',
		summary:
			'Build clear, structured e-Prescriptions with frequency-ranked medication autocomplete, dosing intervals, meal timing tags, and optional course completion dates—or upload a written script photo.',
		highlights: [
			{
				label: 'Prescribing-frequency autocomplete',
				detail:
					'Type a medicine name to see matches ranked by how often you prescribe them (such as "Prescribed by you 3 times").'
			},
			{
				label: 'Structured dosing & meal timing',
				detail:
					'Select dosing frequency (Once a day, Twice a day, Three times a day, Four times a day, At bedtime) and meal guidance (With food, Before eating, Without food, With breakfast, With lunch).'
			},
			{
				label: 'Completion dates & written script option',
				detail:
					'Attach per-medication or overall prescription completion dates so patients know when a course ends, or upload a photo of a handwritten prescription instead.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Structured e-Prescriptions · Web view',
				caption:
					'Adding multiple medications using frequency-ranked autocomplete, configuring dosing schedules and meal tags, and setting completion dates.',
				src: DOCTOR_DEMO_VIDEO_URLS.eprescriptions,
				filename: 'doctor-05-eprescriptions.mp4',
				duration: '0:18',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Structured e-Prescription Orders' }]
			},
			mobile: {
				label: 'Structured e-Prescriptions · Mobile view',
				caption:
					'Adding medications with frequency-ranked autocomplete, dosing schedules, and meal tags during a consultation on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS.eprescriptions,
				filename: 'doctor-05-eprescriptions-mobile.mp4',
				duration: '0:20',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Structured e-Prescription Orders' }]
			}
		}
	},
	{
		id: 'diagnostics-vaccinations',
		number: '06',
		category: 'Orders & follow-up',
		title: 'Diagnostic Tests & Vaccinations',
		icon: 'vaccines',
		summary:
			'Turn consultation orders directly into patient follow-up tasks. Order prioritized diagnostic tests for PDF result upload, and either record vaccinations administered in clinic or schedule future doses.',
		highlights: [
			{
				label: 'Prioritized diagnostic test orders',
				detail:
					'Add diagnostic tests with Low, Medium, or High priority. Each order links to the consultation and appears on the patient’s checklist so uploaded result PDFs return straight to the chart.'
			},
			{
				label: 'Administer now or order for later',
				detail:
					'Choose Record a dose given now to write directly onto the patient’s vaccination card, or Order a dose for later with optional patient instructions to queue it on their to-do list.'
			}
		],
		media: {
			web: {
				label: 'Diagnostic tests & vaccinations · Web view',
				caption:
					'Ordering a prioritized diagnostic test and scheduling a future vaccination directly onto the patient’s to-do checklist.',
				src: DOCTOR_DEMO_VIDEO_URLS['diagnostics-vaccinations'],
				filename: 'doctor-06-diagnostics-vaccinations.mp4',
				duration: '0:12',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Ordering Diagnostic Tests' },
					{ offsetSec: 4.85, timestamp: '0:05', label: 'Scheduling Patient Vaccinations' }
				]
			},
			mobile: {
				label: 'Diagnostic tests & vaccinations · Mobile view',
				caption:
					'Ordering a High-priority diagnostic test and scheduling a future vaccination onto the patient’s to-do checklist on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['diagnostics-vaccinations'],
				filename: 'doctor-06-diagnostics-vaccinations-mobile.mp4',
				duration: '0:18',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Ordering Diagnostic Tests' },
					{ offsetSec: 9, timestamp: '0:09', label: 'Scheduling Patient Vaccinations' }
				]
			}
		}
	},
	{
		id: 'billing-certificates-signoff',
		number: '07',
		category: 'Disposition & sign-off',
		title: 'Billing, Medical Certificates & Sign-Off',
		icon: 'receipt_long',
		summary:
			'Complete consultation disposition in one flow: build an itemized bill, issue a date-verified medical certificate, give the visit a clear history title, and authorize all orders together.',
		highlights: [
			{
				label: 'Itemized consultation billing',
				detail:
					'Toggle List each charge to break the consultation bill into individual line items (such as Consultation fee and procedures) whenever the patient should see a breakdown.'
			},
			{
				label: 'Medical certificate builder',
				detail:
					'Enter the certified reason and choose Rest starts and Rest ends dates on the calendar picker—certified rest days are calculated automatically.'
			},
			{
				label: 'Pre-sign-off order summary & authorization',
				detail:
					'Verify the ready-to-issue certificate and live order tally (meds, diagnostics, vaccines), set a descriptive Consultation title for the patient’s history, and click Authorize orders and finalize consultation.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Billing, certificates & sign-off · Web view',
				caption:
					'Adding itemized bill charges, issuing a medical certificate with rest dates, naming the consultation, and authorizing final sign-off.',
				src: DOCTOR_DEMO_VIDEO_URLS['billing-certificates-signoff'],
				filename: 'doctor-07-billing-certificates-signoff.mp4',
				duration: '0:31',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Itemized Consultation Billing' },
					{ offsetSec: 14.5, timestamp: '0:15', label: 'Issuing a Medical Certificate' },
					{ offsetSec: 23.5, timestamp: '0:24', label: 'Authorizing Orders and Sign-Off' }
				]
			},
			mobile: {
				label: 'Billing, certificates & sign-off · Mobile view',
				caption:
					'Building an itemized bill, issuing a medical certificate with certified rest dates, naming the consultation, and authorizing sign-off on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['billing-certificates-signoff'],
				filename: 'doctor-07-billing-certificates-signoff-mobile.mp4',
				duration: '0:26',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Itemized Consultation Billing' },
					{ offsetSec: 10, timestamp: '0:10', label: 'Issuing a Medical Certificate' },
					{ offsetSec: 19, timestamp: '0:19', label: 'Authorizing Orders and Sign-Off' }
				]
			}
		}
	},
	{
		id: 'saved-consultation',
		number: '08',
		category: 'Completed record',
		title: 'Reviewing the Saved Consultation',
		icon: 'fact_check',
		summary:
			'Every finalized consultation is immediately filed on the patient’s chart with all clinical notes, issued medical certificates, vaccinations, ordered tests, and linked patient tasks in one view.',
		highlights: [
			{
				label: 'Immediate filing under Consults',
				detail:
					'Filter the patient timeline to Consults right after sign-off to see the saved visit card with its title, clinician, notes summary, and Open consultation button.'
			},
			{
				label: 'Complete consultation dossier',
				detail:
					'Inspect the saved medical certificate with one-click Open certificate access, referrals, vaccinations, prioritized tests ordered, and the live status of linked patient tasks.'
			}
		],
		media: {
			web: {
				label: 'Reviewing the saved consultation · Web view',
				caption:
					'Filtering the patient chart by Consults and opening the newly finalized consultation to review its certificate, ordered tests, vaccinations, and patient tasks.',
				src: DOCTOR_DEMO_VIDEO_URLS['saved-consultation'],
				filename: 'doctor-08-saved-consultation.mp4',
				duration: '0:14',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Reviewing the Saved Consultation' }]
			},
			mobile: {
				label: 'Reviewing the saved consultation · Mobile view',
				caption:
					'Filtering the patient timeline to Consults and reviewing the saved visit notes, prescriptions, medical certificate, vaccinations, and ordered tests on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['saved-consultation'],
				filename: 'doctor-08-saved-consultation-mobile.mp4',
				duration: '0:11',
				chapters: [{ offsetSec: 0, timestamp: '0:00', label: 'Reviewing the Saved Consultation' }]
			}
		}
	},
	{
		id: 'clinic-visitation-hours',
		number: '09',
		category: 'Availability',
		title: 'Clinic & At-Home Visitation Hours',
		icon: 'schedule',
		summary:
			'Publish accurate office and home-visit availability directly from your clinician profile. Configure up to three separate time ranges per weekday for both clinic consultations and at-home visitation.',
		highlights: [
			{
				label: 'Clinic consultation hours',
				detail:
					'Define weekday office visit windows in 30-minute booking slots, supporting split shifts with up to three time ranges per day and one-click range removal.'
			},
			{
				label: 'At-home visitation schedule',
				detail:
					'Configure home-visit booking ranges independently by weekday, adding or removing ranges per day and saving live availability for patient booking.'
			}
		],
		media: {
			web: {
				label: 'Clinic & at-home visitation hours · Web view',
				caption:
					'Editing weekday Clinic consultation hours and configuring multi-range At-home visitation schedules in Practice details.',
				src: DOCTOR_DEMO_VIDEO_URLS['clinic-visitation-hours'],
				filename: 'doctor-09-clinic-visitation-hours.mp4',
				duration: '0:43',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Clinic Consultation Hours' },
					{ offsetSec: 6.9, timestamp: '0:07', label: 'At-Home Visitation Schedule' }
				]
			},
			mobile: {
				label: 'Clinic & at-home visitation hours · Mobile view',
				caption:
					'Expanding Clinic consultation hours and configuring multi-range At-home visitation schedules on your clinician profile on mobile.',
				src: DOCTOR_DEMO_MOBILE_VIDEO_URLS['clinic-visitation-hours'],
				filename: 'doctor-09-clinic-visitation-hours-mobile.mp4',
				duration: '0:18',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Clinic Consultation Hours' },
					{ offsetSec: 6.55, timestamp: '0:07', label: 'At-Home Visitation Schedule' }
				]
			}
		}
	}
];

export const PATIENT_DEMO_FEATURES: DemoFeature[] = [
	{
		id: 'patient-home',
		number: '01',
		category: 'Patient home',
		title: 'Patient Home & Daily Overview',
		icon: 'home',
		summary:
			'See your entire day of care in one place: upcoming appointments, active medical certificates, pending doctor access requests, daily to-do items, latest vitals, and your medication plan.',
		highlights: [
			{
				label: 'Next visit & active certificates',
				detail:
					'View your next scheduled appointment with time, clinician, and location, alongside any currently active medical certificates.'
			},
			{
				label: 'Today’s medicines & vitals',
				detail:
					'Switch between Today’s chronological dose plan and your full medication list, and check your latest resting heart rate and blood pressure.'
			},
			{
				label: 'Instant actions & access prompts',
				detail:
					'Book an appointment, report a symptom or treatment, or respond to incoming doctor record-access requests directly from your home screen.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Patient home & overview · Web view',
				caption: 'Desktop home dashboard displaying active medical certificates, next approved visit, latest vitals, to-do checklist, and today’s medicine schedule.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-home'],
				filename: 'patient-01-home-web.mp4',
				duration: '0:09',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Patient Home Overview' },
					{ offsetSec: 2.91, timestamp: '0:03', label: 'Daily Medicine Schedule & Vitals' }
				]
			},
			mobile: {
				label: 'Patient home & overview · Mobile view',
				caption: 'Mobile home screen with active certificates, next visit card, vitals, pending to-dos, and daily medicine tabs.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-home'],
				filename: 'patient-01-home-mobile.mp4',
				duration: '0:10',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Patient Home Overview' },
					{ offsetSec: 2.92, timestamp: '0:03', label: 'Daily Medicine Schedule & Vitals' }
				]
			}
		}
	},
	{
		id: 'patient-booking',
		number: '02',
		category: 'Appointments',
		title: 'Appointment Booking & Rescheduling',
		icon: 'calendar_month',
		summary:
			'Search clinicians by name, specialty, or gender, review published clinic and at-home visitation hours, and reserve an open 30-minute slot over the next three weeks.',
		highlights: [
			{
				label: 'Clinician search & filters',
				detail:
					'Filter doctors by name, specialty, and gender, and open any clinician’s full profile before picking a time.'
			},
			{
				label: 'Clinic & at-home visit slots',
				detail:
					'Toggle between office visits and at-home visitation whenever a clinician offers both, using an interactive open-day calendar.'
			},
			{
				label: 'Note for your doctor',
				detail:
					'Include a short note describing how you have been feeling or what you would like to discuss at the visit.'
			},
			{
				label: 'Track & reschedule bookings',
				detail:
					'Follow approval status on your booked visits and reschedule confirmed appointments directly from your To do page.'
			}
		],
		media: {
			web: {
				label: 'Appointment booking · Web view',
				caption: 'Filtering clinicians, picking a date and 30-minute time slot with a doctor note, and rescheduling an approved visit on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-booking'],
				filename: 'patient-02-booking-web.mp4',
				duration: '0:27',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Search & Filter Clinicians' },
					{ offsetSec: 0.91, timestamp: '0:01', label: 'Choose Visit Type & Open Slot' },
					{ offsetSec: 12.19, timestamp: '0:12', label: 'Reschedule an Approved Appointment' }
				]
			},
			mobile: {
				label: 'Appointment booking · Mobile view',
				caption: 'Picking a doctor, booking an open slot with a note, and rescheduling an approved visit to a new day and time on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-booking'],
				filename: 'patient-02-booking-mobile.mp4',
				duration: '0:25',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Search & Filter Clinicians' },
					{ offsetSec: 0.89, timestamp: '0:01', label: 'Choose Visit Type & Open Slot' },
					{ offsetSec: 12.21, timestamp: '0:12', label: 'Reschedule an Approved Appointment' }
				]
			}
		}
	},
	{
		id: 'patient-timeline',
		number: '03',
		category: 'Medical history',
		title: 'Complete Medical Timeline & History',
		icon: 'clinical_notes',
		summary:
			'Browse your entire medical history in one chronological timeline. Consultations, self-reports, diagnostic labs, medical images, procedures, vaccinations, and tracking plans all stay connected.',
		highlights: [
			{
				label: 'Nine focused history filters',
				detail:
					'Narrow your timeline across All history, Consultations, Self reports, Tasks & tracking, Diagnostics, Medical images, Procedures, Vaccinations, and Hospital visits.'
			},
			{
				label: 'Lab & imaging explanations',
				detail:
					'Open imaging studies and laboratory panels to read results, reference ranges, official impressions, and attached reports.'
			},
			{
				label: 'Download PDF consultation reports',
				detail:
					'Export a formatted PDF summary for any past consultation straight from your history timeline or profile page.'
			},
			{
				label: 'My eyes only per record',
				detail:
					'Mark individual consultations, prescriptions, self-reports, or self-started tracking plans as "My eyes only" to keep them hidden from your circle.'
			}
		],
		media: {
			web: {
				label: 'Complete medical timeline · Web view',
				caption: 'Filtering consultations, diagnostics, and full history across Timeline and Calendar views with PDF exports and My eyes only controls on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-timeline'],
				filename: 'patient-03-timeline-web.mp4',
				duration: '0:14',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Medical History & Focused Filters' },
					{ offsetSec: 7.1, timestamp: '0:07', label: 'Timeline & Calendar Views' }
				]
			},
			mobile: {
				label: 'Complete medical timeline · Mobile view',
				caption: 'Filtering consultations and medical history categories and toggling Calendar and Timeline views on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-timeline'],
				filename: 'patient-03-timeline-mobile.mp4',
				duration: '0:14',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Medical History & Focused Filters' },
					{ offsetSec: 7.11, timestamp: '0:07', label: 'Timeline & Calendar Views' }
				]
			}
		}
	},
	{
		id: 'patient-prescriptions',
		number: '04',
		category: 'Medications',
		title: 'Prescriptions, Daily Dose Plan & Medication Notes',
		icon: 'medication',
		summary:
			'Follow a clear dose-by-dose daily schedule for all active medicines, review past prescription orders and written prescription photos, and share medication feedback with your doctors.',
		highlights: [
			{
				label: 'Today dose plan & order view',
				detail:
					'Switch between Today’s ordered dose schedule (listing multi-dose medicines for each time you take them) and full prescription orders.'
			},
			{
				label: 'Written script photos & completion dates',
				detail:
					'Open photographs of handwritten prescriptions alongside supply details, refills, and course completion dates.'
			},
			{
				label: 'Notes for your doctors',
				detail:
					'Leave a note on any active or past medicine, such as drowsiness, side effects, or effectiveness, so your clinicians see it in context.'
			},
			{
				label: 'Over-the-counter supplements',
				detail:
					'Add non-prescription supplements with dosage and frequency to keep your medication record complete.'
			}
		],
		media: {
			web: {
				label: 'Prescriptions & daily doses · Web view',
				caption: 'Switching between Today, Orders, and Calendar tabs, saving a medication note for doctors, and reviewing OTC supplements on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-prescriptions'],
				filename: 'patient-04-prescriptions-web.mp4',
				duration: '0:17',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Daily Dose Plan & Orders' },
					{ offsetSec: 5.41, timestamp: '0:05', label: 'Medication Notes & OTC Care Plan' }
				]
			},
			mobile: {
				label: 'Prescriptions & daily doses · Mobile view',
				caption: 'Reviewing active medications across Today, Orders, and Calendar views, saving a doctor note, and opening Care plan & OTC on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-prescriptions'],
				filename: 'patient-04-prescriptions-mobile.mp4',
				duration: '0:19',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Daily Dose Plan & Orders' },
					{ offsetSec: 5.43, timestamp: '0:05', label: 'Medication Notes & OTC Care Plan' }
				]
			}
		}
	},
	{
		id: 'patient-tasks-monitoring',
		number: '05',
		category: 'To do & tracking',
		title: 'To-Do List, Monitoring Plans & Stackable Graphs',
		icon: 'stacked_line_chart',
		summary:
			'Keep every follow-up action in one checklist. Upload diagnostic test PDFs, record ordered vaccinations, log structured monitoring check-ins, and review My tracking on stackable graphs.',
		highlights: [
			{
				label: 'Diagnostic test PDF uploads',
				detail:
					'View prioritized tests ordered during a consultation and upload your result PDF directly back to your medical record.'
			},
			{
				label: 'Ordered & self-started monitoring plans',
				detail:
					'Follow clinician-prescribed tracking routines or build your own plan for blood pressure, heart rate, glucose, temperature, pain, weight, or rehab.'
			},
			{
				label: 'Quick check-ins & stackable graphs',
				detail:
					'Log daily readings by time slot, pause or complete plans anytime, and stack multiple plans or metrics on one timeline in My graphs.'
			},
			{
				label: 'At-home vitals tracking',
				detail:
					'Log systolic/diastolic blood pressure and heart rate with device source and track monthly blood pressure trends alongside lab panels.'
			}
		],
		media: {
			web: {
				label: 'To-do list & stackable graphs · Web view',
				caption: 'Reviewing the To-do checklist of visits, tests, and vaccinations, exploring My tracking and Med graphs, and inspecting blood pressure history on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-tasks-monitoring'],
				filename: 'patient-05-tasks-monitoring-web.mp4',
				duration: '0:16',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'To-Do Checklist & Follow-Ups' },
					{ offsetSec: 2.54, timestamp: '0:03', label: 'My Tracking & Stackable Graphs' },
					{ offsetSec: 7.49, timestamp: '0:07', label: 'At-Home Vitals History' }
				]
			},
			mobile: {
				label: 'To-do list & stackable graphs · Mobile view',
				caption: 'Opening To-do items, switching My tracking and Med graphs, and inspecting at-home vitals on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-tasks-monitoring'],
				filename: 'patient-05-tasks-monitoring-mobile.mp4',
				duration: '0:16',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'To-Do Checklist & Follow-Ups' },
					{ offsetSec: 2.55, timestamp: '0:03', label: 'My Tracking & Stackable Graphs' },
					{ offsetSec: 7.44, timestamp: '0:07', label: 'At-Home Vitals History' }
				]
			}
		}
	},
	{
		id: 'patient-self-reports',
		number: '06',
		category: 'Self reporting',
		title: 'Self-Reporting Symptoms, Treatments & Scans',
		icon: 'edit_note',
		summary:
			'File symptoms, outside treatments, medicines, or scans between appointments so your clinical timeline stays complete and accurate.',
		highlights: [
			{
				label: 'Structured health events',
				detail:
					'Record symptoms with severity, duration, and body location, or log ongoing treatments with start and end dates.'
			},
			{
				label: 'Document & scan attachments',
				detail:
					'Attach images or PDFs directly to a self-report so external clinic documents stay filed alongside your visits.'
			},
			{
				label: 'Alert your physicians',
				detail:
					'Optionally notify a physician who already has access to your chart when you file a new report, or jump straight into creating a daily tracking plan.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Self-reporting events · Web view',
				caption: 'Selecting Symptom, logging duration, severity, and notes, attaching supporting files, and alerting physicians on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-self-reports'],
				filename: 'patient-06-self-reports-web.mp4',
				duration: '0:16',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Filing a Health Event' },
					{ offsetSec: 10.97, timestamp: '0:11', label: 'Attachments & Physician Alerts' }
				]
			},
			mobile: {
				label: 'Self-reporting events · Mobile view',
				caption: 'Filing a structured symptom report with duration, severity, attachments, and physician alerts on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-self-reports'],
				filename: 'patient-06-self-reports-mobile.mp4',
				duration: '0:17',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Filing a Health Event' },
					{ offsetSec: 11.17, timestamp: '0:11', label: 'Attachments & Physician Alerts' }
				]
			}
		}
	},
	{
		id: 'patient-access',
		number: '07',
		category: 'Record access',
		title: 'My Physicians, QR Code & Record Access Control',
		icon: 'qr_code_2',
		summary:
			'Your chart stays private until you open it. Share access in person with your profile QR code or a single-use access code, respond to clinician requests, and revoke access anytime.',
		highlights: [
			{
				label: 'QR code & 24-hour one-time access code',
				detail:
					'Show your profile QR code for a doctor to scan, or generate a single-use access code that expires in 24 hours when a camera is unavailable.'
			},
			{
				label: 'Approve or decline access requests',
				detail:
					'Receive a notification whenever a clinician asks to open your chart and allow or decline with one tap.'
			},
			{
				label: 'Instant clinician switches',
				detail:
					'See every physician who has accessed your chart in My physicians and turn any switch off immediately to close their view of your record.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'My physicians & access control · Web view',
				caption: 'Displaying your clinic check-in QR code, generating a 24-hour one-time code, toggling Hide screen, and toggling clinician switches on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-access'],
				filename: 'patient-07-access-web.mp4',
				duration: '0:13',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'QR Code & One-Time Access Code' },
					{ offsetSec: 6.9, timestamp: '0:07', label: 'My Physicians Access Switches' }
				]
			},
			mobile: {
				label: 'My physicians & access control · Mobile view',
				caption: 'Showing your profile QR code, generating a one-time access code, and toggling clinician access switches on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-access'],
				filename: 'patient-07-access-mobile.mp4',
				duration: '0:13',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'QR Code & One-Time Access Code' },
					{ offsetSec: 6.81, timestamp: '0:07', label: 'My Physicians Access Switches' }
				]
			}
		}
	},
	{
		id: 'patient-circle',
		number: '08',
		category: 'Family & caregivers',
		title: 'My Circle: Trusted Access & Delegated Approval',
		icon: 'diversity_3',
		summary:
			'Add trusted family members or caregivers to My Circle with independent permission switches, and open charts that loved ones have shared with you.',
		highlights: [
			{
				label: 'I have access & I granted access',
				detail:
					'Switch cleanly between charts shared with you and the people you added to your circle by PID or email.'
			},
			{
				label: 'Three granular permissions',
				detail:
					'Toggle View chart, Accept doctor requests, and Add treatments and scans independently for each person, and remove any record a trustee added.'
			},
			{
				label: 'Delegated approvals & My eyes only',
				detail:
					'Trustees with "Accept doctor requests" enabled can approve or decline incoming clinician access requests on your behalf, while any item marked "My eyes only" remains hidden from your circle.',
				wide: true,
				note: {
					title: 'Why My Circle helps families and caregivers',
					body: 'Designed for supporting elderly parents, dependents, or loved ones during an urgent visit. Every treatment, scan, or doctor approval made by a trustee is clearly tagged with their name, and you can change or revoke any permission at any time.'
				}
			}
		],
		media: {
			web: {
				label: 'My Circle · Web view',
				caption: 'Viewing charts shared with you and toggling granular permission switches for trusted people in My Circle on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-circle'],
				filename: 'patient-08-circle-web.mp4',
				duration: '0:06',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Charts Shared With You' },
					{ offsetSec: 1.16, timestamp: '0:01', label: 'People You Granted Access' }
				]
			},
			mobile: {
				label: 'My Circle · Mobile view',
				caption: 'Switching between "I have access" and "I granted access" tabs to manage shared charts and trustee permissions on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-circle'],
				filename: 'patient-08-circle-mobile.mp4',
				duration: '0:08',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Charts Shared With You' },
					{ offsetSec: 1.17, timestamp: '0:01', label: 'People You Granted Access' }
				]
			}
		}
	},
	{
		id: 'patient-records-privacy',
		number: '09',
		category: 'Documents & privacy',
		title: 'Vaxx Card, Certificates, Billing & Privacy Controls',
		icon: 'shield_lock',
		summary:
			'Access your vaccination card, medical certificates, billing statements, and strong account-level privacy controls directly from your profile.',
		highlights: [
			{
				label: 'Digital Vaxx card',
				detail:
					'Review vaccinations given in clinic or ordered by a physician, or toggle to add outside doses with date, injection site, lot number, and an optional proof photo.'
			},
			{
				label: 'Medical certificates & statements',
				detail:
					'Open active and past medical certificates with certified rest dates, and review itemized outstanding or settled billing statements alongside your insurance plan.'
			},
			{
				label: 'Screen censor mode & confirmed profile edits',
				detail:
					'Hide personal information and your QR code on screen with one tap using the eye toggle, and review before-and-after confirmation before saving profile updates.'
			},
			{
				label: 'Cryptographic record deletion',
				detail:
					'Permanently lock your entire medical record by deleting its encryption key from your profile so no one can open clinical notes or files again, while keeping your login and invoices.'
			}
		],
		media: {
			web: {
				label: 'Vaxx card, certificates & privacy · Web view',
				caption: 'Viewing vaccinations and active medical certificates, opening itemized billing breakdowns, and using profile privacy controls on desktop.',
				src: PATIENT_DEMO_VIDEO_URLS['patient-records-privacy'],
				filename: 'patient-09-records-privacy-web.mp4',
				duration: '0:22',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Vaccination Card & Certificates' },
					{ offsetSec: 7, timestamp: '0:07', label: 'Billing Statements & Breakdown' },
					{ offsetSec: 12.06, timestamp: '0:12', label: 'Profile & Screen Privacy Controls' }
				]
			},
			mobile: {
				label: 'Vaxx card, certificates & privacy · Mobile view',
				caption: 'Viewing the Vaccination card, opening an active medical certificate, inspecting billing breakdowns, and toggling screen privacy mode on mobile.',
				src: PATIENT_DEMO_MOBILE_VIDEO_URLS['patient-records-privacy'],
				filename: 'patient-09-records-privacy-mobile.mp4',
				duration: '0:22',
				chapters: [
					{ offsetSec: 0, timestamp: '0:00', label: 'Vaccination Card & Certificates' },
					{ offsetSec: 6.96, timestamp: '0:07', label: 'Billing Statements & Breakdown' },
					{ offsetSec: 11.96, timestamp: '0:12', label: 'Profile & Screen Privacy Controls' }
				]
			}
		}
	}
];
