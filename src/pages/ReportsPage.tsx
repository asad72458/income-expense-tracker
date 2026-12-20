import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronRight, Download } from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { DailySale, DateFilterPreset } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  type AccountBalanceRow,
  type CustomerSummary,
  type FinancialMetrics,
  type SalesChartPoint,
  buildMonthlyTrendSeries,
  computeAccountBalances,
  computeCustomerLedger,
  computeFinancialMetrics,
  formatDisplayDate,
  formatPKR,
  getDateRangeForPreset,
  sumMoney,
} from '../utils/finance';

interface ReportsPageProps {
  onOpenCustomerLedger: (customerId: string) => void;
}

type ReportTab = 'profit' | 'sales' | 'bookings' | 'expenses' | 'receivables';

const REPORT_SALES_COLUMNS: ColumnDef[] = [
  { id: 'date', label: 'Date' },
  { id: 'amount', label: 'Amount' },
  { id: 'notes', label: 'Notes' },
];

const REPORT_RECEIVABLES_COLUMNS: ColumnDef[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'total', label: 'Total' },
  { id: 'received', label: 'Paid' },
  { id: 'due', label: 'Balance Due' },
];

const REPORT_TABS: Array<[ReportTab, string]> = [
  ['profit', 'Profit & Cash'],
  ['sales', 'Sales'],
  ['bookings', 'Bookings'],
  ['expenses', 'Expenses'],
  ['receivables', 'Unpaid'],
];

const PERIOD_CHIPS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
];

