import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  FileText,
  MapPin,
  Phone,
  Plus,
  Search,
  XCircle,
} from 'lucide-react';
import { AccountChannelBadge, DeghIcon } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { Modal } from '../components/Modal';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { Booking, BookingDisplayStatus, BookingPayment } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  type BookingFinancials,
  computeBookingFinancials,
  formatBookingOrderLabel,
  formatDisplayDate,
  formatPKR,
  formatShortDate,
  formatTime12,
  normalizeMoneyChannel,
  shiftDate,
  sumMoney,
} from '../utils/finance';

interface BookingsPageProps {
  onOpenNewBooking: () => void;
  onEditBooking: (booking: Booking) => void;
  onRecordPayment: (bookingId: string) => void;
  highlightedBookingId?: string | null;
}

type CalendarPeriod = 'all' | 'today' | 'upcoming' | 'week' | 'month' | 'custom';

const BOOKING_COLUMNS: ColumnDef[] = [
  { id: 'order', label: 'Order' },
  { id: 'eventDate', label: 'Event Date' },
  { id: 'total', label: 'Total' },
  { id: 'paid', label: 'Paid' },
  { id: 'left', label: 'Left' },
  { id: 'status', label: 'Status' },
];

const SIMPLE_STATUS_LABEL: Record<BookingDisplayStatus, string> = {
  'Pending Advance': 'Unpaid',
  'Advance Received': 'Advance',
  'Partially Paid': 'Partial',
  'Fully Paid': 'Paid',
  Completed: 'Done',
  Cancelled: 'Cancelled',
};

const STATUS_FILTER_CHIPS: Array<{ id: 'all' | BookingDisplayStatus; label: string }> = [
  { id: 'all', label: 'All Status' },
  { id: 'Pending Advance', label: 'Unpaid' },
  { id: 'Advance Received', label: 'Advance' },
  { id: 'Partially Paid', label: 'Partial' },
  { id: 'Fully Paid', label: 'Paid' },
  { id: 'Completed', label: 'Done' },
  { id: 'Cancelled', label: 'Cancelled' },
];

