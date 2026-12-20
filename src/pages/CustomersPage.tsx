import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  ChevronRight,
  CreditCard,
  Edit3,
  Eye,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { Customer } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  type CustomerSummary,
  computeBookingFinancials,
  computeCustomerLedger,
  formatDisplayDate,
  formatPKR,
  formatShortDate,
  normalizeMoneyChannel,
} from '../utils/finance';

const LEDGER_COLUMNS: ColumnDef[] = [
  { id: 'date', label: 'Date' },
  { id: 'details', label: 'Details' },
  { id: 'bill', label: 'Order Bill' },
  { id: 'paid', label: 'Paid' },
  { id: 'balance', label: 'Balance Left' },
];

interface CustomersPageProps {
  selectedCustomerId: string | null;
  onSelectCustomer: (id: string | null) => void;
  onOpenAddCustomer: () => void;
  onEditCustomer: (customer: Customer) => void;
  onCreateBookingForCustomer: (customer: Customer) => void;
  onRecordPayment: (bookingId?: string) => void;
}

const getInitials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export const CustomersPage: React.FC<CustomersPageProps> = ({
  selectedCustomerId,
  onSelectCustomer,
  onOpenAddCustomer,
  onEditCustomer,
  onCreateBookingForCustomer,
  onRecordPayment,
}) => {
  const { state, apiConfigured, dataVersion, deleteCustomer, showToast } = useStore();
  const [search, setSearch] = useState('');
  const [onlyOutstanding, setOnlyOutstanding] = useState(false);
  const [page, setPage] = useState(1);
  const cols = useColumnVisibility('customer_ledger', LEDGER_COLUMNS);

  useEffect(() => {
    setPage(1);
  }, [search, onlyOutstanding]);

  const customersUrl = `/api/customers?page=${page}&limit=10&search=${encodeURIComponent(search)}&onlyOutstanding=${onlyOutstanding}`;
  const { data: apiCustomers } = useCachedApi<{
    configured?: boolean;
    items: Array<Omit<CustomerSummary, 'ledger'>>;
    pagination: PaginationMeta;
    counts: { total: number; unpaid: number };
  }>(customersUrl, dataVersion, apiConfigured && !selectedCustomerId);

  const detailUrl = selectedCustomerId
    ? `/api/customers?id=${encodeURIComponent(selectedCustomerId)}`
    : null;
  const { data: apiCustomerDetail } = useCachedApi<{
    configured?: boolean;
    summary: CustomerSummary;
  }>(detailUrl, dataVersion, apiConfigured && Boolean(selectedCustomerId));

  const allSummaries = useMemo(
    () =>
      state.customers.map((c) =>
        computeCustomerLedger(c, state.bookings, state.bookingPayments),
      ),
    [state.customers, state.bookings, state.bookingPayments],
  );

  const unpaidCount = useMemo(
    () => apiCustomers?.counts.unpaid ?? allSummaries.filter((s) => s.outstandingBalance > 0).length,
    [apiCustomers, allSummaries],
  );

  const localFilteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSummaries
      .filter((s) => {
        if (onlyOutstanding && s.outstandingBalance <= 0) return false;
        if (!q) return true;
        return (
          s.customer.fullName.toLowerCase().includes(q) ||
          s.customer.phone.toLowerCase().includes(q) ||
          s.customer.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance);
  }, [allSummaries, search, onlyOutstanding]);

  const pagination: PaginationMeta = useMemo(() => {
    if (apiCustomers?.pagination) return apiCustomers.pagination;
    const total = localFilteredSummaries.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(page, totalPages), limit: 10, total, totalPages };
  }, [apiCustomers, localFilteredSummaries.length, page]);

  const customerSummaries = useMemo(() => {
    if (apiCustomers?.items) return apiCustomers.items;
    const start = (pagination.page - 1) * 10;
    return localFilteredSummaries.slice(start, start + 10);
  }, [apiCustomers, localFilteredSummaries, pagination.page]);

  const activeSummary = useMemo(() => {
    if (!selectedCustomerId) return null;
    if (apiCustomerDetail?.summary) return apiCustomerDetail.summary;
    const customer = state.customers.find((c) => c.id === selectedCustomerId);
    if (!customer) return null;
    return computeCustomerLedger(customer, state.bookings, state.bookingPayments);
  }, [selectedCustomerId, apiCustomerDetail, state.customers, state.bookings, state.bookingPayments]);

  const getOldestUnpaidBookingId = (customerId: string): string | undefined => {
    const unpaid = state.bookings
      .filter(
        (b) =>
          b.customerId === customerId &&
          b.fulfilmentStatus !== 'cancelled' &&
          computeBookingFinancials(b, state.bookingPayments).remainingAmount > 0,
      )
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    return unpaid[0]?.id;
  };

  // Customer Detail & Auto-Generated Ledger View
  if (activeSummary) {
    const { customer } = activeSummary;
    const unpaidBookingId = getOldestUnpaidBookingId(customer.id);

    return (
      <div className="space-y-3.5 lg:space-y-6">
        {/* Back + Customer Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectCustomer(null)}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full sm:rounded-[10px] bg-white border border-[#E2E8F0] flex items-center justify-center text-[#1E293B] active:scale-95 transition-transform shrink-0"
              aria-label="Back to customers list"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[19px] sm:text-2xl font-extrabold text-[#1E293B] truncate">
                {customer.fullName}
              </h1>
              <p className="text-[11px] sm:text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {customer.phone}
                </span>
                {customer.address && (
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{customer.address}</span>
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeSummary.outstandingBalance > 0 && (
              <button
                type="button"
                onClick={() => onRecordPayment(unpaidBookingId)}
                className="flex-1 sm:flex-initial justify-center px-3.5 py-2.5 rounded-[10px] bg-white border border-[#E2E8F0] text-[#1E293B] hover:bg-[#F8FAFC] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#2563EB]" />
                Payment
              </button>
            )}
            <button
              type="button"
              onClick={() => onCreateBookingForCustomer(customer)}
              className="flex-1 sm:flex-initial justify-center px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8] inline-flex items-center gap-1.5"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Booking
            </button>
            <button
              type="button"
              onClick={() => onEditCustomer(customer)}
              aria-label={`Edit ${customer.fullName}`}
              className="w-9 h-9 sm:w-auto sm:px-3.5 sm:py-2.5 rounded-[10px] bg-white border border-[#E2E8F0] text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          </div>
        </div>

        {/* Mobile Full-Amount Grouped Summary */}
        <div className="lg:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[#64748B]">
              Total Orders ({activeSummary.totalBookings})
            </span>
            <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
              {formatPKR(activeSummary.totalBookingValue)}
            </span>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[#64748B]">Paid</span>
            <span className="font-mono-num text-[14px] font-bold text-[#16A34A] whitespace-nowrap">
              {formatPKR(activeSummary.totalPaymentsReceived)}
            </span>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[#64748B]">Balance Left</span>
            <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
              {formatPKR(activeSummary.outstandingBalance)}
            </span>
          </div>
        </div>

        {/* Desktop 5-Card Summary */}
        <div className="hidden lg:grid grid-cols-5 gap-4">
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
            <p className="text-xs text-[#64748B]">Bookings</p>
            <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1">
              {activeSummary.totalBookings}
            </p>
          </div>
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
            <p className="text-xs text-[#64748B]">Total Orders</p>
            <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
              {formatPKR(activeSummary.totalBookingValue)}
            </p>
          </div>
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
            <p className="text-xs text-[#64748B]">Paid</p>
            <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1 whitespace-nowrap">
              {formatPKR(activeSummary.totalPaymentsReceived)}
            </p>
          </div>
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
            <p className="text-xs text-[#64748B]">Balance Left</p>
            <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
              {formatPKR(activeSummary.outstandingBalance)}
            </p>
          </div>
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
            <p className="text-xs text-[#64748B]">Last Order</p>
            <p className="text-sm font-bold text-[#1E293B] mt-2 tabular-nums">
              {activeSummary.lastBookingDate
                ? formatDisplayDate(activeSummary.lastBookingDate, state.settings.dateFormat)
                : 'None'}
            </p>
          </div>
        </div>

        {customer.notes && (
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] px-3.5 py-3 text-xs text-[#475569]">
            <span className="font-semibold text-[#1E293B]">Notes: </span>
            {customer.notes}
          </div>
        )}

        {/* Customer Account History */}
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
          <div className="px-3.5 sm:px-5 py-3 sm:py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-[#1E293B] whitespace-nowrap">
              Account History
            </h2>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right whitespace-nowrap">
                <span className="text-[11px] sm:text-xs text-[#64748B]">Left: </span>
                <span className="font-mono-num text-xs sm:text-sm font-bold text-[#1E293B]">
                  {formatPKR(activeSummary.outstandingBalance)}
                </span>
              </div>
              <div className="hidden md:block">
                <ColumnVisibilityMenu
                  columns={LEDGER_COLUMNS}
                  visibleMap={cols.visibleMap}
                  onToggle={cols.toggle}
                  onReset={cols.reset}
                />
              </div>
            </div>
          </div>

          {activeSummary.ledger.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B]">No orders or payments yet.</p>
          ) : (
            <>
              {/* Mobile Stacked History List */}
              <div className="md:hidden divide-y divide-[#F1F5F9]">
                {activeSummary.ledger.map((row) => (
                  <div key={row.id} className="px-3.5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#1E293B] leading-snug">
                        {row.description.replace(/^Advance Payment,\s*/i, 'Advance · ')}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-1 tabular-nums">
                        <span>{formatShortDate(row.date)}</span>
                        {row.paymentMethod && (
                          <span className="inline-flex items-center gap-1">
                            <AccountChannelBadge
                              channel={normalizeMoneyChannel(row.paymentMethod)}
                              size="xs"
                            />
                            <span>{row.paymentMethod}</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {row.credit > 0 ? (
                        <p className="font-mono-num text-[13px] font-bold text-[#16A34A] whitespace-nowrap">
                          +{formatPKR(row.credit)}
                        </p>
                      ) : (
                        <p className="font-mono-num text-[13px] font-bold text-[#1E293B] whitespace-nowrap">
                          {formatPKR(row.debit)}
                        </p>
                      )}
                      <p className="font-mono-num text-[10px] text-[#64748B] mt-0.5 whitespace-nowrap">
                        Bal {formatPKR(row.runningBalance)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Ledger Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                      {cols.isVisible('date') && <th className="py-3 px-5">Date</th>}
                      {cols.isVisible('details') && <th className="py-3 px-5">Details</th>}
                      {cols.isVisible('bill') && (
                        <th className="py-3 px-5 text-right">Order Bill</th>
                      )}
                      {cols.isVisible('paid') && <th className="py-3 px-5 text-right">Paid</th>}
                      {cols.isVisible('balance') && (
                        <th className="py-3 px-5 text-right">Balance Left</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] text-sm">
                    {activeSummary.ledger.map((row) => (
                      <tr key={row.id} className="hover:bg-[#F8FAFC]">
                        {cols.isVisible('date') && (
                          <td className="py-3 px-5 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                            {formatShortDate(row.date)}
                          </td>
                        )}
                        {cols.isVisible('details') && (
                          <td className="py-3 px-5">
                            <p className="text-sm font-medium text-[#1E293B]">
                              {row.description.replace(/^Advance Payment,\s*/i, 'Advance · ')}
                            </p>
                            {row.paymentMethod && (
                              <p className="text-[11px] text-[#64748B]">{row.paymentMethod}</p>
                            )}
                          </td>
                        )}
                        {cols.isVisible('bill') && (
                          <td className="py-3 px-5 text-right font-mono-num text-[#1E293B] whitespace-nowrap">
                            {row.debit > 0 ? formatPKR(row.debit) : ''}
                          </td>
                        )}
                        {cols.isVisible('paid') && (
                          <td className="py-3 px-5 text-right font-mono-num text-[#16A34A] whitespace-nowrap">
                            {row.credit > 0 ? formatPKR(row.credit) : ''}
                          </td>
                        )}
                        {cols.isVisible('balance') && (
                          <td className="py-3 px-5 text-right font-mono-num font-semibold text-[#1E293B] whitespace-nowrap">
                            {formatPKR(row.runningBalance)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // Customers Directory List
  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B]">Customers</h1>
        <button
          type="button"
          onClick={onOpenAddCustomer}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {/* Mobile Native Search + Segmented Control */}
      <div className="sm:hidden space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone..."
            className="w-full h-10 pl-10 pr-3.5 bg-white rounded-[12px] border border-[#E2E8F0] text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 bg-[#E2E8F0]/70 p-0.5 rounded-[10px]">
          <button
            type="button"
            onClick={() => setOnlyOutstanding(false)}
            className={`py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors ${
              !onlyOutstanding ? 'bg-white text-[#2563EB]' : 'text-[#475569]'
            }`}
          >
            All · {allSummaries.length}
          </button>
          <button
            type="button"
            onClick={() => setOnlyOutstanding(true)}
            className={`py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors ${
              onlyOutstanding ? 'bg-white text-[#2563EB]' : 'text-[#475569]'
            }`}
          >
            Unpaid · {unpaidCount}
          </button>
        </div>
      </div>

      {/* Tablet/Desktop Filter Bar */}
      <div className="hidden sm:flex bg-white rounded-[14px] border border-[#E2E8F0] p-4 items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search customers desktop"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <div className="inline-flex items-center p-1 bg-[#F1F5F9] rounded-lg">
          <button
            type="button"
            onClick={() => setOnlyOutstanding(false)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              !onlyOutstanding
                ? 'bg-white text-[#2563EB]'
                : 'text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            <span>All</span>
            <span className="text-[11px] font-bold opacity-70 tabular-nums">
              {allSummaries.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOnlyOutstanding(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              onlyOutstanding
                ? 'bg-white text-[#2563EB]'
                : 'text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            <span>Unpaid</span>
            <span className="text-[11px] font-bold opacity-70 tabular-nums">{unpaidCount}</span>
          </button>
        </div>
      </div>

      {customerSummaries.length === 0 ? (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-8 lg:p-10 text-center">
          <User className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1E293B]">No customers found</p>
          <button
            type="button"
            onClick={onOpenAddCustomer}
            className="mt-4 px-4 py-2 rounded-full lg:rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
          >
            Add Customer
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Grouped List */}
          <div className="md:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {customerSummaries.map((s) => (
              <button
                key={s.customer.id}
                type="button"
                onClick={() => onSelectCustomer(s.customer.id)}
                className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-[#EFF6FF] text-[#2563EB] text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(s.customer.fullName)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                      {s.customer.fullName}
                    </p>
                    <p className="text-[12px] text-[#64748B] truncate tabular-nums">
                      {s.customer.phone}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <p
                    className={`font-mono-num text-[13px] font-bold whitespace-nowrap ${
                      s.outstandingBalance > 0 ? 'text-[#1E293B]' : 'text-[#16A34A]'
                    }`}
                  >
                    {s.outstandingBalance > 0 ? formatPKR(s.outstandingBalance) : 'Clear'}
                  </p>
                  <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                </div>
              </button>
            ))}
          </div>

          {/* Desktop Cards Grid */}
          <div className="hidden md:grid grid-cols-2 xl:grid-cols-3 gap-4">
            {customerSummaries.map((s) => {
              const unpaidBookingId = getOldestUnpaidBookingId(s.customer.id);
              return (
                <div
                  key={s.customer.id}
                  className="bg-white rounded-[14px] border border-[#E2E8F0] p-5 flex flex-col justify-between gap-3.5 hover:border-[#CBD5E1] transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(s.customer.id)}
                      className="min-w-0 text-left flex-1"
                    >
                      <h2 className="text-base font-bold text-[#1E293B] truncate">
                        {s.customer.fullName}
                      </h2>
                      <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                        {s.customer.phone}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectCustomer(s.customer.id)}
                        aria-label={`View details for ${s.customer.fullName}`}
                        className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B]"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditCustomer(s.customer)}
                        aria-label={`Edit ${s.customer.fullName}`}
                        className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deleteCustomer(s.customer.id);
                          if (!res.ok && res.error) showToast(res.error, 'error');
                        }}
                        aria-label={`Delete ${s.customer.fullName}`}
                        className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectCustomer(s.customer.id)}
                    className="w-full rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3.5 py-2.5 flex items-center justify-between text-xs hover:bg-[#F1F5F9] transition-colors"
                  >
                    <span className="text-[#64748B]">
                      {s.outstandingBalance > 0 ? 'Balance Left' : 'Account Clear'}
                    </span>
                    <span
                      className={`font-mono-num text-sm font-bold whitespace-nowrap ${
                        s.outstandingBalance > 0 ? 'text-[#1E293B]' : 'text-[#16A34A]'
                      }`}
                    >
                      {formatPKR(s.outstandingBalance)}
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(s.customer.id)}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#F1F5F9] text-[#1E293B] hover:bg-[#E2E8F0] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Details
                    </button>
                    {s.outstandingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => onRecordPayment(unpaidBookingId)}
                        className="py-2 px-3 rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        Payment
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCreateBookingForCustomer(s.customer)}
                      className="py-2 px-3 rounded-lg bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#1E293B] text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      + Booking
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <PaginationBar pagination={pagination} onPageChange={setPage} />
    </div>
  );
};
