import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronRight,
  CreditCard,
  MoreVertical,
  Plus,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AccountChannelBadge } from '../components/BrandIcons';
import { useStore } from '../context/StoreContext';
import type {
  AuditLog,
  Booking,
  BookingPayment,
  DateFilterPreset,
  Expense,
  NavSection,
} from '../types/domain';
import { useCachedApi } from '../utils/apiCache';
import {
  type AccountBalanceRow,
  type BookingFinancials,
  type FinancialMetrics,
  type SalesChartPoint,
  buildMonthlyTrendSeries,
  buildWeeklySalesSeries,
  computeAccountBalances,
  computeBookingFinancials,
  computeFinancialMetrics,
  formatBookingOrderLabel,
  formatDisplayDate,
  formatPKR,
  formatShortDate,
  formatTime12,
  getDateRangeForPreset,
  normalizeMoneyChannel,
} from '../utils/finance';

interface DashboardApiResponse {
  configured?: boolean;
  metrics: FinancialMetrics;
  expenseMetrics: {
    totalExpenses: number;
    expensesByCategory: FinancialMetrics['expensesByCategory'];
  };
  accountBalances: AccountBalanceRow[];
  weeklySeries: SalesChartPoint[];
  monthlySeries: SalesChartPoint[];
  upcomingBookings: Array<{ booking: Booking; financials: BookingFinancials }>;
  recentPayments: Array<BookingPayment & { customerName: string }>;
  recentExpenses: Expense[];
  recentActivities: AuditLog[];
}

interface DashboardPageProps {
  onNavigate: (section: NavSection) => void;
  onOpenAddSale: () => void;
  onOpenAddBooking: () => void;
  onOpenAddExpense: () => void;
  onOpenAddCustomer: () => void;
  onOpenRecordPayment: (bookingId?: string) => void;
}

const MOBILE_PERIODS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All' },
];

