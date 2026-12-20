import type {
  AccountOpeningBalances,
  AppState,
  Booking,
  BookingDisplayStatus,
  BookingPayment,
  BookingPaymentStatus,
  BusinessSettings,
  Customer,
  DailySale,
  DateFilterPreset,
  ExpenseClassification,
  ExpenseMainCategory,
  MoneyChannelId,
  StaffAttendance,
  StaffMember,
  StaffPayment,
} from '../types/domain';
import { MAIN_CATEGORY_META, MONEY_CHANNELS } from '../types/domain';

/**
 * Exact integer minor-unit arithmetic (1 PKR = 100 paisa)
 * Prevents IEEE-754 floating-point drift across all financial totals.
 */
export function toPaisa(pkr: number): number {
  if (!Number.isFinite(pkr)) return 0;
  return Math.round(pkr * 100);
}

export function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

export function addMoney(a: number, b: number): number {
  return fromPaisa(toPaisa(a) + toPaisa(b));
}

export function subMoney(a: number, b: number): number {
  return fromPaisa(toPaisa(a) - toPaisa(b));
}

export function sumMoney(values: number[]): number {
  let totalPaisa = 0;
  for (const v of values) {
    totalPaisa += toPaisa(v);
  }
  return fromPaisa(totalPaisa);
}

export function formatPKR(amount: number, _compact = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const hasDecimals = Math.round(abs * 100) % 100 !== 0;
  return `${sign}${abs.toLocaleString('en-PK', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDisplayDate(
  isoDate: string,
  format: 'DD MMM YYYY' | 'YYYY-MM-DD' | 'DD/MM/YYYY' = 'DD MMM YYYY',
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (format === 'YYYY-MM-DD') return isoDate;
  if (format === 'DD/MM/YYYY') {
    return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  }
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${d}, ${y}`;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [, m, d] = isoDate.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m - 1]} ${d}`;
}

export function formatBookingOrderLabel(
  booking: Pick<Booking, 'orderTitle' | 'deghQuantity'>,
): string {
  const custom = booking.orderTitle?.trim();
  if (custom) return custom;
  const qty = Number(booking.deghQuantity) || 1;
  return `${qty} Degh${qty === 1 ? '' : 's'}`;
}

export function formatTime12(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr || '00'} ${suffix}`;
}

export function getClassificationForCategory(category: ExpenseMainCategory): ExpenseClassification {
  return MAIN_CATEGORY_META[category].classification;
}

export interface DateRange {
  start: string | null; // YYYY-MM-DD inclusive
  end: string | null; // YYYY-MM-DD inclusive
}

export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getDateRangeForPreset(
  preset: DateFilterPreset,
  referenceDate: string,
  customStart?: string,
  customEnd?: string,
): DateRange {
  if (preset === 'today') {
    return { start: referenceDate, end: referenceDate };
  }
  if (preset === 'week') {
    return { start: shiftDate(referenceDate, -6), end: referenceDate };
  }
  if (preset === 'month') {
    const [y, m] = referenceDate.split('-');
    return { start: `${y}-${m}-01`, end: `${y}-${m}-31` };
  }
  if (preset === 'custom') {
    return { start: customStart || null, end: customEnd || null };
  }
  return { start: null, end: null };
}

export function isDateInRange(isoDate: string, range: DateRange): boolean {
  if (!isoDate) return false;
  if (range.start && isoDate < range.start) return false;
  if (range.end && isoDate > range.end) return false;
  return true;
}

export interface BookingFinancials {
  totalAmount: number;
  totalPaid: number;
  remainingAmount: number;
  paymentStatus: BookingPaymentStatus;
  displayStatus: BookingDisplayStatus;
  paymentCount: number;
}

export function derivePaymentStatus(
  totalAmount: number,
  payments: BookingPayment[],
): BookingPaymentStatus {
  const totalPaisa = toPaisa(totalAmount);
  const paidPaisa = payments.reduce((acc, p) => acc + toPaisa(p.amount), 0);

  if (paidPaisa <= 0) return 'pending_advance';
  if (totalPaisa > 0 && paidPaisa >= totalPaisa) return 'fully_paid';
  if (payments.length === 1) return 'advance_received';
  return 'partially_paid';
}

