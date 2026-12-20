import type { ServerResponse } from 'node:http';
import type { DateFilterPreset } from '../src/types/domain.ts';
import {
  buildMonthlyTrendSeries,
  buildWeeklySalesSeries,
  computeAccountBalances,
  computeBookingAlerts,
  computeBookingFinancials,
  computeFinancialMetrics,
  getDateRangeForPreset,
  getTodayLocalIsoDate,
} from '../src/utils/finance.ts';
import { isDatabaseConfigured, loadAllTablesAsState } from './_lib/db.ts';
import { type ApiRequest, getQueryParams, sendJson } from './_lib/http.ts';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  if (!isDatabaseConfigured()) {
    sendJson(res, 200, { configured: false });
    return;
  }

  try {
    const params = getQueryParams(req);
    const preset = (params.get('preset') as DateFilterPreset) || 'today';
    const expensePeriod = params.get('expensePeriod') === 'today' ? 'today' : 'month';
    const state = await loadAllTablesAsState();
    const refDate = params.get('referenceDate') || state.settings.referenceDate || getTodayLocalIsoDate();

    const activeRange = getDateRangeForPreset(preset, refDate);
    const todayRange = getDateRangeForPreset('today', refDate);
    const expenseRange = getDateRangeForPreset(expensePeriod, refDate);

    const metrics = computeFinancialMetrics(state, activeRange);
    const todayMetrics = computeFinancialMetrics(state, todayRange);
    const expenseMetrics = computeFinancialMetrics(state, expenseRange);
    const accountBalances = computeAccountBalances(state, activeRange);
    const weeklySeries = buildWeeklySalesSeries(state, refDate);
    const monthlySeries = buildMonthlyTrendSeries(state, refDate);

    const upcomingBookings = state.bookings
      .filter((b) => b.fulfilmentStatus === 'upcoming')
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
      .slice(0, 3)
      .map((b) => ({
        booking: b,
        financials: computeBookingFinancials(b, state.bookingPayments),
      }));

    const customerMap = new Map(state.customers.map((c) => [c.id, c.fullName]));
    const recentPayments = [...state.bookingPayments]
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
      .slice(0, 4)
      .map((p) => ({
        ...p,
        customerName: customerMap.get(p.customerId) || 'Customer',
      }));

    const recentExpenses = [...state.expenses]
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
      .slice(0, 4);

    const recentActivities = state.auditLogs.slice(0, 4);
    const alerts = computeBookingAlerts(state.bookings, state.bookingPayments, refDate).slice(0, 10);

    sendJson(res, 200, {
      configured: true,
      referenceDate: refDate,
      settings: state.settings,
      metrics,
      todayProfit: todayMetrics.businessOperatingProfit,
      expenseMetrics: {
        totalExpenses: expenseMetrics.totalExpenses,
        expensesByCategory: expenseMetrics.expensesByCategory,
      },
      accountBalances,
      weeklySeries,
      monthlySeries,
      upcomingBookings,
      recentPayments,
      recentExpenses,
      recentActivities,
      alerts,
    });
  } catch (err) {
    console.error('GET /api/dashboard error:', err);
    sendJson(res, 500, { error: 'Failed to load dashboard data.' });
  }
}
