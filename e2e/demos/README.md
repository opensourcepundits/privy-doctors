# Re-recording the careOS demos

These Playwright scripts walk the local clinic with the seeded fictional charts. They record one video per scenario. When a doctor and a patient (or two doctors) both take part, the script opens two browsers at once and joins the recordings side by side.

Nothing here uses a production database, a real secret, or a real patient. Passwords below are the ones `scripts/seed.mjs` writes for the demo clinic.

## Before you record

1. Install packages, including Playwright, and the Chromium build it drives:

   ```sh
   npm install
   npx playwright install chromium
   ```

2. Start Postgres and load the demo clinic. With Docker:

   ```sh
   cp .env.example .env
   npm run db:start
   npm run db:setup
   ```

   `npm run db:setup` wipes the local `public` schema and seeds it again. Run it before a clean recording so earlier demos are not still on the charts. The seed script refuses any `DATABASE_URL` that is not on localhost.

3. Start the app and leave it running:

   ```sh
   npm run dev
   ```

4. Record. The app must already be on port 5173. Override the address with `DEMO_BASE_URL` if it is not.

   ```sh
   npm run demos
   ```

   One scenario:

   ```sh
   npx playwright test -c e2e/demos/playwright.config.ts e2e/demos/01-qr-instant-access.spec.ts
   ```

Finished MP4 files are written to `/opt/cursor/artifacts` when that directory exists, and always copied to `e2e/demos/output/final/`. Raw WebM files stay in `e2e/demos/output/raw/`. Those folders are gitignored.

Screenshots of key moments are saved next to the videos when `DEMO_ARTIFACTS` is set. It defaults to `/opt/cursor/artifacts`.

## What the camera is

This machine has no webcam. `global-setup.ts` reads Noor Yadallee's record token from the local database, draws that exact `careos:` QR, and turns it into a short video. Chromium is launched with `--use-fake-device-for-media-stream` and `--use-file-for-fake-video-capture`, so **Start scanning** sees that QR. The patient profile shows the same code. If the reader does not accept the frame, the doctor types the one-time access code the patient generated, and the notes file records that.

Sample upload files are also created there: `output/demo-chest.png` (a labelled fictional image) and `output/demo-lab.pdf`.

## Accounts

| Who | Email | Password |
| --- | --- | --- |
| Dr. Irfan Ameerudden | `irfan.ameerudden@clinica.privata` | `clinic-demo` |
| Dr. Sarah Jensen | `sarah.jensen@clinica.privata` | `clinic-demo` |
| Noor Yadallee | `noor.yadallee@clinica.privata` | `clinic-demo` |
| Dr. Test Account (no prior access to Noor) | `test.doctor@clinica.privata` | `testdoctor` |

The walk-in in scenario 3 is Amina Laurent, NIC `X849100217`, and the new login is `amina.laurent.demo@clinica.privata` / `clinic-demo`.

## Scenarios

| File | Video |
| --- | --- |
| `01-qr-instant-access.spec.ts` | Patient shows the QR and an access code. A doctor who could not open the chart scans it, or types the code, and the record opens. |
| `02-consult-with-account.spec.ts` | Doctor starts a consult with Noor, who is signed in on her own portal. |
| `03-consult-without-account.spec.ts` | Walk-in with no account. After the visit is signed, she opens the signup link and the consult is on her timeline. |
| `04-sample-consult.spec.ts` | Vitals, a symptom, an observation, notes, an ECG order, a dose given, and a dose ordered for later. |
| `05-billing.spec.ts` | One lump-sum bill, then a second visit with three itemised charges. The patient opens Statements after each. |
| `06-referral.spec.ts` | Dr. Irfan refers Noor to Dr. Sarah. Sarah starts the consult from Incoming referrals. |
| `07-availability.spec.ts` | Saturday 9–11, 13–15 and 18–21, then Sunday 9–17. |
| `08-appointments.spec.ts` | Patient books, doctor approves, patient moves the visit, doctor declines it. |
| `09-patient-uploads.spec.ts` | Patient files a PDF and an image and tells Dr. Irfan. He opens them from the chart. |

Run them in filename order on a freshly seeded database. Later scenes reuse the consult or the hours the earlier scenes left behind.

## Pace and layout

`slowMo` is 160ms between clicks and navigations. Text fields are filled in one step, so each recording is short. Each browser is about 1120×820 (1280×800 when only one person is on screen). Side-by-side videos get a dark label bar, via ffmpeg `hstack`, when a font such as Liberation Sans is installed.

## Product limits the recordings do not invent

- Signing a consult requires a bill. Scenes that sign a visit enter one. Scene 5 compares a single total with an itemised list. The statement itself is always titled "Clinic consultation". The name typed at sign-off is the consultation title on the chart. A single total is stored as one line, "Consultation". Itemised mode lists each charge.
- Appointments can be requested, approved, rescheduled, and declined. There is no separate Cancel button, and a patient cannot cancel from the portal. Scene 8 uses Decline.
- Referral alerts go to clinicians who have a login. Dr. Sarah is used for that reason.
