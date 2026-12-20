import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMoney,
  subMoney,
  sumMoney,
  computeAccountBalances,
  computeBookingAlerts,
  computeBookingFinancials,
  computeCustomerLedger,
  computeFinancialMetrics,
  computeStaffSummary,
  formatBookingOrderLabel,
  formatPKR,
  formatTime12,
  getTodayLocalIsoDate,
  hasDuplicateDailySale,
} from './finance';
import type { AppState, Booking, BookingPayment, Customer } from '../types/domain';
import { DEFAULT_SETTINGS } from '../types/domain';

function createEmptyState(openingCash = 100000): AppState {
  return {
    customers: [],
    bookings: [],
    bookingPayments: [],
    dailySales: [],
    expenses: [],
    staff: [],
    staffAttendance: [],
    staffPayments: [],
    auditLogs: [],
    settings: { ...DEFAULT_SETTINGS, openingCash, referenceDate: '2026-12-16' },
  };
}

test('exact paisa arithmetic avoids floating point drift', () => {
  assert.equal(addMoney(0.1, 0.2), 0.3);
  assert.equal(subMoney(45000, 15000), 30000);
  assert.equal(sumMoney([15000.55, 10000.45, 19999]), 45000);
});

test('booking partial payments, remaining balance, and status transitions', () => {
  const booking: Booking = {
    id: 'bk1',
    customerId: 'c1',
    customerName: 'Usman Tariq',
    customerPhone: '03001234567',
    customerAddress: 'Model Town',
    bookingDate: '2026-12-16',
    eventDate: '2026-12-18',
    deliveryTime: '20:00',
    deghQuantity: 3,
    pricePerDegh: 15000,
    totalAmount: 45000,
    paymentStatus: 'pending_advance',
    fulfilmentStatus: 'upcoming',
    notes: '',
    createdAt: '2026-12-16T08:00:00Z',
    updatedAt: '2026-12-16T08:00:00Z',
  };

  // No payment yet
  let fin = computeBookingFinancials(booking, []);
  assert.equal(fin.remainingAmount, 45000);
  assert.equal(fin.displayStatus, 'Pending Advance');

  // Advance PKR 15,000
  const p1: BookingPayment = {
    id: 'p1',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-16',
    amount: 15000,
    paymentMethod: 'Cash',
    description: 'Advance Payment',
    createdAt: '2026-12-16T08:05:00Z',
  };
  fin = computeBookingFinancials(booking, [p1]);
  assert.equal(fin.totalPaid, 15000);
  assert.equal(fin.remainingAmount, 30000);
  assert.equal(fin.displayStatus, 'Advance Received');

  // Additional payment PKR 10,000 -> Remaining 20,000
  const p2: BookingPayment = {
    id: 'p2',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-18',
    amount: 10000,
    paymentMethod: 'Bank',
    description: 'Additional Payment',
    createdAt: '2026-12-18T10:00:00Z',
  };
  fin = computeBookingFinancials(booking, [p1, p2]);
  assert.equal(fin.totalPaid, 25000);
  assert.equal(fin.remainingAmount, 20000);
  assert.equal(fin.displayStatus, 'Partially Paid');

  // Final payment PKR 20,000 -> Fully Paid
  const p3: BookingPayment = {
    id: 'p3',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-18',
    amount: 20000,
    paymentMethod: 'Cash',
    description: 'Final Settlement',
    createdAt: '2026-12-18T19:00:00Z',
  };
  fin = computeBookingFinancials(booking, [p1, p2, p3]);
  assert.equal(fin.totalPaid, 45000);
  assert.equal(fin.remainingAmount, 0);
  assert.equal(fin.displayStatus, 'Fully Paid');
});