export const ReportsPage: React.FC<ReportsPageProps> = ({ onOpenCustomerLedger }) => {
  const { state, apiConfigured, dataVersion, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<ReportTab>('profit');
  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [customStart, setCustomStart] = useState(state.settings.referenceDate.slice(0, 8) + '01');
  const [customEnd, setCustomEnd] = useState(state.settings.referenceDate);
  const [salesPage, setSalesPage] = useState(1);
  const [receivablesPage, setReceivablesPage] = useState(1);

  useEffect(() => {
    setSalesPage(1);
    setReceivablesPage(1);
  }, [preset, customStart, customEnd]);

  const salesCols = useColumnVisibility('report_sales', REPORT_SALES_COLUMNS);
  const recCols = useColumnVisibility('report_receivables', REPORT_RECEIVABLES_COLUMNS);

  const reportsUrl = `/api/reports?preset=${encodeURIComponent(preset)}&start=${encodeURIComponent(customStart)}&end=${encodeURIComponent(customEnd)}&salesPage=${salesPage}&receivablesPage=${receivablesPage}&referenceDate=${encodeURIComponent(state.settings.referenceDate)}`;
  const { data: apiReports } = useCachedApi<{
    configured?: boolean;
    metrics: FinancialMetrics;
    accountBalances: AccountBalanceRow[];
    monthlySeries: SalesChartPoint[];
    sales: DailySale[];
    salesPagination: PaginationMeta;
    receivables: Array<Omit<CustomerSummary, 'ledger' | 'activeBookings' | 'lastBookingDate'>>;
    receivablesPagination: PaginationMeta;
  }>(reportsUrl, dataVersion, apiConfigured);

  const range = useMemo(
    () => getDateRangeForPreset(preset, state.settings.referenceDate, customStart, customEnd),
    [preset, state.settings.referenceDate, customStart, customEnd],
  );

  const metrics = useMemo(
    () => apiReports?.metrics ?? computeFinancialMetrics(state, range),
    [apiReports, state, range],
  );
  const accountBalances = useMemo(
    () => apiReports?.accountBalances ?? computeAccountBalances(state, range),
    [apiReports, state, range],
  );
  const monthlySeries = useMemo(
    () => apiReports?.monthlySeries ?? buildMonthlyTrendSeries(state, state.settings.referenceDate),
    [apiReports, state],
  );

  const localReportSales = useMemo(() => {
    return state.dailySales
      .filter(
        (s) =>
          (!range.start || s.saleDate >= range.start) && (!range.end || s.saleDate <= range.end),
      )
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
  }, [state.dailySales, range]);

  const salesPagination: PaginationMeta = useMemo(() => {
    if (apiReports?.salesPagination) return apiReports.salesPagination;
    const total = localReportSales.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(salesPage, totalPages), limit: 10, total, totalPages };
  }, [apiReports, localReportSales.length, salesPage]);

  const filteredReportSales = useMemo(() => {
    if (apiReports?.sales) return apiReports.sales;
    const start = (salesPagination.page - 1) * 10;
    return localReportSales.slice(start, start + 10);
  }, [apiReports, localReportSales, salesPagination.page]);

  const localReceivables = useMemo(() => {
    return state.customers
      .map((c) => computeCustomerLedger(c, state.bookings, state.bookingPayments))
      .filter((s) => s.outstandingBalance > 0)
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance);
  }, [state.customers, state.bookings, state.bookingPayments]);

  const receivablesPagination: PaginationMeta = useMemo(() => {
    if (apiReports?.receivablesPagination) return apiReports.receivablesPagination;
    const total = localReceivables.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(receivablesPage, totalPages), limit: 10, total, totalPages };
  }, [apiReports, localReceivables.length, receivablesPage]);

  const receivablesList = useMemo(() => {
    if (apiReports?.receivables) return apiReports.receivables;
    const start = (receivablesPagination.page - 1) * 10;
    return localReceivables.slice(start, start + 10);
  }, [apiReports, localReceivables, receivablesPagination.page]);

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['Metric', 'Amount'],
      ['Shop Sales', String(metrics.shopSales)],
      ['Completed Bookings', String(metrics.completedCateringRevenue)],
      ['Total Income', String(metrics.totalRecognizedRevenue)],
      ['Shop Costs', String(metrics.businessOperatingExpenses)],
      ['Shop Profit', String(metrics.businessOperatingProfit)],
      ['Home & Personal Expenses', String(metrics.homeAndPersonalExpenses)],
      ['Starting Cash', String(metrics.openingCash)],
      ['Money Received (All Time)', String(metrics.totalCashReceiptsAllTime)],
      ['Money Spent (All Time)', String(metrics.totalCashPaymentsAllTime)],
      ['Cash in Hand', String(metrics.cashRemaining)],
      ['Unpaid Customer Balances', String(metrics.totalOutstandingReceivables)],
      ['', ''],
      ['Account', 'Opening / In / Out / Closing'],
      ...accountBalances.map((a) => [
        a.label,
        `Open ${a.opening} | In +${a.moneyIn} | Out -${a.moneyOut} | Closing ${a.closing}`,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biryani-house-report-${preset}-${state.settings.referenceDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Report downloaded.');
  };

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B]">Reports</h1>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-white border border-[#E2E8F0] text-[#1E293B] text-xs font-semibold hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#2563EB]" />
          Download CSV
        </button>
      </div>

      {/* Mobile Native Horizontal Tabs + Period Chips + CSV Pill */}
      <div className="sm:hidden space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          {REPORT_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {PERIOD_CHIPS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  preset === p.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-[#E2E8F0]/75 text-[#475569]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            aria-label="Download CSV"
            className="h-7 px-2.5 rounded-full bg-white border border-[#E2E8F0] text-[#2563EB] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 active:scale-95"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0]"
            />
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0]"
            />
          </div>
        )}
      </div>

      {/* Tablet/Desktop Report Selector + Date Filter */}
      <div className="hidden sm:flex bg-white rounded-[14px] border border-[#E2E8F0] p-4 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
          {REPORT_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === id
                  ? 'bg-white text-[#2563EB] font-semibold'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Report date period"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateFilterPreset)}
            className="px-3 py-2 font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
            <option value="custom">Custom Range</option>
          </select>
          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0]"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0]"
              />
            </>
          )}
        </div>
      </div>

      {/* TAB 1: PROFIT & CASH */}
      {activeTab === 'profit' && (
        <div className="space-y-4 lg:space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5">
            {/* Shop Profit */}
            <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3">
              <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
                Shop Profit
              </h2>
              <div className="divide-y divide-[#F1F5F9] text-[13px] lg:text-sm">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Shop Sales</span>
                  <span className="font-mono-num font-semibold text-[#1E293B] whitespace-nowrap shrink-0">
                    {formatPKR(metrics.shopSales)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Completed Bookings</span>
                  <span className="font-mono-num font-semibold text-[#1E293B] whitespace-nowrap shrink-0">
                    {formatPKR(metrics.completedCateringRevenue)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="font-semibold text-[#1E293B]">Total Income</span>
                  <span className="font-mono-num font-bold text-[#16A34A] whitespace-nowrap shrink-0">
                    {formatPKR(metrics.totalRecognizedRevenue)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Shop Costs</span>
                  <span className="font-mono-num font-semibold text-[#DC2626] whitespace-nowrap shrink-0">
                    - {formatPKR(metrics.businessOperatingExpenses)}
                  </span>
                </div>
                <div className="pt-3 flex items-center justify-between gap-4">
                  <span className="text-[15px] lg:text-base font-bold text-[#1E293B]">
                    Shop Profit
                  </span>
                  <span
                    className={`font-mono-num text-[17px] lg:text-lg font-extrabold whitespace-nowrap shrink-0 ${
                      metrics.businessOperatingProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {formatPKR(metrics.businessOperatingProfit)}
                  </span>
                </div>
              </div>
              <div className="text-[11px] lg:text-xs text-[#64748B] flex items-center justify-between pt-1">
                <span>Home &amp; Personal</span>
                <span className="font-mono-num font-semibold text-[#475569]">
                  {formatPKR(metrics.homeAndPersonalExpenses)}
                </span>
              </div>
            </section>

            {/* Cash in Hand */}
            <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3">
              <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
                Cash in Hand
              </h2>
              <div className="divide-y divide-[#F1F5F9] text-[13px] lg:text-sm">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Starting Cash</span>
                  <span className="font-mono-num font-semibold text-[#1E293B] whitespace-nowrap shrink-0">
                    {formatPKR(metrics.openingCash)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Money Received</span>
                  <span className="font-mono-num font-semibold text-[#16A34A] whitespace-nowrap shrink-0">
                    + {formatPKR(metrics.totalCashReceiptsAllTime)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <span className="text-[#475569]">Money Spent</span>
                  <span className="font-mono-num font-semibold text-[#DC2626] whitespace-nowrap shrink-0">
                    - {formatPKR(metrics.totalCashPaymentsAllTime)}
                  </span>
                </div>
                <div className="pt-3 flex items-center justify-between gap-4">
                  <span className="text-[15px] lg:text-base font-bold text-[#1E293B]">
                    Cash in Hand
                  </span>
                  <span className="font-mono-num text-[17px] lg:text-lg font-extrabold text-[#1E293B] whitespace-nowrap shrink-0">
                    {formatPKR(metrics.cashRemaining)}
                  </span>
                </div>
              </div>
              <div className="text-[11px] lg:text-xs text-[#64748B] flex items-center justify-between pt-1">
                <span>Period Change</span>
                <span
                  className={`font-mono-num font-bold ${
                    metrics.periodNetCashFlow >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                  }`}
                >
                  {metrics.periodNetCashFlow >= 0 ? '+' : ''}
                  {formatPKR(metrics.periodNetCashFlow)}
                </span>
              </div>
            </section>
          </div>

          {/* Money by Account */}
          <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
            <div className="px-4 lg:px-5 py-3.5 lg:py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-2">
              <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
                Money by Account
              </h2>
              <span className="font-mono-num text-sm font-extrabold text-[#1E293B] whitespace-nowrap shrink-0">
                {formatPKR(sumMoney(accountBalances.map((a) => a.closing)))}
              </span>
            </div>

            {/* Mobile Grouped Account List */}
            <div className="md:hidden divide-y divide-[#F1F5F9]">
              {accountBalances.map((acc) => (
                <div key={acc.channel} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AccountChannelBadge channel={acc.channel} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#1E293B] truncate">{acc.label}</p>
                      <p className="text-[11px] font-mono-num text-[#64748B] mt-0.5 truncate">
                        Open {formatPKR(acc.opening)}
                        {acc.moneyIn > 0 && (
                          <span className="text-[#16A34A] font-semibold">
                            {' '}· +{formatPKR(acc.moneyIn)}
                          </span>
                        )}
                        {acc.moneyOut > 0 && (
                          <span className="text-[#DC2626] font-semibold">
                            {' '}· -{formatPKR(acc.moneyOut)}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono-num text-[15px] font-extrabold whitespace-nowrap shrink-0 ${
                      acc.closing < 0
                        ? 'text-[#DC2626]'
                        : acc.closing === 0
                          ? 'text-[#94A3B8]'
                          : 'text-[#1E293B]'
                    }`}
                  >
                    {formatPKR(acc.closing)}
                  </span>
                </div>
              ))}
            </div>

            {/* Desktop Account Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                    <th className="py-3 px-5">Account</th>
                    <th className="py-3 px-5 text-right">Opening</th>
                    <th className="py-3 px-5 text-right">Money In</th>
                    <th className="py-3 px-5 text-right">Money Out</th>
                    <th className="py-3 px-5 text-right">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {accountBalances.map((acc) => (
                    <tr key={acc.channel} className="hover:bg-[#F8FAFC]">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <AccountChannelBadge channel={acc.channel} size="sm" />
                          <span className="font-semibold text-[#1E293B]">{acc.label}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-num text-[#475569] whitespace-nowrap">
                        {formatPKR(acc.opening)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-num font-semibold text-[#16A34A] whitespace-nowrap">
                        + {formatPKR(acc.moneyIn)}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono-num font-semibold text-[#DC2626] whitespace-nowrap">
                        - {formatPKR(acc.moneyOut)}
                      </td>
                      <td
                        className={`py-3.5 px-5 text-right font-mono-num font-extrabold whitespace-nowrap ${
                          acc.closing < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'
                        }`}
                      >
                        {formatPKR(acc.closing)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#F8FAFC] font-bold">
                    <td className="py-3.5 px-5 text-[#1E293B]">Total</td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-[#1E293B] whitespace-nowrap">
                      {formatPKR(sumMoney(accountBalances.map((a) => a.opening)))}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-[#16A34A] whitespace-nowrap">
                      + {formatPKR(sumMoney(accountBalances.map((a) => a.moneyIn)))}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-[#DC2626] whitespace-nowrap">
                      - {formatPKR(sumMoney(accountBalances.map((a) => a.moneyOut)))}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono-num text-[#1E293B] whitespace-nowrap">
                      {formatPKR(sumMoney(accountBalances.map((a) => a.closing)))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 6-Month Overview (Full Y-axis numbers, friendly 2-color palette) */}
          <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5">
            <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] mb-3 lg:mb-4 whitespace-nowrap">
              6-Month Overview
            </h2>
            <div className="w-full h-[220px] lg:h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlySeries}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 11 }} />
                  <YAxis
                    width={64}
                    tick={{ fill: '#64748B', fontSize: 10 }}
                    tickFormatter={(v: number) => Math.round(v).toLocaleString('en-PK')}
                  />
                  <Tooltip
                    formatter={(val: unknown) => formatPKR(Number(val || 0))}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '10px',
                      color: '#1E293B',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#1E293B', fontWeight: 600 }}
                    labelStyle={{ color: '#64748B', fontSize: '11px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="shopSales" name="Shop Sales" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="businessExpenses"
                    name="Shop Costs"
                    fill="#CBD5E1"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="operatingProfit"
                    name="Profit"
                    fill="#16A34A"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SALES REPORT */}
      {activeTab === 'sales' && (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
          <div className="px-4 lg:px-5 py-3.5 lg:py-4 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
                Shop Sales
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Total: <strong className="font-mono-num text-[#16A34A]">{formatPKR(metrics.shopSales)}</strong>
              </p>
            </div>
            <div className="hidden md:block">
              <ColumnVisibilityMenu
                columns={REPORT_SALES_COLUMNS}
                visibleMap={salesCols.visibleMap}
                onToggle={salesCols.toggle}
                onReset={salesCols.reset}
              />
            </div>
          </div>

          {/* Mobile Grouped List */}
          <div className="md:hidden divide-y divide-[#F1F5F9]">
            {filteredReportSales.map((s) => (
              <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#1E293B] tabular-nums">
                    {formatDisplayDate(s.saleDate, state.settings.dateFormat)}
                  </p>
                  {s.notes && <p className="text-[11px] text-[#64748B] truncate mt-0.5">{s.notes}</p>}
                </div>
                <span className="font-mono-num text-[14px] font-bold text-[#16A34A] whitespace-nowrap shrink-0">
                  {formatPKR(s.totalAmount)}
                </span>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  {salesCols.isVisible('date') && <th className="py-3 px-4">Date</th>}
                  {salesCols.isVisible('amount') && (
                    <th className="py-3 px-4 text-right">Amount</th>
                  )}
                  {salesCols.isVisible('notes') && <th className="py-3 px-4">Notes</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredReportSales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    {salesCols.isVisible('date') && (
                      <td className="py-3 px-4 text-xs tabular-nums text-[#64748B] whitespace-nowrap">
                        {formatDisplayDate(s.saleDate, state.settings.dateFormat)}
                      </td>
                    )}
                    {salesCols.isVisible('amount') && (
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-[#16A34A] whitespace-nowrap">
                        {formatPKR(s.totalAmount)}
                      </td>
                    )}
                    {salesCols.isVisible('notes') && (
                      <td className="py-3 px-4 text-xs text-[#475569]">{s.notes}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BOOKING REPORT */}
      {activeTab === 'bookings' && (
        <div className="space-y-3 lg:space-y-0">
          {/* Mobile Clean Grouped Lists */}
          <div className="lg:hidden space-y-3">
            <div className="bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] px-4">
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Total Bookings</span>
                <span className="font-mono-num text-[14px] font-bold text-[#1E293B]">
                  {metrics.totalBookingsCount}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Upcoming</span>
                <span className="font-mono-num text-[14px] font-bold text-[#2563EB]">
                  {metrics.activeBookingsCount}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Completed</span>
                <span className="font-mono-num text-[14px] font-bold text-[#16A34A]">
                  {metrics.completedBookingsCount}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Cancelled</span>
                <span className="font-mono-num text-[14px] font-bold text-[#DC2626]">
                  {metrics.cancelledBookingsCount}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] px-4">
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Total Value</span>
                <span className="font-mono-num text-[14px] font-bold text-[#1E293B]">
                  {formatPKR(metrics.totalBookingValue)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] text-[#475569]">Received</span>
                <span className="font-mono-num text-[14px] font-bold text-[#16A34A]">
                  {formatPKR(metrics.totalBookingPaymentsReceived)}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#1E293B]">Unpaid</span>
                <span className="font-mono-num text-[15px] font-extrabold text-[#1E293B]">
                  {formatPKR(metrics.totalOutstandingReceivables)}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Grid */}
          <div className="hidden lg:grid grid-cols-4 gap-4">
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Total Bookings</p>
              <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1">
                {metrics.totalBookingsCount}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Upcoming</p>
              <p className="font-mono-num text-xl font-bold text-[#2563EB] mt-1">
                {metrics.activeBookingsCount}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Done</p>
              <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1">
                {metrics.completedBookingsCount}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Cancelled</p>
              <p className="font-mono-num text-xl font-bold text-[#DC2626] mt-1">
                {metrics.cancelledBookingsCount}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4 col-span-2">
              <p className="text-xs text-[#64748B]">Total Booking Value</p>
              <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
                {formatPKR(metrics.totalBookingValue)}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Received</p>
              <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1 whitespace-nowrap">
                {formatPKR(metrics.totalBookingPaymentsReceived)}
              </p>
            </div>
            <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
              <p className="text-xs text-[#64748B]">Unpaid</p>
              <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
                {formatPKR(metrics.totalOutstandingReceivables)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSE REPORT */}
      {activeTab === 'expenses' && (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3">
          <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
            Expenses by Category
          </h2>
          <div className="divide-y divide-[#F1F5F9]">
            {metrics.expensesByCategory.map((c) => (
              <div key={c.category} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <div>
                    <p className="text-[13px] lg:text-sm font-semibold text-[#1E293B]">{c.label}</p>
                    <p className="text-[11px] lg:text-xs text-[#64748B]">
                      {c.classification === 'business' ? 'Shop' : 'Home & Personal'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono-num font-bold text-[13px] lg:text-sm text-[#1E293B] whitespace-nowrap">
                    {formatPKR(c.amount)}
                  </p>
                  <p className="text-[11px] text-[#64748B] tabular-nums">{c.percentage}%</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: UNPAID BALANCES */}
      {activeTab === 'receivables' && (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
          <div className="px-4 lg:px-5 py-3.5 lg:py-4 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
                Unpaid Balances
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Total Due:{' '}
                <strong className="font-mono-num text-[#1E293B]">
                  {formatPKR(metrics.totalOutstandingReceivables)}
                </strong>
              </p>
            </div>
            <div className="hidden md:block">
              <ColumnVisibilityMenu
                columns={REPORT_RECEIVABLES_COLUMNS}
                visibleMap={recCols.visibleMap}
                onToggle={recCols.toggle}
                onReset={recCols.reset}
              />
            </div>
          </div>
          {receivablesList.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B]">Everyone is paid up.</p>
          ) : (
            <>
              {/* Mobile Grouped Tappable Rows */}
              <div className="md:hidden divide-y divide-[#F1F5F9]">
                {receivablesList.map((s) => (
                  <button
                    key={s.customer.id}
                    type="button"
                    onClick={() => onOpenCustomerLedger(s.customer.id)}
                    className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                        {s.customer.fullName}
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5 font-mono-num">
                        Paid {formatPKR(s.totalPaymentsReceived)} · Total {formatPKR(s.totalBookingValue)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
                        {formatPKR(s.outstandingBalance)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                      {recCols.isVisible('customer') && <th className="py-3 px-4">Customer</th>}
                      {recCols.isVisible('total') && (
                        <th className="py-3 px-4 text-right">Total</th>
                      )}
                      {recCols.isVisible('received') && (
                        <th className="py-3 px-4 text-right">Paid</th>
                      )}
                      {recCols.isVisible('due') && (
                        <th className="py-3 px-4 text-right">Balance Due</th>
                      )}
                      <th className="py-3 px-4 text-right">Account</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {receivablesList.map((s) => (
                      <tr key={s.customer.id} className="hover:bg-[#F8FAFC]">
                        {recCols.isVisible('customer') && (
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#1E293B]">{s.customer.fullName}</p>
                            <p className="text-xs text-[#64748B]">{s.customer.phone}</p>
                          </td>
                        )}
                        {recCols.isVisible('total') && (
                          <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                            {formatPKR(s.totalBookingValue)}
                          </td>
                        )}
                        {recCols.isVisible('received') && (
                          <td className="py-3 px-4 text-right font-mono-num text-[#16A34A] whitespace-nowrap">
                            {formatPKR(s.totalPaymentsReceived)}
                          </td>
                        )}
                        {recCols.isVisible('due') && (
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-[#1E293B] whitespace-nowrap">
                            {formatPKR(s.outstandingBalance)}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenCustomerLedger(s.customer.id)}
                            className="text-xs font-semibold text-[#2563EB] hover:underline underline-offset-2"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
      {activeTab === 'receivables' && (
        <PaginationBar pagination={receivablesPagination} onPageChange={setReceivablesPage} />
      )}
      {activeTab === 'sales' && (
        <PaginationBar pagination={salesPagination} onPageChange={setSalesPage} />
      )}
    </div>
  );
};
