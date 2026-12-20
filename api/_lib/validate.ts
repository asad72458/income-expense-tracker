import type { AppState } from '../../src/types/domain.ts';

export const MAX_WORKSPACE_BYTES = 5 * 1024 * 1024;
const MAX_COLLECTION_ITEMS = 20000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WORKSPACE_KEY_RE = /^[a-z0-9_-]{1,64}$/;

export function sanitizeWorkspaceKey(raw?: unknown): string {
  if (typeof raw !== 'string') return 'default';
  const trimmed = raw.trim().toLowerCase();
  return WORKSPACE_KEY_RE.test(trimmed) ? trimmed : 'default';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value);
}

function validateCollectionArray(
  obj: Record<string, unknown>,
  key: keyof AppState,
): { ok: true; items: unknown[]; error?: undefined } | { ok: false; items?: undefined; error: string } {
  const val = obj[key];
  if (!Array.isArray(val)) {
    return { ok: false, error: `Invalid or missing "${String(key)}" list.` };
  }
  if (val.length > MAX_COLLECTION_ITEMS) {
    return { ok: false, error: `"${String(key)}" exceeds maximum item limit.` };
  }
  return { ok: true, items: val };
}

export function validateWorkspaceState(
  payload: unknown,
):
  | { ok: true; state: AppState; error?: undefined }
  | { ok: false; state?: undefined; error: string } {
  if (!isPlainObject(payload)) {
    return { ok: false, error: 'Workspace payload must be a JSON object.' };
  }

  let byteLength = 0;
  try {
    byteLength = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  } catch {
    return { ok: false, error: 'Workspace payload could not be serialized.' };
  }

  if (byteLength > MAX_WORKSPACE_BYTES) {
    return { ok: false, error: 'Workspace payload exceeds maximum allowed size.' };
  }

  const settings = payload.settings;
  if (!isPlainObject(settings)) {
    return { ok: false, error: 'Missing business settings.' };
  }
  if (typeof settings.businessName !== 'string' || !settings.businessName.trim()) {
    return { ok: false, error: 'Business name is required.' };
  }
  if (settings.currency !== 'PKR') {
    return { ok: false, error: 'Unsupported currency setting.' };
  }
  if (!isNonNegativeFiniteNumber(settings.openingCash)) {
    return { ok: false, error: 'Opening cash must be a non-negative number.' };
  }
  if (!isIsoDate(settings.referenceDate)) {
    return { ok: false, error: 'Invalid reference date format.' };
  }
  if (settings.openingBalances !== undefined) {
    if (!isPlainObject(settings.openingBalances)) {
      return { ok: false, error: 'Invalid opening balances format.' };
    }
    for (const ch of ['cash', 'bank', 'easypaisa', 'jazzcash'] as const) {
      if (!isNonNegativeFiniteNumber(settings.openingBalances[ch])) {
        return { ok: false, error: `Invalid opening balance for ${ch}.` };
      }
    }
  }

  const requiredCollections: Array<keyof AppState> = [
    'customers',
    'bookings',
    'bookingPayments',
    'dailySales',
    'expenses',
    'staff',
    'staffAttendance',
    'staffPayments',
    'auditLogs',
  ];

  for (const col of requiredCollections) {
    const check = validateCollectionArray(payload, col);
    if (!check.ok) return { ok: false, error: check.error };
  }

  // Validate monetary invariants on core financial records
  for (const item of payload.bookings as unknown[]) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !isNonNegativeFiniteNumber(item.totalAmount) ||
      !isNonNegativeFiniteNumber(item.deghQuantity) ||
      !isIsoDate(item.bookingDate) ||
      !isIsoDate(item.eventDate) ||
      (item.paymentDueDate !== undefined &&
        item.paymentDueDate !== null &&
        item.paymentDueDate !== '' &&
        !isIsoDate(item.paymentDueDate))
    ) {
      return { ok: false, error: 'Invalid booking record detected.' };
    }
  }

  for (const item of payload.bookingPayments as unknown[]) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !isNonNegativeFiniteNumber(item.amount) ||
      !isIsoDate(item.paymentDate)
    ) {
      return { ok: false, error: 'Invalid booking payment record detected.' };
    }
  }

  for (const item of payload.dailySales as unknown[]) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !isNonNegativeFiniteNumber(item.totalAmount) ||
      !isIsoDate(item.saleDate)
    ) {
      return { ok: false, error: 'Invalid daily sale record detected.' };
    }
    if (item.paymentBreakdown !== undefined) {
      if (!isPlainObject(item.paymentBreakdown)) {
        return { ok: false, error: 'Invalid daily sale payment breakdown.' };
      }
      for (const ch of ['cash', 'bank', 'easypaisa', 'jazzcash', 'wallet', 'other'] as const) {
        const val = item.paymentBreakdown[ch];
        if (val !== undefined && !isNonNegativeFiniteNumber(val)) {
          return { ok: false, error: `Invalid daily sale ${ch} split amount.` };
        }
      }
    }
  }

  for (const item of payload.expenses as unknown[]) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !isNonNegativeFiniteNumber(item.amount) ||
      !isIsoDate(item.expenseDate)
    ) {
      return { ok: false, error: 'Invalid expense record detected.' };
    }
  }

  for (const item of payload.staffPayments as unknown[]) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !isNonNegativeFiniteNumber(item.amount) ||
      !isIsoDate(item.paymentDate)
    ) {
      return { ok: false, error: 'Invalid staff payment record detected.' };
    }
  }

  const cleanState: AppState = {
    customers: payload.customers as AppState['customers'],
    bookings: payload.bookings as AppState['bookings'],
    bookingPayments: payload.bookingPayments as AppState['bookingPayments'],
    dailySales: payload.dailySales as AppState['dailySales'],
    expenses: payload.expenses as AppState['expenses'],
    staff: payload.staff as AppState['staff'],
    staffAttendance: payload.staffAttendance as AppState['staffAttendance'],
    staffPayments: payload.staffPayments as AppState['staffPayments'],
    auditLogs: payload.auditLogs as AppState['auditLogs'],
    settings: payload.settings as unknown as AppState['settings'],
  };

  return { ok: true, state: cleanState };
}
