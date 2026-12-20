import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Edit3, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { Modal } from '../components/Modal';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type {
  DateFilterPreset,
  Expense,
  ExpenseClassification,
  ExpenseMainCategory,
} from '../types/domain';
import { MAIN_CATEGORY_META } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  formatDisplayDate,
  formatPKR,
  formatShortDate,
  getDateRangeForPreset,
  isDateInRange,
  normalizeMoneyChannel,
  sumMoney,
} from '../utils/finance';

interface ExpensesPageProps {
  onOpenAddExpense: (defaultCat?: ExpenseMainCategory) => void;
  onEditExpense: (expense: Expense) => void;
}

const EXPENSE_COLUMNS: ColumnDef[] = [
  { id: 'date', label: 'Date' },
  { id: 'item', label: 'Item & Category' },
  { id: 'type', label: 'Type' },
  { id: 'method', label: 'Method' },
  { id: 'amount', label: 'Amount' },
];

const PERIOD_CHIPS: Array<{ id: DateFilterPreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'all', label: 'All' },
];

export const ExpensesPage: React.FC<ExpensesPageProps> = ({
  onOpenAddExpense,
  onEditExpense,
}) => {
  const { state, apiConfigured, dataVersion, deleteExpense } = useStore();
  const [scope, setScope] = useState<'all' | ExpenseClassification>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseMainCategory>('all');
  const [preset, setPreset] = useState<DateFilterPreset>('month');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [scope, categoryFilter, preset, search]);

  const { visibleMap, isVisible, toggle, reset } = useColumnVisibility(
    'expenses',
    EXPENSE_COLUMNS,
  );

  const expUrl = `/api/expenses?page=${page}&limit=10&preset=${encodeURIComponent(preset)}&scope=${encodeURIComponent(scope)}&category=${encodeURIComponent(categoryFilter)}&search=${encodeURIComponent(search)}&referenceDate=${encodeURIComponent(state.settings.referenceDate)}`;
  const { data: apiExp } = useCachedApi<{
    configured?: boolean;
    items: Expense[];
    pagination: PaginationMeta;
    summary: {
      business: number;
      personal: number;
      all: number;
      byCategory: Record<ExpenseMainCategory, number>;
    };
  }>(expUrl, dataVersion, apiConfigured);

  const range = useMemo(
    () => getDateRangeForPreset(preset, state.settings.referenceDate),
    [preset, state.settings.referenceDate],
  );

  const localFilteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.expenses
      .filter((e) => {
        if (!isDateInRange(e.expenseDate, range)) return false;
        if (scope !== 'all' && e.classification !== scope) return false;
        if (categoryFilter !== 'all' && e.mainCategory !== categoryFilter) return false;
        if (q) {
          const hit =
            e.description.toLowerCase().includes(q) ||
            e.subCategory.toLowerCase().includes(q) ||
            e.notes.toLowerCase().includes(q) ||
            e.paymentMethod.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [state.expenses, range, scope, categoryFilter, search]);

  const pagination: PaginationMeta = useMemo(() => {
    if (apiExp?.pagination) return apiExp.pagination;
    const total = localFilteredExpenses.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(page, totalPages), limit: 10, total, totalPages };
  }, [apiExp, localFilteredExpenses.length, page]);

  const filteredExpenses = useMemo(() => {
    if (apiExp?.items) return apiExp.items;
    const start = (pagination.page - 1) * 10;
    return localFilteredExpenses.slice(start, start + 10);
  }, [apiExp, localFilteredExpenses, pagination.page]);

  const totals = useMemo(() => {
    if (apiExp?.summary) {
      return {
        business: apiExp.summary.business,
        personal: apiExp.summary.personal,
        all: apiExp.summary.all,
      };
    }
    const business = sumMoney(
      localFilteredExpenses.filter((e) => e.classification === 'business').map((e) => e.amount),
    );
    const personal = sumMoney(
      localFilteredExpenses.filter((e) => e.classification === 'personal').map((e) => e.amount),
    );
    return { business, personal, all: business + personal };
  }, [apiExp, localFilteredExpenses]);

  const categoryTotals = useMemo(() => {
    const cats: ExpenseMainCategory[] = ['raw_materials', 'shop', 'staff', 'home', 'personal'];
    return cats.map((cat) => ({
      cat,
      meta: MAIN_CATEGORY_META[cat],
      amount:
        apiExp?.summary.byCategory?.[cat] ??
        sumMoney(localFilteredExpenses.filter((e) => e.mainCategory === cat).map((e) => e.amount)),
    }));
  }, [apiExp, localFilteredExpenses]);

  const shortCatLabel = (cat: ExpenseMainCategory) => {
    if (cat === 'raw_materials') return 'Raw Materials';
    if (cat === 'shop') return 'Shop';
    if (cat === 'staff') return 'Staff';
    if (cat === 'home') return 'Home';
    return 'Personal';
  };

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B] whitespace-nowrap">Expenses</h1>
        <button
          type="button"
          onClick={() => onOpenAddExpense('raw_materials')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {/* Mobile Full-Amount Grouped Summary */}
      <div className="sm:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Shop Costs</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(totals.business)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Home &amp; Personal</span>
          <span className="font-mono-num text-[14px] font-bold text-[#475569] whitespace-nowrap">
            {formatPKR(totals.personal)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Total Spent</span>
          <span className="font-mono-num text-[14px] font-bold text-[#DC2626] whitespace-nowrap">
            {formatPKR(totals.all)}
          </span>
        </div>
      </div>

      {/* Desktop 3-Card Summary */}
      <div className="hidden sm:grid grid-cols-3 gap-4">
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Shop Costs</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(totals.business)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Home &amp; Personal</p>
          <p className="font-mono-num text-xl font-bold text-[#475569] mt-1 whitespace-nowrap">
            {formatPKR(totals.personal)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Total Spent</p>
          <p className="font-mono-num text-xl font-bold text-[#DC2626] mt-1 whitespace-nowrap">
            {formatPKR(totals.all)}
          </p>
        </div>
      </div>

      {/* Mobile Native Filters */}
      <div className="sm:hidden space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search expenses"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expense..."
            className="w-full h-10 pl-10 pr-3.5 bg-white rounded-[12px] border border-[#E2E8F0] text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
          />
        </div>

        {/* Scope Segmented Control */}
        <div className="grid grid-cols-3 bg-[#E2E8F0]/70 p-0.5 rounded-[10px]">
          {(
            [
              ['all', 'All'],
              ['business', 'Shop'],
              ['personal', 'Personal'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setScope(id)}
              className={`py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors ${
                scope === id ? 'bg-white text-[#2563EB]' : 'text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Horizontal Period Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          {PERIOD_CHIPS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                preset === p.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
              categoryFilter === 'all'
                ? 'bg-[#2563EB] text-white'
                : 'bg-[#E2E8F0]/70 text-[#475569]'
            }`}
          >
            All Categories
          </button>
          {categoryTotals.map(({ cat, meta, amount }) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter((prev) => (prev === cat ? 'all' : cat))}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: categoryFilter === cat ? '#FFFFFF' : meta.color }}
              />
              <span>{shortCatLabel(cat)}</span>
              {amount > 0 && (
                <span className="font-mono-num opacity-85">{formatPKR(amount)}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Category Strip */}
      <div className="hidden sm:grid grid-cols-2 lg:grid-cols-5 gap-3">
        {categoryTotals.map(({ cat, meta, amount }, idx) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter((prev) => (prev === cat ? 'all' : cat))}
            className={`text-left p-3.5 rounded-[12px] border transition-colors ${
              idx === categoryTotals.length - 1 ? 'col-span-2 lg:col-span-1' : ''
            } ${
              categoryFilter === cat
                ? 'bg-[#EFF6FF] border-[#2563EB] text-[#1E293B]'
                : 'bg-white border-[#E2E8F0] hover:border-[#CBD5E1] text-[#1E293B]'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: categoryFilter === cat ? '#2563EB' : meta.color }}
              />
              <span
                className={`text-[11px] font-semibold truncate ${
                  categoryFilter === cat ? 'text-[#2563EB]' : 'text-[#475569]'
                }`}
              >
                {meta.label}
              </span>
            </div>
            <p className="font-mono-num text-sm font-bold mt-1.5 whitespace-nowrap">
              {formatPKR(amount)}
            </p>
          </button>
        ))}
      </div>

      {/* Desktop Filters Toolbar */}
      <div className="hidden sm:flex bg-white rounded-[12px] border border-[#E2E8F0] p-4 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(
              [
                ['all', 'All'],
                ['business', 'Shop'],
                ['personal', 'Home & Personal'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setScope(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === id
                    ? 'bg-white text-[#2563EB] font-semibold'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter expenses by period"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateFilterPreset)}
            className="px-3 py-2 text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="month">This Month</option>
            <option value="all">All Time</option>
          </select>
        </div>

        <div className="flex items-center gap-2 justify-end">
          <div className="relative w-56">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search expenses desktop"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div className="hidden md:block">
            <ColumnVisibilityMenu
              columns={EXPENSE_COLUMNS}
              visibleMap={visibleMap}
              onToggle={toggle}
              onReset={reset}
            />
          </div>
        </div>
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-8 lg:p-10 text-center">
          <Wallet className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1E293B]">No expenses found</p>
          <button
            type="button"
            onClick={() => onOpenAddExpense('raw_materials')}
            className="mt-4 px-4 py-2 rounded-full lg:rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-[#1D4ED8]"
          >
            Add Expense
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Grouped Tap-to-Expand List */}
          <div className="md:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {filteredExpenses.map((e) => {
              const isExpanded = expandedId === e.id;
              return (
                <div key={e.id}>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : e.id)}
                    className="w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 active:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <AccountChannelBadge
                        channel={normalizeMoneyChannel(e.paymentMethod)}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                          {e.description}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {e.subCategory} · {formatShortDate(e.expenseDate)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
                        {formatPKR(e.amount)}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-3.5 pb-3.5 pt-2.5 bg-[#F8FAFC] border-t border-[#F1F5F9] space-y-2.5">
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <p className="text-[11px] text-[#64748B]">Category</p>
                          <p className="font-semibold text-[#1E293B] mt-0.5 truncate">
                            {MAIN_CATEGORY_META[e.mainCategory].label}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#64748B]">Account</p>
                          <p className="font-semibold text-[#1E293B] mt-0.5">{e.paymentMethod}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#64748B]">Type</p>
                          <span className="inline-block mt-0.5 text-[11px] font-semibold text-[#1E293B]">
                            {e.classification === 'business' ? 'Shop' : 'Personal'}
                          </span>
                        </div>
                      </div>

                      {e.notes && <p className="text-xs text-[#475569]">{e.notes}</p>}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onEditExpense(e)}
                          aria-label={`Edit expense ${e.description}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E2E8F0] text-xs font-semibold text-[#1E293B]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(e.id)}
                          aria-label={`Delete expense ${e.description}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FEF2F2] text-xs font-semibold text-[#DC2626]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-[14px] border border-[#E2E8F0] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                    {isVisible('date') && <th className="py-3 px-4">Date</th>}
                    {isVisible('item') && <th className="py-3 px-4">Item &amp; Category</th>}
                    {isVisible('type') && <th className="py-3 px-4">Type</th>}
                    {isVisible('method') && <th className="py-3 px-4">Account</th>}
                    {isVisible('amount') && <th className="py-3 px-4 text-right">Amount</th>}
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] text-sm">
                  {filteredExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-[#F8FAFC]">
                      {isVisible('date') && (
                        <td className="py-3.5 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                          {formatDisplayDate(e.expenseDate, state.settings.dateFormat)}
                        </td>
                      )}
                      {isVisible('item') && (
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#1E293B]">{e.description}</p>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            {MAIN_CATEGORY_META[e.mainCategory].label}, {e.subCategory}
                          </p>
                        </td>
                      )}
                      {isVisible('type') && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="text-xs font-medium text-[#475569]">
                            {e.classification === 'business' ? 'Shop' : 'Home & Personal'}
                          </span>
                        </td>
                      )}
                      {isVisible('method') && (
                        <td className="py-3.5 px-4 text-xs text-[#475569] whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <AccountChannelBadge
                              channel={normalizeMoneyChannel(e.paymentMethod)}
                              size="xs"
                            />
                            <span>{e.paymentMethod}</span>
                          </div>
                        </td>
                      )}
                      {isVisible('amount') && (
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#1E293B] whitespace-nowrap">
                          {formatPKR(e.amount)}
                        </td>
                      )}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditExpense(e)}
                            aria-label={`Edit expense ${e.description}`}
                            className="p-1.5 rounded-lg text-[#475569] hover:bg-[#F1F5F9]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(e.id)}
                            aria-label={`Delete expense ${e.description}`}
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
        </>
      )}

      <PaginationBar pagination={pagination} onPageChange={setPage} />

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(confirmDeleteId)}
        onClose={() => setConfirmDeleteId(null)}
        title="Delete Expense?"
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
              if (confirmDeleteId) await deleteExpense(confirmDeleteId);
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