test('customer ledger auto-generates accurately from bookings and payments', () => {
  const customer: Customer = {
    id: 'c1',
    fullName: 'Usman Tariq',
    phone: '03001234567',
    address: 'Model Town',
    notes: '',
    createdAt: '2026-12-16T08:00:00Z',
    updatedAt: '2026-12-16T08:00:00Z',
  };
  const bookings: Booking[] = [
    {
      id: 'bk1',
      customerId: 'c1',
      customerName: 'Usman Tariq',
      customerPhone: '03001234567',
      customerAddress: 'Model Town',
      bookingDate: '2026-12-16',
      eventDate: '2026-12-18',
      deliveryTime: '20:00',
      deghQuantity: 3,
      totalAmount: 45000,
      paymentStatus: 'partially_paid',
      fulfilmentStatus: 'upcoming',
      notes: '',
      createdAt: '2026-12-16T08:00:00Z',
      updatedAt: '2026-12-16T08:00:00Z',
    },
  ];
  const payments: BookingPayment[] = [
    {
      id: 'p1',
      bookingId: 'bk1',
      customerId: 'c1',
      paymentDate: '2026-12-16',
      amount: 15000,
      paymentMethod: 'Cash',
      description: 'Advance Payment',
      createdAt: '2026-12-16T08:05:00Z',
    },
    {
      id: 'p2',
      bookingId: 'bk1',
      customerId: 'c1',
      paymentDate: '2026-12-18',
      amount: 10000,
      paymentMethod: 'Bank',
      description: 'Additional Payment',
      createdAt: '2026-12-18T10:00:00Z',
    },
  ];

  const summary = computeCustomerLedger(customer, bookings, payments);
  assert.equal(summary.totalBookingValue, 45000);
  assert.equal(summary.totalPaymentsReceived, 25000);
  assert.equal(summary.outstandingBalance, 20000);
  assert.equal(summary.ledger.length, 3);
  assert.equal(summary.ledger[0].runningBalance, 45000);
  assert.equal(summary.ledger[1].runningBalance, 30000);
  assert.equal(summary.ledger[2].runningBalance, 20000);
});

