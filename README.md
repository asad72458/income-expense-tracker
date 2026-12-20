# Biryani House — Shop & Catering Management System

A mobile-first shop & catering management web app built for Pakistani biryani and catering businesses to manage daily counter sales, degh bookings, customer ledgers, expenses, staff payroll, and real-time **Cash, Bank, EasyPaisa, and JazzCash** account balances.

---

## Visual Preview

### Desktop Dashboard
![Desktop Dashboard](docs/screenshots/dashboard-desktop.png)

### Mobile App Experience
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/dashboard-mobile.png" alt="Mobile Home Dashboard" width="320" />
      <br />
      <sub><strong>Mobile Home &amp; Account Balances</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/bookings-mobile.png" alt="Mobile Catering Bookings" width="320" />
      <br />
      <sub><strong>Catering Bookings &amp; Payments</strong></sub>
    </td>
  </tr>
</table>

---

## Key Features

- **Multi-Account Tracking**: Track opening, inflows, outflows, and live closing balances across **Cash**, **Bank**, **EasyPaisa**, and **JazzCash**.
- **Catering & Degh Bookings**: Create bookings with custom order titles (Biryani, Korma, Pulao, etc.), delivery date/time, advance payments, partial settlements, and completion tracking.
- **Customer Directory & Auto-Ledgers**: Automatic running balances, order history, and payment records per customer.
- **Daily Counter Sales**: Record daily shop sales with per-channel payment breakdowns and duplicate-date protection.
- **Expenses & Categorization**: Track business vs. home/personal expenses so shop operating profit stays accurate while cash-in-hand stays reconciled.
- **Staff Attendance & Payroll**: Supports both daily-wage workers and monthly-salary staff with attendance marking and salary payouts.
- **Financial Reports & Backup**: Date-filtered Profit & Loss, account reconciliation reports, JSON backup/restore, and one-click reset to zero.
- **Cloud Persistence**: Syncs automatically with **Neon PostgreSQL** via Vercel Serverless API routes, with seamless local storage fallback for offline/local preview.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend / API**: Vercel Serverless Functions (`api/state.ts`, `api/health.ts`) + Express local dev server (`server.ts`)
- **Database**: Neon Serverless PostgreSQL (`@neondatabase/serverless`)
- **Testing**: Node built-in test runner (`tsx --test`)

---

## Environment Variables

Copy `.env.example` to `.env` and configure the variables below:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** (for cloud sync) | Neon PostgreSQL connection string (`postgresql://USER:PASSWORD@HOST/DB?sslmode=require`). Without it, the app falls back to browser `localStorage`. |
| `PORT` | Optional (local only) | Port for the local Express server (`server.ts`). Defaults to `3000`. Not needed on Vercel. |

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Add your Neon DATABASE_URL inside .env

# 3. Start local development server (Frontend + API on http://localhost:3000)
npm run dev
```

### Useful Commands

```bash
npm test          # Run unit tests for finance calculations & API payload validation
npm run lint      # Run TypeScript type checking (tsc --noEmit)
npm run build     # Build production bundle into dist/
npm start         # Run production Node server locally
```

---

## Deploying to Vercel + Neon

1. Push this repository to GitHub.
2. Create a free PostgreSQL database on [Neon](https://neon.tech) and copy the pooled connection string.
3. Import the GitHub repository into [Vercel](https://vercel.com):
   - Framework Preset: **Vite** (configured automatically via `vercel.json`)
   - Add Environment Variable: `DATABASE_URL` = your Neon connection string
4. Deploy! The `workspace_state` table (defined in `db/schema.sql`) is created automatically on the first API request, and `/api/health` confirms database connectivity.

---

## Project Structure

```text
├── api/                  # Vercel Serverless API routes (Neon PostgreSQL)
│   ├── _lib/             # DB client & strict state validator + unit tests
│   ├── health.ts         # GET /api/health
│   └── state.ts          # GET & PUT /api/state
├── db/
│   └── schema.sql        # Neon PostgreSQL schema reference
├── docs/screenshots/     # App screenshots used in README
├── public/               # Static assets & official payment logos
├── src/
│   ├── components/       # AppShell, Modal, QuickModals, BrandIcons
│   ├── context/          # StoreContext (state, Neon sync, localStorage fallback)
│   ├── data/             # Initial demo seed data
│   ├── pages/            # Dashboard, Bookings, Customers, DailySales, Expenses, Staff, Reports, Settings
│   ├── types/            # Shared TypeScript domain models
│   └── utils/            # Exact paisa math, financial metrics, ledgers + unit tests
├── server.ts             # Local dev/production Express server
├── vercel.json           # Vercel build, security headers & SPA rewrites
└── .env.example          # Environment variable template
```
