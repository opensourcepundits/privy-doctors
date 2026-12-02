export type DemoViewport = 'web' | 'mobile';

export interface DemoMediaSlot {
	label: string;
	caption: string;
	/** Populate with a video URL (e.g. '/videos/doctor-schedule-web.mp4') once recorded. */
	src?: string;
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

export const DOCTOR_DEMO_FEATURES: DemoFeature[] = [
	{
		id: 'schedule',
		number: '01',
		category: 'Clinic home',
		title: 'Daily Schedule & Bookings',
		icon: 'calendar_today',
		summary:
			'Start every clinic day from a single overview showing your next patient, remaining visits, and upcoming bookings across the next three weeks. Respond to booking requests without leaving the home screen.',
		highlights: [
			{
				label: 'Today & upcoming queue',
				detail:
					'The next scheduled appointment is highlighted at the top with visit reason, patient ID, and one-click chart access.'
			},
			{
				label: 'Booking approvals & rescheduling',
				detail:
					'Approve, decline with an optional patient note, or reschedule visits directly into open consultation slots.'
			},
			{
				label: 'Quick clinical actions',
				detail:
					'Launch a new consultation, check incoming referrals, scan a patient QR code, or search the patient index immediately.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Clinic home & schedule · Web view',
				caption: 'Desktop dashboard showing today’s visit queue, upcoming bookings, and inline approval controls.'
			},
			mobile: {
				label: 'Clinic home & schedule · Mobile view',
				caption: 'Mobile clinic home with quick actions, patient search bar, and collapsible booking cards.'
			}
		}
	},
	{
		id: 'patient-management',
		number: '02',
		category: 'Patient index',
		title: 'Patient Management & Onboarding',
		icon: 'group',
		summary:
			'Find any patient by name, PID, NIC, or passport number, manage everyone who has granted you chart access in My Patients, and seamlessly onboard walk-in patients who do not yet have a careOS account.',
		highlights: [
			{
				label: 'My Patients directory',
				detail:
					'Dedicated list of all patients who have shared their chart with you, searchable by name or identity document.'
			},
			{
				label: 'Walk-in patients without an account',
				detail:
					'Create a clinic chart on the spot using NIC or passport details so consultations are recorded immediately.'
			},
			{
				label: 'Unified Signup Link',
				detail:
					'Copy a one-click signup link from the chart to invite the patient later. All prior clinic visits attach automatically to their timeline.'
			},
			{
				label: 'At-a-glance clinical safety',
				detail:
					'Demographics, blood type, critical allergy alerts, and record status remain visible at the top of every chart.'
			}
		],
		media: {
			web: {
				label: 'Patient management · Web view',
				caption: 'Searching the patient index, creating a walk-in patient chart, and sharing a signup link on desktop.'
			},
			mobile: {
				label: 'Patient management · Mobile view',
				caption: 'Looking up patients and registering a new walk-in patient from a phone.'
			}
		}
	},
	{
		id: 'access-control',
		number: '03',
		category: 'Privacy & consent',
		title: 'Access Control, QR Unlock & My Circle',
		icon: 'verified_user',
		summary:
			'Every medical record is encrypted and locked by default. Searching a patient never exposes their clinical history until they, or a trusted person they appointed in My Circle, explicitly grant you access.',
		highlights: [
			{
				label: 'Access granted to people',
				detail:
					'Patients see every clinician with access and can turn access on or off at any time. Charts clearly reflect granted, pending, or revoked status.'
			},
			{
				label: 'Request, scan QR, or enter access code',
				detail:
					'Send an in-portal access request, scan the patient’s profile QR code with the built-in camera scanner, or type a one-time 24-hour access code.'
			},
			{
				label: 'My Circle delegated approval',
				detail:
					'Through My Circle, patients can authorize trusted family members or caregivers with granular toggles, including approving doctor access requests on their behalf, viewing their chart, or adding outside treatments and scans.',
				wide: true,
				note: {
					title: 'Why My Circle matters in clinic',
					body: 'When a patient cannot answer an access request themselves, such as an elderly parent, dependent, or someone in an urgent visit, a trusted member of their My Circle with "Accept doctor requests" enabled can approve your access immediately, with full audit attribution.'
				}
			}
		],
		media: {
			web: {
				label: 'Access control & My Circle · Web view',
				caption: 'Requesting access to a locked record, entering an access code, and seeing approval from the patient or their My Circle trustee.'
			},
			mobile: {
				label: 'Access control & My Circle · Mobile view',
				caption: 'Scanning a patient’s QR code with the mobile camera to unlock their chart instantaneously.'
			}
		}
	},
	{
		id: 'medical-timeline',
		number: '04',
		category: 'Longitudinal record',
		title: 'Complete Medical Timeline',
		icon: 'timeline',
		summary:
			'Review a patient’s entire medical history in one chronological timeline. Every consultation, lab panel, imaging study, procedure, vaccination, prescription, monitoring log, and patient self-report appears in context.',
		highlights: [
			{
				label: 'Unified chronological feed',
				detail:
					'See the full clinical story across clinics and specialties without hunting through disconnected folders.'
			},
			{
				label: 'Focused chart tabs',
				detail:
					'Switch smoothly between Timeline, Consults, Prescriptions, Images, Labs, and Tasks without losing your place.'
			},
			{
				label: 'Imaging & lab inspection',
				detail:
					'Open imaging studies with vessel notes, calcium scores, and report viewers, or inspect lab panels with reference-range gauges and one-click report acknowledgement.'
			},
			{
				label: 'Direct lab ordering',
				detail:
					'Place laboratory panel orders straight from the patient’s Labs tab whenever follow-up work is needed.'
			}
		],
		media: {
			web: {
				label: 'Complete medical timeline · Web view',
				caption: 'Browsing the patient’s full timeline, switching chart tabs, and inspecting lab panels and imaging studies on desktop.'
			},
			mobile: {
				label: 'Complete medical timeline · Mobile view',
				caption: 'Scrolling the longitudinal medical timeline and opening visit or imaging records on mobile.'
			}
		}
	},
	{
		id: 'consultations',
		number: '05',
		category: 'Clinical workflow',
		title: 'Consultations, Notes & Disposition',
		icon: 'stethoscope',
		summary:
			'Conduct structured In-Person or Telehealth consultations with a live session timer, rapid intake logging, clinical narrative notes, billing, and medical certificates, all finalized in a single sign-off flow.',
		highlights: [
			{
				label: 'In-Person & Telehealth sessions',
				detail:
					'Switch consultation modality with one tap; an active session banner lets you resume or cancel from anywhere in the portal.'
			},
			{
				label: 'Structured intake + narrative',
				detail:
					'Record tagged Vital Signs, Symptoms, and Observations with context alongside your free-text clinical impression.'
			},
			{
				label: 'Medical certificates',
				detail:
					'Optionally issue a medical certificate with reason, rest dates (automatically counting certified days), and certificate date.'
			},
			{
				label: 'Flexible billing & sign-off',
				detail:
					'Enter a single consultation total or an itemized breakdown of charges, give the visit a clear history title, print a summary, and authorize.'
			}
		],
		media: {
			web: {
				label: 'Consultations & disposition · Web view',
				caption: 'Two-column desktop intake workspace, live timer, medical certificate form, billing, and final authorization.'
			},
			mobile: {
				label: 'Consultations & disposition · Mobile view',
				caption: 'Logging vitals, symptoms, and finalizing a consultation step-by-step on mobile.'
			}
		}
	},
	{
		id: 'prescriptions',
		number: '06',
		category: 'Medications',
		title: 'e-Prescriptions & Written Script Photos',
		icon: 'prescriptions',
		summary:
			'Create clear, structured e-Prescriptions with dosing schedules and meal tags, or upload a photograph of a handwritten prescription directly, keeping every medication order organized and renewable.',
		highlights: [
			{
				label: 'Smart medication autocomplete',
				detail:
					'Search medicines ranked by how frequently you prescribe them, with automatic saving of new medication names.'
			},
			{
				label: 'Structured dosing & duration',
				detail:
					'Tag frequency, meal timing, and optional per-medicine or overall prescription completion dates.'
			},
			{
				label: 'Written prescription photo capture',
				detail:
					'Snap or upload a photo of a handwritten prescription instead of typing each item when speed matters.'
			},
			{
				label: 'Medication notes & one-click renewals',
				detail:
					'Review historical prescription orders, inspect prior medication notes, and transmit prescription renewals directly from the chart.'
			}
		],
		media: {
			web: {
				label: 'e-Prescriptions · Web view',
				caption: 'Adding structured medications with frequency and meal tags, or attaching a prescription photo on desktop.'
			},
			mobile: {
				label: 'e-Prescriptions · Mobile view',
				caption: 'Capturing a written prescription photo and reviewing medication schedules on mobile.'
			}
		}
	},
	{
		id: 'tasks-monitoring',
		number: '07',
		category: 'Follow-up care',
		title: 'Tasks, Vaccinations & Monitoring Graphs',
		icon: 'stacked_line_chart',
		summary:
			'Turn consultation orders into actionable patient tasks. Order prioritized diagnostic tests, administer or schedule vaccinations, and prescribe structured monitoring plans with synchronized stackable graphs.',
		highlights: [
			{
				label: 'Diagnostic test tasks',
				detail:
					'Assign priority levels to tests; each order appears on the patient’s checklist linked to the visit, and uploaded result PDFs return straight to the chart.'
			},
			{
				label: 'Vaccinations given or ordered',
				detail:
					'Record doses administered in clinic (site, lot, date, optional proof photo) onto the Vaccination Card, or queue a future dose on the patient’s to-do list.'
			},
			{
				label: 'Structured monitoring plans',
				detail:
					'Prescribe recurring tracking routines (such as blood pressure, heart rate, glucose, temperature, or symptoms) and edit plans anytime.'
			},
			{
				label: 'Stackable graphs & consultation linking',
				detail:
					'Compare multiple monitoring plans side-by-side on synchronized stackable charts, and link a patient’s self-started tracking or medicines to your completed consultations.'
			}
		],
		media: {
			web: {
				label: 'Tasks & stackable monitoring graphs · Web view',
				caption: 'Ordering diagnostics, building a monitoring plan, and comparing synchronized stackable graphs on desktop.'
			},
			mobile: {
				label: 'Tasks & stackable monitoring graphs · Mobile view',
				caption: 'Reviewing patient task completion, vaccination cards, and monitoring trends on mobile.'
			}
		}
	},
	{
		id: 'referrals',
		number: '08',
		category: 'Care coordination',
		title: 'Specialist Referrals & Colleague Network',
		icon: 'diversity_1',
		summary:
			'Coordinate seamlessly with fellow clinicians. Refer patients during a consultation from the doctor registry, manage incoming referrals by stage, and invite colleagues to join careOS.',
		highlights: [
			{
				label: 'Outgoing specialist referrals',
				detail:
					'Search the doctor registry by name, specialty, or practice and attach a clinical referral note directly inside the consultation.'
			},
			{
				label: 'Incoming referral queue',
				detail:
					'View referrals sent to you grouped by Incoming, Consultation started, and Completed, or jump in from the Start consultation dropdown.'
			},
			{
				label: 'Invite a Colleague',
				detail:
					'Generate a one-time onboarding link and share it via WhatsApp, Email, SMS, or copy-paste, with the option to rotate the link anytime.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'Referrals & colleague invites · Web view',
				caption: 'Selecting a specialist from the registry, managing incoming referrals, and inviting a colleague on desktop.'
			},
			mobile: {
				label: 'Referrals & colleague invites · Mobile view',
				caption: 'Opening an incoming referral and sharing a colleague invite via mobile share sheet.'
			}
		}
	},
	{
		id: 'history-analytics',
		number: '09',
		category: 'Practice insights',
		title: 'History, PDF Reports, Practice Data & Hours',
		icon: 'monitoring',
		summary:
			'Keep your practice organized beyond the exam room. Export formatted PDF consultation reports, review prescribing and consultation-time analytics, and configure flexible clinic and home-visit hours.',
		highlights: [
			{
				label: 'Consultation history & PDF export',
				detail:
					'Revisit any completed consultation and download a clean PDF consultation report in a single click.'
			},
			{
				label: 'Practice Data dashboard',
				detail:
					'Inspect consultation volume, most prescribed medicines with distribution bars, average visit duration, and total clinic time across selectable periods.'
			},
			{
				label: 'Clinic & at-home visitation hours',
				detail:
					'Set up to three separate time ranges per weekday for office visits and at-home visitation from your clinician profile.',
				wide: true
			}
		],
		media: {
			web: {
				label: 'History, analytics & profile hours · Web view',
				caption: 'Exporting a PDF report from History, sliding across Practice Data periods, and setting weekly hours on desktop.'
			},
			mobile: {
				label: 'History, analytics & profile hours · Mobile view',
				caption: 'Checking practice metrics, exporting visit PDFs, and editing clinic availability on mobile.'
			}
		}
	}
];