test('operating profit vs cash remaining: excludes home/personal from profit & never double-counts booking advances', () => {
  const state = createEmptyState(100000); // Opening Cash = 100,000

  // 1. Daily shop sale = 50,000
  state.dailySales.push({
    id: 's1',
    saleDate: '2026-12-16',
    totalAmount: 50000,
    notes: 'Shop counter sales',
    auditHistory: [],
    createdAt: '2026-12-16T21:00:00Z',
    updatedAt: '2026-12-16T21:00:00Z',
  });

  // 2. Booking of 45,000 with 15,000 advance received (still upcoming)
  state.bookings.push({
    id: 'bk1',
    customerId: 'c1',
    customerName: 'Bilal',
    customerPhone: '0321',
    customerAddress: 'DHA',
    bookingDate: '2026-12-16',
    eventDate: '2026-12-18',
    deliveryTime: '20:00',
    deghQuantity: 3,
    totalAmount: 45000,
    paymentStatus: 'advance_received',
    fulfilmentStatus: 'upcoming',
    notes: '',
    createdAt: '2026-12-16T10:00:00Z',
    updatedAt: '2026-12-16T10:00:00Z',
  });
  state.bookingPayments.push({
    id: 'bp1',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-16',
    amount: 15000,
    paymentMethod: 'Cash',
    description: 'Advance Payment',
    createdAt: '2026-12-16T10:05:00Z',
  });

  // 3. Business expense = 12,000 (Rice) + 6,500 (Daily Wages) = 18,500
  state.expenses.push(
    {
      id: 'e1',
      expenseDate: '2026-12-16',
      mainCategory: 'raw_materials',
      subCategory: 'Rice',
      classification: 'business',
      amount: 12000,
      paymentMethod: 'Cash',
      description: 'Basmati rice purchase',
      notes: '',
      createdAt: '2026-12-16T09:00:00Z',
      updatedAt: '2026-12-16T09:00:00Z',
    },
    {
      id: 'e2',
      expenseDate: '2026-12-16',
      mainCategory: 'staff',
      subCategory: 'Daily Wages',
      classification: 'business',
      amount: 6500,
      paymentMethod: 'Cash',
      description: 'Kitchen helper wages',
      notes: '',
      createdAt: '2026-12-16T18:00:00Z',
      updatedAt: '2026-12-16T18:00:00Z',
    },
    // 4. Home/Personal expense = 10,000 (must NOT reduce business operating profit, MUST reduce cash remaining)
    {
      id: 'e3',
      expenseDate: '2026-12-16',
      mainCategory: 'home',
      subCategory: 'Household Grocery',
      classification: 'personal',
      amount: 10000,
      paymentMethod: 'Cash',
      description: 'Home groceries',
      notes: '',
      createdAt: '2026-12-16T19:00:00Z',
      updatedAt: '2026-12-16T19:00:00Z',
    },
  );

  // Before booking completion:
  // Operating Profit = 50,000 (shop) + 0 (completed catering) - 18,500 (business exp) = 31,500
  // Cash Remaining = 100,000 (opening) + 50,000 (shop) + 15,000 (advance) - 28,500 (all exp) = 136,500
  let report = computeFinancialMetrics(state, { start: '2026-12-16', end: '2026-12-16' });
  assert.equal(report.shopSales, 50000);
  assert.equal(report.completedCateringRevenue, 0);
  assert.equal(report.businessOperatingExpenses, 18500);
  assert.equal(report.homeAndPersonalExpenses, 10000);
  assert.equal(report.businessOperatingProfit, 31500);
  assert.equal(report.cashRemaining, 136500);
  assert.equal(report.totalOutstandingReceivables, 30000);

  // Now complete booking on Dec 18 and collect remaining 30,000:
  state.bookings[0].fulfilmentStatus = 'completed';
  state.bookings[0].completedDate = '2026-12-18';
  state.bookingPayments.push({
    id: 'bp2',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-18',
    amount: 30000,
    paymentMethod: 'Bank',
    description: 'Remaining balance on delivery',
    createdAt: '2026-12-18T20:00:00Z',
  });

  // Full month check: revenue MUST be 50,000 + 45,000 = 95,000 (NOT 95,000 + 15,000 advance!)
  report = computeFinancialMetrics(state, { start: '2026-12-01', end: '2026-12-31' });
  assert.equal(report.completedCateringRevenue, 45000);
  assert.equal(report.totalRecognizedRevenue, 95000);
  assert.equal(report.businessOperatingProfit, 95000 - 18500);
  // Cash remaining = 100,000 + 50,000 + 15,000 + 30,000 - 28,500 = 166,500
  assert.equal(report.cashRemaining, 166500);
  assert.equal(report.totalOutstandingReceivables, 0);
});

