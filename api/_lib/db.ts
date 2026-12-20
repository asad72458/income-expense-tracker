import { neon } from '@neondatabase/serverless';
import type {
  AppState,
  AuditLog,
  Booking,
  BookingPayment,
  BusinessSettings,
  Customer,
  DailySale,
  Expense,
  StaffAttendance,
  StaffMember,
  StaffPayment,
} from '../../src/types/domain.ts';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_SETTINGS } from '../../src/types/domain.ts';
import { getTodayLocalIsoDate } from '../../src/utils/finance.ts';

let schemaReadyPromise: Promise<void> | null = null;

function getDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!url.startsWith('postgres://') && !url.startsWith('postgresql://')) {
    return null;
  }
  return url;
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl() !== null;
}

export function getSqlClient() {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('DATABASE_URL is not configured.');
  }
  return neon(url);
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return typeof val === 'string' ? val : new Date().toISOString();
}

function toNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    const sql = getSqlClient();
    schemaReadyPromise = (async () => {
      await sql`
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
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS customers (
          id TEXT PRIMARY KEY,
          full_name TEXT NOT NULL,
          phone TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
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
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS booking_payments (
          id TEXT PRIMARY KEY,
          booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
          customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
          payment_date TEXT NOT NULL,
          amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
          payment_method TEXT NOT NULL DEFAULT 'Cash',
          description TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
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
        )
      `;
      await sql`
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
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS staff_attendance (
          id TEXT PRIMARY KEY,
          staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
          attendance_date TEXT NOT NULL,
          present BOOLEAN NOT NULL DEFAULT TRUE,
          daily_wage_snapshot NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (daily_wage_snapshot >= 0),
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (staff_id, attendance_date)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS staff_payments (
          id TEXT PRIMARY KEY,
          staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
          payment_date TEXT NOT NULL,
          amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
          payment_method TEXT NOT NULL DEFAULT 'Cash',
          salary_month TEXT,
          description TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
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
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          entity_type TEXT NOT NULL,
          entity_id TEXT NOT NULL,
          action TEXT NOT NULL,
          title TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT ''
        )
      `;
      await sql`
        INSERT INTO business_settings (
          id, business_name, tagline, owner_name, phone, address, currency, date_format,
          opening_cash, opening_cash_bal, opening_bank_bal, opening_easypaisa_bal, opening_jazzcash_bal,
          reference_date, payment_methods, expense_categories
        )
        VALUES (
          'default',
          ${DEFAULT_SETTINGS.businessName},
          ${DEFAULT_SETTINGS.tagline},
          ${DEFAULT_SETTINGS.ownerName},
          ${DEFAULT_SETTINGS.phone},
          ${DEFAULT_SETTINGS.address},
          'PKR',
          ${DEFAULT_SETTINGS.dateFormat},
          0, 0, 0, 0, 0,
          ${getTodayLocalIsoDate()},
          ${JSON.stringify(DEFAULT_SETTINGS.paymentMethods)}::jsonb,
          ${JSON.stringify(DEFAULT_EXPENSE_CATEGORIES)}::jsonb
        )
        ON CONFLICT (id) DO NOTHING
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function pingDatabase(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const sql = getSqlClient();
  await sql`SELECT 1 AS ok`;
  return true;
}

// --- ROW MAPPERS ---
export function mapSettingsRow(row: Record<string, unknown> | undefined): BusinessSettings {
  if (!row) {
    return { ...DEFAULT_SETTINGS, referenceDate: getTodayLocalIsoDate() };
  }
  const cats = (row.expense_categories as BusinessSettings['expenseCategories']) || DEFAULT_EXPENSE_CATEGORIES;
  const methods = Array.isArray(row.payment_methods) && row.payment_methods.length > 0
    ? (row.payment_methods as string[])
    : ['Cash', 'Bank', 'EasyPaisa', 'JazzCash'];

  return {
    businessName: String(row.business_name || DEFAULT_SETTINGS.businessName),
    tagline: String(row.tagline ?? DEFAULT_SETTINGS.tagline),
    ownerName: String(row.owner_name ?? DEFAULT_SETTINGS.ownerName),
    phone: String(row.phone ?? ''),
    address: String(row.address ?? ''),
    currency: 'PKR',
    dateFormat: (row.date_format as BusinessSettings['dateFormat']) || 'DD MMM YYYY',
    openingCash: toNum(row.opening_cash),
    openingBalances: {
      cash: toNum(row.opening_cash_bal),
      bank: toNum(row.opening_bank_bal),
      easypaisa: toNum(row.opening_easypaisa_bal),
      jazzcash: toNum(row.opening_jazzcash_bal),
    },
    referenceDate: getTodayLocalIsoDate(),
    paymentMethods: methods,
    expenseCategories: {
      shop: cats.shop || DEFAULT_EXPENSE_CATEGORIES.shop,
      raw_materials: cats.raw_materials || DEFAULT_EXPENSE_CATEGORIES.raw_materials,
      staff: cats.staff || DEFAULT_EXPENSE_CATEGORIES.staff,
      home: cats.home || DEFAULT_EXPENSE_CATEGORIES.home,
      personal: cats.personal || DEFAULT_EXPENSE_CATEGORIES.personal,
    },
  };
}

export function mapCustomerRow(r: Record<string, unknown>): Customer {
  return {
    id: String(r.id),
    fullName: String(r.full_name),
    phone: String(r.phone),
    address: String(r.address || ''),
    notes: String(r.notes || ''),
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export function mapBookingRow(r: Record<string, unknown>): Booking {
  return {
    id: String(r.id),
    customerId: String(r.customer_id),
    customerName: String(r.customer_name),
    customerPhone: String(r.customer_phone),
    customerAddress: String(r.customer_address || ''),
    bookingDate: String(r.booking_date),
    eventDate: String(r.event_date),
    paymentDueDate: r.payment_due_date ? String(r.payment_due_date) : null,
    deliveryTime: String(r.delivery_time || ''),
    orderTitle: r.order_title ? String(r.order_title) : undefined,
    deghQuantity: Number(r.degh_quantity) || 1,
    pricePerDegh: r.price_per_degh !== null && r.price_per_degh !== undefined ? toNum(r.price_per_degh) : null,
    totalAmount: toNum(r.total_amount),
    paymentStatus: r.payment_status as Booking['paymentStatus'],
    fulfilmentStatus: r.fulfilment_status as Booking['fulfilmentStatus'],
    notes: String(r.notes || ''),
    completedDate: r.completed_date ? String(r.completed_date) : null,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export function mapBookingPaymentRow(r: Record<string, unknown>): BookingPayment {
  return {
    id: String(r.id),
    bookingId: String(r.booking_id),
    customerId: String(r.customer_id),
    paymentDate: String(r.payment_date),
    amount: toNum(r.amount),
    paymentMethod: String(r.payment_method || 'Cash'),
    description: String(r.description || ''),
    createdAt: toIso(r.created_at),
  };
}

export function mapDailySaleRow(r: Record<string, unknown>): DailySale {
  const hasBreakdown = Boolean(r.has_breakdown);
  return {
    id: String(r.id),
    saleDate: String(r.sale_date),
    totalAmount: toNum(r.total_amount),
    paymentBreakdown: hasBreakdown
      ? {
          cash: toNum(r.cash_amount),
          bank: toNum(r.bank_amount),
          easypaisa: toNum(r.easypaisa_amount),
          jazzcash: toNum(r.jazzcash_amount),
        }
      : undefined,
    notes: String(r.notes || ''),
    auditHistory: Array.isArray(r.audit_history) ? (r.audit_history as DailySale['auditHistory']) : [],
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export function mapExpenseRow(r: Record<string, unknown>): Expense {
  return {
    id: String(r.id),
    expenseDate: String(r.expense_date),
    mainCategory: r.main_category as Expense['mainCategory'],
    subCategory: String(r.sub_category || ''),
    classification: r.classification as Expense['classification'],
    amount: toNum(r.amount),
    paymentMethod: String(r.payment_method || 'Cash'),
    description: String(r.description || ''),
    notes: String(r.notes || ''),
    linkedStaffPaymentId: r.linked_staff_payment_id ? String(r.linked_staff_payment_id) : null,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export function mapStaffRow(r: Record<string, unknown>): StaffMember {
  return {
    id: String(r.id),
    name: String(r.name),
    phone: String(r.phone || ''),
    employmentType: r.employment_type as StaffMember['employmentType'],
    rateAmount: toNum(r.rate_amount),
    joiningDate: String(r.joining_date),
    notes: String(r.notes || ''),
    active: r.active !== false,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  };
}

export function mapStaffAttendanceRow(r: Record<string, unknown>): StaffAttendance {
  return {
    id: String(r.id),
    staffId: String(r.staff_id),
    attendanceDate: String(r.attendance_date),
    present: Boolean(r.present),
    dailyWageSnapshot: toNum(r.daily_wage_snapshot),
    notes: String(r.notes || ''),
    createdAt: toIso(r.created_at),
  };
}

export function mapStaffPaymentRow(r: Record<string, unknown>): StaffPayment {
  return {
    id: String(r.id),
    staffId: String(r.staff_id),
    paymentDate: String(r.payment_date),
    amount: toNum(r.amount),
    paymentMethod: String(r.payment_method || 'Cash'),
    salaryMonth: r.salary_month ? String(r.salary_month) : null,
    description: String(r.description || ''),
    createdAt: toIso(r.created_at),
  };
}

export function mapAuditLogRow(r: Record<string, unknown>): AuditLog {
  return {
    id: String(r.id),
    timestamp: toIso(r.timestamp),
    entityType: r.entity_type as AuditLog['entityType'],
    entityId: String(r.entity_id),
    action: r.action as AuditLog['action'],
    title: String(r.title),
    subtitle: String(r.subtitle || ''),
  };
}

// --- READ QUERIES ---
export async function getSettings(): Promise<BusinessSettings> {
  await ensureSchema();
  const sql = getSqlClient();
  const rows = await sql`SELECT * FROM business_settings WHERE id = 'default' LIMIT 1`;
  return mapSettingsRow(rows[0] as Record<string, unknown> | undefined);
}

export async function loadAllTablesAsState(): Promise<AppState> {
  await ensureSchema();
  const sql = getSqlClient();
  const [
    settingsRows,
    customerRows,
    bookingRows,
    paymentRows,
    saleRows,
    expenseRows,
    staffRows,
    attendanceRows,
    staffPaymentRows,
    logRows,
  ] = await Promise.all([
    sql`SELECT * FROM business_settings WHERE id = 'default' LIMIT 1`,
    sql`SELECT * FROM customers ORDER BY created_at DESC`,
    sql`SELECT * FROM bookings ORDER BY event_date ASC, created_at DESC`,
    sql`SELECT * FROM booking_payments ORDER BY payment_date DESC, created_at DESC`,
    sql`SELECT * FROM daily_sales ORDER BY sale_date DESC, created_at DESC`,
    sql`SELECT * FROM expenses ORDER BY expense_date DESC, created_at DESC`,
    sql`SELECT * FROM staff ORDER BY created_at DESC`,
    sql`SELECT * FROM staff_attendance ORDER BY attendance_date DESC`,
    sql`SELECT * FROM staff_payments ORDER BY payment_date DESC, created_at DESC`,
    sql`SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 150`,
  ]);

  return {
    settings: mapSettingsRow(settingsRows[0] as Record<string, unknown> | undefined),
    customers: (customerRows as Record<string, unknown>[]).map(mapCustomerRow),
    bookings: (bookingRows as Record<string, unknown>[]).map(mapBookingRow),
    bookingPayments: (paymentRows as Record<string, unknown>[]).map(mapBookingPaymentRow),
    dailySales: (saleRows as Record<string, unknown>[]).map(mapDailySaleRow),
    expenses: (expenseRows as Record<string, unknown>[]).map(mapExpenseRow),
    staff: (staffRows as Record<string, unknown>[]).map(mapStaffRow),
    staffAttendance: (attendanceRows as Record<string, unknown>[]).map(mapStaffAttendanceRow),
    staffPayments: (staffPaymentRows as Record<string, unknown>[]).map(mapStaffPaymentRow),
    auditLogs: (logRows as Record<string, unknown>[]).map(mapAuditLogRow),
  };
}

// --- WRITE HELPERS ---
export async function insertAuditLog(entry: AuditLog): Promise<void> {
  await ensureSchema();
  const sql = getSqlClient();
  await sql`
    INSERT INTO audit_logs (id, timestamp, entity_type, entity_id, action, title, subtitle)
    VALUES (${entry.id}, ${entry.timestamp}, ${entry.entityType}, ${entry.entityId}, ${entry.action}, ${entry.title}, ${entry.subtitle})
    ON CONFLICT (id) DO NOTHING
  `;
}

export async function upsertSettings(settings: BusinessSettings): Promise<BusinessSettings> {
  await ensureSchema();
  const sql = getSqlClient();
  const ob = settings.openingBalances || { cash: settings.openingCash, bank: 0, easypaisa: 0, jazzcash: 0 };
  await sql`
    INSERT INTO business_settings (
      id, business_name, tagline, owner_name, phone, address, currency, date_format,
      opening_cash, opening_cash_bal, opening_bank_bal, opening_easypaisa_bal, opening_jazzcash_bal,
      reference_date, payment_methods, expense_categories, updated_at
    )
    VALUES (
      'default',
      ${settings.businessName},
      ${settings.tagline},
      ${settings.ownerName},
      ${settings.phone},
      ${settings.address},
      'PKR',
      ${settings.dateFormat},
      ${settings.openingCash},
      ${ob.cash},
      ${ob.bank},
      ${ob.easypaisa},
      ${ob.jazzcash},
      ${settings.referenceDate},
      ${JSON.stringify(settings.paymentMethods)}::jsonb,
      ${JSON.stringify(settings.expenseCategories)}::jsonb,
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      business_name = EXCLUDED.business_name,
      tagline = EXCLUDED.tagline,
      owner_name = EXCLUDED.owner_name,
      phone = EXCLUDED.phone,
      address = EXCLUDED.address,
      date_format = EXCLUDED.date_format,
      opening_cash = EXCLUDED.opening_cash,
      opening_cash_bal = EXCLUDED.opening_cash_bal,
      opening_bank_bal = EXCLUDED.opening_bank_bal,
      opening_easypaisa_bal = EXCLUDED.opening_easypaisa_bal,
      opening_jazzcash_bal = EXCLUDED.opening_jazzcash_bal,
      reference_date = EXCLUDED.reference_date,
      payment_methods = EXCLUDED.payment_methods,
      expense_categories = EXCLUDED.expense_categories,
      updated_at = NOW()
  `;
  return getSettings();
}

export async function resetAllTables(): Promise<void> {
  await ensureSchema();
  const sql = getSqlClient();
  await sql`TRUNCATE TABLE audit_logs, expenses, staff_payments, staff_attendance, staff, daily_sales, booking_payments, bookings, customers RESTART IDENTITY CASCADE`;
  await sql`
    UPDATE business_settings
    SET opening_cash = 0,
        opening_cash_bal = 0,
        opening_bank_bal = 0,
        opening_easypaisa_bal = 0,
        opening_jazzcash_bal = 0,
        reference_date = ${getTodayLocalIsoDate()},
        updated_at = NOW()
    WHERE id = 'default'
  `;
}

export async function importStateToTables(state: AppState): Promise<void> {
  await resetAllTables();
  const sql = getSqlClient();
  await upsertSettings(state.settings);

  for (const c of state.customers) {
    await sql`
      INSERT INTO customers (id, full_name, phone, address, notes, created_at, updated_at)
      VALUES (${c.id}, ${c.fullName}, ${c.phone}, ${c.address}, ${c.notes}, ${c.createdAt}, ${c.updatedAt})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const b of state.bookings) {
    await sql`
      INSERT INTO bookings (
        id, customer_id, customer_name, customer_phone, customer_address,
        booking_date, event_date, payment_due_date, delivery_time, order_title,
        degh_quantity, price_per_degh, total_amount, payment_status, fulfilment_status,
        notes, completed_date, created_at, updated_at
      )
      VALUES (
        ${b.id}, ${b.customerId}, ${b.customerName}, ${b.customerPhone}, ${b.customerAddress},
        ${b.bookingDate}, ${b.eventDate}, ${b.paymentDueDate ?? null}, ${b.deliveryTime}, ${b.orderTitle ?? null},
        ${b.deghQuantity}, ${b.pricePerDegh ?? null}, ${b.totalAmount}, ${b.paymentStatus}, ${b.fulfilmentStatus},
        ${b.notes}, ${b.completedDate ?? null}, ${b.createdAt}, ${b.updatedAt}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const p of state.bookingPayments) {
    await sql`
      INSERT INTO booking_payments (id, booking_id, customer_id, payment_date, amount, payment_method, description, created_at)
      VALUES (${p.id}, ${p.bookingId}, ${p.customerId}, ${p.paymentDate}, ${p.amount}, ${p.paymentMethod}, ${p.description}, ${p.createdAt})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const s of state.dailySales) {
    const bd = s.paymentBreakdown;
    await sql`
      INSERT INTO daily_sales (
        id, sale_date, total_amount, cash_amount, bank_amount, easypaisa_amount, jazzcash_amount,
        has_breakdown, notes, audit_history, created_at, updated_at
      )
      VALUES (
        ${s.id}, ${s.saleDate}, ${s.totalAmount},
        ${bd ? bd.cash || 0 : s.totalAmount},
        ${bd ? bd.bank || 0 : 0},
        ${bd ? bd.easypaisa || 0 : 0},
        ${bd ? (bd.jazzcash || 0) + (bd.wallet || 0) : 0},
        ${Boolean(bd)},
        ${s.notes},
        ${JSON.stringify(s.auditHistory || [])}::jsonb,
        ${s.createdAt}, ${s.updatedAt}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const st of state.staff) {
    await sql`
      INSERT INTO staff (id, name, phone, employment_type, rate_amount, joining_date, notes, active, created_at, updated_at)
      VALUES (${st.id}, ${st.name}, ${st.phone}, ${st.employmentType}, ${st.rateAmount}, ${st.joiningDate}, ${st.notes}, ${st.active}, ${st.createdAt}, ${st.updatedAt})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const att of state.staffAttendance) {
    await sql`
      INSERT INTO staff_attendance (id, staff_id, attendance_date, present, daily_wage_snapshot, notes, created_at)
      VALUES (${att.id}, ${att.staffId}, ${att.attendanceDate}, ${att.present}, ${att.dailyWageSnapshot}, ${att.notes}, ${att.createdAt})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const sp of state.staffPayments) {
    await sql`
      INSERT INTO staff_payments (id, staff_id, payment_date, amount, payment_method, salary_month, description, created_at)
      VALUES (${sp.id}, ${sp.staffId}, ${sp.paymentDate}, ${sp.amount}, ${sp.paymentMethod}, ${sp.salaryMonth ?? null}, ${sp.description}, ${sp.createdAt})
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const e of state.expenses) {
    await sql`
      INSERT INTO expenses (
        id, expense_date, main_category, sub_category, classification, amount,
        payment_method, description, notes, linked_staff_payment_id, created_at, updated_at
      )
      VALUES (
        ${e.id}, ${e.expenseDate}, ${e.mainCategory}, ${e.subCategory}, ${e.classification}, ${e.amount},
        ${e.paymentMethod}, ${e.description}, ${e.notes}, ${e.linkedStaffPaymentId ?? null}, ${e.createdAt}, ${e.updatedAt}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }
  for (const log of state.auditLogs) {
    await insertAuditLog(log);
  }
}
