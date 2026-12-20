import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, History, Plus, Trash2, TrendingUp } from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { Modal } from '../components/Modal';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { DailySale, DateFilterPreset, MoneyChannelId } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  formatDisplayDate,
  formatPKR,
  formatShortDate,
  getDateRangeForPreset,
  getSaleChannelSplit,
  isDateInRange,
  sumMoney,
} from '../utils/finance';

interface DailySalesPageProps {
  onOpenAddSale: () => void;
  onEditSale: (sale: DailySale) => void;
}

const SALES_COLUMNS: ColumnDef[] = [
  { id: 'date', label: 'Date' },
  { id: 'total', label: 'Total Sales' },
  { id: 'split', label: 'Payment Split' },
  { id: 'notes', label: 'Notes' },
];

const CHANNEL_META: Array<{ id: MoneyChannelId; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'bank', label: 'Bank' },
  { id: 'easypaisa', label: 'EasyPaisa' },
  { id: 'jazzcash', label: 'JazzCash' },
];

const PERIOD_CHIPS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
];

const SaleSplitBoxes: React.FC<{ sale: DailySale }> = ({ sale }) => {
  const split = getSaleChannelSplit(sale);
  const items = CHANNEL_META.filter((c) => split[c.id] > 0).map((c) => ({
    ...c,
    amount: split[c.id],
  }));

  if (items.length === 0) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F1F5F9]">
        <AccountChannelBadge channel="cash" size="xs" />
        <span className="text-[11px] font-medium text-[#475569]">Cash</span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((item) => (
        <div
          key={item.id}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F1F5F9]"
        >
          <AccountChannelBadge channel={item.id} size="xs" />
          <span className="text-[11px] font-medium text-[#475569] whitespace-nowrap">
            {item.label}
          </span>
          <span className="font-mono-num text-[11px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(item.amount)}
          </span>
        </div>
      ))}
    </div>
  );
};