export function computeBookingFinancials(
  booking: Booking,
  allPayments: BookingPayment[],
): BookingFinancials {
  const payments = allPayments.filter((p) => p.bookingId === booking.id);
  const totalPaid = sumMoney(payments.map((p) => p.amount));
  const rawRemaining = subMoney(booking.totalAmount, totalPaid);
  const remainingAmount = rawRemaining < 0 ? 0 : rawRemaining;
  const paymentStatus = derivePaymentStatus(booking.totalAmount, payments);

  let displayStatus: BookingDisplayStatus;
  if (booking.fulfilmentStatus === 'cancelled') {
    displayStatus = 'Cancelled';
  } else if (booking.fulfilmentStatus === 'completed') {
    displayStatus = 'Completed';
  } else {
    switch (paymentStatus) {
      case 'pending_advance':
        displayStatus = 'Pending Advance';
        break;
      case 'advance_received':
        displayStatus = 'Advance Received';
        break;
      case 'partially_paid':
        displayStatus = 'Partially Paid';
        break;
      case 'fully_paid':
        displayStatus = 'Fully Paid';
        break;
    }
  }

  return {
    totalAmount: booking.totalAmount,
    totalPaid,
    remainingAmount: booking.fulfilmentStatus === 'cancelled' ? 0 : remainingAmount,
    paymentStatus,
    displayStatus,
    paymentCount: payments.length,
  };
}

export interface CustomerLedgerRow {
  id: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  type: 'booking' | 'payment';
  bookingId: string;
  paymentMethod?: string;
}

export interface CustomerSummary {
  customer: Customer;
  totalBookings: number;
  activeBookings: number;
  totalBookingValue: number;
  totalPaymentsReceived: number;
  outstandingBalance: number;
  lastBookingDate: string | null;
  ledger: CustomerLedgerRow[];
}

/**
 * Generates customer ledger strictly from actual booking and payment records
 * (BRD Section 7: never manually maintained balances).
 */
export function computeCustomerLedger(
  customer: Customer,
  bookings: Booking[],
  payments: BookingPayment[],
): CustomerSummary {
  const custBookings = bookings.filter((b) => b.customerId === customer.id);
  const nonCancelledBookings = custBookings.filter((b) => b.fulfilmentStatus !== 'cancelled');
  const validBookingIds = new Set(nonCancelledBookings.map((b) => b.id));
  const custPayments = payments.filter(
    (p) => p.customerId === customer.id && validBookingIds.has(p.bookingId),
  );

  interface RawEvent {
    id: string;
    date: string;
    order: number;
    createdAt: string;
    description: string;
    debit: number;
    credit: number;
    type: 'booking' | 'payment';
    bookingId: string;
    paymentMethod?: string;
  }

  const events: RawEvent[] = [];

  for (const b of nonCancelledBookings) {
    events.push({
      id: `bk-${b.id}`,
      date: b.bookingDate,
      order: 0,
      createdAt: b.createdAt,
      description: `${formatBookingOrderLabel(b)}, ${formatShortDate(b.eventDate)}`,
      debit: b.totalAmount,
      credit: 0,
      type: 'booking',
      bookingId: b.id,
    });
  }

  for (const p of custPayments) {
    events.push({
      id: `pm-${p.id}`,
      date: p.paymentDate,
      order: 1,
      createdAt: p.createdAt,
      description: p.description || 'Booking Payment',
      debit: 0,
      credit: p.amount,
      type: 'payment',
      bookingId: p.bookingId,
      paymentMethod: p.paymentMethod,
    });
  }

  events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.order !== b.order) return a.order - b.order;
    return a.createdAt.localeCompare(b.createdAt);
  });

  let runningPaisa = 0;
  const ledger: CustomerLedgerRow[] = events.map((ev) => {
    runningPaisa += toPaisa(ev.debit) - toPaisa(ev.credit);
    return {
      id: ev.id,
      date: ev.date,
      description: ev.description,
      debit: ev.debit,
      credit: ev.credit,
      runningBalance: fromPaisa(runningPaisa),
      type: ev.type,
      bookingId: ev.bookingId,
      paymentMethod: ev.paymentMethod,
    };
  });

  const totalBookingValue = sumMoney(nonCancelledBookings.map((b) => b.totalAmount));
  const totalPaymentsReceived = sumMoney(custPayments.map((p) => p.amount));
  const outstandingBalance = Math.max(0, subMoney(totalBookingValue, totalPaymentsReceived));

  const sortedDates = custBookings.map((b) => b.bookingDate).sort();
  const lastBookingDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;

  return {
    customer,
    totalBookings: custBookings.length,
    activeBookings: custBookings.filter((b) => b.fulfilmentStatus === 'upcoming').length,
    totalBookingValue,
    totalPaymentsReceived,
    outstandingBalance,
    lastBookingDate,
    ledger,
  };
}

