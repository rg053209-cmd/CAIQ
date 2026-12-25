# CAIQ — Financial Intelligence
A decision-support MVP for fictional manufacturing MSMEs, based on AI_CA_Build_Spec.pdf. No real financial data should be entered.

## Architecture
The local development server imports independent frontend, backend, database and shared modules. A hosted build bundles the same application into a Cloudflare Worker. Google OpenID Connect authenticates verified Google accounts using server-side authorization code exchange, PKCE, state, nonce and signed ID-token validation. The local SQLite database (or hosted D1 database) stores a separate workspace per Google account. The workspace requires a server-issued session; there is no guest or simulated login. No passwords, OAuth client secrets or Google access tokens are stored in the browser.

## Folder structure

```text
CAIQ/
├── frontend/              Web interface
│   ├── index.html         HTML entry point
│   ├── style.css          Dark responsive design
│   └── app.js             UI state, navigation, API calls and languages
├── backend/               HTTP server and API
│   ├── server.mjs         Local HTTP entry point
│   ├── routes.js          Public assets and protected workspace endpoints
│   ├── http.js            JSON, response and security helpers
│   ├── assets.mjs         Reads the independent frontend files
│   └── auth/google.js     Google OAuth and session verification
├── database/              Storage layer
│   ├── sqlite.mjs         Persistent local database adapter
│   ├── memory.mjs         Temporary/test adapter
│   ├── migrations/        SQL schema (workspaces, sessions, OAuth flows)
│   └── caiq.sqlite        Generated on first local run; never commit
├── shared/
│   └── finance-engine.js  Financial validation and calculations
├── fixtures/              Synthetic demo records
├── tests/                 Automated checks
├── scripts/               Hosted build and offline preview tooling
├── .env.example           Empty credential template (copy to .env)
├── package.json           Start/build/test commands
└── README.md
```

**Data flow:** frontend → backend HTTP API → Google authentication + shared financial engine → database. Frontend and backend are served on the same origin, so existing localhost OAuth callback configuration remains valid.

## Prototype scope
- Business profile and synthetic manufacturing dataset
- CSV/JSON structured record parsing, manual review for PDF/image/XLSX metadata, deterministic arithmetic validation, duplicate confirmation
- Approved transaction summaries, trend chart, expense mix, CSV export, exact-date/amount bank reconciliation
- Evidence-linked cost alerts and owner-entered outcome tracker
- Scheme screening for ZED and MSE-GIFT using official links (source checked 25 Dec 2026; full requirements, dates and availability need review)
- Buy vs lease model with assumptions, simple payback and 30% savings downside
- English/Hindi/Marathi navigation, key explanations and financial labels
- Rule-based guide, review queue and audit events

## Build and tests
```bash
npm test
npm run test:sqlite
npm run test:hosted
```
Schema: database/migrations/0000_workspaces.sql and database/migrations/0001_google_auth.sql. SQLite applies these idempotent schema files on startup; hosted D1 applies them before deployment. The build copies them into dist/drizzle/ for hosted compatibility. The server validates state mutations, enforces identity ownership and checks optimistic version on writes.

## Limitations
Not a production accountant, advice engine or tax system. No actual OCR/LLM, live banking/GST integration, file storage, multi-user role invitations or external CA referral. Only file metadata is stored for unstructured files. Real accounts, files and customer data are not appropriate for this demo. The scheme checklist is not comprehensive or an eligibility determination. Record source IDs on synthetic transactions represent fictional source references. The financial view is a simple income/expense view; it does not model accrual accounting, cash timing, statutory statements or taxation. The scenario is undiscounted with no financing, taxes or downtime. It estimates outcomes and does not guarantee savings.

## Run on your computer (Google Sign-In)

Install Node.js 22.13 or newer for persistent SQLite storage (Node 24 LTS recommended). Unzip the project and open Terminal in the CAIQ folder. Check your Node version with `node -v`. No npm install is required; there are no external dependencies. Node 20 supports the temporary demo with `npm run dev:memory`, which loses data after restart.

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/clients) in Google Cloud Console. Create or select a project; configure your app branding and audience. Choose External for personal Gmail accounts. In Testing, add each Google account that will test the app. For broader access, move the audience to production subject to Google's requirements.
2. Create an OAuth client with application type **Web application**. Add this exact **Authorized redirect URI**:

   `http://localhost:5173/api/auth/google/callback`

3. Copy the environment template and edit the copy:

   ```bash
   cp .env.example .env
   nano .env
   ```

   Fill in the Google OAuth client ID and client secret from your Google Cloud project:

   ```dotenv
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:5173/api/auth/google/callback
   ```

   Never share or commit the client secret. Keep it in .env on your computer. Credentials and database contents from any previous ZIP are intentionally not shipped. If you previously exposed a secret, rotate it in Google Cloud Console before configuring this project.

4. Start (or restart) the server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:5173](http://localhost:5173) (not a file:// URL or the IP address). Click **Sign in with Google**, then **Continue with Google**.

The sign-in button stays disabled until credentials are configured. CAIQ accepts verified Google accounts subject to your OAuth project's audience settings. Only basic identity, profile and email permissions are requested; it does not read Gmail messages. With the default `npm run dev`, the local SQLite file `database/caiq.sqlite` is created automatically and your demo workspaces persist across restarts. Keep this file private: it contains account emails, financial records and session hashes. It is not encrypted at rest by CAIQ. `npm run dev:memory` intentionally resets. Never expose the development server publicly.

`CAIQ_Demo.html` is an offline preview of the public landing and login design only. Actual sign-in and protected features require the server.

## Hosted configuration

Run `npm run build` to generate `dist/`. Apply both D1 migrations, bind the database as DB, configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as server-side secrets, and set GOOGLE_REDIRECT_URI to your actual HTTPS callback URL. Register the exact same URI on the Google OAuth client. A persistent database and appropriate deployment/security review are required for real business data. The automated tests cover the independent local server routes, hosted bundle, in-memory and SQLite adapters, and file persistence. OAuth tests use a simulated Google provider and signed test ID tokens, not a live Google account. A live OAuth sign-in is required to verify your specific Google Cloud configuration.

## Hackathon demonstration
1. Sign in using your verified Google account, launch the workspace from the pitch introduction and open Overview; show the ₹50,000 to ₹55,000 electricity-cost alert and ₹60,000 annualised exposure.
2. Open the evidence card, explain its formula, and record an action note.
3. Switch English to Hindi or Marathi; amounts remain unchanged.
4. Upload `fixtures/sample_records.csv` and approve after validating the amounts.
5. Check the updated dashboard, bank reconciliation and scheme screening.
6. Change a buy-vs-lease simulator assumption and calculate, save and view the comparison.

## UI redesign
Original dark editorial theme: a responsive pitch-style product introduction, restrained amber palette, typography, evidence preview and a consistently restyled workspace. All financial-engine functions from the earlier prototype remain intact.