export const DailySalesPage: React.FC<DailySalesPageProps> = ({
  onOpenAddSale,
  onEditSale,
}) => {
  const { state, apiConfigured, dataVersion, deleteDailySale } = useStore();
  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [customStart, setCustomStart] = useState(state.settings.referenceDate.slice(0, 8) + '01');
  const [customEnd, setCustomEnd] = useState(state.settings.referenceDate);
  const [page, setPage] = useState(1);
  const [auditSaleId, setAuditSaleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [preset, customStart, customEnd]);

  const cols = useColumnVisibility('daily_sales', SALES_COLUMNS);

  const salesUrl = `/api/sales?page=${page}&limit=10&preset=${encodeURIComponent(preset)}&start=${encodeURIComponent(customStart)}&end=${encodeURIComponent(customEnd)}&referenceDate=${encodeURIComponent(state.settings.referenceDate)}`;
  const { data: apiSales } = useCachedApi<{
    configured?: boolean;
    items: DailySale[];
    pagination: PaginationMeta;
    summary: { count: number; totalSales: number; averageSale: number; highestSale: number };
  }>(salesUrl, dataVersion, apiConfigured);

  const range = useMemo(
    () => getDateRangeForPreset(preset, state.settings.referenceDate, customStart, customEnd),
    [preset, state.settings.referenceDate, customStart, customEnd],
  );

  const localFilteredSales = useMemo(() => {
    return state.dailySales
      .filter((s) => isDateInRange(s.saleDate, range))
      .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
  }, [state.dailySales, range]);

  const pagination: PaginationMeta = useMemo(() => {
    if (apiSales?.pagination) return apiSales.pagination;
    const total = localFilteredSales.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(page, totalPages), limit: 10, total, totalPages };
  }, [apiSales, localFilteredSales.length, page]);

  const filteredSales = useMemo(() => {
    if (apiSales?.items) return apiSales.items;
    const start = (pagination.page - 1) * 10;
    return localFilteredSales.slice(start, start + 10);
  }, [apiSales, localFilteredSales, pagination.page]);

  const totalDaysCount = apiSales?.summary.count ?? localFilteredSales.length;
  const totalSales = useMemo(
    () => apiSales?.summary.totalSales ?? sumMoney(localFilteredSales.map((s) => s.totalAmount)),
    [apiSales, localFilteredSales],
  );
  const averageSale =
    apiSales?.summary.averageSale ?? (totalDaysCount > 0 ? totalSales / totalDaysCount : 0);
  const highestSale =
    apiSales?.summary.highestSale ??
    (localFilteredSales.length > 0 ? Math.max(...localFilteredSales.map((s) => s.totalAmount)) : 0);

  const auditSale =
    filteredSales.find((s) => s.id === auditSaleId) ||
    state.dailySales.find((s) => s.id === auditSaleId) ||
    null;

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B] whitespace-nowrap">Daily Sales</h1>
        <button
          type="button"
          onClick={onOpenAddSale}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Sale
        </button>
      </div>

      {/* Mobile Full-Amount Grouped Summary Card */}
      <div className="sm:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">
            Total Sales · {totalDaysCount}d
          </span>
          <span className="font-mono-num text-[14px] font-bold text-[#16A34A] whitespace-nowrap">
            {formatPKR(totalSales)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Daily Average</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(Math.round(averageSale))}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Best Day</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(highestSale)}
          </span>
        </div>
      </div>

      {/* Desktop 3-Card Summary */}
      <div className="hidden sm:grid grid-cols-3 gap-4">
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Total Sales</p>
          <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1 whitespace-nowrap">
            {formatPKR(totalSales)}
          </p>
          <p className="text-[11px] text-[#64748B] mt-0.5">{totalDaysCount} days</p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Daily Average</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(Math.round(averageSale))}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Best Day</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(highestSale)}
          </p>
        </div>
      </div>

      {/* Mobile Native Horizontal Period Chips */}
      <div className="sm:hidden space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          {PERIOD_CHIPS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                preset === p.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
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

      {/* Desktop Period Select + Column Toggle */}
      <div className="hidden sm:flex bg-white rounded-[14px] border border-[#E2E8F0] p-4 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter sales period"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateFilterPreset)}
            className="px-3 py-2 text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
            <option value="custom">Custom Date</option>
          </select>

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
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

        <div className="hidden md:block">
          <ColumnVisibilityMenu
            columns={SALES_COLUMNS}
            visibleMap={cols.visibleMap}
            onToggle={cols.toggle}
            onReset={cols.reset}
          />
        </div>
      </div>

      {/* Sales List */}
      {filteredSales.length === 0 ? (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-8 lg:p-10 text-center">
          <TrendingUp className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1E293B]">No sales in this period</p>
          <button
            type="button"
            onClick={onOpenAddSale}
            className="mt-4 px-4 py-2 rounded-full lg:rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
          >
            Add Sale
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
          {/* Mobile Grouped List */}
          <div className="md:hidden divide-y divide-[#F1F5F9]">
            {filteredSales.map((s) => (
              <div key={s.id} className="px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#1E293B] tabular-nums">
                      {formatShortDate(s.saleDate)}
                    </p>
                    {s.notes && (
                      <p className="text-[12px] text-[#64748B] mt-0.5 truncate">{s.notes}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-[15px] font-extrabold text-[#16A34A] whitespace-nowrap">
                      {formatPKR(s.totalAmount)}
                    </p>
                    {s.auditHistory.length > 0 && (
                      <p className="text-[10px] text-[#64748B] font-medium">
                        Edited {s.auditHistory.length}x
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <SaleSplitBoxes sale={s} />
                  <div className="flex items-center gap-1 shrink-0">
                    {s.auditHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAuditSaleId(s.id)}
                        aria-label={`View history for ${s.saleDate}`}
                        className="w-8 h-8 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center active:scale-95"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditSale(s)}
                      aria-label={`Edit sale for ${s.saleDate}`}
                      className="w-8 h-8 rounded-full bg-[#F1F5F9] text-[#475569] flex items-center justify-center active:scale-95"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(s.id)}
                      aria-label={`Delete sale for ${s.saleDate}`}
                      className="w-8 h-8 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center active:scale-95"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  {cols.isVisible('date') && <th className="py-3 px-4">Date</th>}
                  {cols.isVisible('total') && <th className="py-3 px-4 text-right">Total Sales</th>}
                  {cols.isVisible('split') && <th className="py-3 px-4">Payment Split</th>}
                  {cols.isVisible('notes') && <th className="py-3 px-4">Notes</th>}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-sm">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    {cols.isVisible('date') && (
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#1E293B] tabular-nums">
                          {formatDisplayDate(s.saleDate, state.settings.dateFormat)}
                        </p>
                        {s.auditHistory.length > 0 && (
                          <p className="text-[11px] text-[#64748B]">
                            Edited {s.auditHistory.length}x
                          </p>
                        )}
                      </td>
                    )}
                    {cols.isVisible('total') && (
                      <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#16A34A] whitespace-nowrap">
                        {formatPKR(s.totalAmount)}
                      </td>
                    )}
                    {cols.isVisible('split') && (
                      <td className="py-3.5 px-4">
                        <SaleSplitBoxes sale={s} />
                      </td>
                    )}
                    {cols.isVisible('notes') && (
                      <td className="py-3.5 px-4 text-xs text-[#475569] max-w-xs truncate">
                        {s.notes}
                      </td>
                    )}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {s.auditHistory.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setAuditSaleId(s.id)}
                            title="Edit History"
                            aria-label={`View history for ${s.saleDate}`}
                            className="p-1.5 rounded-lg text-[#2563EB] hover:bg-[#EFF6FF]"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditSale(s)}
                          title="Edit"
                          aria-label={`Edit sale for ${s.saleDate}`}
                          className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          title="Delete"
                          aria-label={`Delete sale for ${s.saleDate}`}
                          className="p-1.5 rounded-lg text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <PaginationBar pagination={pagination} onPageChange={setPage} />

      {/* Edit History */}
      <Modal
        open={Boolean(auditSale)}
        onClose={() => setAuditSaleId(null)}
        title="Edit History"
        subtitle={
          auditSale ? formatDisplayDate(auditSale.saleDate, state.settings.dateFormat) : undefined
        }
      >
        {auditSale && (
          <div className="space-y-3">
            {auditSale.auditHistory.map((h, i) => (
              <div
                key={`${h.editedAt}-${i}`}
                className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num font-semibold text-[#1E293B]">
                    {formatPKR(h.previousAmount)} → {formatPKR(h.newAmount)}
                  </span>
                  <span className="text-[11px] text-[#64748B] tabular-nums">
                    {h.editedAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <p className="text-[#475569]">{h.reason}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="Delete Sale?"
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setConfirmDeleteId(null)}
            className="px-4 py-2 rounded-xl text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              if (confirmDeleteId) await deleteDailySale(confirmDeleteId);
              setConfirmDeleteId(null);
            }}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#DC2626] text-white hover:bg-[#B91C1C]"
          >
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
};