const useIsDesktop = (): boolean => {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
};

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onOpenAddSale,
  onOpenAddBooking,
  onOpenAddExpense,
  onOpenAddCustomer,
  onOpenRecordPayment,
}) => {
  const { state, apiConfigured, dataVersion } = useStore();
  const isDesktop = useIsDesktop();
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('today');
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const periodMenuRef = useRef<HTMLDivElement>(null);
  const [chartMode, setChartMode] = useState<'week' | 'month' | 'profit'>('week');
  const [expensePeriod, setExpensePeriod] = useState<'month' | 'today'>('month');
  const [activityTab, setActivityTab] = useState<'activities' | 'payments' | 'expenses'>(
    'activities',
  );

  useEffect(() => {
    if (!periodMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (periodMenuRef.current && !periodMenuRef.current.contains(e.target as Node)) {
        setPeriodMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [periodMenuOpen]);

  const dashboardUrl = `/api/dashboard?preset=${encodeURIComponent(datePreset)}&expensePeriod=${encodeURIComponent(expensePeriod)}&referenceDate=${encodeURIComponent(state.settings.referenceDate)}`;
  const { data: apiDash } = useCachedApi<DashboardApiResponse>(
    dashboardUrl,
    dataVersion,
    apiConfigured,
  );

  const activeRange = useMemo(
    () => getDateRangeForPreset(datePreset, state.settings.referenceDate),
    [datePreset, state.settings.referenceDate],
  );

  const metrics = useMemo(
    () => apiDash?.metrics ?? computeFinancialMetrics(state, activeRange),
    [apiDash, state, activeRange],
  );

  const accountBalances = useMemo(
    () => apiDash?.accountBalances ?? computeAccountBalances(state, activeRange),
    [apiDash, state, activeRange],
  );

  const expenseMetrics = useMemo(() => {
    if (apiDash?.expenseMetrics) return apiDash.expenseMetrics;
    const r = getDateRangeForPreset(
      expensePeriod === 'today' ? 'today' : 'month',
      state.settings.referenceDate,
    );
    return computeFinancialMetrics(state, r);
  }, [apiDash, state, expensePeriod]);

  const weeklySeries = useMemo(
    () => apiDash?.weeklySeries ?? buildWeeklySalesSeries(state, state.settings.referenceDate),
    [apiDash, state],
  );

  const monthlySeries = useMemo(
    () => apiDash?.monthlySeries ?? buildMonthlyTrendSeries(state, state.settings.referenceDate),
    [apiDash, state],
  );

  const activeChartData = chartMode === 'week' ? weeklySeries : monthlySeries;
  const activeChartKey = chartMode === 'profit' ? 'operatingProfit' : 'shopSales';

  const upcomingBookings = useMemo(() => {
    if (apiDash?.upcomingBookings) {
      return apiDash.upcomingBookings.map((x) => x.booking);
    }
    return state.bookings
      .filter((b) => b.fulfilmentStatus === 'upcoming')
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
      .slice(0, 3);
  }, [apiDash, state.bookings]);

  const recentPayments = useMemo(() => {
    if (apiDash?.recentPayments) return apiDash.recentPayments;
    return [...state.bookingPayments]
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))
      .slice(0, 4);
  }, [apiDash, state.bookingPayments]);

  const recentExpenses = useMemo(() => {
    if (apiDash?.recentExpenses) return apiDash.recentExpenses;
    return [...state.expenses]
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
      .slice(0, 4);
  }, [apiDash, state.expenses]);

  const recentActivities = useMemo(
    () => apiDash?.recentActivities ?? state.auditLogs.slice(0, 4),
    [apiDash, state.auditLogs],
  );

  const donutData = expenseMetrics.expensesByCategory.filter((c) => c.amount > 0);

  const shortStatusLabel = (status: string) => {
    if (status === 'Advance Received') return 'Advance';
    if (status === 'Pending Advance') return 'Unpaid';
    if (status === 'Partially Paid') return 'Partial';
    if (status === 'Fully Paid') return 'Paid';
    if (status === 'Completed') return 'Done';
    return status;
  };

  const statusPlainColor = (status: string) => {
    if (status === 'Pending Advance') return 'text-[#DC2626]';
    if (status === 'Fully Paid' || status === 'Completed') return 'text-[#16A34A]';
    if (status === 'Advance Received' || status === 'Partially Paid') return 'text-[#2563EB]';
    return 'text-[#64748B]';
  };

  const cleanPaymentDesc = (desc: string) =>
    desc.replace(/^Advance Payment,\s*/i, 'Advance · ');

  const categoryShortName = (category: string) => {
    if (category === 'raw_materials') return 'Raw Materials';
    if (category === 'staff') return 'Staff';
    if (category === 'shop') return 'Shop & Rent';
    if (category === 'home') return 'Home';
    return 'Personal';
  };

  const formatAxisNumber = (v: number) =>
    Number.isFinite(v) ? Math.round(v).toLocaleString('en-PK') : '0';

  if (!isDesktop) {
    return (
      /* ===================================================================== */
      /* LIGHT FRIENDLY MOBILE HOME VIEW (< lg)                                */
      /* ===================================================================== */
      <div className="space-y-4">
        {/* 1. Ultra-Clean Mobile Balance Card (tap anywhere for full report, 3-dot for period) */}
        <section
          aria-label="Balance overview"
          onClick={() => onNavigate('reports')}
          className="relative rounded-[18px] bg-white border border-[#E2E8F0] p-4 cursor-pointer active:bg-[#FAFBFD] transition-colors"
        >
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('reports');
              }}
              aria-label="Open full financial report"
              className="text-left focus:outline-none"
            >
              <p className="font-mono-num text-[30px] font-extrabold tracking-tight text-[#1E293B] leading-none whitespace-nowrap">
                {formatPKR(metrics.cashRemaining)}
              </p>
            </button>

            <div
              ref={periodMenuRef}
              className="relative shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Filter period"
                aria-expanded={periodMenuOpen}
                onClick={() => setPeriodMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 h-8 px-1.5 rounded-full text-[#64748B] hover:bg-[#F1F5F9] active:bg-[#E2E8F0] transition-colors"
              >
                {datePreset !== 'today' && (
                  <span className="text-[11px] font-semibold text-[#2563EB] pl-1">
                    {MOBILE_PERIODS.find((p) => p.id === datePreset)?.label}
                  </span>
                )}
                <MoreVertical className="w-4 h-4" />
              </button>

              {periodMenuOpen && (
                <div
                  role="menu"
                  aria-label="Time period options"
                  className="absolute right-0 mt-1.5 w-36 bg-white rounded-2xl border border-[#E2E8F0] shadow-lg py-1.5 z-30"
                >
                  {MOBILE_PERIODS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={datePreset === p.id}
                      onClick={() => {
                        setDatePreset(p.id);
                        setPeriodMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-[13px] flex items-center justify-between gap-2 transition-colors ${
                        datePreset === p.id
                          ? 'text-[#2563EB] font-semibold bg-[#EFF6FF]/60'
                          : 'text-[#1E293B] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span>{p.label}</span>
                      {datePreset === p.id && <Check className="w-3.5 h-3.5 text-[#2563EB]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Clean Summary Rows */}
          <div className="mt-3.5 pt-3 border-t border-[#F1F5F9] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#64748B]">Sales</span>
              <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
                {formatPKR(metrics.shopSales)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[#64748B]">Expenses</span>
              <span className="font-mono-num text-[14px] font-bold text-[#DC2626] whitespace-nowrap">
                {formatPKR(metrics.totalExpenses)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#F1F5F9]">
              <span className="text-[13px] font-semibold text-[#1E293B]">Shop Profit</span>
              <span
                className={`font-mono-num text-[15px] font-extrabold whitespace-nowrap ${
                  metrics.businessOperatingProfit < 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
                }`}
              >
                {formatPKR(metrics.businessOperatingProfit)}
              </span>
            </div>
          </div>
        </section>

        {/* 2. 4-Column Light Quick Actions */}
        <section aria-label="Quick actions" className="grid grid-cols-4 gap-2 px-0.5">
          <button
            type="button"
            onClick={onOpenAddSale}
            className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="w-12 h-12 rounded-[14px] bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2563EB]">
              <TrendingUp className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-[#1E293B] whitespace-nowrap">
              Add Sale
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAddBooking}
            className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="w-12 h-12 rounded-[14px] bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2563EB]">
              <CalendarDays className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-[#1E293B] whitespace-nowrap">
              Booking
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAddExpense}
            className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="w-12 h-12 rounded-[14px] bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2563EB]">
              <Wallet className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-[#1E293B] whitespace-nowrap">
              Expense
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenRecordPayment()}
            className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="w-12 h-12 rounded-[14px] bg-white border border-[#E2E8F0] flex items-center justify-center text-[#2563EB]">
              <CreditCard className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold text-[#1E293B] whitespace-nowrap">
              Payment
            </span>
          </button>
        </section>

        {/* 3. Accounts (Clean Single Grouped Wallet List) */}
        <section aria-label="Accounts">
          <div className="flex items-center justify-between px-0.5 mb-2">
            <h2 className="text-[15px] font-bold tracking-tight text-[#1E293B] whitespace-nowrap">
              Accounts
            </h2>
          </div>

          <div className="bg-white rounded-[18px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {accountBalances.map((acc) => {
              const hasFlow = acc.moneyIn > 0 || acc.moneyOut > 0;
              return (
                <button
                  key={acc.channel}
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AccountChannelBadge channel={acc.channel} size="sm" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                        {acc.label}
                      </p>
                      {hasFlow && (
                        <p className="text-[11px] font-medium tabular-nums mt-0.5 truncate">
                          {acc.moneyIn > 0 && (
                            <span className="text-[#16A34A]">+{formatPKR(acc.moneyIn)}</span>
                          )}
                          {acc.moneyIn > 0 && acc.moneyOut > 0 && (
                            <span className="text-[#CBD5E1] mx-1.5">·</span>
                          )}
                          {acc.moneyOut > 0 && (
                            <span className="text-[#DC2626]">-{formatPKR(acc.moneyOut)}</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                  <p
                    className={`font-mono-num text-[15px] font-extrabold whitespace-nowrap shrink-0 ${
                      acc.closing < 0
                        ? 'text-[#DC2626]'
                        : acc.closing === 0
                          ? 'text-[#94A3B8]'
                          : 'text-[#1E293B]'
                    }`}
                  >
                    {formatPKR(acc.closing)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Upcoming Bookings (Clean, Icon-Free & Badge-Free) */}
        <section aria-label="Upcoming Bookings">
          <div className="flex items-center justify-between px-0.5 mb-2">
            <h2 className="text-[15px] font-bold tracking-tight text-[#1E293B] whitespace-nowrap">
              Upcoming Bookings
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#2563EB] active:opacity-75 whitespace-nowrap"
            >
              See all
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white rounded-[16px] border border-[#E2E8F0] overflow-hidden">
            {upcomingBookings.length === 0 ? (
              <div className="py-6 px-4 text-center">
                <p className="text-xs text-[#64748B] mb-2.5">No upcoming bookings.</p>
                <button
                  type="button"
                  onClick={onOpenAddBooking}
                  className="px-4 py-2 rounded-full bg-[#2563EB] text-white text-xs font-semibold"
                >
                  Add Booking
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {upcomingBookings.map((booking) => {
                  const fin = computeBookingFinancials(booking, state.bookingPayments);
                  return (
                    <button
                      key={booking.id}
                      type="button"
                      onClick={() => onNavigate('bookings')}
                      className="w-full text-left px-4 py-3 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                          {formatBookingOrderLabel(booking)} · {booking.customerName}
                        </p>
                        <p className="text-[12px] text-[#64748B] mt-0.5 truncate">
                          <span className="font-semibold text-[#2563EB]">
                            {formatShortDate(booking.eventDate)}
                          </span>
                          {booking.deliveryTime && (
                            <>
                              {' · '}
                              <span className="font-semibold text-[#1E293B]">
                                {formatTime12(booking.deliveryTime)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
                          {formatPKR(fin.totalPaid > 0 ? fin.totalPaid : booking.totalAmount)}
                        </p>
                        <p
                          className={`text-[11px] font-semibold mt-0.5 ${statusPlainColor(
                            fin.displayStatus,
                          )}`}
                        >
                          {shortStatusLabel(fin.displayStatus)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 5. Sales Trend Card (Full Y-Axis Numbers) */}
        <section aria-label="Sales trend">
          <div className="flex items-center justify-between px-0.5 mb-2 gap-2">
            <h2 className="text-[15px] font-bold tracking-tight text-[#1E293B] whitespace-nowrap">
              {chartMode === 'profit' ? 'Profit Trend' : 'Sales Trend'}
            </h2>
            <div className="inline-flex items-center bg-[#E2E8F0]/70 p-0.5 rounded-[10px]">
              {(
                [
                  { id: 'week', label: 'Week' },
                  { id: 'month', label: 'Month' },
                  { id: 'profit', label: 'Profit' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartMode(tab.id)}
                  className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold transition-colors ${
                    chartMode === tab.id ? 'bg-white text-[#2563EB]' : 'text-[#64748B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-[16px] border border-[#E2E8F0] p-3.5">
            <div className="w-full h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={activeChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="salesBlueFillMobile" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.12} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 10 }}
                    tickFormatter={formatAxisNumber}
                    width={52}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [
                      formatPKR(Number(value || 0)),
                      chartMode === 'profit' ? 'Shop Profit' : 'Shop Sales',
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '10px',
                      color: '#1E293B',
                      fontSize: '12px',
                      padding: '6px 10px',
                    }}
                    itemStyle={{ color: '#2563EB', fontWeight: 700 }}
                    labelStyle={{ color: '#64748B', marginBottom: '2px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey={activeChartKey}
                    stroke="#2563EB"
                    strokeWidth={2.2}
                    fill="url(#salesBlueFillMobile)"
                    dot={{ r: 3, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    activeDot={{ r: 4.5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                    animationDuration={220}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* 6. Expenses Summary (Full Total Displayed Clearly) */}
        <section aria-label="Expenses summary">
          <div className="flex items-center justify-between px-0.5 mb-2 gap-2">
            <h2 className="text-[15px] font-bold tracking-tight text-[#1E293B] whitespace-nowrap">
              Expenses
            </h2>
            <div className="inline-flex items-center bg-[#E2E8F0]/70 p-0.5 rounded-[10px]">
              {(
                [
                  { id: 'month', label: 'Month' },
                  { id: 'today', label: 'Today' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setExpensePeriod(tab.id)}
                  className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold transition-colors ${
                    expensePeriod === tab.id ? 'bg-white text-[#2563EB]' : 'text-[#64748B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-[16px] border border-[#E2E8F0] p-3.5">
            {donutData.length === 0 ? (
              <p className="py-5 text-center text-xs text-[#64748B]">No expenses yet.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-[#F1F5F9] pb-2.5">
                  <span className="text-xs font-medium text-[#64748B]">Total Spent</span>
                  <span className="font-mono-num text-[16px] font-extrabold text-[#DC2626] whitespace-nowrap">
                    {formatPKR(expenseMetrics.totalExpenses)}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-[104px] h-[104px] shrink-0 flex items-center justify-center">
                    <PieChart width={104} height={104}>
                      <Pie
                        data={donutData}
                        dataKey="amount"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius={32}
                        outerRadius={48}
                        paddingAngle={2}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {donutData.map((entry) => (
                          <Cell key={entry.category} fill={entry.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    {expenseMetrics.expensesByCategory.map((item) => (
                      <div
                        key={item.category}
                        className="flex items-center justify-between gap-2 text-[12px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-[#475569] truncate">
                            {categoryShortName(item.category)}
                          </span>
                        </div>
                        <span className="font-mono-num font-semibold text-[#1E293B] shrink-0">
                          {item.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 7. Recent Activity */}
        <section aria-label="Recent activity">
          <div className="flex items-center justify-between px-0.5 mb-2">
            <h2 className="text-[15px] font-bold tracking-tight text-[#1E293B] whitespace-nowrap">
              Recent Activity
            </h2>
          </div>

          <div className="grid grid-cols-3 bg-[#E2E8F0]/70 p-0.5 rounded-[10px] mb-2.5">
            {(
              [
                { id: 'activities', label: 'All' },
                { id: 'payments', label: 'Payments' },
                { id: 'expenses', label: 'Expenses' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivityTab(tab.id)}
                className={`py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors ${
                  activityTab === tab.id ? 'bg-white text-[#2563EB]' : 'text-[#64748B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {activityTab === 'activities' &&
              (recentActivities.length === 0 ? (
                <p className="text-xs text-[#64748B] py-5 text-center">No activity yet.</p>
              ) : (
                recentActivities.slice(0, 4).map((log) => {
                  const linkedBooking =
                    log.entityType === 'booking'
                      ? state.bookings.find((b) => b.id === log.entityId)
                      : undefined;
                  const cleanTitle =
                    log.title === 'New Booking Added' ? 'New Booking' : log.title;
                  if (linkedBooking) {
                    return (
                      <div
                        key={log.id}
                        className="px-3.5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[#64748B] truncate">
                            {cleanTitle}
                          </p>
                          <p className="text-[13px] font-bold text-[#1E293B] mt-0.5 truncate">
                            {formatBookingOrderLabel(linkedBooking)}{' '}
                            <span className="font-medium text-[#475569]">
                              · {linkedBooking.customerName}
                            </span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[12px] font-bold text-[#2563EB] whitespace-nowrap">
                            {formatShortDate(linkedBooking.eventDate)}
                          </p>
                          <p className="text-[11px] font-semibold text-[#1E293B] tabular-nums whitespace-nowrap mt-0.5">
                            {linkedBooking.deliveryTime
                              ? formatTime12(linkedBooking.deliveryTime)
                              : log.timestamp.slice(11, 16)}
                          </p>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={log.id}
                      className="px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1E293B] truncate">
                          {cleanTitle}
                        </p>
                        <p className="text-[11px] text-[#64748B] mt-0.5 truncate">{log.subtitle}</p>
                      </div>
                      <span className="text-[11px] text-[#94A3B8] shrink-0 tabular-nums">
                        {log.timestamp.slice(11, 16)}
                      </span>
                    </div>
                  );
                })
              ))}

            {activityTab === 'payments' &&
              (recentPayments.length === 0 ? (
                <p className="text-xs text-[#64748B] py-5 text-center">No payments yet.</p>
              ) : (
                recentPayments.map((p) => {
                  const customer = state.customers.find((c) => c.id === p.customerId);
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AccountChannelBadge
                          channel={normalizeMoneyChannel(p.paymentMethod)}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#1E293B] truncate">
                            {customer?.fullName || 'Customer'}
                          </p>
                          <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                            {cleanPaymentDesc(p.description)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-num text-[13px] font-bold text-[#16A34A] shrink-0 whitespace-nowrap">
                        +{formatPKR(p.amount)}
                      </span>
                    </div>
                  );
                })
              ))}

            {activityTab === 'expenses' &&
              (recentExpenses.length === 0 ? (
                <p className="text-xs text-[#64748B] py-5 text-center">No expenses yet.</p>
              ) : (
                recentExpenses.map((e) => (
                  <div
                    key={e.id}
                    className="px-3.5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AccountChannelBadge
                        channel={normalizeMoneyChannel(e.paymentMethod)}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1E293B] truncate">
                          {e.description}
                        </p>
                        <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                          {e.subCategory}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-num text-[13px] font-bold text-[#DC2626] shrink-0 whitespace-nowrap">
                      -{formatPKR(e.amount)}
                    </span>
                  </div>
                ))
              ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    /* ===================================================================== */
    /* LIGHT FRIENDLY DESKTOP DASHBOARD VIEW (lg+)                           */
    /* ===================================================================== */
    <div className="space-y-6">
      {/* Clean Header + Period Filter */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[24px] font-extrabold tracking-tight text-[#1E293B]">
          Dashboard
        </h1>

        <div className="shrink-0">
          <label htmlFor="dashboard-date-filter" className="sr-only">
            Select period
          </label>
          <select
            id="dashboard-date-filter"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DateFilterPreset)}
            className="px-3.5 py-2 text-sm font-medium bg-white text-[#1E293B] rounded-[10px] border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* 5 Clean White KPI Cards (Full PKR Amounts) */}
      <section aria-label="Business summary" className="grid grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          data-testid="kpi-shop-sales"
          className="text-left rounded-[14px] bg-white border border-[#E2E8F0] hover:border-[#BFDBFE] p-4 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">
              {datePreset === 'today' ? "Today's Sales" : 'Sales'}
            </span>
            <span className="w-8 h-8 rounded-[8px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono-num text-[19px] font-extrabold text-[#1E293B] mt-3 leading-tight whitespace-nowrap">
            {formatPKR(metrics.shopSales)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bookings')}
          data-testid="kpi-active-bookings"
          className="text-left rounded-[14px] bg-white border border-[#E2E8F0] hover:border-[#BFDBFE] p-4 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">Bookings</span>
            <span className="w-8 h-8 rounded-[8px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <p className="font-mono-num text-[19px] font-extrabold text-[#1E293B] leading-tight whitespace-nowrap">
              {metrics.activeBookingsCount}
            </p>
            <p className="text-[11px] font-medium text-[#64748B] mt-0.5 whitespace-nowrap tabular-nums">
              {formatPKR(metrics.totalOutstandingReceivables)} due
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          data-testid="kpi-total-expenses"
          className="text-left rounded-[14px] bg-white border border-[#E2E8F0] hover:border-[#BFDBFE] p-4 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">Expenses</span>
            <span className="w-8 h-8 rounded-[8px] bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono-num text-[19px] font-extrabold text-[#DC2626] mt-3 leading-tight whitespace-nowrap">
            {formatPKR(metrics.totalExpenses)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          data-testid="kpi-operating-profit"
          className="text-left rounded-[14px] bg-white border border-[#E2E8F0] hover:border-[#BBF7D0] p-4 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">Shop Profit</span>
            <span className="w-8 h-8 rounded-[8px] bg-[#F0FDF4] text-[#16A34A] flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </span>
          </div>
          <p
            className={`font-mono-num text-[19px] font-extrabold mt-3 leading-tight whitespace-nowrap ${
              metrics.businessOperatingProfit < 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
            }`}
          >
            {formatPKR(metrics.businessOperatingProfit)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          data-testid="kpi-cash-remaining"
          className="text-left rounded-[14px] bg-white border border-[#E2E8F0] hover:border-[#BFDBFE] p-4 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B]">Cash in Hand</span>
            <span className="w-8 h-8 rounded-[8px] bg-[#F0FDF4] text-[#16A34A] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono-num text-[19px] font-extrabold text-[#1E293B] mt-3 leading-tight whitespace-nowrap">
            {formatPKR(metrics.cashRemaining)}
          </p>
        </button>
      </section>

      {/* My Accounts (Full Amounts) */}
      <section
        aria-label="My Accounts"
        className="bg-white rounded-[14px] border border-[#E2E8F0] p-5"
      >
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">My Accounts</h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
          >
            Full Report
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-3.5">
          {accountBalances.map((acc) => (
            <button
              key={acc.channel}
              type="button"
              onClick={() => onNavigate('reports')}
              data-testid={`account-card-${acc.channel}`}
              className="text-left rounded-[12px] bg-[#F8FAFC] hover:bg-[#F1F5F9]/80 border border-[#E2E8F0] p-3.5 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AccountChannelBadge channel={acc.channel} size="sm" />
                <span className="text-sm font-bold text-[#1E293B] truncate">{acc.label}</span>
              </div>

              <p
                className={`font-mono-num text-[17px] font-extrabold mt-2.5 whitespace-nowrap ${
                  acc.closing < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'
                }`}
              >
                {formatPKR(acc.closing)}
              </p>

              <div className="mt-2.5 pt-2 border-t border-[#E2E8F0] space-y-1 text-[11px] tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#64748B]">Opening</span>
                  <span className="text-[#475569] font-medium whitespace-nowrap">
                    {formatPKR(acc.opening)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#64748B]">In / Out</span>
                  <span className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
                    <span className="text-[#16A34A]">+{formatPKR(acc.moneyIn)}</span>
                    <span className="text-[#DC2626]">-{formatPKR(acc.moneyOut)}</span>
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Middle Row: Sales Overview Chart + Upcoming Bookings */}
      <div className="grid grid-cols-12 gap-5">
        <section className="col-span-7 bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-5">
            <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">
              {chartMode === 'profit' ? 'Profit Trend' : 'Sales Overview'}
            </h2>

            <select
              aria-label="Chart range"
              value={chartMode}
              onChange={(e) => setChartMode(e.target.value as 'week' | 'month' | 'profit')}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="week">This Week</option>
              <option value="month">Monthly</option>
              <option value="profit">Profit Trend</option>
            </select>
          </div>

          <div className="w-full h-[245px] mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={activeChartData}
                margin={{ top: 10, right: 12, left: 6, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="salesBlueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.12} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  tickFormatter={formatAxisNumber}
                  width={56}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    formatPKR(Number(value || 0)),
                    chartMode === 'profit' ? 'Shop Profit' : 'Shop Sales',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    color: '#1E293B',
                    fontSize: '12px',
                    padding: '8px 12px',
                  }}
                  itemStyle={{ color: '#2563EB', fontWeight: 700 }}
                  labelStyle={{ color: '#64748B', marginBottom: '2px' }}
                />
                <Area
                  type="monotone"
                  dataKey={activeChartKey}
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  fill="url(#salesBlueFill)"
                  dot={{ r: 3.5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 5.5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  animationDuration={220}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="col-span-5 bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">
              Upcoming Bookings
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingBookings.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm text-[#64748B] mb-3">No upcoming bookings.</p>
              <button
                type="button"
                onClick={onOpenAddBooking}
                className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
              >
                Add Booking
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9] my-auto">
              {upcomingBookings.map((booking) => {
                const fin = computeBookingFinancials(booking, state.bookingPayments);
                return (
                  <button
                    key={booking.id}
                    type="button"
                    onClick={() => onNavigate('bookings')}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1E293B] truncate">
                        {formatBookingOrderLabel(booking)} · {booking.customerName}
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5 truncate">
                        <span className="font-semibold text-[#2563EB]">
                          {formatShortDate(booking.eventDate)}
                        </span>
                        {booking.deliveryTime && (
                          <>
                            {' · '}
                            <span className="font-semibold text-[#1E293B]">
                              {formatTime12(booking.deliveryTime)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`inline-block text-[11px] font-semibold ${statusPlainColor(
                          fin.displayStatus,
                        )}`}
                      >
                        {shortStatusLabel(fin.displayStatus)}
                      </span>
                      <p className="font-mono-num text-sm font-bold text-[#1E293B] mt-0.5 whitespace-nowrap">
                        {formatPKR(fin.totalPaid > 0 ? fin.totalPaid : booking.totalAmount)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Expenses Summary + Recent Activities + Quick Actions */}
      <div className="grid grid-cols-12 gap-5">
        <section className="col-span-4 bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">Expenses</h2>
              <p className="font-mono-num text-sm font-bold text-[#DC2626] mt-0.5 whitespace-nowrap">
                {formatPKR(expenseMetrics.totalExpenses)}
              </p>
            </div>
            <select
              aria-label="Expense period"
              value={expensePeriod}
              onChange={(e) => setExpensePeriod(e.target.value as 'month' | 'today')}
              className="px-2.5 py-1 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="month">This Month</option>
              <option value="today">Today</option>
            </select>
          </div>

          {donutData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-[#64748B]">
              No expenses yet.
            </div>
          ) : (
            <div className="flex flex-col xl:flex-row items-center gap-4 my-auto">
              <div className="w-32 h-32 shrink-0 flex items-center justify-center">
                <PieChart width={128} height={128}>
                  <Pie
                    data={donutData}
                    dataKey="amount"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={60}
                    paddingAngle={2}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.category} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => formatPKR(Number(val || 0))}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '10px',
                      color: '#1E293B',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </div>

              <div className="flex-1 w-full space-y-2">
                {expenseMetrics.expensesByCategory.map((item) => (
                  <div
                    key={item.category}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-[#475569] truncate">
                        {categoryShortName(item.category)}
                      </span>
                    </div>
                    <span className="font-mono-num font-semibold text-[#1E293B] shrink-0">
                      {item.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="col-span-5 bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">
              Recent Activity
            </h2>

            <select
              aria-label="Filter activities"
              value={activityTab}
              onChange={(e) =>
                setActivityTab(e.target.value as 'activities' | 'payments' | 'expenses')
              }
              className="px-2.5 py-1 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="activities">All</option>
              <option value="payments">Payments</option>
              <option value="expenses">Expenses</option>
            </select>
          </div>

          <div className="divide-y divide-[#F1F5F9] flex-1">
            {activityTab === 'activities' &&
              (recentActivities.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">No activity yet.</p>
              ) : (
                recentActivities.slice(0, 3).map((log) => {
                  const linkedBooking =
                    log.entityType === 'booking'
                      ? state.bookings.find((b) => b.id === log.entityId)
                      : undefined;
                  const cleanTitle =
                    log.title === 'New Booking Added' ? 'New Booking' : log.title;
                  if (linkedBooking) {
                    return (
                      <div
                        key={log.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[#64748B] truncate">
                            {cleanTitle}
                          </p>
                          <p className="text-[13px] font-bold text-[#1E293B] mt-0.5 truncate">
                            {formatBookingOrderLabel(linkedBooking)}{' '}
                            <span className="font-medium text-[#475569]">
                              · {linkedBooking.customerName}
                            </span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[12px] font-bold text-[#2563EB] whitespace-nowrap">
                            {formatShortDate(linkedBooking.eventDate)}
                          </p>
                          <p className="text-[11px] font-semibold text-[#1E293B] tabular-nums whitespace-nowrap mt-0.5">
                            {linkedBooking.deliveryTime
                              ? formatTime12(linkedBooking.deliveryTime)
                              : log.timestamp.slice(11, 16)}
                          </p>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={log.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1E293B] truncate">{cleanTitle}</p>
                        <p className="text-[#64748B] mt-0.5 truncate">{log.subtitle}</p>
                      </div>
                      <span className="text-[11px] text-[#94A3B8] shrink-0 tabular-nums">
                        {log.timestamp.slice(11, 16)}
                      </span>
                    </div>
                  );
                })
              ))}

            {activityTab === 'payments' &&
              (recentPayments.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">No payments yet.</p>
              ) : (
                recentPayments.slice(0, 3).map((p) => {
                  const customer = state.customers.find((c) => c.id === p.customerId);
                  return (
                    <div
                      key={p.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1E293B] truncate">
                          {customer?.fullName || 'Customer'}
                        </p>
                        <p className="text-[#64748B] mt-0.5 truncate">
                          {cleanPaymentDesc(p.description)}, {p.paymentMethod}
                        </p>
                      </div>
                      <span className="font-mono-num font-bold text-[#16A34A] shrink-0 whitespace-nowrap">
                        +{formatPKR(p.amount)}
                      </span>
                    </div>
                  );
                })
              ))}

            {activityTab === 'expenses' &&
              (recentExpenses.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">No expenses yet.</p>
              ) : (
                recentExpenses.slice(0, 3).map((e) => (
                  <div
                    key={e.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1E293B] truncate">{e.description}</p>
                      <p className="text-[#64748B] mt-0.5 truncate">{e.subCategory}</p>
                    </div>
                    <span className="font-mono-num font-bold text-[#DC2626] shrink-0 whitespace-nowrap">
                      -{formatPKR(e.amount)}
                    </span>
                  </div>
                ))
              ))}
          </div>
        </section>

        <section className="col-span-3 bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">
              Quick Actions
            </h2>
            <button
              type="button"
              onClick={onOpenAddCustomer}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
              title="Add Customer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Customer
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 flex-1">
            <button
              type="button"
              onClick={onOpenAddBooking}
              className="rounded-[12px] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <div className="w-9 h-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                <CalendarDays className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-[#1E293B]">Add Booking</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddExpense}
              className="rounded-[12px] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <div className="w-9 h-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-[#1E293B]">Add Expense</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddSale}
              className="rounded-[12px] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <div className="w-9 h-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-[#1E293B]">Add Sale</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenRecordPayment()}
              className="rounded-[12px] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors"
            >
              <div className="w-9 h-9 rounded-[10px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                <CreditCard className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-[#1E293B]">Payment</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
