# EduManage Pro — School CRM & Management System

A complete, multi-tenant School CRM & Management System powered by **React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query, Recharts**, and **Supabase (Auth, PostgreSQL, Storage, Edge Functions, Realtime)**.

## Features & Modules

- **Dashboard**: 10 real-time KPIs and 4 interactive charts (Monthly Revenue, Attendance Trend, School vs Van Fees, Outstanding Payments).
- **Student Management**: Admissions, 7-tab student profile (Personal, Parent, Attendance, School Fees, Van Fees, Payment History, Documents), private photo & document storage, bulk Excel/CSV import, Excel export, archiving.
- **Staff Management**: Directory, teaching/non-teaching roles, salary records, leave requests & approvals.
- **Class & Section Management**: Academic years, LKG–Class 12, multiple sections, class teacher assignments, subjects, and student promotions preserving historical enrollments.
- **School Fees Management**: 9 fee categories, class-wise fee structures, student fee assignments, discounts, late fees, partial payments, and pending tracking.
- **Van / Transport Management**: Drivers, vehicles (with seating capacity enforcement), routes, and student transport assignments.
- **Van Fees Management**: Separate monthly/quarterly/annual van fee tracking with duplicate-prevention generation.
- **Billing, Invoices & Payments**: School Fee, Van Fee, and Combined invoices (`INV-YYYY-000001`), idempotent payment recording (`REC-YYYY-000001`), PDF invoice/receipt downloads, print support, and refunds.
- **Student & Staff Attendance**: Daily attendance with unique constraints per person and date.
- **Examination Management**: Exams, marks entry, automatic grade calculation, and printable report cards.
- **Parent Management & Parent Portal**: Guardian linking (multi-child) and RLS-scoped parent portal.
- **Reports & Analytics**: 11 filterable report types with Excel, PDF, and Print export.
- **Notifications, Settings & User/Role Management**: Realtime announcements, school logo upload, RBAC roles, and audit logs.

---

## Installation & Environment Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure Environment Variables**
   Copy `.env.example` to `.env` and set your Supabase Project URL and public `anon` key (never use the `service_role` key in the frontend):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```

---

## Supabase Project Setup & Database Migrations

1. **Run SQL Migrations** (in order) from `supabase/migrations/`:
   - `202612150001_core_auth_rbac.sql`
   - `202612150002_academics_students_staff.sql`
   - `202612150003_fees_transport_billing.sql`
   - `202612150004_rls_and_storage.sql`
   - `202612150005_financial_rpcs.sql`
   - `supabase/seed.sql`

   Using Supabase CLI:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

2. **Storage Buckets**
   Migration `0004` provisions 7 private buckets with school-isolated RLS policies:
   `student-photos`, `staff-photos`, `student-documents`, `staff-documents`, `school-logos`, `generated-invoices`, `generated-receipts`.

3. **Deploy Edge Functions**
   ```bash
   supabase functions deploy generate-invoice
   supabase functions deploy record-payment
   supabase functions deploy generate-receipt
   supabase functions deploy process-refund
   supabase functions deploy generate-monthly-van-fees
   supabase functions deploy send-fee-reminders
   supabase functions deploy generate-financial-reports
   ```

4. **Authentication Setup**
   - Enable Email/Password authentication in Supabase Auth.
   - Add your app URL (e.g., `http://localhost:5173/reset-password`) to Redirect URLs for password reset.
   - Sign up on `/login` and complete `/onboarding` to initialize your school with LKG–Class 12, sections, departments, and fee categories.

---

## Development & Deployment Commands

```bash
# Start local development server
npm run dev

# Type-check and build for production
npm run build

# Preview production build
npm run preview
```

Deploy the `dist/` folder to Vercel, Netlify, or Cloudflare Pages with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` configured in your hosting environment.