export interface StaffSummary {
  staff: StaffMember;
  totalPresentDays: number;
  totalEarned: number;
  totalPaid: number;
  outstandingAmount: number;
  paidCurrentMonth: number;
  remainingCurrentMonth: number;
}

export function computeStaffSummary(
  member: StaffMember,
  attendance: StaffAttendance[],
  payments: StaffPayment[],
  referenceMonth: string, // YYYY-MM
): StaffSummary {
  const memberAttendance = attendance.filter((a) => a.staffId === member.id && a.present);
  const memberPayments = payments.filter((p) => p.staffId === member.id);

  const totalPaid = sumMoney(memberPayments.map((p) => p.amount));

  if (member.employmentType === 'daily_wage') {
    const totalEarned = sumMoney(memberAttendance.map((a) => a.dailyWageSnapshot));
    const outstandingAmount = Math.max(0, subMoney(totalEarned, totalPaid));
    const paidCurrentMonth = sumMoney(
      memberPayments
        .filter((p) => p.paymentDate.startsWith(referenceMonth))
        .map((p) => p.amount),
    );
    return {
      staff: member,
      totalPresentDays: memberAttendance.length,
      totalEarned,
      totalPaid,
      outstandingAmount,
      paidCurrentMonth,
      remainingCurrentMonth: outstandingAmount,
    };
  }

  // Monthly salary staff
  const currentMonthPayments = memberPayments.filter(
    (p) => (p.salaryMonth || p.paymentDate.slice(0, 7)) === referenceMonth,
  );
  const paidCurrentMonth = sumMoney(currentMonthPayments.map((p) => p.amount));
  const remainingCurrentMonth = Math.max(0, subMoney(member.rateAmount, paidCurrentMonth));

  return {
    staff: member,
    totalPresentDays: memberAttendance.length,
    totalEarned: member.rateAmount,
    totalPaid,
    outstandingAmount: remainingCurrentMonth,
    paidCurrentMonth,
    remainingCurrentMonth,
  };
}

export interface FinancialMetrics {
  // Period-filtered metrics
  shopSales: number;
  completedCateringRevenue: number;
  totalRecognizedRevenue: number;
  businessOperatingExpenses: number;
  homeAndPersonalExpenses: number;
  totalExpenses: number;
  businessOperatingProfit: number;

  // Cash flow (period)
  periodCashReceipts: number;
  periodBookingReceipts: number;
  periodCashPayments: number;
  periodNetCashFlow: number;

  // Cumulative / point-in-time Cash Remaining
  openingCash: number;
  totalCashReceiptsAllTime: number;
  totalCashPaymentsAllTime: number;
  cashRemaining: number;

  // Receivables & Bookings
  activeBookingsCount: number;
  completedBookingsCount: number;
  cancelledBookingsCount: number;
  totalBookingsCount: number;
  totalBookingValue: number;
  totalBookingPaymentsReceived: number;
  totalOutstandingReceivables: number;

  // Breakdowns
  expensesByCategory: Array<{
    category: ExpenseMainCategory;
    label: string;
    classification: ExpenseClassification;
    amount: number;
    percentage: number;
    color: string;
  }>;
}

/**
 * Core Financial Engine (BRD Section 10.5):
 * - Business Operating Profit = Recognized Shop Sales + Completed Catering Revenue - Business Operating Expenses
 *   (Home & personal expenses are strictly excluded from Business Operating Profit;
 *    booking advances are NOT counted again as revenue when completed.)
 * - Cash Remaining = Opening Cash + Actual Cash Receipts (Shop Sales + Booking Payments Received)
 *   - Actual Cash Payments (Business Expenses + Home & Personal Expenses)
 */