test('staff daily wage and monthly salary calculations', () => {
  const dailySummary = computeStaffSummary(
    {
      id: 'st1',
      name: 'Rashid',
      phone: '0301',
      employmentType: 'daily_wage',
      rateAmount: 2000,
      joiningDate: '2026-01-01',
      notes: '',
      active: true,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    [
      { id: 'a1', staffId: 'st1', attendanceDate: '2026-12-14', present: true, dailyWageSnapshot: 2000, notes: '', createdAt: '' },
      { id: 'a2', staffId: 'st1', attendanceDate: '2026-12-15', present: true, dailyWageSnapshot: 2000, notes: '', createdAt: '' },
      { id: 'a3', staffId: 'st1', attendanceDate: '2026-12-16', present: true, dailyWageSnapshot: 2000, notes: '', createdAt: '' },
    ],
    [
      { id: 'sp1', staffId: 'st1', paymentDate: '2026-12-15', amount: 3500, paymentMethod: 'Cash', description: 'Partial wage', createdAt: '' },
    ],
    '2026-12',
  );
  assert.equal(dailySummary.totalPresentDays, 3);
  assert.equal(dailySummary.totalEarned, 6000);
  assert.equal(dailySummary.totalPaid, 3500);
  assert.equal(dailySummary.outstandingAmount, 2500);

  const monthlySummary = computeStaffSummary(
    {
      id: 'st2',
      name: 'Ustad Kareem',
      phone: '0302',
      employmentType: 'monthly_salary',
      rateAmount: 65000,
      joiningDate: '2025-05-01',
      notes: 'Head Biryani Chef',
      active: true,
      createdAt: '2025-05-01',
      updatedAt: '2025-05-01',
    },
    [],
    [
      { id: 'sp2', staffId: 'st2', paymentDate: '2026-12-10', amount: 25000, paymentMethod: 'Bank', salaryMonth: '2026-12', description: 'Mid-month advance', createdAt: '' },
    ],
    '2026-12',
  );
  assert.equal(monthlySummary.paidCurrentMonth, 25000);
  assert.equal(monthlySummary.remainingCurrentMonth, 40000);
});

test('duplicate daily sale prevention detects existing date', () => {
  const sales = [
    {
      id: 's1',
      saleDate: '2026-12-16',
      totalAmount: 50000,
      notes: '',
      auditHistory: [],
      createdAt: '',
      updatedAt: '',
    },
  ];
  assert.equal(hasDuplicateDailySale(sales, '2026-12-16'), true);
  assert.equal(hasDuplicateDailySale(sales, '2026-12-16', 's1'), false);
  assert.equal(hasDuplicateDailySale(sales, '2026-12-17'), false);
});

test('account balances (Cash, Bank, EasyPaisa, JazzCash) roll over opening balances and reconcile to Cash in Hand', () => {
  const state = createEmptyState(100000);
  state.settings.openingBalances = {
    cash: 50000,
    bank: 30000,
    easypaisa: 12000,
    jazzcash: 8000,
  };

  // Yesterday's sale (Dec 15): rolls into Today's Opening
  state.dailySales.push({
    id: 's_prev',
    saleDate: '2026-12-15',
    totalAmount: 20000,
    paymentBreakdown: { cash: 10000, bank: 5000, easypaisa: 3000, jazzcash: 2000 },
    notes: '',
    auditHistory: [],
    createdAt: '',
    updatedAt: '',
  });

  // Today's sale (Dec 16)
  state.dailySales.push({
    id: 's_today',
    saleDate: '2026-12-16',
    totalAmount: 30000,
    paymentBreakdown: { cash: 15000, bank: 8000, easypaisa: 4000, jazzcash: 3000 },
    notes: '',
    auditHistory: [],
    createdAt: '',
    updatedAt: '',
  });

  // Today's booking payment via EasyPaisa
  state.bookingPayments.push({
    id: 'bp_ep',
    bookingId: 'bk1',
    customerId: 'c1',
    paymentDate: '2026-12-16',
    amount: 10000,
    paymentMethod: 'EasyPaisa',
    description: 'Advance via EasyPaisa',
    createdAt: '',
  });

  // Today's expense via JazzCash
  state.expenses.push({
    id: 'e_jc',
    expenseDate: '2026-12-16',
    mainCategory: 'raw_materials',
    subCategory: 'Rice',
    classification: 'business',
    amount: 4500,
    paymentMethod: 'JazzCash',
    description: 'Rice paid via JazzCash',
    notes: '',
    createdAt: '',
    updatedAt: '',
  });

  const todayRange = { start: '2026-12-16', end: '2026-12-16' };
  const rows = computeAccountBalances(state, todayRange);
  const byId = Object.fromEntries(rows.map((r) => [r.channel, r]));

  assert.equal(byId.cash.opening, 60000);
  assert.equal(byId.cash.moneyIn, 15000);
  assert.equal(byId.cash.closing, 75000);

  assert.equal(byId.bank.opening, 35000);
  assert.equal(byId.bank.moneyIn, 8000);
  assert.equal(byId.bank.closing, 43000);

  assert.equal(byId.easypaisa.opening, 15000);
  assert.equal(byId.easypaisa.moneyIn, 14000);
  assert.equal(byId.easypaisa.closing, 29000);

  assert.equal(byId.jazzcash.opening, 10000);
  assert.equal(byId.jazzcash.moneyIn, 3000);
  assert.equal(byId.jazzcash.moneyOut, 4500);
  assert.equal(byId.jazzcash.closing, 8500);

  // Sum of all 4 closing balances must equal metrics.cashRemaining
  const metrics = computeFinancialMetrics(state, todayRange);
  const sumClosing = sumMoney(rows.map((r) => r.closing));
  assert.equal(sumClosing, metrics.cashRemaining);
});

test('formatPKR displays clean comma-formatted numbers without PKR prefix or k/M abbreviations', () => {
  assert.equal(formatPKR(0), '0');
  assert.equal(formatPKR(9500), '9,500');
  assert.equal(formatPKR(18500, true), '18,500');
  assert.equal(formatPKR(129500, true), '129,500');
  assert.equal(formatPKR(1150500, true), '1,150,500');
  assert.equal(formatPKR(-45000, true), '-45,000');
});

test('formatBookingOrderLabel respects custom order titles and falls back cleanly without hardcoding Biryani', () => {
  assert.equal(formatBookingOrderLabel({ deghQuantity: 1, orderTitle: '1 Degh Korma' }), '1 Degh Korma');
  assert.equal(formatBookingOrderLabel({ deghQuantity: 2, orderTitle: '  2 Pulao Degh  ' }), '2 Pulao Degh');
  assert.equal(formatBookingOrderLabel({ deghQuantity: 1 }), '1 Degh');
  assert.equal(formatBookingOrderLabel({ deghQuantity: 3, orderTitle: '' }), '3 Deghs');
});

test('formatTime12 converts 24-hour times to clean 12-hour AM/PM labels', () => {
  assert.equal(formatTime12('20:00'), '8:00 PM');
  assert.equal(formatTime12('00:30'), '12:30 AM');
  assert.equal(formatTime12('12:15'), '12:15 PM');
  assert.equal(formatTime12('09:05'), '9:05 AM');
  assert.equal(formatTime12(''), '');
});

test('getTodayLocalIsoDate returns a valid YYYY-MM-DD local date', () => {
  const today = getTodayLocalIsoDate();
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
});

test('split 50,000 daily income deducts cash, bank, easypaisa, jazzcash expenses accurately per account', () => {
  const state = createEmptyState(0);
  state.settings.openingBalances = { cash: 0, bank: 0, easypaisa: 0, jazzcash: 0 };

  // Today's 50,000 income split across all 4 channels
  state.dailySales.push({
    id: 'sale_split',
    saleDate: '2026-12-20',
    totalAmount: 50000,
    paymentBreakdown: { cash: 10000, bank: 20000, easypaisa: 12000, jazzcash: 8000 },
    notes: 'Split counter sale',
    auditHistory: [],
    createdAt: '',
    updatedAt: '',
  });

  // Expenses from Cash (home grocery 3,000), Bank (room rent 12,000), EasyPaisa (spices 2,000)
  state.expenses.push(
    {
      id: 'exp_cash',
      expenseDate: '2026-12-20',
      mainCategory: 'home',
      subCategory: 'Household Grocery',
      classification: 'personal',
      amount: 3000,
      paymentMethod: 'Cash',
      description: 'Home grocery',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'exp_bank',
      expenseDate: '2026-12-20',
      mainCategory: 'shop',
      subCategory: 'Shop Rent',
      classification: 'business',
      amount: 12000,
      paymentMethod: 'Bank',
      description: 'Room rent',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'exp_ep',
      expenseDate: '2026-12-20',
      mainCategory: 'raw_materials',
      subCategory: 'Spices',
      classification: 'business',
      amount: 2000,
      paymentMethod: 'EasyPaisa',
      description: 'Spices',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  );

  const range = { start: '2026-12-20', end: '2026-12-20' };
  const rows = computeAccountBalances(state, range);
  const byId = Object.fromEntries(rows.map((r) => [r.channel, r]));

  // Cash: 10,000 - 3,000 = 7,000
  assert.equal(byId.cash.closing, 7000);
  // Bank: 20,000 - 12,000 = 8,000
  assert.equal(byId.bank.closing, 8000);
  // EasyPaisa: 12,000 - 2,000 = 10,000
  assert.equal(byId.easypaisa.closing, 10000);
  // JazzCash: 8,000 untouched
  assert.equal(byId.jazzcash.closing, 8000);

  const metrics = computeFinancialMetrics(state, range);
  // Business operating profit excludes home grocery (50,000 - 14,000 = 36,000)
  assert.equal(metrics.businessOperatingProfit, 36000);
  // Cash remaining includes all expenses (50,000 - 17,000 = 33,000)
  assert.equal(metrics.cashRemaining, 33000);
  assert.equal(sumMoney(rows.map((r) => r.closing)), metrics.cashRemaining);
});

test('computeBookingAlerts notifies for today events, overdue bookings, payment due dates, and upcoming bookings', () => {
  const bookings: Booking[] = [
    {
      id: 'bk_today',
      customerId: 'c1',
      customerName: 'Usman',
      customerPhone: '0300',
      customerAddress: '',
      bookingDate: '2026-12-01',
      eventDate: '2026-12-10',
      paymentDueDate: null,
      deliveryTime: '20:00',
      deghQuantity: 2,
      totalAmount: 30000,
      paymentStatus: 'fully_paid',
      fulfilmentStatus: 'upcoming',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'bk_pay_due',
      customerId: 'c2',
      customerName: 'Bilal',
      customerPhone: '0301',
      customerAddress: '',
      bookingDate: '2026-12-01',
      eventDate: '2026-12-25',
      paymentDueDate: '2026-12-10',
      deliveryTime: '19:00',
      deghQuantity: 3,
      totalAmount: 45000,
      paymentStatus: 'advance_received',
      fulfilmentStatus: 'upcoming',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'bk_soon',
      customerId: 'c3',
      customerName: 'Ayesha',
      customerPhone: '0302',
      customerAddress: '',
      bookingDate: '2026-12-05',
      eventDate: '2026-12-12',
      paymentDueDate: null,
      deliveryTime: '18:00',
      deghQuantity: 1,
      totalAmount: 15000,
      paymentStatus: 'fully_paid',
      fulfilmentStatus: 'upcoming',
      notes: '',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const payments: BookingPayment[] = [
    {
      id: 'p1',
      bookingId: 'bk_today',
      customerId: 'c1',
      paymentDate: '2026-12-01',
      amount: 30000,
      paymentMethod: 'Cash',
      description: 'Full',
      createdAt: '',
    },
    {
      id: 'p2',
      bookingId: 'bk_pay_due',
      customerId: 'c2',
      paymentDate: '2026-12-01',
      amount: 15000,
      paymentMethod: 'Bank',
      description: 'Advance',
      createdAt: '',
    },
    {
      id: 'p3',
      bookingId: 'bk_soon',
      customerId: 'c3',
      paymentDate: '2026-12-05',
      amount: 15000,
      paymentMethod: 'Cash',
      description: 'Full',
      createdAt: '',
    },
  ];

  const alerts = computeBookingAlerts(bookings, payments, '2026-12-10');
  assert.equal(alerts.length, 3);
  assert.ok(alerts.some((a) => a.bookingId === 'bk_today' && a.kind === 'event_today'));
  assert.ok(alerts.some((a) => a.bookingId === 'bk_pay_due' && a.kind === 'payment_due'));
  assert.ok(alerts.some((a) => a.bookingId === 'bk_soon' && a.kind === 'event_upcoming'));
});


