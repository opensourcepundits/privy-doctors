# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Private-practice physicians (general practitioners and referred specialists):** Manage daily clinic schedules, scan patient QR codes or look up charts, request consent-gated chart access, run consultations with timers, prescribe medications, place lab/imaging/diagnostic orders, send referrals, build monitoring plans, issue medical certificates, and review practice analytics across desktop and mobile devices.
- **Patients (and delegated family/caregivers via My Circle):** Book and reschedule appointments, follow daily medication schedules and monitoring check-ins, complete diagnostic/vaccination to-do items and upload result PDFs, self-report symptoms or OTC supplements, view labs/imaging/billing/certificates, and control which clinicians can open their medical record.

## Product Purpose

careOS is a dual-portal private-practice healthcare web application (PWA) that unifies clinician workflows and patient self-management around a single shared, patient-owned medical record. Success means busy clinicians can move smoothly from schedule to consent-verified chart to signed consultation/orders/bill, while patients — including older or stressed patients on phones — can reliably understand their care plan, complete follow-ups, and stay in clear control of record privacy.

## Positioning

Patient-owned, consent-gated medical records shared across private-practice GPs and referred specialists in one record, featuring one-time QR/access-code grants, per-doctor access approvals, delegated caregiver approvals through My Circle, encrypted chart storage, and cryptographic record deletion ("shredding"), all packaged in an offline-capable web PWA.

## Operating Context

- **Two equal-priority portals sharing one record:** Doctor portal (`/doctor/*`) and Patient portal (`/patient/*`), plus authentication (`/login`, `/doctors/login`, `/register`, `/join/*`) and interactive feature walkthrough (`/demo`).
- **Dual-device clinical & home reality:** Mobile-first phone usage in clinic rooms and at home (including QR scanning, prescription photo capture, and offline PWA sync) alongside full desktop clinic workflows for charting, ordering, analytics, and imaging review.
- **High-stakes clinical & privacy rituals:** Consent approvals before opening charts, active consultation sessions with resume/cancel safety, signing visits that generate prescriptions (`RX-`) and bills (`INV-`), delegated My Circle viewing, and irreversible record shredding.

## Capabilities and Constraints

- **Clinical identifiers and printable records:** Must preserve exact generated clinical codes (`PID-`, `CON-`, `ORD-`, `TSK-`, `LAB-`, `RX-`, `OTC-SELF`, `INV-`, 8-character access codes, 48-hex record tokens) and accurate printable PDFs, prescriptions, and medical certificates.
- **Privacy and consent transparency:** Must keep patient control over chart access, My Circle delegation, doctor preview banners, and record deletion unmistakable and trustworthy.
- **Offline PWA support:** Service worker caching, offline manifest sync, and clear online/offline status handling across both portals.
- **Existing stack:** SvelteKit 3, Svelte 5 (Runes), Tailwind CSS v4, TypeScript, Drizzle ORM / PostgreSQL (local Docker or Neon), Vercel adapter.
- **Demo/seeded clinic environment:** Seeded clinic day (`17 November 2024`) with GP, cardiologist, and patient test accounts; walkthrough (`/demo`) currently holds placeholder spaces for unreleased walkthrough videos.

## Brand Commitments

- **Product name:** `careOS` (repository: `privy_doctors`).
- **Portal separation:** Distinct Doctor (`Clinic`) and Patient (`Patient portal`) identities sharing one clinical record platform, while keeping both unmistakably part of careOS.

## Evidence on Hand

- Full SvelteKit implementation across `src/routes/doctor/*`, `src/routes/patient/*`, `src/routes/demo/*`, auth routes, and `src/lib/components/*`.
- Seeded demo clinical data (`scripts/seed.mjs`, `src/lib/server/schema.sql`) and PWA icons/manifest (`static/manifest.webmanifest`).
- Walkthrough video slots on `/demo` (`src/lib/demo-features.ts`) do not yet have recorded videos attached; future work must not fabricate testimonials, clinical endorsements, compliance certifications, or fake media.

## Product Principles

1. **Patient agency over privacy is first-class:** Consent grants, access codes, My Circle delegation, and record shredding must be legible, calm, and unambiguous at every step.
2. **Dual-audience clarity without compromise:** Clinicians need high-speed scanability during clinic hours; patients need calm, jargon-free guidance when unwell or stressed.
3. **Clinical accuracy over ornament:** Generated clinical codes, dosage schedules, timestamps, vitals, and printable PDFs/certificates must remain exact, tabular, and verifiable.
4. **Seamless mobile-to-desktop continuity:** Core actions (consultation, QR scan, booking, dose tracking, result uploads) must work reliably one-handed on phones and efficiently on wide clinic screens, including under flaky connectivity.

## Accessibility & Inclusion

- **Target standard:** WCAG 2.1 AA minimum across both portals and auth flows.
- **User needs:** Clear readability, strong contrast, forgiving touch targets, full keyboard navigability, and low cognitive load for older or stressed patients as well as time-pressured clinicians.