export function computeFinancialMetrics(
  state: AppState,
  range: DateRange = { start: null, end: null },
): FinancialMetrics {
  const { dailySales, bookings, bookingPayments, expenses, settings } = state;

  // Period shop sales (never includes booking advances)
  const periodSales = dailySales.filter((s) => isDateInRange(s.saleDate, range));
  const shopSales = sumMoney(periodSales.map((s) => s.totalAmount));

  // Period completed catering revenue: recognized ONCE when completed (using completedDate or eventDate)
  const periodCompletedBookings = bookings.filter(
    (b) =>
      b.fulfilmentStatus === 'completed' &&
      isDateInRange(b.completedDate || b.eventDate, range),
  );
  const completedCateringRevenue = sumMoney(periodCompletedBookings.map((b) => b.totalAmount));
  const totalRecognizedRevenue = addMoney(shopSales, completedCateringRevenue);

  // Period expenses separated into Business Operating vs Home/Personal
  const periodExpenses = expenses.filter((e) => isDateInRange(e.expenseDate, range));
  const businessExpensesList = periodExpenses.filter(
    (e) => getClassificationForCategory(e.mainCategory) === 'business',
  );
  const personalExpensesList = periodExpenses.filter(
    (e) => getClassificationForCategory(e.mainCategory) === 'personal',
  );

  const businessOperatingExpenses = sumMoney(businessExpensesList.map((e) => e.amount));
  const homeAndPersonalExpenses = sumMoney(personalExpensesList.map((e) => e.amount));
  const totalExpenses = addMoney(businessOperatingExpenses, homeAndPersonalExpenses);

  // Business Operating Profit excludes home & personal spending
  const businessOperatingProfit = subMoney(totalRecognizedRevenue, businessOperatingExpenses);

  // Actual cash inflows in period: shop sales + booking payments received on paymentDate
  const periodBookingPayments = bookingPayments.filter((p) =>
    isDateInRange(p.paymentDate, range),
  );
  const periodBookingReceipts = sumMoney(periodBookingPayments.map((p) => p.amount));
  const periodCashReceipts = addMoney(shopSales, periodBookingReceipts);
  const periodCashPayments = totalExpenses; // All cash outflows (business + home + personal)
  const periodNetCashFlow = subMoney(periodCashReceipts, periodCashPayments);

  // Cumulative Cash Remaining up to range.end (or all time if no end date)
  const upToRange: DateRange = { start: null, end: range.end };
  const allSalesUpTo = dailySales.filter((s) => isDateInRange(s.saleDate, upToRange));
  const allBookingPaymentsUpTo = bookingPayments.filter((p) =>
    isDateInRange(p.paymentDate, upToRange),
  );
  const allExpensesUpTo = expenses.filter((e) => isDateInRange(e.expenseDate, upToRange));

  const totalCashReceiptsAllTime = addMoney(
    sumMoney(allSalesUpTo.map((s) => s.totalAmount)),
    sumMoney(allBookingPaymentsUpTo.map((p) => p.amount)),
  );
  const totalCashPaymentsAllTime = sumMoney(allExpensesUpTo.map((e) => e.amount));
  const cashRemaining = subMoney(
    addMoney(settings.openingCash, totalCashReceiptsAllTime),
    totalCashPaymentsAllTime,
  );

  // Booking stats & receivables (non-cancelled bookings)
  const activeBookingsCount = bookings.filter((b) => b.fulfilmentStatus === 'upcoming').length;
  const completedBookingsCount = bookings.filter((b) => b.fulfilmentStatus === 'completed').length;
  const cancelledBookingsCount = bookings.filter((b) => b.fulfilmentStatus === 'cancelled').length;

  const nonCancelled = bookings.filter((b) => b.fulfilmentStatus !== 'cancelled');
  const totalBookingValue = sumMoney(nonCancelled.map((b) => b.totalAmount));
  const validIds = new Set(nonCancelled.map((b) => b.id));
  const totalBookingPaymentsReceived = sumMoney(
    bookingPayments.filter((p) => validIds.has(p.bookingId)).map((p) => p.amount),
  );
  const totalOutstandingReceivables = sumMoney(
    nonCancelled.map((b) => computeBookingFinancials(b, bookingPayments).remainingAmount),
  );

  // Expense breakdown by main category (for period)
  const categoryKeys: ExpenseMainCategory[] = [
    'raw_materials',
    'staff',
    'shop',
    'home',
    'personal',
  ];
  const expensesByCategory = categoryKeys.map((cat) => {
    const amount = sumMoney(
      periodExpenses.filter((e) => e.mainCategory === cat).map((e) => e.amount),
    );
    const pct = totalExpenses > 0 ? Math.round((toPaisa(amount) / toPaisa(totalExpenses)) * 100) : 0;
    return {
      category: cat,
      label: MAIN_CATEGORY_META[cat].label,
      classification: MAIN_CATEGORY_META[cat].classification,
      amount,
      percentage: pct,
      color: MAIN_CATEGORY_META[cat].color,
    };
  });

  return {
    shopSales,
    completedCateringRevenue,
    totalRecognizedRevenue,
    businessOperatingExpenses,
    homeAndPersonalExpenses,
    totalExpenses,
    businessOperatingProfit,
    periodCashReceipts,
    periodBookingReceipts,
    periodCashPayments,
    periodNetCashFlow,
    openingCash: settings.openingCash,
    totalCashReceiptsAllTime,
    totalCashPaymentsAllTime,
    cashRemaining,
    activeBookingsCount,
    completedBookingsCount,
    cancelledBookingsCount,
    totalBookingsCount: bookings.length,
    totalBookingValue,
    totalBookingPaymentsReceived,
    totalOutstandingReceivables,
    expensesByCategory,
  };
}

