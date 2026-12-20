import type { ServerResponse } from 'node:http';
import type { DateFilterPreset } from '../src/types/domain.ts';
import {
  buildMonthlyTrendSeries,
  computeAccountBalances,
  computeCustomerLedger,
  computeFinancialMetrics,
  getDateRangeForPreset,
  getTodayLocalIsoDate,
} from '../src/utils/finance.ts';
import { isDatabaseConfigured, loadAllTablesAsState } from './_lib/db.ts';
import { type ApiRequest, getQueryParams, paginateArray, sendJson } from './_lib/http.ts';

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
    const state = await loadAllTablesAsState();
    const preset = (params.get('preset') as DateFilterPreset) || 'month';
    const refDate = params.get('referenceDate') || state.settings.referenceDate || getTodayLocalIsoDate();
    const customStart = params.get('start') || undefined;
    const customEnd = params.get('end') || undefined;
    const range = getDateRangeForPreset(preset, refDate, customStart, customEnd);

    const metrics = computeFinancialMetrics(state, range);
    const accountBalances = computeAccountBalances(state, range);
    const monthlySeries = buildMonthlyTrendSeries(state, refDate);

    const filteredSales = state.dailySales
      .filter((s) => (!range.start || s.saleDate >= range.start) && (!range.end || s.saleDate <= range.end))
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate));

    const receivables = state.customers
      .map((c) => {
        const full = computeCustomerLedger(c, state.bookings, state.bookingPayments);
        return {
          customer: full.customer,
          totalBookings: full.totalBookings,
          totalBookingValue: full.totalBookingValue,
          totalPaymentsReceived: full.totalPaymentsReceived,
          outstandingBalance: full.outstandingBalance,
        };
      })
      .filter((s) => s.outstandingBalance > 0)
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

    const salesPage = Math.max(1, Number(params.get('salesPage') || 1) || 1);
    const recPage = Math.max(1, Number(params.get('receivablesPage') || 1) || 1);

    const pagedSales = paginateArray(filteredSales, salesPage, 10);
    const pagedReceivables = paginateArray(receivables, recPage, 10);

    sendJson(res, 200, {
      configured: true,
      metrics,
      accountBalances,
      monthlySeries,
      sales: pagedSales.items,
      salesPagination: pagedSales.pagination,
      receivables: pagedReceivables.items,
      receivablesPagination: pagedReceivables.pagination,
    });
  } catch (err) {
    console.error('GET /api/reports error:', err);
    sendJson(res, 500, { error: 'Failed to load reports data.' });
  }
}
