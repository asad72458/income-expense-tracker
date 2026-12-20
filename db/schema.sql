-- Biryani House Shop & Catering Management System
-- Normalized Relational Neon PostgreSQL Schema

CREATE TABLE IF NOT EXISTS business_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  business_name TEXT NOT NULL DEFAULT 'Biryani House',
  tagline TEXT NOT NULL DEFAULT 'Taste Beyond Time',
  owner_name TEXT NOT NULL DEFAULT 'Khubaib Shah',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'PKR',
  date_format TEXT NOT NULL DEFAULT 'DD MMM YYYY',
  opening_cash NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  opening_cash_bal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_cash_bal >= 0),
  opening_bank_bal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_bank_bal >= 0),
  opening_easypaisa_bal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_easypaisa_bal >= 0),
  opening_jazzcash_bal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (opening_jazzcash_bal >= 0),
  reference_date TEXT NOT NULL DEFAULT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD'),
  payment_methods JSONB NOT NULL DEFAULT '["Cash","Bank","EasyPaisa","JazzCash"]'::jsonb,
  expense_categories JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_name ON customers (full_name);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers (phone);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_address TEXT NOT NULL DEFAULT '',
  booking_date TEXT NOT NULL,
  event_date TEXT NOT NULL,
  payment_due_date TEXT,
  delivery_time TEXT NOT NULL DEFAULT '',
  order_title TEXT,
  degh_quantity INTEGER NOT NULL DEFAULT 1 CHECK (degh_quantity > 0),
  price_per_degh NUMERIC(14, 2),
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'pending_advance',
  fulfilment_status TEXT NOT NULL DEFAULT 'upcoming',
  notes TEXT NOT NULL DEFAULT '',
  completed_date TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_event_date ON bookings (event_date);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (fulfilment_status, payment_status);

CREATE TABLE IF NOT EXISTS booking_payments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  payment_date TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_payments_booking_id ON booking_payments (booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_payments_customer_id ON booking_payments (customer_id);
CREATE INDEX IF NOT EXISTS idx_booking_payments_date ON booking_payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS daily_sales (
  id TEXT PRIMARY KEY,
  sale_date TEXT NOT NULL,
  total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
  cash_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (cash_amount >= 0),
  bank_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (bank_amount >= 0),
  easypaisa_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (easypaisa_amount >= 0),
  jazzcash_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (jazzcash_amount >= 0),
  has_breakdown BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  audit_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_sales_date ON daily_sales (sale_date DESC);

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  employment_type TEXT NOT NULL DEFAULT 'daily_wage',
  rate_amount NUMERIC(14, 2) NOT NULL CHECK (rate_amount >= 0),
  joining_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_type ON staff (employment_type);

CREATE TABLE IF NOT EXISTS staff_attendance (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,
  present BOOLEAN NOT NULL DEFAULT TRUE,
  daily_wage_snapshot NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (daily_wage_snapshot >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (staff_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_date ON staff_attendance (attendance_date DESC);

CREATE TABLE IF NOT EXISTS staff_payments (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  payment_date TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  salary_month TEXT,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_payments_staff_id ON staff_payments (staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_payments_date ON staff_payments (payment_date DESC);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  expense_date TEXT NOT NULL,
  main_category TEXT NOT NULL,
  sub_category TEXT NOT NULL DEFAULT '',
  classification TEXT NOT NULL DEFAULT 'business',
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  linked_staff_payment_id TEXT REFERENCES staff_payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses (main_category, classification);
CREATE INDEX IF NOT EXISTS idx_expenses_staff_payment ON expenses (linked_staff_payment_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs (timestamp DESC);