export function hasDuplicateDailySale(
  dailySales: DailySale[],
  saleDate: string,
  excludeId?: string,
): boolean {
  return dailySales.some((s) => s.saleDate === saleDate && s.id !== excludeId);
}

export interface SalesChartPoint {
  label: string;
  date: string;
  shopSales: number;
  cateringRevenue: number;
  businessExpenses: number;
  operatingProfit: number;
}

export function buildWeeklySalesSeries(state: AppState, referenceDate: string): SalesChartPoint[] {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const points: SalesChartPoint[] = [];

  for (let i = 6; i >= 0; i--) {
    const date = shiftDate(referenceDate, -i);
    const [y, m, d] = date.split('-').map(Number);
    const dayName = days[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    const metrics = computeFinancialMetrics(state, { start: date, end: date });
    points.push({
      label: dayName,
      date,
      shopSales: metrics.shopSales,
      cateringRevenue: metrics.completedCateringRevenue,
      businessExpenses: metrics.businessOperatingExpenses,
      operatingProfit: metrics.businessOperatingProfit,
    });
  }
  return points;
}

export function buildMonthlyTrendSeries(state: AppState, referenceDate: string): SalesChartPoint[] {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [refYear, refMonth] = referenceDate.split('-').map(Number);
  const points: SalesChartPoint[] = [];

  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(refYear, refMonth - 1 - i, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    const metrics = computeFinancialMetrics(state, { start: `${ym}-01`, end: `${ym}-31` });
    points.push({
      label: `${months[m - 1]} ${String(y).slice(2)}`,
      date: ym,
      shopSales: metrics.shopSales,
      cateringRevenue: metrics.completedCateringRevenue,
      businessExpenses: metrics.businessOperatingExpenses,
      operatingProfit: metrics.businessOperatingProfit,
    });
  }
  return points;
}

export function normalizeMoneyChannel(method: string | undefined | null): MoneyChannelId {
  const m = (method || '').trim().toLowerCase();
  if (m.includes('easypaisa') || m.includes('easy paisa') || m === 'ep') return 'easypaisa';
  if (m.includes('jazzcash') || m.includes('jazz cash') || m === 'jc' || m.includes('wallet')) {
    return 'jazzcash';
  }
  if (m.includes('bank') || m.includes('transfer') || m.includes('meezan') || m.includes('hbl')) {
    return 'bank';
  }
  return 'cash';
}

export function getInitialOpeningBalances(settings: BusinessSettings): AccountOpeningBalances {
  if (settings.openingBalances) {
    const ob = settings.openingBalances;
    const cash = Number(ob.cash) || 0;
    const bank = Number(ob.bank) || 0;
    const easypaisa = Number(ob.easypaisa) || 0;
    const jazzcash = Number(ob.jazzcash) || 0;
    const sum = addMoney(addMoney(cash, bank), addMoney(easypaisa, jazzcash));
    // Reconcile any difference with openingCash into cash so totals always match exactly
    const diff = subMoney(settings.openingCash, sum);
    return {
      cash: addMoney(cash, diff),
      bank,
      easypaisa,
      jazzcash,
    };
  }
  return {
    cash: settings.openingCash || 0,
    bank: 0,
    easypaisa: 0,
    jazzcash: 0,
  };
}

export function getSaleChannelSplit(sale: DailySale): Record<MoneyChannelId, number> {
  const bd = sale.paymentBreakdown;
  if (!bd) {
    return { cash: sale.totalAmount, bank: 0, easypaisa: 0, jazzcash: 0 };
  }
  const bank = Number(bd.bank) || 0;
  const easypaisa = Number(bd.easypaisa) || 0;
  const jazzcash = addMoney(Number(bd.jazzcash) || 0, Number(bd.wallet) || 0);
  const rawCash = addMoney(Number(bd.cash) || 0, Number(bd.other) || 0);
  const accounted = addMoney(addMoney(rawCash, bank), addMoney(easypaisa, jazzcash));
  const diff = subMoney(sale.totalAmount, accounted);

  return {
    cash: addMoney(rawCash, diff),
    bank,
    easypaisa,
    jazzcash,
  };
}

export interface AccountBalanceRow {
  channel: MoneyChannelId;
  label: string;
  opening: number;
  moneyIn: number;
  moneyOut: number;
  closing: number;
}

/**
 * Computes Opening, Money In, Money Out, and Closing balance for each channel
 * (Cash, Bank, EasyPaisa, JazzCash) for any date range.
 * Sum of Closing balances across all 4 channels ALWAYS equals metrics.cashRemaining.
 */
export function computeAccountBalances(
  state: AppState,
  range: DateRange = { start: null, end: null },
): AccountBalanceRow[] {
  const initial = getInitialOpeningBalances(state.settings);
  const openingPaisa: Record<MoneyChannelId, number> = {
    cash: toPaisa(initial.cash),
    bank: toPaisa(initial.bank),
    easypaisa: toPaisa(initial.easypaisa),
    jazzcash: toPaisa(initial.jazzcash),
  };
  const inPaisa: Record<MoneyChannelId, number> = { cash: 0, bank: 0, easypaisa: 0, jazzcash: 0 };
  const outPaisa: Record<MoneyChannelId, number> = { cash: 0, bank: 0, easypaisa: 0, jazzcash: 0 };

  const applyInflow = (date: string, channel: MoneyChannelId, amount: number) => {
    const p = toPaisa(amount);
    if (p === 0) return;
    if (range.end && date > range.end) return;
    if (range.start && date < range.start) {
      openingPaisa[channel] += p;
    } else {
      inPaisa[channel] += p;
    }
  };

  const applyOutflow = (date: string, channel: MoneyChannelId, amount: number) => {
    const p = toPaisa(amount);
    if (p === 0) return;
    if (range.end && date > range.end) return;
    if (range.start && date < range.start) {
      openingPaisa[channel] -= p;
    } else {
      outPaisa[channel] += p;
    }
  };

  for (const sale of state.dailySales) {
    const split = getSaleChannelSplit(sale);
    applyInflow(sale.saleDate, 'cash', split.cash);
    applyInflow(sale.saleDate, 'bank', split.bank);
    applyInflow(sale.saleDate, 'easypaisa', split.easypaisa);
    applyInflow(sale.saleDate, 'jazzcash', split.jazzcash);
  }

  for (const payment of state.bookingPayments) {
    applyInflow(payment.paymentDate, normalizeMoneyChannel(payment.paymentMethod), payment.amount);
  }

  for (const expense of state.expenses) {
    applyOutflow(expense.expenseDate, normalizeMoneyChannel(expense.paymentMethod), expense.amount);
  }

  return MONEY_CHANNELS.map((ch) => {
    const opening = fromPaisa(openingPaisa[ch.id]);
    const moneyIn = fromPaisa(inPaisa[ch.id]);
    const moneyOut = fromPaisa(outPaisa[ch.id]);
    const closing = fromPaisa(openingPaisa[ch.id] + inPaisa[ch.id] - outPaisa[ch.id]);
    return {
      channel: ch.id,
      label: ch.label,
      opening,
      moneyIn,
      moneyOut,
      closing,
    };
  });
}

export interface BookingAlertItem {
  id: string;
  bookingId: string;
  kind: 'event_overdue' | 'event_today' | 'event_upcoming' | 'payment_due' | 'advance_pending';
  severity: 'urgent' | 'warning' | 'info';
  title: string;
  detail: string;
  sortDate: string;
}

/**
 * Computes actionable booking & payment reminders relative to referenceDate:
 * - Overdue upcoming bookings (eventDate < today)
 * - Bookings scheduled for today (eventDate === today)
 * - Payments overdue or due today (based on paymentDueDate || eventDate)
 * - Pending advance bookings
 * - Upcoming bookings or payment due dates within the next 3 days
 */
export function computeBookingAlerts(
  bookings: Booking[],
  bookingPayments: BookingPayment[],
  referenceDate: string,
): BookingAlertItem[] {
  const items: BookingAlertItem[] = [];
  const upcomingHorizon = shiftDate(referenceDate, 3);

  for (const b of bookings) {
    if (b.fulfilmentStatus === 'cancelled') continue;
    const fin = computeBookingFinancials(b, bookingPayments);
    const orderLabel = formatBookingOrderLabel(b);
    const timeSuffix = b.deliveryTime ? ` · ${formatTime12(b.deliveryTime)}` : '';

    // 1. Booking event date reminders (for upcoming bookings)
    if (b.fulfilmentStatus === 'upcoming') {
      if (b.eventDate < referenceDate) {
        items.push({
          id: `evt-over-${b.id}`,
          bookingId: b.id,
          kind: 'event_overdue',
          severity: 'urgent',
          title: `Overdue booking: ${b.customerName}`,
          detail: `${orderLabel} · ${formatShortDate(b.eventDate)}${timeSuffix}`,
          sortDate: b.eventDate,
        });
      } else if (b.eventDate === referenceDate) {
        items.push({
          id: `evt-today-${b.id}`,
          bookingId: b.id,
          kind: 'event_today',
          severity: 'urgent',
          title: `Booking today: ${b.customerName}`,
          detail: `${orderLabel}${timeSuffix}`,
          sortDate: b.eventDate,
        });
      } else if (b.eventDate <= upcomingHorizon) {
        items.push({
          id: `evt-soon-${b.id}`,
          bookingId: b.id,
          kind: 'event_upcoming',
          severity: 'info',
          title: `Upcoming booking: ${b.customerName}`,
          detail: `${orderLabel} · ${formatShortDate(b.eventDate)}${timeSuffix}`,
          sortDate: b.eventDate,
        });
      }
    }

    // 2. Payment reminders (for any non-cancelled booking with remaining balance)
    if (fin.remainingAmount > 0) {
      const dueDate = b.paymentDueDate || b.eventDate;
      if (dueDate <= referenceDate) {
        items.push({
          id: `pay-due-${b.id}`,
          bookingId: b.id,
          kind: 'payment_due',
          severity: 'urgent',
          title:
            dueDate < referenceDate
              ? `Overdue payment: ${b.customerName}`
              : `Payment due today: ${b.customerName}`,
          detail: `${formatPKR(fin.remainingAmount)} left · ${formatShortDate(dueDate)}`,
          sortDate: dueDate,
        });
      } else if (b.paymentDueDate && b.paymentDueDate <= upcomingHorizon) {
        items.push({
          id: `pay-soon-${b.id}`,
          bookingId: b.id,
          kind: 'payment_due',
          severity: 'warning',
          title: `Payment due soon: ${b.customerName}`,
          detail: `${formatPKR(fin.remainingAmount)} left · ${formatShortDate(b.paymentDueDate)}`,
          sortDate: b.paymentDueDate,
        });
      } else if (b.fulfilmentStatus === 'upcoming' && fin.paymentStatus === 'pending_advance') {
        items.push({
          id: `adv-${b.id}`,
          bookingId: b.id,
          kind: 'advance_pending',
          severity: 'warning',
          title: `Advance pending: ${b.customerName}`,
          detail: `${orderLabel} · ${formatPKR(fin.remainingAmount)} · ${formatShortDate(b.eventDate)}`,
          sortDate: b.eventDate,
        });
      }
    }
  }

  const severityRank: Record<BookingAlertItem['severity'], number> = {
    urgent: 0,
    warning: 1,
    info: 2,
  };

  return items.sort((a, b) => {
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.sortDate.localeCompare(b.sortDate);
  });
}

