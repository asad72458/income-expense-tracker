import React, { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarCheck,
  Check,
  CreditCard,
  Edit3,
  Eye,
  Phone,
  Plus,
  UserCheck,
} from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import {
  ColumnVisibilityMenu,
  useColumnVisibility,
  type ColumnDef,
} from '../components/ColumnVisibilityMenu';
import { Modal } from '../components/Modal';
import { PaginationBar } from '../components/PaginationBar';
import { useStore } from '../context/StoreContext';
import type { EmploymentType, ExpenseMainCategory, StaffMember, StaffPayment } from '../types/domain';
import { type PaginationMeta, useCachedApi } from '../utils/apiCache';
import {
  type StaffSummary,
  computeStaffSummary,
  formatDisplayDate,
  formatPKR,
  normalizeMoneyChannel,
  sumMoney,
} from '../utils/finance';

interface StaffPageProps {
  onOpenAccommodationExpense: (defaultCat?: ExpenseMainCategory) => void;
}

const STAFF_PAYMENT_COLUMNS: ColumnDef[] = [
  { id: 'date', label: 'Date' },
  { id: 'staff', label: 'Staff' },
  { id: 'note', label: 'Note' },
  { id: 'method', label: 'Method' },
  { id: 'amount', label: 'Amount' },
];

