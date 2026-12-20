import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Calculator } from 'lucide-react';
import { Modal } from './Modal';
import { useStore } from '../context/StoreContext';
import type {
  Booking,
  Customer,
  DailySale,
  Expense,
  ExpenseMainCategory,
} from '../types/domain';
import { MAIN_CATEGORY_META } from '../types/domain';
import {
  addMoney,
  computeAccountBalances,
  computeBookingFinancials,
  formatBookingOrderLabel,
  formatPKR,
  hasDuplicateDailySale,
  normalizeMoneyChannel,
  subMoney,
} from '../utils/finance';

// ---------------------------------------------------------------------------
// 1. Add / Edit Daily Sale Modal
// ---------------------------------------------------------------------------
export const DailySaleModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editingSale?: DailySale | null;
}> = ({ open, onClose, editingSale }) => {
  const { state, addDailySale, updateDailySale } = useStore();
  const [saleDate, setSaleDate] = useState(state.settings.referenceDate);
  const [totalAmount, setTotalAmount] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [cash, setCash] = useState('');
  const [bank, setBank] = useState('');
  const [easypaisa, setEasypaisa] = useState('');
  const [jazzcash, setJazzcash] = useState('');
  const [notes, setNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAllowDuplicate(false);
    setEditReason('');
    if (editingSale) {
      setSaleDate(editingSale.saleDate);
      setTotalAmount(String(editingSale.totalAmount));
      setNotes(editingSale.notes);
      if (editingSale.paymentBreakdown) {
        setShowBreakdown(true);
        setCash(String(editingSale.paymentBreakdown.cash || 0));
        setBank(String(editingSale.paymentBreakdown.bank || 0));
        setEasypaisa(String(editingSale.paymentBreakdown.easypaisa || 0));
        setJazzcash(
          String(
            (editingSale.paymentBreakdown.jazzcash || 0) +
              (editingSale.paymentBreakdown.wallet || 0),
          ),
        );
      } else {
        setShowBreakdown(false);
        setCash('');
        setBank('');
        setEasypaisa('');
        setJazzcash('');
      }
    } else {
      setSaleDate(state.settings.referenceDate);
      setTotalAmount('');
      setNotes('');
      setShowBreakdown(false);
      setCash('');
      setBank('');
      setEasypaisa('');
      setJazzcash('');
    }
  }, [open, editingSale, state.settings.referenceDate]);

  const isDuplicateDate =
    !editingSale && hasDuplicateDailySale(state.dailySales, saleDate);

  const parsedTotalNum = Number(totalAmount) || 0;
  const splitCashNum = Number(cash) || 0;
  const splitBankNum = Number(bank) || 0;
  const splitEpNum = Number(easypaisa) || 0;
  const splitJcNum = Number(jazzcash) || 0;
  const splitSum = addMoney(addMoney(splitCashNum, splitBankNum), addMoney(splitEpNum, splitJcNum));
  const splitRemaining = subMoney(parsedTotalNum, splitSum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedTotal = Number(totalAmount);
    if (!saleDate) {
      setError('Please select a sale date.');
      return;
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      setError('Enter a valid total shop sales amount greater than 0.');
      return;
    }

    if (showBreakdown) {
      const splitValues = [splitCashNum, splitBankNum, splitEpNum, splitJcNum];
      if (splitValues.some((v) => !Number.isFinite(v) || v < 0)) {
        setError('Split payment amounts cannot be negative.');
        return;
      }
      if (splitSum > parsedTotal) {
        setError(
          `Payment split total (${formatPKR(splitSum)}) cannot exceed Total Shop Sales (${formatPKR(parsedTotal)}).`,
        );
        return;
      }
      if (splitSum !== parsedTotal) {
        setError(
          `Payment split total (${formatPKR(splitSum)}) must equal Total Shop Sales (${formatPKR(parsedTotal)}). Remaining: ${formatPKR(splitRemaining)}.`,
        );
        return;
      }
    }

    const breakdown = showBreakdown
      ? {
          cash: splitCashNum,
          bank: splitBankNum,
          easypaisa: splitEpNum,
          jazzcash: splitJcNum,
        }
      : undefined;

    setSubmitting(true);
    try {
      if (editingSale) {
        await updateDailySale(editingSale.id, {
          saleDate,
          totalAmount: parsedTotal,
          paymentBreakdown: breakdown,
          notes,
          editReason,
        });
        onClose();
      } else {
        const res = await addDailySale({
          saleDate,
          totalAmount: parsedTotal,
          paymentBreakdown: breakdown,
          notes,
          allowDuplicate,
        });
        if (!res.ok) {
          setError(res.error || 'Duplicate sale entry detected.');
        } else {
          onClose();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingSale ? 'Edit Daily Sale' : 'Add Daily Sale'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sale-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Sale Date
            </label>
            <input
              id="sale-date"
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="sale-total" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Total Shop Sales
            </label>
            <input
              id="sale-total"
              type="number"
              min="1"
              step="1"
              placeholder="e.g. 50000"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        {isDuplicateDate && (
          <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#1E293B] space-y-2">
            <p className="font-medium">
              A sale is already saved for {saleDate}.
            </p>
            <label className="flex items-center gap-2 cursor-pointer text-[#475569]">
              <input
                type="checkbox"
                checked={allowDuplicate}
                onChange={(e) => setAllowDuplicate(e.target.checked)}
                className="rounded border-[#CBD5E1] accent-[#2563EB]"
              />
              <span>Add another sale for this day</span>
            </label>
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="text-xs font-semibold text-[#2563EB] hover:underline"
          >
            {showBreakdown ? 'Hide split' : '+ Split by Cash, Bank, EasyPaisa, JazzCash'}
          </button>
          {showBreakdown && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2.5 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div>
                <label htmlFor="bd-cash" className="block text-[11px] font-medium text-[#475569] mb-1">
                  Cash
                </label>
                <input
                  id="bd-cash"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={cash}
                  onChange={(e) => setCash(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white rounded-md border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label htmlFor="bd-bank" className="block text-[11px] font-medium text-[#475569] mb-1">
                  Bank
                </label>
                <input
                  id="bd-bank"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white rounded-md border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label htmlFor="bd-ep" className="block text-[11px] font-medium text-[#475569] mb-1">
                  EasyPaisa
                </label>
                <input
                  id="bd-ep"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={easypaisa}
                  onChange={(e) => setEasypaisa(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white rounded-md border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label htmlFor="bd-jc" className="block text-[11px] font-medium text-[#475569] mb-1">
                  JazzCash
                </label>
                <input
                  id="bd-jc"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={jazzcash}
                  onChange={(e) => setJazzcash(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white rounded-md border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              {parsedTotalNum > 0 && (
                <div className="col-span-2 sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] text-[11px]">
                  <span
                    className={`font-semibold tabular-nums ${
                      splitRemaining < 0
                        ? 'text-[#DC2626]'
                        : splitRemaining === 0
                          ? 'text-[#16A34A]'
                          : 'text-[#475569]'
                    }`}
                  >
                    {splitRemaining < 0
                      ? `Over by ${formatPKR(Math.abs(splitRemaining))}`
                      : splitRemaining === 0
                        ? `Matched: ${formatPKR(splitSum)} / ${formatPKR(parsedTotalNum)}`
                        : `Remaining to split: ${formatPKR(splitRemaining)}`}
                  </span>
                  {splitRemaining > 0 && (
                    <button
                      type="button"
                      onClick={() => setCash(String(addMoney(splitCashNum, splitRemaining)))}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                    >
                      Put {formatPKR(splitRemaining)} in Cash
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {editingSale && (
          <div>
            <label htmlFor="sale-edit-reason" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Edit Reason
            </label>
            <input
              id="sale-edit-reason"
              type="text"
              placeholder="e.g. Recounted evening cash drawer"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        )}

        <div>
          <label htmlFor="sale-notes" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Notes
          </label>
          <textarea
            id="sale-notes"
            rows={2}
            placeholder="e.g. Weekend rush, all counter batches sold out"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-medium text-[#64748B] bg-[#F1F5F9] sm:bg-transparent hover:bg-[#F1F5F9] text-center transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 text-center transition-colors"
          >
            {editingSale ? 'Save Changes' : 'Save Sale'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// 2. Add / Edit Catering Booking Modal
// ---------------------------------------------------------------------------
export const BookingModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editingBooking?: Booking | null;
  preselectedCustomer?: Customer | null;
}> = ({ open, onClose, editingBooking, preselectedCustomer }) => {
  const { state, addBooking, updateBooking } = useStore();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [eventDate, setEventDate] = useState(state.settings.referenceDate);
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [deliveryTime, setDeliveryTime] = useState('20:00');
  const [orderTitle, setOrderTitle] = useState('');
  const [deghQuantity, setDeghQuantity] = useState('');
  const [pricePerDegh, setPricePerDegh] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [advancePayment, setAdvancePayment] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingBooking) {
      setSelectedCustomerId(editingBooking.customerId);
      setCustomerName(editingBooking.customerName);
      setCustomerPhone(editingBooking.customerPhone);
      setCustomerAddress(editingBooking.customerAddress);
      setEventDate(editingBooking.eventDate);
      setPaymentDueDate(editingBooking.paymentDueDate || '');
      setDeliveryTime(editingBooking.deliveryTime || '20:00');
      setOrderTitle(editingBooking.orderTitle || '');
      setDeghQuantity(String(editingBooking.deghQuantity));
      setPricePerDegh(editingBooking.pricePerDegh ? String(editingBooking.pricePerDegh) : '');
      setTotalAmount(String(editingBooking.totalAmount));
      setAdvancePayment('');
      setPaymentMethod('Cash');
      setNotes(editingBooking.notes);
    } else if (preselectedCustomer) {
      setSelectedCustomerId(preselectedCustomer.id);
      setCustomerName(preselectedCustomer.fullName);
      setCustomerPhone(preselectedCustomer.phone);
      setCustomerAddress(preselectedCustomer.address);
      setEventDate(state.settings.referenceDate);
      setPaymentDueDate('');
      setDeliveryTime('20:00');
      setOrderTitle('');
      setDeghQuantity('');
      setPricePerDegh('');
      setTotalAmount('');
      setAdvancePayment('');
      setPaymentMethod('Cash');
      setNotes('');
    } else {
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setEventDate(state.settings.referenceDate);
      setPaymentDueDate('');
      setDeliveryTime('20:00');
      setOrderTitle('');
      setDeghQuantity('');
      setPricePerDegh('');
      setTotalAmount('');
      setAdvancePayment('');
      setPaymentMethod('Cash');
      setNotes('');
    }
  }, [open, editingBooking, preselectedCustomer, state.settings.referenceDate]);

  const handleSelectExistingCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = state.customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.fullName);
      setCustomerPhone(found.phone);
      setCustomerAddress(found.address);
    }
  };

  const handleDeghOrPriceChange = (qtyStr: string, priceStr: string) => {
    setDeghQuantity(qtyStr);
    setPricePerDegh(priceStr);
    const q = Number(qtyStr);
    const p = Number(priceStr);
    if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
      setTotalAmount(String(Math.round(q * p)));
    }
  };

  const parsedTotal = Number(totalAmount) || 0;
  const parsedAdvance = Number(advancePayment) || 0;
  const remainingPreview = Math.max(0, parsedTotal - parsedAdvance);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerName.trim()) {
      setError('Customer name is required.');
      return;
    }
    if (!customerPhone.trim()) {
      setError('Customer phone number is required.');
      return;
    }
    const qty = deghQuantity.trim() ? Number(deghQuantity) : 1;
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantity must be at least 1.');
      return;
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      setError('Total amount must be greater than 0.');
      return;
    }
    if (!editingBooking && parsedAdvance < 0) {
      setError('Advance payment cannot be negative.');
      return;
    }
    if (!editingBooking && parsedAdvance > parsedTotal) {
      setError('Advance cannot exceed total amount.');
      return;
    }

    const effectiveBookingDate = editingBooking
      ? editingBooking.bookingDate
      : state.settings.referenceDate;

    setSubmitting(true);
    try {
      if (editingBooking) {
        await updateBooking(editingBooking.id, {
          customerName,
          customerPhone,
          customerAddress,
          bookingDate: effectiveBookingDate,
          eventDate,
          paymentDueDate: paymentDueDate || null,
          deliveryTime,
          orderTitle: orderTitle.trim() || undefined,
          deghQuantity: qty,
          pricePerDegh: Number(pricePerDegh) || null,
          totalAmount: parsedTotal,
          notes,
        });
      } else {
        await addBooking({
          customerId: selectedCustomerId || undefined,
          customerName,
          customerPhone,
          customerAddress,
          bookingDate: effectiveBookingDate,
          eventDate,
          paymentDueDate: paymentDueDate || null,
          deliveryTime,
          orderTitle: orderTitle.trim() || undefined,
          deghQuantity: qty,
          pricePerDegh: Number(pricePerDegh) || null,
          totalAmount: parsedTotal,
          advancePayment: parsedAdvance,
          paymentMethod,
          notes,
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingBooking ? 'Edit Booking' : 'New Booking'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!editingBooking && (
          <div>
            <label htmlFor="existing-customer" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Customer
            </label>
            <select
              id="existing-customer"
              value={selectedCustomerId}
              onChange={(e) => handleSelectExistingCustomer(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              <option value="">+ New Customer</option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}, {c.phone}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="bk-name" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Customer Name
            </label>
            <input
              id="bk-name"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Tariq Mahmood"
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="bk-phone" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Customer Phone
            </label>
            <input
              id="bk-phone"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+92 300 1234567"
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="bk-address" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Delivery Address
          </label>
          <input
            id="bk-address"
            type="text"
            value={customerAddress}
            onChange={(e) => setCustomerAddress(e.target.value)}
            placeholder="House / Street / Sector"
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
          <div>
            <label htmlFor="bk-event-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Event Date
            </label>
            <input
              id="bk-event-date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="bk-due-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Payment Due Date <span className="text-[#94A3B8] font-normal">(optional)</span>
            </label>
            <input
              id="bk-due-date"
              type="date"
              value={paymentDueDate}
              onChange={(e) => setPaymentDueDate(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="bk-time" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Delivery Time
            </label>
            <input
              id="bk-time"
              type="time"
              value={deliveryTime}
              onChange={(e) => setDeliveryTime(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="bk-order-title" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Order Title
          </label>
          <input
            id="bk-order-title"
            type="text"
            value={orderTitle}
            onChange={(e) => setOrderTitle(e.target.value)}
            placeholder="e.g. 1 Biryani Degh, 1 Degh Korma"
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
          <div>
            <label htmlFor="bk-deghs" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Deghs
            </label>
            <input
              id="bk-deghs"
              type="number"
              min="1"
              max="500"
              placeholder="1"
              value={deghQuantity}
              onChange={(e) => handleDeghOrPriceChange(e.target.value, pricePerDegh)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="bk-price" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Rate Per Degh
            </label>
            <input
              id="bk-price"
              type="number"
              min="0"
              value={pricePerDegh}
              onChange={(e) => handleDeghOrPriceChange(deghQuantity || '1', e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="bk-total" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Total Amount
            </label>
            <input
              id="bk-total"
              type="number"
              min="1"
              placeholder="e.g. 15000"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm font-semibold rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        {!editingBooking && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <div>
              <label htmlFor="bk-advance" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Advance
              </label>
              <input
                id="bk-advance"
                type="number"
                min="0"
                placeholder="0"
                value={advancePayment}
                onChange={(e) => setAdvancePayment(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="bk-method" className="block text-xs font-medium text-[#1E293B] mb-1.5">
                Payment Method
              </label>
              <select
                id="bk-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
              >
                {state.settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 flex items-center justify-between pt-2.5 border-t border-[#E2E8F0] text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
                <Calculator className="w-3.5 h-3.5 text-[#2563EB]" />
                Balance Left
              </span>
              <span className="font-mono-num font-bold text-sm text-[#1E293B]">
                {formatPKR(remainingPreview)}
              </span>
            </div>
          </div>
        )}

        <div>
          <label htmlFor="bk-notes" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Notes
          </label>
          <textarea
            id="bk-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Spice level, raita/salad, or special instructions..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-medium text-[#64748B] bg-[#F1F5F9] sm:bg-transparent hover:bg-[#F1F5F9] text-center transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 text-center transition-colors"
          >
            {editingBooking ? 'Update Booking' : 'Create Booking'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// 3. Record Booking Payment Modal
// ---------------------------------------------------------------------------
export const RecordPaymentModal: React.FC<{
  open: boolean;
  onClose: () => void;
  preselectedBookingId?: string | null;
}> = ({ open, onClose, preselectedBookingId }) => {
  const { state, recordBookingPayment } = useStore();
  const payableBookings = state.bookings.filter((b) => {
    if (b.fulfilmentStatus === 'cancelled') return false;
    const fin = computeBookingFinancials(b, state.bookingPayments);
    return fin.remainingAmount > 0 || b.id === preselectedBookingId;
  });

  const [bookingId, setBookingId] = useState('');
  const [paymentDate, setPaymentDate] = useState(state.settings.referenceDate);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [description, setDescription] = useState('Additional Booking Payment');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const targetId = preselectedBookingId || payableBookings[0]?.id || '';
    setBookingId(targetId);
    setPaymentDate(state.settings.referenceDate);
    setPaymentMethod('Cash');
    setDescription('Additional Booking Payment');
    const target = state.bookings.find((b) => b.id === targetId);
    if (target) {
      const fin = computeBookingFinancials(target, state.bookingPayments);
      setAmount(fin.remainingAmount > 0 ? String(fin.remainingAmount) : '');
    } else {
      setAmount('');
    }
  }, [open, preselectedBookingId, state.settings.referenceDate]);

  const selectedBooking = state.bookings.find((b) => b.id === bookingId);
  const selectedFin = selectedBooking
    ? computeBookingFinancials(selectedBooking, state.bookingPayments)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(amount);
    if (!bookingId) {
      setError('Select a booking first.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Payment amount must be greater than 0.');
      return;
    }
    if (selectedFin && parsedAmount > selectedFin.remainingAmount) {
      setError(`Amount exceeds remaining balance (${formatPKR(selectedFin.remainingAmount)}).`);
      return;
    }

    setSubmitting(true);
    try {
      await recordBookingPayment({
        bookingId,
        paymentDate,
        amount: parsedAmount,
        paymentMethod,
        description,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Record Payment">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="pay-booking" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Select Catering Booking
          </label>
          <select
            id="pay-booking"
            value={bookingId}
            onChange={(e) => {
              const id = e.target.value;
              setBookingId(id);
              const bk = state.bookings.find((b) => b.id === id);
              if (bk) {
                const fin = computeBookingFinancials(bk, state.bookingPayments);
                setAmount(String(fin.remainingAmount));
              }
            }}
            required
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
          >
            {payableBookings.length === 0 ? (
              <option value="">No bookings with outstanding balance</option>
            ) : (
              payableBookings.map((b) => {
                const fin = computeBookingFinancials(b, state.bookingPayments);
                return (
                  <option key={b.id} value={b.id}>
                    {b.customerName} · {formatBookingOrderLabel(b)} · Left {formatPKR(fin.remainingAmount)}
                  </option>
                );
              })
            )}
          </select>
        </div>

        {selectedFin && (
          <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
            <div>
              <p className="text-[#64748B]">Booking Total</p>
              <p className="font-mono-num font-semibold text-[#1E293B] mt-0.5">
                {formatPKR(selectedFin.totalAmount)}
              </p>
            </div>
            <div>
              <p className="text-[#64748B]">Paid So Far</p>
              <p className="font-mono-num font-semibold text-[#16A34A] mt-0.5">
                {formatPKR(selectedFin.totalPaid)}
              </p>
            </div>
            <div>
              <p className="text-[#64748B]">Remaining Due</p>
              <p className="font-mono-num font-semibold text-[#1E293B] mt-0.5">
                {formatPKR(selectedFin.remainingAmount)}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pay-amount" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Payment Amount
            </label>
            <input
              id="pay-amount"
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="pay-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Payment Date
            </label>
            <input
              id="pay-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pay-method" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Payment Method
            </label>
            <select
              id="pay-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              {state.settings.paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pay-desc" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Description
            </label>
            <input
              id="pay-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Second Installment / Final Balance"
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-medium text-[#64748B] bg-[#F1F5F9] sm:bg-transparent hover:bg-[#F1F5F9] text-center transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || payableBookings.length === 0}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 text-center transition-colors"
          >
            Save Payment
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// 4. Add / Edit Expense Modal
// ---------------------------------------------------------------------------
export const ExpenseModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editingExpense?: Expense | null;
  defaultCategory?: ExpenseMainCategory;
}> = ({ open, onClose, editingExpense, defaultCategory = 'raw_materials' }) => {
  const { state, addExpense, updateExpense } = useStore();
  const [expenseDate, setExpenseDate] = useState(state.settings.referenceDate);
  const [mainCategory, setMainCategory] = useState<ExpenseMainCategory>(defaultCategory);
  const [subCategory, setSubCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const subOptions = state.settings.expenseCategories[mainCategory] || [];

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingExpense) {
      setExpenseDate(editingExpense.expenseDate);
      setMainCategory(editingExpense.mainCategory);
      setSubCategory(editingExpense.subCategory);
      setAmount(String(editingExpense.amount));
      setPaymentMethod(editingExpense.paymentMethod);
      setDescription(editingExpense.description);
      setNotes(editingExpense.notes);
    } else {
      setExpenseDate(state.settings.referenceDate);
      setMainCategory(defaultCategory);
      const firstSub = state.settings.expenseCategories[defaultCategory]?.[0] || '';
      setSubCategory(firstSub);
      setAmount('');
      setPaymentMethod('Cash');
      setDescription('');
      setNotes('');
    }
  }, [open, editingExpense, defaultCategory, state.settings]);

  const handleCategoryChange = (cat: ExpenseMainCategory) => {
    setMainCategory(cat);
    const list = state.settings.expenseCategories[cat] || [];
    setSubCategory(list[0] || '');
  };

  const classification = MAIN_CATEGORY_META[mainCategory].classification;

  const accountBalances = useMemo(() => computeAccountBalances(state), [state]);
  const selectedChannelId = normalizeMoneyChannel(paymentMethod);
  const selectedAccount = accountBalances.find((a) => a.channel === selectedChannelId);
  const currentChannelBalance = selectedAccount?.closing ?? 0;
  const effectiveAvailableBalance =
    editingExpense && normalizeMoneyChannel(editingExpense.paymentMethod) === selectedChannelId
      ? addMoney(currentChannelBalance, editingExpense.amount)
      : currentChannelBalance;
  const parsedExpenseAmount = Number(amount) || 0;
  const projectedBalanceAfterExpense = subMoney(effectiveAvailableBalance, parsedExpenseAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid expense amount greater than 0.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a brief description.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingExpense) {
        await updateExpense(editingExpense.id, {
          expenseDate,
          mainCategory,
          subCategory: subCategory || subOptions[0] || 'Other',
          amount: parsedAmount,
          paymentMethod,
          description,
          notes,
        });
      } else {
        await addExpense({
          expenseDate,
          mainCategory,
          subCategory: subCategory || subOptions[0] || 'Other',
          amount: parsedAmount,
          paymentMethod,
          description,
          notes,
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit Expense' : 'Add Expense'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-date" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Expense Date
            </label>
            <input
              id="exp-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="exp-amount" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Amount
            </label>
            <input
              id="exp-amount"
              type="number"
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 5500"
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-main-cat" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Main Category
            </label>
            <select
              id="exp-main-cat"
              value={mainCategory}
              onChange={(e) => handleCategoryChange(e.target.value as ExpenseMainCategory)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              <option value="raw_materials">Raw Material Purchases</option>
              <option value="shop">Shop Expenses</option>
              <option value="staff">Staff Expenses</option>
              <option value="home">Home Expenses (Personal)</option>
              <option value="personal">Personal Expenses</option>
            </select>
          </div>
          <div>
            <label htmlFor="exp-sub-cat" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Subcategory
            </label>
            <select
              id="exp-sub-cat"
              value={subCategory}
              onChange={(e) => setSubCategory(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              {subOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-xs text-[#64748B]">
          {classification === 'business' ? 'Shop expense' : 'Personal expense'}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exp-desc" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Description
            </label>
            <input
              id="exp-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. 25kg Basmati Rice"
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="exp-method" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Payment Method
            </label>
            <select
              id="exp-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              {state.settings.paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
              Available in {selectedAccount?.label || paymentMethod}:{' '}
              <span
                className={`font-semibold ${
                  effectiveAvailableBalance < 0 ? 'text-[#DC2626]' : 'text-[#1E293B]'
                }`}
              >
                {formatPKR(effectiveAvailableBalance)}
              </span>
            </p>
          </div>
        </div>

        {parsedExpenseAmount > 0 && projectedBalanceAfterExpense < 0 && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#B45309]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {selectedAccount?.label || paymentMethod} balance will become{' '}
              <strong className="font-mono-num">{formatPKR(projectedBalanceAfterExpense)}</strong>{' '}
              after deducting this expense.
            </span>
          </div>
        )}

        <div>
          <label htmlFor="exp-notes" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Notes (optional)
          </label>
          <textarea
            id="exp-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Supplier name, bill reference, or remarks..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-medium text-[#64748B] bg-[#F1F5F9] sm:bg-transparent hover:bg-[#F1F5F9] text-center transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 text-center transition-colors"
          >
            {editingExpense ? 'Update Expense' : 'Save Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// 5. Add / Edit Customer Modal
// ---------------------------------------------------------------------------
export const CustomerModal: React.FC<{
  open: boolean;
  onClose: () => void;
  editingCustomer?: Customer | null;
}> = ({ open, onClose, editingCustomer }) => {
  const { addCustomer, updateCustomer } = useStore();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingCustomer) {
      setFullName(editingCustomer.fullName);
      setPhone(editingCustomer.phone);
      setAddress(editingCustomer.address);
      setNotes(editingCustomer.notes);
    } else {
      setFullName('');
      setPhone('');
      setAddress('');
      setNotes('');
    }
  }, [open, editingCustomer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !phone.trim()) {
      setError('Full name and phone number are required.');
      return;
    }
    setSubmitting(true);
    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, { fullName, phone, address, notes });
      } else {
        await addCustomer({ fullName, phone, address, notes });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingCustomer ? 'Edit Customer' : 'Add Customer'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label htmlFor="cust-name" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Full Name
          </label>
          <input
            id="cust-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Muhammad Zubair"
            required
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <div>
          <label htmlFor="cust-phone" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Phone Number
          </label>
          <input
            id="cust-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+92 300 0000000"
            required
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <div>
          <label htmlFor="cust-address" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Address
          </label>
          <input
            id="cust-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="House, Street, Area, City"
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <div>
          <label htmlFor="cust-notes" className="block text-xs font-medium text-[#1E293B] mb-1.5">
            Notes
          </label>
          <textarea
            id="cust-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dietary preferences, recurring events, delivery notes..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold text-[#475569] bg-[#F1F5F9] hover:bg-[#E2E8F0] transition-colors text-center"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors text-center"
          >
            {editingCustomer ? 'Save Customer' : 'Add Customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
