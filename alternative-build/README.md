# Helios — AI Expense Reimbursement System

An alternative implementation of the Team F "AI Expense System" PRD, built from scratch by an AI agent overnight.

## How to Run

```bash
# From this directory (alternative-build/)
npm install
cd client && npm install && npx vite build && cd ..
npm start
```

Then open **http://localhost:3000** in your browser.

For development with hot-reload:

```bash
npm run dev
# Backend on :3000, Frontend dev server on :3001 (proxied)
```

## Demo Accounts

| Role      | Email                | Password |
|-----------|---------------------|----------|
| Employee  | alice@company.com   | pass123  |
| Employee  | bob@company.com     | pass123  |
| Approver  | carol@company.com   | pass123  |
| Finance   | dave@company.com    | pass123  |
| Admin     | admin@company.com   | pass123  |

## Implemented Flow (End-to-End Happy Path)

The complete happy path covers the full reimbursement lifecycle:

1. **Login** — User logs in with email/password on a dedicated login page
2. **Submit Expense** — Employee fills a single-screen form: amount, currency, date, category, optional description, and uploads a receipt (JPEG/PNG/PDF, max 10 MB)
3. **View My Requests** — Employee sees all their requests with status filtering (Submitted, Approved, Rejected, Finance Reviewed, Paid)
4. **Approver Reviews** — Manager/Approver sees pending requests, can approve or reject (rejection requires a comment)
5. **Finance Review** — Finance team reviews approved requests and marks as "Finance Reviewed"
6. **ERP XML Generation** — Finance downloads a structured XML journal entry for the ERP system
7. **Mark as Paid** — Finance marks the request as Paid with an optional payment reference
8. **CSV Export** — Finance can export all requests as CSV

## Tech Stack

- **Frontend:** React 18 + React Router 6, built with Vite
- **Backend:** Node.js + Express 4
- **Database:** SQLite via better-sqlite3
- **File uploads:** Multer (receipts stored on disk)
- **Auth:** Simple token-based (token = `token-{userId}`)

## Key Design Decisions

1. **Single-screen submit form** — Per PRD FR-04, no multi-step wizard. All fields on one page with clear labels.
2. **Business-friendly language** — Avoided accounting jargon throughout. Categories use plain terms (Travel, Meals & Entertainment, etc.).
3. **Role-based navigation** — Nav items adapt to the user's role. Employees see Submit + My Requests; Approvers also see Approvals; Finance sees Finance Review.
4. **SQLite for simplicity** — Zero-config database that ships with the app. Suitable for demo and small deployments.
5. **Server-rendered frontend** — Production build is served by Express, so one `npm start` runs everything on port 3000.
6. **Status timeline** — Request detail page shows a visual timeline of the request's lifecycle progress.
7. **Receipt validation** — Server-side file type and size validation. Only JPEG, PNG, PDF accepted; max 10 MB.
8. **ERP XML format** — Generates double-entry journal XML with account codes mapped from expense categories.

## Architecture

```
alternative-build/
├── server/
│   ├── index.js          # Express app entry point
│   ├── db.js             # SQLite schema & connection
│   ├── seed.js           # Demo user seeding
│   └── routes/
│       ├── auth.js       # Login endpoint
│       ├── requests.js   # CRUD + workflow (submit, approve, reject, finance review, XML, pay)
│       └── users.js      # User listing (admin only)
├── client/
│   ├── src/
│   │   ├── App.jsx       # Router + nav + auth state
│   │   ├── api.js        # API client (all fetch calls)
│   │   ├── styles.css    # Full CSS design system
│   │   └── pages/
│   │       ├── LoginPage.jsx
│   │       ├── SubmitPage.jsx
│   │       ├── MyRequestsPage.jsx
│   │       ├── RequestDetailPage.jsx
│   │       ├── ApprovalPage.jsx
│   │       └── FinancePage.jsx
│   └── index.html
├── data/                 # SQLite database (auto-created)
├── uploads/              # Receipt files
└── package.json
```

## What Would Be Built Next

With more time, the following would be added (ordered by PRD priority):

1. **Multi-language (i18n)** — FR-19: Language selection, translated labels and status text
2. **Cash advance flow** — FR-21: Request advance, approve, offset against reimbursements
3. **Budget system integration** — FR-23/FR-27: Show budget visibility, approver budget highlighting
4. **AI email + dialog form** — FR-16/FR-20: AI-powered expense type suggestion and form generation
5. **Country/department field configuration** — FR-26: Displayed-fields table driving per-role/country/dept field visibility
6. **SSO authentication** — FR-01: Proper OAuth/SSO integration instead of simple token
7. **Vendor payment flow** — FR-25: Separate vendor payment submission and approval
8. **Notifications** — FR-29: In-app and email notifications for status changes
9. **OCR receipt parsing** — FR-30: Auto-extract amount/date/vendor from uploaded receipts
10. **Audit logging** — Detailed who-did-what-when audit trail