export const StaffPage: React.FC<StaffPageProps> = ({ onOpenAccommodationExpense }) => {
  const {
    state,
    apiConfigured,
    dataVersion,
    addStaffMember,
    updateStaffMember,
    toggleStaffAttendance,
    recordStaffPayment,
  } = useStore();

  const [tab, setTab] = useState<'all' | EmploymentType>('all');
  const [selectedDate, setSelectedDate] = useState(state.settings.referenceDate);
  const [page, setPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const salaryMonth = selectedDate.slice(0, 7);

  useEffect(() => {
    setPage(1);
  }, [tab, selectedDate]);

  const staffUrl = `/api/staff?page=${page}&limit=10&paymentsPage=${paymentsPage}&tab=${encodeURIComponent(tab)}&date=${encodeURIComponent(selectedDate)}`;
  const { data: apiStaff } = useCachedApi<{
    configured?: boolean;
    items: Array<StaffSummary & { presentOnDate: boolean }>;
    pagination: PaginationMeta;
    recentPayments: Array<StaffPayment & { staffName: string }>;
    paymentsPagination: PaginationMeta;
    summary: {
      totalStaff: number;
      totalPaidMonth: number;
      totalOutstandingPayroll: number;
      accommodationExpenses: number;
    };
  }>(staffUrl, dataVersion, apiConfigured);

  const { visibleMap, isVisible, toggle, reset } = useColumnVisibility(
    'staff_payments',
    STAFF_PAYMENT_COLUMNS,
  );

  // Staff Detail & History Sheet
  const [detailStaffId, setDetailStaffId] = useState<string | null>(null);

  // Staff Add/Edit Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('daily_wage');
  const [rateAmount, setRateAmount] = useState('');
  const [joiningDate, setJoiningDate] = useState(state.settings.referenceDate);
  const [notes, setNotes] = useState('');

  // Staff Payment Modal
  const [payModalStaff, setPayModalStaff] = useState<StaffMember | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(state.settings.referenceDate);
  const [payMethod, setPayMethod] = useState('Cash');
  const [payMonth, setPayMonth] = useState(state.settings.referenceDate.slice(0, 7));
  const [payDesc, setPayDesc] = useState('');

  const openNewStaffModal = () => {
    setEditingStaff(null);
    setName('');
    setPhone('');
    setEmploymentType('daily_wage');
    setRateAmount('');
    setJoiningDate(state.settings.referenceDate);
    setNotes('');
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (member: StaffMember) => {
    setEditingStaff(member);
    setName(member.name);
    setPhone(member.phone);
    setEmploymentType(member.employmentType);
    setRateAmount(String(member.rateAmount));
    setJoiningDate(member.joiningDate);
    setNotes(member.notes);
    setStaffModalOpen(true);
  };

  const openPayModal = (member: StaffMember, suggested: number) => {
    setPayModalStaff(member);
    setPayAmount(suggested > 0 ? String(suggested) : String(member.rateAmount));
    setPayDate(state.settings.referenceDate);
    setPayMethod('Cash');
    setPayMonth(salaryMonth);
    setPayDesc(member.employmentType === 'daily_wage' ? 'Daily wages' : 'Monthly salary');
  };

  const allSummaries = useMemo(() => {
    return state.staff.map((m) =>
      computeStaffSummary(m, state.staffAttendance, state.staffPayments, salaryMonth),
    );
  }, [state.staff, state.staffAttendance, state.staffPayments, salaryMonth]);

  const localSummaries = useMemo(() => {
    return allSummaries.filter((s) => (tab === 'all' ? true : s.staff.employmentType === tab));
  }, [allSummaries, tab]);

  const staffPagination: PaginationMeta = useMemo(() => {
    if (apiStaff?.pagination) return apiStaff.pagination;
    const total = localSummaries.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(page, totalPages), limit: 10, total, totalPages };
  }, [apiStaff, localSummaries.length, page]);

  const summaries = useMemo(() => {
    if (apiStaff?.items) return apiStaff.items;
    const start = (staffPagination.page - 1) * 10;
    return localSummaries.slice(start, start + 10);
  }, [apiStaff, localSummaries, staffPagination.page]);

  const paymentsPagination: PaginationMeta = useMemo(() => {
    if (apiStaff?.paymentsPagination) return apiStaff.paymentsPagination;
    const total = state.staffPayments.length;
    const totalPages = Math.max(1, Math.ceil(total / 10));
    return { page: Math.min(paymentsPage, totalPages), limit: 10, total, totalPages };
  }, [apiStaff, state.staffPayments.length, paymentsPage]);

  const pagedStaffPayments = useMemo(() => {
    if (apiStaff?.recentPayments) return apiStaff.recentPayments;
    const start = (paymentsPagination.page - 1) * 10;
    return state.staffPayments.slice(start, start + 10).map((p) => ({
      ...p,
      staffName: state.staff.find((m) => m.id === p.staffId)?.name || 'Staff',
    }));
  }, [apiStaff, state.staffPayments, state.staff, paymentsPagination.page]);

  const detailSummary = useMemo(
    () =>
      detailStaffId
        ? summaries.find((s) => s.staff.id === detailStaffId) ||
          allSummaries.find((s) => s.staff.id === detailStaffId) ||
          null
        : null,
    [summaries, allSummaries, detailStaffId],
  );

  const detailPayments = useMemo(() => {
    if (!detailStaffId) return [];
    return state.staffPayments
      .filter((p) => p.staffId === detailStaffId)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [state.staffPayments, detailStaffId]);

  const accommodationExpenses = useMemo(
    () =>
      apiStaff?.summary.accommodationExpenses ??
      sumMoney(
        state.expenses
          .filter(
            (e) =>
              e.mainCategory === 'staff' &&
              e.subCategory.toLowerCase().includes('accommodation') &&
              e.expenseDate.startsWith(salaryMonth),
          )
          .map((e) => e.amount),
      ),
    [apiStaff, state.expenses, salaryMonth],
  );

  const totalStaffCount = apiStaff?.summary.totalStaff ?? state.staff.length;
  const totalOutstandingPayroll =
    apiStaff?.summary.totalOutstandingPayroll ??
    sumMoney(localSummaries.map((s) => s.outstandingAmount));
  const totalPaidMonth =
    apiStaff?.summary.totalPaidMonth ??
    sumMoney(localSummaries.map((s) => s.paidCurrentMonth));

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(rateAmount);
    if (!name.trim() || !Number.isFinite(rate) || rate <= 0) return;

    if (editingStaff) {
      await updateStaffMember(editingStaff.id, {
        name,
        phone,
        employmentType,
        rateAmount: rate,
        joiningDate,
        notes,
      });
    } else {
      await addStaffMember({
        name,
        phone,
        employmentType,
        rateAmount: rate,
        joiningDate,
        notes,
        active: true,
      });
    }
    setStaffModalOpen(false);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalStaff) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    await recordStaffPayment({
      staffId: payModalStaff.id,
      paymentDate: payDate,
      amount: amt,
      paymentMethod: payMethod,
      salaryMonth: payModalStaff.employmentType === 'monthly_salary' ? payMonth : null,
      description: payDesc,
    });
    setPayModalStaff(null);
  };

  return (
    <div className="space-y-3.5 lg:space-y-6">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1E293B]">Staff</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenAccommodationExpense('staff')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-white border border-[#E2E8F0] text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] whitespace-nowrap"
          >
            <BedDouble className="w-4 h-4 text-[#2563EB]" />
            Room Rent
          </button>
          <button
            type="button"
            onClick={openNewStaffModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
        </div>
      </div>

      {/* Mobile Full-Amount Grouped Summary */}
      <div className="lg:hidden bg-white rounded-[16px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Team</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {totalStaffCount} Staff
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Paid</span>
          <span className="font-mono-num text-[14px] font-bold text-[#16A34A] whitespace-nowrap">
            {formatPKR(totalPaidMonth)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Balance Due</span>
          <span className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap">
            {formatPKR(totalOutstandingPayroll)}
          </span>
        </div>
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#64748B]">Room Rent</span>
          <span className="font-mono-num text-[14px] font-bold text-[#475569] whitespace-nowrap">
            {formatPKR(accommodationExpenses)}
          </span>
        </div>
      </div>

      {/* Mobile Compact Quick Actions + Segmented Filter + Date */}
      <div className="lg:hidden space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={openNewStaffModal}
            className="h-10 rounded-[10px] bg-[#2563EB] active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-transform"
          >
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
          <button
            type="button"
            onClick={() => onOpenAccommodationExpense('staff')}
            className="h-10 rounded-[10px] bg-white border border-[#E2E8F0] active:scale-[0.98] text-[#1E293B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-transform"
          >
            <BedDouble className="w-4 h-4 text-[#2563EB]" />
            Room Rent
          </button>
        </div>

        <div className="grid grid-cols-3 bg-[#E2E8F0]/70 p-0.5 rounded-[10px]">
          {(
            [
              ['all', 'All'],
              ['daily_wage', 'Daily'],
              ['monthly_salary', 'Monthly'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-1.5 rounded-[8px] text-[12px] font-semibold transition-colors ${
                tab === id ? 'bg-white text-[#2563EB]' : 'text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 bg-white rounded-[12px] border border-[#E2E8F0] px-3.5 py-2">
          <span className="text-xs font-semibold text-[#475569]">Attendance Date</span>
          <input
            type="date"
            aria-label="Select date mobile"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-2.5 py-1 text-xs font-semibold bg-[#F1F5F9] border-0 rounded-lg text-[#1E293B]"
          />
        </div>
      </div>

      {/* Desktop KPI Strip */}
      <div className="hidden lg:grid grid-cols-4 gap-4">
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Staff</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1">{totalStaffCount}</p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Paid</p>
          <p className="font-mono-num text-xl font-bold text-[#16A34A] mt-1 whitespace-nowrap">
            {formatPKR(totalPaidMonth)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Balance Due</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(totalOutstandingPayroll)}
          </p>
        </div>
        <div className="bg-white rounded-[14px] border border-[#E2E8F0] p-4">
          <p className="text-xs text-[#64748B]">Room Rent</p>
          <p className="font-mono-num text-xl font-bold text-[#1E293B] mt-1 whitespace-nowrap">
            {formatPKR(accommodationExpenses)}
          </p>
        </div>
      </div>

      {/* Desktop Filter Bar */}
      <div className="hidden lg:flex bg-white rounded-[14px] border border-[#E2E8F0] p-4 items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
          {(
            [
              ['all', 'All Staff'],
              ['daily_wage', 'Daily Wage'],
              ['monthly_salary', 'Monthly Salary'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-white text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#1E293B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="date"
          aria-label="Select date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="px-3 py-2 text-xs font-semibold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {/* Staff Cards */}
      {summaries.length === 0 ? (
        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-8 lg:p-10 text-center">
          <UserCheck className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1E293B]">No staff in this list</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 lg:gap-4">
          {summaries.map((s) => {
            const isDaily = s.staff.employmentType === 'daily_wage';
            const isPresentOnSelectedDate =
              'presentOnDate' in s
                ? Boolean((s as StaffSummary & { presentOnDate?: boolean }).presentOnDate)
                : state.staffAttendance.some(
                    (a) =>
                      a.staffId === s.staff.id && a.attendanceDate === selectedDate && a.present,
                  );
            const balanceDue = isDaily ? s.outstandingAmount : s.remainingCurrentMonth;

            return (
              <div
                key={s.staff.id}
                className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-3.5 lg:p-4 flex flex-col justify-between gap-3"
              >
                {/* Top row: Name + tag on left, Balance Due on right */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setDetailStaffId(s.staff.id)}
                    className="min-w-0 text-left flex-1 active:opacity-80"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] truncate">
                        {s.staff.name}
                      </h2>
                      <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569] text-[10px] font-semibold shrink-0">
                        {isDaily ? 'Daily' : 'Monthly'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-0.5 truncate">
                      {formatPKR(s.staff.rateAmount)}/{isDaily ? 'day' : 'mo'}
                      {s.staff.notes ? ` · ${s.staff.notes}` : ''}
                    </p>
                  </button>

                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono-num text-[15px] font-extrabold whitespace-nowrap ${
                        balanceDue > 0 ? 'text-[#1E293B]' : 'text-[#16A34A]'
                      }`}
                    >
                      {formatPKR(balanceDue)}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      {balanceDue > 0 ? 'Balance due' : 'Settled'}
                    </p>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-2 pt-2 border-t border-[#F1F5F9]">
                  {isDaily && (
                    <button
                      type="button"
                      onClick={() =>
                        void toggleStaffAttendance(
                          s.staff.id,
                          selectedDate,
                          !isPresentOnSelectedDate,
                        )
                      }
                      className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-[10px] text-xs font-semibold transition-colors whitespace-nowrap ${
                        isPresentOnSelectedDate
                          ? 'bg-[#F0FDF4] text-[#16A34A] border border-[#BBF7D0]'
                          : 'bg-[#F1F5F9] text-[#1E293B]'
                      }`}
                    >
                      {isPresentOnSelectedDate ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          Present
                        </>
                      ) : (
                        <>
                          <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                          Mark Present
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openPayModal(s.staff, balanceDue)}
                    className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-[10px] bg-[#2563EB] active:scale-[0.98] text-white hover:bg-[#1D4ED8] text-xs font-semibold transition-all whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    Pay
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailStaffId(s.staff.id)}
                    aria-label={`View details for ${s.staff.name}`}
                    className="w-9 h-9 rounded-[10px] bg-[#F1F5F9] text-[#475569] flex items-center justify-center shrink-0 active:scale-95"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditStaffModal(s.staff)}
                    aria-label={`Edit ${s.staff.name}`}
                    className="w-9 h-9 rounded-[10px] bg-[#F1F5F9] text-[#475569] flex items-center justify-center shrink-0 active:scale-95"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PaginationBar pagination={staffPagination} onPageChange={setPage} />

      {/* Recent Staff Payments */}
      <div>
        <div className="flex items-center justify-between px-0.5 mb-2 lg:hidden">
          <h2 className="text-[15px] font-bold text-[#1E293B] whitespace-nowrap">
            Recent Payments
          </h2>
        </div>

        <div className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] overflow-hidden">
          <div className="hidden lg:flex px-5 py-4 border-b border-[#E2E8F0] items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1E293B] whitespace-nowrap">
              Recent Payments
            </h2>
            <ColumnVisibilityMenu
              columns={STAFF_PAYMENT_COLUMNS}
              visibleMap={visibleMap}
              onToggle={toggle}
              onReset={reset}
            />
          </div>
          {pagedStaffPayments.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#64748B]">No staff payments yet.</p>
          ) : (
            <>
              {/* Mobile Grouped List */}
              <div className="md:hidden divide-y divide-[#F1F5F9]">
                {pagedStaffPayments.map((p) => {
                  return (
                    <div key={p.id} className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AccountChannelBadge
                          channel={normalizeMoneyChannel(p.paymentMethod)}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#1E293B] truncate">
                            {p.staffName}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate mt-0.5 tabular-nums">
                            {formatDisplayDate(p.paymentDate, state.settings.dateFormat)}
                          </p>
                        </div>
                      </div>
                      <p className="font-mono-num text-[14px] font-bold text-[#1E293B] whitespace-nowrap shrink-0">
                        {formatPKR(p.amount)}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                      {isVisible('date') && <th className="py-3 px-4">Date</th>}
                      {isVisible('staff') && <th className="py-3 px-4">Staff</th>}
                      {isVisible('note') && <th className="py-3 px-4">Note</th>}
                      {isVisible('method') && <th className="py-3 px-4">Account</th>}
                      {isVisible('amount') && <th className="py-3 px-4 text-right">Amount</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] text-sm">
                    {pagedStaffPayments.map((p) => {
                      return (
                        <tr key={p.id} className="hover:bg-[#F8FAFC]">
                          {isVisible('date') && (
                            <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                              {formatDisplayDate(p.paymentDate, state.settings.dateFormat)}
                            </td>
                          )}
                          {isVisible('staff') && (
                            <td className="py-3 px-4 font-semibold text-[#1E293B]">
                              {p.staffName}
                            </td>
                          )}
                          {isVisible('note') && (
                            <td className="py-3 px-4 text-xs text-[#475569]">{p.description}</td>
                          )}
                          {isVisible('method') && (
                            <td className="py-3 px-4 text-xs text-[#475569] whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <AccountChannelBadge
                                  channel={normalizeMoneyChannel(p.paymentMethod)}
                                  size="xs"
                                />
                                {p.paymentMethod}
                              </span>
                            </td>
                          )}
                          {isVisible('amount') && (
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-[#1E293B] whitespace-nowrap">
                              {formatPKR(p.amount)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <PaginationBar pagination={paymentsPagination} onPageChange={setPaymentsPage} className="mt-2.5" />
      </div>

      {/* Staff Details & Payment History Sheet */}
      <Modal
        open={Boolean(detailSummary)}
        onClose={() => setDetailStaffId(null)}
        title={detailSummary?.staff.name || 'Staff Details'}
        subtitle={
          detailSummary
            ? `${detailSummary.staff.employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'}, joined ${formatDisplayDate(detailSummary.staff.joiningDate, state.settings.dateFormat)}`
            : undefined
        }
      >
        {detailSummary &&
          (() => {
            const isDaily = detailSummary.staff.employmentType === 'daily_wage';
            const due = isDaily
              ? detailSummary.outstandingAmount
              : detailSummary.remainingCurrentMonth;
            return (
              <div className="space-y-4">
                {(detailSummary.staff.phone || detailSummary.staff.notes) && (
                  <div className="space-y-1 text-xs text-[#475569]">
                    {detailSummary.staff.phone && (
                      <p className="inline-flex items-center gap-1.5 text-[#1E293B] font-medium">
                        <Phone className="w-3.5 h-3.5 text-[#64748B]" />
                        {detailSummary.staff.phone}
                      </p>
                    )}
                    {detailSummary.staff.notes && (
                      <p className="text-[#64748B]">{detailSummary.staff.notes}</p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <p className="text-[11px] text-[#64748B]">
                      {isDaily ? 'Daily Rate' : 'Monthly Salary'}
                    </p>
                    <p className="font-mono-num text-sm font-bold text-[#1E293B] mt-0.5 whitespace-nowrap">
                      {formatPKR(detailSummary.staff.rateAmount)}
                    </p>
                  </div>

                  {isDaily ? (
                    <>
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <p className="text-[11px] text-[#64748B]">Days Worked</p>
                        <p className="font-mono-num text-sm font-bold text-[#1E293B] mt-0.5">
                          {detailSummary.totalPresentDays} days
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <p className="text-[11px] text-[#64748B]">Total Earned</p>
                        <p className="font-mono-num text-sm font-bold text-[#1E293B] mt-0.5 whitespace-nowrap">
                          {formatPKR(detailSummary.totalEarned)}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                      <p className="text-[11px] text-[#64748B]">Paid This Month</p>
                      <p className="font-mono-num text-sm font-bold text-[#16A34A] mt-0.5 whitespace-nowrap">
                        {formatPKR(detailSummary.paidCurrentMonth)}
                      </p>
                    </div>
                  )}

                  {isDaily && (
                    <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                      <p className="text-[11px] text-[#64748B]">Total Paid</p>
                      <p className="font-mono-num text-sm font-bold text-[#16A34A] mt-0.5 whitespace-nowrap">
                        {formatPKR(detailSummary.totalPaid)}
                      </p>
                    </div>
                  )}

                  <div
                    className={`p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] ${
                      isDaily ? 'col-span-2 sm:col-span-2' : 'col-span-2 sm:col-span-1'
                    }`}
                  >
                    <p className="text-[11px] text-[#2563EB] font-medium">Balance Due</p>
                    <p className="font-mono-num text-sm font-extrabold text-[#1E293B] mt-0.5 whitespace-nowrap">
                      {formatPKR(due)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#1E293B]">Payment History</h3>
                    <span className="text-[11px] font-semibold text-[#64748B]">
                      {detailPayments.length} total
                    </span>
                  </div>
                  {detailPayments.length === 0 ? (
                    <p className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-center text-xs text-[#64748B]">
                      No payments recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] overflow-hidden max-h-56 overflow-y-auto">
                      {detailPayments.map((p) => (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AccountChannelBadge
                              channel={normalizeMoneyChannel(p.paymentMethod)}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#1E293B] truncate">
                                {p.description || 'Payment'}
                              </p>
                              <p className="text-[11px] text-[#64748B] mt-0.5 tabular-nums">
                                {formatDisplayDate(p.paymentDate, state.settings.dateFormat)}
                              </p>
                            </div>
                          </div>
                          <p className="font-mono-num text-xs font-bold text-[#16A34A] whitespace-nowrap shrink-0">
                            {formatPKR(p.amount)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => {
                      const member = detailSummary.staff;
                      setDetailStaffId(null);
                      openEditStaffModal(member);
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F1F5F9] text-[#1E293B]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const member = detailSummary.staff;
                      setDetailStaffId(null);
                      openPayModal(member, due);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Pay
                  </button>
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* Add / Edit Staff Modal */}
      <Modal
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title={editingStaff ? 'Edit Staff' : 'Add Staff'}
      >
        <form onSubmit={handleSaveStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="st-name" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Full Name
              </label>
              <input
                id="st-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="st-phone" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Phone Number
              </label>
              <input
                id="st-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="st-type" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Pay Type
              </label>
              <select
                id="st-type"
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
              >
                <option value="daily_wage">Daily Wage</option>
                <option value="monthly_salary">Monthly Salary</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-rate" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                {employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'}
              </label>
              <input
                id="st-rate"
                type="number"
                min="1"
                value={rateAmount}
                onChange={(e) => setRateAmount(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="st-join" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Joining Date
              </label>
              <input
                id="st-join"
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="st-notes" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Role &amp; Notes
            </label>
            <input
              id="st-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Biryani chef, kitchen helper"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              {editingStaff ? 'Save Staff' : 'Add Staff'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Staff Payment Modal */}
      <Modal
        open={Boolean(payModalStaff)}
        onClose={() => setPayModalStaff(null)}
        title={payModalStaff ? `Pay ${payModalStaff.name}` : 'Pay Staff'}
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sp-amt" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Amount
              </label>
              <input
                id="sp-amt"
                type="number"
                min="1"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="sp-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Date
              </label>
              <input
                id="sp-date"
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                required
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="sp-method"
                className="block text-xs font-medium text-[#1E293B] mb-1.5"
              >
                Method
              </label>
              <select
                id="sp-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
              >
                {state.settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            {payModalStaff?.employmentType === 'monthly_salary' && (
              <div>
                <label
                  htmlFor="sp-month"
                  className="block text-xs font-medium text-[#1E293B] mb-1.5"
                >
                  Salary Month
                </label>
                <input
                  id="sp-month"
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="sp-desc" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Note
            </label>
            <input
              id="sp-desc"
              type="text"
              value={payDesc}
              onChange={(e) => setPayDesc(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPayModalStaff(null)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#64748B] hover:bg-[#F1F5F9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              Save Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
