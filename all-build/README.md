# Helios — AI Expense Reimbursement System (Combined Build)

A combined implementation merging **Receipt Auto-Classification (OCR)** and **Expense Reimbursement Workflow** into a single unified application.

## How to Run

```bash
# From this directory (all-build/)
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

## Combined Features (End-to-End Happy Path)

This build combines **two projects** into a single unified app:

### From Project 1 — Receipt Auto-Classification
1. **Receipt Scanner** — Upload receipt/invoice images (click, drag, or paste)
2. **OCR Recognition** — Baidu OCR automatically extracts text from receipts
3. **Smart Parsing** — Extracts structured fields: amount, date, merchant, item/description, invoice number
4. **AI Category Recommendation** — Automatically recommends expense category based on OCR text and invoice type rules
5. **Pre-fill List Export** — Generate tab-separated text for Excel/bulk import

### From Project 2 — Expense Reimbursement Workflow
6. **Login** — User authenticates with email/password
7. **Submit Expense** — Single-screen form with all fields, receipt upload required
8. **Pre-fill from Scanner** — Receipt Scanner results auto-fill the submit form
9. **View My Requests** — Employee sees all requests with status filtering
10. **Approver Review** — Manager approves or rejects (rejection requires comment)
11. **Finance Review** — Finance team reviews approved requests
12. **ERP XML Generation** — Structured double-entry journal XML for ERP systems
13. **Mark as Paid** — Finance marks requests as paid with optional payment reference
14. **CSV Export** — Bulk export of all requests

### The Combined Flow
```
Upload Receipt → OCR → Auto-classify → Pre-fill Submit Form → Submit → 
Approve → Finance Review → ERP XML → Mark Paid
```

## Tech Stack

- **Frontend:** React 18 + React Router 6, built with Vite
- **Backend:** Node.js + Express 4
- **Database:** SQLite via better-sqlite3
- **OCR:** Baidu OCR API (server-side proxy)
- **File uploads:** Multer (receipts stored on disk)
- **Auth:** Simple token-based (token = `token-{userId}`)

## Architecture

```
all-build/
├── server/
│   ├── index.js          # Express app entry point
│   ├── db.js             # SQLite schema & connection
│   ├── seed.js           # Demo user seeding
│   └── routes/
│       ├── auth.js       # Login endpoint
│       ├── requests.js   # CRUD + workflow
│       ├── users.js      # User listing (admin)
│       └── ocr.js        # Baidu OCR proxy (NEW)
├── client/
│   ├── src/
│   │   ├── App.jsx       # Router + nav + auth
│   │   ├── api.js        # API client (all fetch calls)
│   │   ├── receiptUtils.js  # OCR parsing + classification (NEW)
│   │   ├── styles.css    # Full CSS design system
│   │   └── pages/
│   │       ├── LoginPage.jsx
│   │       ├── ReceiptScanPage.jsx  # Receipt OCR + classify (NEW)
│   │       ├── SubmitPage.jsx       # Now accepts pre-fill from scanner
│   │       ├── MyRequestsPage.jsx
│   │       ├── RequestDetailPage.jsx
│   │       ├── ApprovalPage.jsx
│   │       └── FinancePage.jsx
│   └── index.html
├── data/                 # SQLite database (auto-created)
├── uploads/              # Receipt files
└── package.json
```

## Key Integration Points

1. **Receipt Scanner → Submit Form**: After OCR recognition and classification, clicking "Submit First Receipt to Helios" navigates to the Submit page with all fields pre-filled (amount, date, category, description).
2. **OCR Backend**: The Express server proxies Baidu OCR requests at `/api/ocr`, handling token management and response parsing.
3. **Expense Type Mapping**: Business-friendly category names (Travel, Meals & Entertainment, etc.) map to both the OCR classification engine and the reimbursement workflow categories.