export const BookingsPage: React.FC<BookingsPageProps> = ({
  onOpenNewBooking,
  onEditBooking,
  onRecordPayment,
  highlightedBookingId,
}) => {
  const { state, apiConfigured, dataVersion, markBookingCompleted, cancelBooking } = useStore();
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<CalendarPeriod>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingDisplayStatus>('all');
  const [customStart, setCustomStart] = useState(state.settings.referenceDate);
  const [customEnd, setCustomEnd] = useState(shiftDate(state.settings.referenceDate, 30));
  const [page, setPage] = useState(1);
  const [historyBookingId, setHistoryBookingId] = useState<string | null>(
    highlightedBookingId || null,
  );
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, period, statusFilter, customStart, customEnd]);

  useEffect(() => {
    if (highlightedBookingId) {
      setHistoryBookingId(highlightedBookingId);
    }
  }, [highlightedBookingId]);

  const cols = useColumnVisibility('bookings', BOOKING_COLUMNS);
  const refDate = state.settings.referenceDate;

  const bookingsUrl = `/api/bookings?page=${page}&limit=10&period=${encodeURIComponent(period)}&status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(search)}&start=${encodeURIComponent(customStart)}&end=${encodeURIComponent(customEnd)}&referenceDate=${encodeURIComponent(refDate)}`;
  const { data: apiBookings } = useCachedApi<{
    configured?: boolean;
    items: Array<{ booking: Booking; financials: BookingFinancials }>;
    pagination: PaginationMeta;
    summary: {
      totalOrders: number;
      totalDeghs: number;
      totalVal: number;
      totalReceived: number;
      totalDue: number;
    };
  }>(bookingsUrl, dataVersion, apiConfigured);

  const detailUrl = historyBookingId
    ? `/api/bookings?id=${encodeURIComponent(historyBookingId)}`
    : null;
  const { data: apiBookingDetail } = useCachedApi<{
    configured?: boolean;
    booking: Booking;
    financials: BookingFinancials;
    payments: BookingPayment[];
  }>(detailUrl, dataVersion, apiConfigured && Boolean(historyBookingId));

  const localFilteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    const weekEnd = shiftDate(refDate, 7);
    const monthPrefix = refDate.slice(0, 7);

    return state.bookings
      .filter((b) => {
        const fin = computeBookingFinancials(b, state.bookingPayments);
        if (q) {
          const matchesText =
            b.customerName.toLowerCase().includes(q) ||
            b.customerPhone.toLowerCase().includes(q) ||
            b.customerAddress.toLowerCase().includes(q) ||
            b.notes.toLowerCase().includes(q);
          if (!matchesText) return false;
        }
        if (statusFilter !== 'all' && fin.displayStatus !== statusFilter) {
          return false;
        }
        if (period === 'today' && b.eventDate !== refDate) return false;
        if (period === 'upcoming' && (b.fulfilmentStatus !== 'upcoming' || b.eventDate < refDate)) {
          return false;
        }
        if (period === 'week' && (b.eventDate < refDate || b.eventDate > weekEnd)) return false;
        if (period === 'month' && !b.eventDate.startsWith(monthPrefix)) return false;
        if (period === 'custom') {
          if (customStart && b.eventDate < customStart) return false;
          if (customEnd && b.eventDate > customEnd) return false;
        }
        return true;
      })
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  }, [
    state.bookings,
    state.bookingPayments,
    search,
    statusFilter,
    period,
    refDate,
    customStart,
    customEnd,
  ]);

  const pagination: PaginationMeta = useMemo(() => {
    if (apiBookings?.pagination) return apiBookings.pagination;
    const total = localFilteredBookings.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(page, totalPages), limit: 10, total, totalPages };
  }, [apiBookings, localFilteredBookings.length, page]);

  const apiFinancialsMap = useMemo(() => {
    const map = new Map<string, BookingFinancials>();
    if (apiBookings?.items) {
      for (const item of apiBookings.items) {
        map.set(item.booking.id, item.financials);
      }
    }
    return map;
  }, [apiBookings]);

  const filteredBookings = useMemo(() => {
    if (apiBookings?.items) return apiBookings.items.map((x) => x.booking);
    const start = (pagination.page - 1) * 10;
    return localFilteredBookings.slice(start, start + 10);
  }, [apiBookings, localFilteredBookings, pagination.page]);

  const getBookingFin = (b: Booking) =>
    apiFinancialsMap.get(b.id) ?? computeBookingFinancials(b, state.bookingPayments);

  const summary = useMemo(() => {
    if (apiBookings?.summary) return apiBookings.summary;
    const active = localFilteredBookings.filter((b) => b.fulfilmentStatus !== 'cancelled');
    const totalVal = sumMoney(active.map((b) => b.totalAmount));
    const totalReceived = sumMoney(
      active.map((b) => computeBookingFinancials(b, state.bookingPayments).totalPaid),
    );
    const totalDue = sumMoney(
      active.map((b) => computeBookingFinancials(b, state.bookingPayments).remainingAmount),
    );
    const totalDeghs = active.reduce((acc, b) => acc + b.deghQuantity, 0);
    return { totalOrders: localFilteredBookings.length, totalVal, totalReceived, totalDue, totalDeghs };
  }, [apiBookings, localFilteredBookings, state.bookingPayments]);

  const historyBooking =
    apiBookingDetail?.booking ||
    filteredBookings.find((b) => b.id === historyBookingId) ||
    state.bookings.find((b) => b.id === historyBookingId) ||
    null;
  const historyPayments =
    apiBookingDetail?.payments ||
    (historyBooking
      ? state.bookingPayments
          .filter((p) => p.bookingId === historyBooking.id)
          .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate))
      : []);

  const statusPlainColor = (status: BookingDisplayStatus) => {
    switch (status) {
      case 'Pending Advance':
        return 'text-[#DC2626]';
      case 'Advance Received':
      case 'Partially Paid':
        return 'text-[#2563EB]';
      case 'Fully Paid':
      case 'Completed':
        return 'text-[#16A34A]';
      case 'Cancelled':
        return 'text-[#64748B]';
    }
  };

  const periodOptions: Array<[CalendarPeriod, string]> = [
    ['all', 'All'],
    ['today', 'Today'],
    ['upcoming', 'Upcoming'],
    ['week', 'Week'],
    ['month', 'Month'],
    ['custom', 'Custom'],
  ];

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B]">Bookings</h1>
        <button
          type="button"
          onClick={onOpenNewBooking}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Booking
        </button>
      </div>

      {/* Mobile Full-Amount Grouped Summary */}
      <div className="lg:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Orders</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {summary.totalOrders} · {summary.totalDeghs} Deghs
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Received</span>
          <span className="font-mono-num text-[14px] font-bold text-[#16A34A] whitespace-nowrap">
            {formatPKR(summary.totalReceived)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Balance Left</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(summary.totalDue)}
          </span>
        </div>
      </div>

      {/* Desktop 4-Card Summary Strip */}
      <div className="hidden lg:grid grid-cols-4 gap-4">
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Orders</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1">
            {summary.totalOrders}
          </p>
          <p className="text-[11px] text-[#64748B] mt-0.5">{summary.totalDeghs} Deghs</p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Total Value</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(summary.totalVal)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Received</p>
          <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1 whitespace-nowrap">
            {formatPKR(summary.totalReceived)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Balance Left</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(summary.totalDue)}
          </p>
        </div>
      </div>

      {/* Mobile Native Search + Horizontal Chip Rails */}
      <div className="sm:hidden space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search bookings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone..."
            className="w-full h-10 pl-10 pr-3.5 bg-white rounded-[12px] border border-[#E2E8F0] text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        {/* Period Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          {periodOptions.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                period === id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Status Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          {STATUS_FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === chip.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#E2E8F0]/70 text-[#475569]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <input
              type="date"
              aria-label="Start date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0]"
            />
            <input
              type="date"
              aria-label="End date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E2E8F0]"
            />
          </div>
        )}
      </div>

      {/* Tablet/Desktop Filters Toolbar */}
      <div className="hidden sm:block bg-white rounded-[14px] border border-[#E2E8F0] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {periodOptions.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPeriod(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  period === id
                    ? 'bg-white text-[#2563EB] font-semibold'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-48">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search bookings desktop"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by status desktop"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | BookingDisplayStatus)}
              className="px-3 py-2 text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="all">All Status</option>
              <option value="Pending Advance">Unpaid</option>
              <option value="Advance Received">Advance</option>
              <option value="Partially Paid">Partial</option>
              <option value="Fully Paid">Paid</option>
              <option value="Completed">Done</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <div className="hidden md:block">
              <ColumnVisibilityMenu
                columns={BOOKING_COLUMNS}
                visibleMap={cols.visibleMap}
                onToggle={cols.toggle}
                onReset={cols.reset}
              />
            </div>
          </div>
        </div>

        {period === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
            <input
              type="date"
              aria-label="Start date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0]"
            />
            <span className="text-[#64748B]">to</span>
            <input
              type="date"
              aria-label="End date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E2E8F0]"
            />
          </div>
        )}
      </div>

      {/* Bookings List */}
      {filteredBookings.length === 0 ? (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-8 lg:p-10 text-center">
          <CalendarDays className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1E293B]">No bookings found</p>
          <button
            type="button"
            onClick={onOpenNewBooking}
            className="mt-4 px-4 py-2 rounded-full lg:rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
          >
            New Booking
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-[14px] border border-[#E2E8F0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold text-[#64748B]">
                    {cols.isVisible('order') && <th className="py-3 px-4">Order</th>}
                    {cols.isVisible('eventDate') && <th className="py-3 px-4">Event Date</th>}
                    {cols.isVisible('total') && <th className="py-3 px-4 text-right">Total</th>}
                    {cols.isVisible('paid') && <th className="py-3 px-4 text-right">Paid</th>}
                    {cols.isVisible('left') && <th className="py-3 px-4 text-right">Left</th>}
                    {cols.isVisible('status') && <th className="py-3 px-4">Status</th>}
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  {filteredBookings.map((b) => {
                    const fin = getBookingFin(b);
                    return (
                      <tr key={b.id} className="hover:bg-[#F8FAFC] transition-colors">
                        {cols.isVisible('order') && (
                          <td className="py-3.5 px-4">
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1E293B] truncate">
                                {b.customerName}
                              </p>
                              <p className="text-xs text-[#64748B] truncate">
                                {formatBookingOrderLabel(b)}
                              </p>
                            </div>
                          </td>
                        )}
                        {cols.isVisible('eventDate') && (
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="text-xs font-semibold text-[#2563EB] tabular-nums">
                              {formatShortDate(b.eventDate)}
                            </p>
                            {b.deliveryTime && (
                              <p className="text-[11px] font-medium text-[#1E293B]">
                                {formatTime12(b.deliveryTime)}
                              </p>
                            )}
                          </td>
                        )}
                        {cols.isVisible('total') && (
                          <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#1E293B] whitespace-nowrap">
                            {formatPKR(fin.totalAmount)}
                          </td>
                        )}
                        {cols.isVisible('paid') && (
                          <td className="py-3.5 px-4 text-right font-mono-num font-medium text-[#16A34A] whitespace-nowrap">
                            {formatPKR(fin.totalPaid)}
                          </td>
                        )}
                        {cols.isVisible('left') && (
                          <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#1E293B] whitespace-nowrap">
                            {formatPKR(fin.remainingAmount)}
                          </td>
                        )}
                        {cols.isVisible('status') && (
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${statusPlainColor(
                                fin.displayStatus,
                              )}`}
                            >
                              {SIMPLE_STATUS_LABEL[fin.displayStatus]}
                            </span>
                          </td>
                        )}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {b.fulfilmentStatus !== 'cancelled' && fin.remainingAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => onRecordPayment(b.id)}
                                title="Payment"
                                aria-label={`Payment for ${b.customerName}`}
                                className="px-2.5 py-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] text-xs font-semibold whitespace-nowrap"
                              >
                                Payment
                              </button>
                            )}
                            {b.fulfilmentStatus === 'upcoming' && (
                              <button
                                type="button"
                                onClick={() => void markBookingCompleted(b.id)}
                                title="Mark Done"
                                aria-label={`Mark ${b.customerName} done`}
                                className="p-1.5 rounded-lg text-[#16A34A] hover:bg-[#F0FDF4]"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setHistoryBookingId(b.id)}
                              title="View Details"
                              aria-label={`View details for ${b.customerName}`}
                              className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9]"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {b.fulfilmentStatus !== 'cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditBooking(b)}
                                  title="Edit"
                                  aria-label={`Edit ${b.customerName}`}
                                  className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9]"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {b.fulfilmentStatus === 'upcoming' && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(b.id)}
                                    title="Cancel"
                                    aria-label={`Cancel ${b.customerName}`}
                                    className="p-1.5 rounded-lg text-[#DC2626] hover:bg-[#FEF2F2]"
                                  >
                                    <XCircle className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Flat Cards */}
          <div className="md:hidden space-y-2.5">
            {filteredBookings.map((b) => {
              const fin = getBookingFin(b);
              const showPayment = b.fulfilmentStatus !== 'cancelled' && fin.remainingAmount > 0;
              const showDone = b.fulfilmentStatus === 'upcoming';
              return (
                <div
                  key={b.id}
                  className="bg-white rounded-[16px] border border-[#E2E8F0] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setHistoryBookingId(b.id)}
                    className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#1E293B] truncate">
                        {formatBookingOrderLabel(b)} · {b.customerName}
                      </p>
                      <p className="text-[12px] text-[#64748B] mt-0.5 truncate">
                        <span className="font-semibold text-[#2563EB]">
                          {formatShortDate(b.eventDate)}
                        </span>
                        {b.deliveryTime ? (
                          <>
                            {' · '}
                            <span className="font-semibold text-[#1E293B]">
                              {formatTime12(b.deliveryTime)}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono-num text-[14px] font-extrabold whitespace-nowrap ${
                          fin.remainingAmount > 0
                            ? 'text-[#1E293B]'
                            : b.fulfilmentStatus === 'cancelled'
                              ? 'text-[#64748B]'
                              : 'text-[#16A34A]'
                        }`}
                      >
                        {fin.remainingAmount > 0
                          ? formatPKR(fin.remainingAmount)
                          : formatPKR(fin.totalAmount)}
                      </p>
                      <p
                        className={`text-[11px] font-semibold mt-0.5 ${statusPlainColor(
                          fin.displayStatus,
                        )}`}
                      >
                        {fin.displayStatus === 'Pending Advance'
                          ? 'Unpaid'
                          : fin.remainingAmount > 0
                            ? `${SIMPLE_STATUS_LABEL[fin.displayStatus]} due`
                            : SIMPLE_STATUS_LABEL[fin.displayStatus]}
                      </p>
                    </div>
                  </button>

                  {(showPayment || showDone) && (
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F1F5F9] flex items-center gap-2">
                      {showPayment && (
                        <button
                          type="button"
                          onClick={() => onRecordPayment(b.id)}
                          className="flex-1 h-9 px-3 rounded-[10px] bg-[#2563EB] active:scale-[0.98] text-white text-[12px] font-semibold text-center whitespace-nowrap transition-transform"
                        >
                          Payment
                        </button>
                      )}
                      {showDone && (
                        <button
                          type="button"
                          onClick={() => void markBookingCompleted(b.id)}
                          className={`${showPayment ? '' : 'flex-1'} h-9 px-3 rounded-[10px] bg-[#F1F5F9] active:scale-[0.98] text-[#1E293B] text-[12px] font-semibold whitespace-nowrap transition-transform`}
                        >
                          Mark Done
                        </button>
                      )}
                      {b.fulfilmentStatus !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onEditBooking(b)}
                          aria-label={`Edit ${b.customerName}`}
                          className="w-9 h-9 rounded-[10px] bg-[#F1F5F9] text-[#475569] flex items-center justify-center active:scale-95 transition-transform shrink-0"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <PaginationBar pagination={pagination} onPageChange={setPage} />

      {/* Booking Details & Payment History Sheet */}
      <Modal
        open={Boolean(historyBooking)}
        onClose={() => setHistoryBookingId(null)}
        title={historyBooking ? historyBooking.customerName : 'Booking Details'}
        subtitle={
          historyBooking
            ? `${formatBookingOrderLabel(historyBooking)} · ${formatShortDate(historyBooking.eventDate)}${historyBooking.deliveryTime ? ` · ${formatTime12(historyBooking.deliveryTime)}` : ''}`
            : undefined
        }
      >
        {historyBooking &&
          (() => {
            const fin =
              apiBookingDetail?.financials ||
              computeBookingFinancials(historyBooking, historyPayments);
            return (
              <div className="space-y-4">
                {/* Summary Balance Card */}
                <div className="rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-[#64748B]">
                        {fin.remainingAmount > 0 ? 'Balance Left' : 'Payment Status'}
                      </p>
                      <p
                        className={`font-mono-num text-[22px] font-extrabold tracking-tight mt-0.5 whitespace-nowrap ${
                          fin.remainingAmount > 0 ? 'text-[#1E293B]' : 'text-[#16A34A]'
                        }`}
                      >
                        {formatPKR(fin.remainingAmount)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full bg-white border border-[#E2E8F0] shrink-0 ${statusPlainColor(
                        fin.displayStatus,
                      )}`}
                    >
                      {SIMPLE_STATUS_LABEL[fin.displayStatus]}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#E2E8F0]">
                    <div>
                      <p className="text-[11px] text-[#64748B]">Total Amount</p>
                      <p className="font-mono-num text-[14px] font-bold text-[#1E293B] mt-0.5 whitespace-nowrap">
                        {formatPKR(fin.totalAmount)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-[#64748B]">Paid So Far</p>
                      <p className="font-mono-num text-[14px] font-bold text-[#16A34A] mt-0.5 whitespace-nowrap">
                        {formatPKR(fin.totalPaid)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Clean Grouped Order Details */}
                <div className="rounded-2xl bg-white border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden text-[13px]">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0">
                      <CalendarDays className="w-4 h-4 text-[#2563EB]" />
                      Event
                    </span>
                    <span className="font-semibold text-[#1E293B] text-right">
                      {formatShortDate(historyBooking.eventDate)}
                      {historyBooking.deliveryTime
                        ? ` · ${formatTime12(historyBooking.deliveryTime)}`
                        : ''}
                    </span>
                  </div>

                  {historyBooking.paymentDueDate && (
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0">
                        <CreditCard className="w-4 h-4 text-[#2563EB]" />
                        Payment Due
                      </span>
                      <span className="font-semibold text-[#1E293B] text-right tabular-nums">
                        {formatShortDate(historyBooking.paymentDueDate)}
                      </span>
                    </div>
                  )}

                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0">
                      <DeghIcon className="w-4 h-4" />
                      Order
                    </span>
                    <span className="font-semibold text-[#1E293B] text-right truncate">
                      {formatBookingOrderLabel(historyBooking)}
                    </span>
                  </div>

                  {historyBooking.customerPhone && (
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0">
                        <Phone className="w-4 h-4 text-[#2563EB]" />
                        Phone
                      </span>
                      <a
                        href={`tel:${historyBooking.customerPhone}`}
                        className="font-semibold text-[#2563EB] tabular-nums hover:underline"
                      >
                        {historyBooking.customerPhone}
                      </a>
                    </div>
                  )}

                  {historyBooking.customerAddress && (
                    <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0 mt-0.5">
                        <MapPin className="w-4 h-4 text-[#2563EB]" />
                        Address
                      </span>
                      <span className="text-[#1E293B] text-right leading-snug">
                        {historyBooking.customerAddress}
                      </span>
                    </div>
                  )}

                  {historyBooking.notes && (
                    <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-[#64748B] shrink-0 mt-0.5">
                        <FileText className="w-4 h-4 text-[#2563EB]" />
                        Notes
                      </span>
                      <span className="text-[#475569] text-right leading-snug">
                        {historyBooking.notes}
                      </span>
                    </div>
                  )}
                </div>

                {/* Payments Section */}
                <div>
                  <div className="flex items-center justify-between mb-2 px-0.5">
                    <h3 className="text-xs font-bold text-[#1E293B]">
                      Payments ({historyPayments.length})
                    </h3>
                  </div>
                  {historyPayments.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4 text-center bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl">
                      No payments recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] rounded-2xl border border-[#E2E8F0] overflow-hidden">
                      {historyPayments.map((p) => (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs bg-white"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AccountChannelBadge
                              channel={normalizeMoneyChannel(p.paymentMethod)}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#1E293B] truncate">
                                {p.description.replace(/^Advance Payment,\s*/i, 'Advance · ')}
                              </p>
                              <p className="text-[11px] text-[#64748B] tabular-nums">
                                {formatShortDate(p.paymentDate)} · {p.paymentMethod}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono-num font-bold text-[#16A34A] whitespace-nowrap shrink-0">
                            +{formatPKR(p.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clean Action Buttons (Full-width primary + 50/50 secondary row) */}
                {historyBooking.fulfilmentStatus !== 'cancelled' && (
                  <div className="pt-2 space-y-2.5">
                    {fin.remainingAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = historyBooking.id;
                          setHistoryBookingId(null);
                          onRecordPayment(targetId);
                        }}
                        className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all"
                      >
                        <CreditCard className="w-4 h-4" />
                        Add Payment
                      </button>
                    )}

                    {historyBooking.fulfilmentStatus === 'upcoming' ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const target = historyBooking;
                            setHistoryBookingId(null);
                            onEditBooking(target);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1E293B] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Booking
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const targetId = historyBooking.id;
                            setHistoryBookingId(null);
                            setConfirmCancelId(targetId);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const target = historyBooking;
                          setHistoryBookingId(null);
                          onEditBooking(target);
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1E293B] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Booking
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
      </Modal>

      {/* Cancel Booking Confirmation */}
      <Modal
        open={Boolean(confirmCancelId)}
        onClose={() => setConfirmCancelId(null)}
        title="Cancel Booking?"
        maxWidthClass="max-w-md"
      >
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setConfirmCancelId(null)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold text-[#475569] bg-[#F1F5F9] hover:bg-[#E2E8F0] text-center"
          >
            Keep
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmCancelId) {
                await cancelBooking(confirmCancelId);
              }
              setConfirmCancelId(null);
            }}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#DC2626] text-white hover:bg-[#B91C1C] text-center"
          >
            Cancel Booking
          </button>
        </div>
      </Modal>
    </div>
  );
};
