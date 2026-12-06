export type PushCategory =
	| 'tasks_assigned'
	| 'appointment_requested'
	| 'appointment_approved'
	| 'appointment_cancelled'
	| 'chart_access_requested'
	| 'invoice_issued'
	| 'consultation_finalized'
	| 'chart_access_approved'
	| 'self_report_alert'
	| 'colleague_joined';

export type NotificationPreferences = {
	push_enabled: boolean;
	tasks_assigned: boolean;
	appointment_requested: boolean;
	appointment_approved: boolean;
	appointment_cancelled: boolean;
	chart_access_requested: boolean;
	invoice_issued: boolean;
	consultation_finalized: boolean;
	chart_access_approved: boolean;
	self_report_alert: boolean;
	colleague_joined: boolean;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
	push_enabled: true,
	tasks_assigned: true,
	appointment_requested: true,
	appointment_approved: true,
	appointment_cancelled: true,
	chart_access_requested: true,
	invoice_issued: true,
	consultation_finalized: true,
	chart_access_approved: true,
	self_report_alert: true,
	colleague_joined: true
};

export type PushSettingsState = {
	configured: boolean;
	publicKey: string | null;
	preferences: NotificationPreferences;
	deviceCount: number;
	tablesReady: boolean;
};

export type NotificationPreferenceOption = {
	key: PushCategory;
	label: string;
	description: string;
};

export const PATIENT_NOTIFICATION_OPTIONS: readonly NotificationPreferenceOption[] = [
	{
		key: 'tasks_assigned',
		label: 'Tasks given out',
		description: 'Diagnostic tests, vaccinations, and tracking plans assigned to your to-do list.'
	},
	{
		key: 'appointment_approved',
		label: 'Appointments approved',
		description: 'When a clinician approves or reschedules your visit.'
	},
	{
		key: 'appointment_cancelled',
		label: 'Appointments cancelled',
		description: 'When a clinician declines or cancels a visit.'
	},
	{
		key: 'chart_access_requested',
		label: 'Chart access requests',
		description: 'When a clinician requests permission to open your medical record.'
	},
	{
		key: 'consultation_finalized',
		label: 'Consultation finalized',
		description: 'When a clinician signs your consultation summary, prescriptions, or certificate.'
	},
	{
		key: 'invoice_issued',
		label: 'New invoice issued',
		description: 'When a new billing statement is issued after a consultation.'
	}
] as const;

export const DOCTOR_NOTIFICATION_OPTIONS: readonly NotificationPreferenceOption[] = [
	{
		key: 'appointment_requested',
		label: 'Appointments sent',
		description: 'When a patient sends a new clinic or at-home visit request.'
	},
	{
		key: 'appointment_approved',
		label: 'Appointments confirmed',
		description: 'When a patient confirms an upcoming visit.'
	},
	{
		key: 'appointment_cancelled',
		label: 'Appointments cancelled or moved',
		description: 'When a patient cancels or reschedules a visit.'
	},
	{
		key: 'chart_access_approved',
		label: 'Chart access approved',
		description: 'When a patient or delegate allows access to their medical record.'
	},
	{
		key: 'self_report_alert',
		label: 'Patient self-report alerts',
		description: 'When a patient flags a self-reported symptom or update for your review.'
	},
	{
		key: 'colleague_joined',
		label: 'Colleague joined from invite',
		description: 'When an invited colleague creates their careOS clinician account.'
	}
] as const;
