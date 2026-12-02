export type DemoPortal = 'doctor' | 'patient';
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
				caption: 'Desktop home dashboard displaying upcoming visits, to-do checklist, latest vitals, and today’s medicine schedule.'
			},
			mobile: {
				label: 'Patient home & overview · Mobile view',
				caption: 'Mobile home screen with quick booking and reporting buttons, daily doses, and access prompts.'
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
				caption: 'Filtering clinicians, browsing available calendar dates, and booking a 30-minute time slot on desktop.'
			},
			mobile: {
				label: 'Appointment booking · Mobile view',
				caption: 'Picking a doctor, selecting clinic or at-home hours, and submitting a booking request on mobile.'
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
				caption: 'Filtering the longitudinal health timeline, opening visit details, and exporting a consultation PDF on desktop.'
			},
			mobile: {
				label: 'Complete medical timeline · Mobile view',
				caption: 'Scrolling through past consultations, imaging studies, and lab panels on mobile.'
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
				caption: 'Switching between Today’s dose schedule and full prescription orders, adding notes, and viewing script photos on desktop.'
			},
			mobile: {
				label: 'Prescriptions & daily doses · Mobile view',
				caption: 'Checking today’s dose order, reviewing prescriptions, and adding a medication note on mobile.'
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
			'Keep every follow-up action in one checklist. Upload diagnostic test PDFs, record ordered vaccinations, log structured monitoring check-ins, and compare health trends on stackable graphs.',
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
				caption: 'Uploading a test PDF, logging a monitoring check-in, and comparing synchronized stackable graphs on desktop.'
			},
			mobile: {
				label: 'To-do list & stackable graphs · Mobile view',
				caption: 'Completing daily tracking check-ins and reviewing stackable health graphs on mobile.'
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
				caption: 'Logging a symptom or outside treatment with file attachments and physician notification on desktop.'
			},
			mobile: {
				label: 'Self-reporting events · Mobile view',
				caption: 'Quickly recording a symptom or attaching a document from a phone between visits.'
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
				caption: 'Approving an access request, generating a one-time code, and toggling clinician access switches on desktop.'
			},
			mobile: {
				label: 'My physicians & access control · Mobile view',
				caption: 'Showing your profile QR code in clinic and managing clinician access switches on mobile.'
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
				caption: 'Adding a trusted person by PID or email, adjusting permission switches, and managing shared charts on desktop.'
			},
			mobile: {
				label: 'My Circle · Mobile view',
				caption: 'Switching between "I have access" and "I granted access" tabs and approving a doctor request on mobile.'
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
				caption: 'Viewing vaccination records, opening certificates and billing statements, and using profile privacy controls on desktop.'
			},
			mobile: {
				label: 'Vaxx card, certificates & privacy · Mobile view',
				caption: 'Toggling screen privacy mode, adding an outside vaccination, and checking certificates on mobile.'
			}
		}
	}
];
