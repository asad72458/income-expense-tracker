import React, { useEffect, useState } from 'react';
import { Download, Plus, RotateCcw, Save, Upload, X } from 'lucide-react';
import { AccountChannelBadge } from '../components/BrandIcons';
import { Modal } from '../components/Modal';
import { useStore } from '../context/StoreContext';
import type { BusinessSettings, ExpenseMainCategory } from '../types/domain';
import { MAIN_CATEGORY_META } from '../types/domain';
import {
  addMoney,
  formatDisplayDate,
  formatPKR,
  getInitialOpeningBalances,
} from '../utils/finance';

export const SettingsPage: React.FC = () => {
  const { state, updateSettings, resetAllData, importBackupJson, exportBackupData, showToast } = useStore();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const initialBalances = getInitialOpeningBalances(state.settings);
  const [businessName, setBusinessName] = useState(state.settings.businessName);
  const [tagline, setTagline] = useState(state.settings.tagline);
  const [ownerName, setOwnerName] = useState(state.settings.ownerName);
  const [phone, setPhone] = useState(state.settings.phone);
  const [address, setAddress] = useState(state.settings.address);
  const [openCash, setOpenCash] = useState(String(initialBalances.cash));
  const [openBank, setOpenBank] = useState(String(initialBalances.bank));
  const [openEasypaisa, setOpenEasypaisa] = useState(String(initialBalances.easypaisa));
  const [openJazzcash, setOpenJazzcash] = useState(String(initialBalances.jazzcash));
  const [referenceDate, setReferenceDate] = useState(state.settings.referenceDate);
  const [dateFormat, setDateFormat] = useState<BusinessSettings['dateFormat']>(
    state.settings.dateFormat,
  );

  useEffect(() => {
    const b = getInitialOpeningBalances(state.settings);
    setBusinessName(state.settings.businessName);
    setTagline(state.settings.tagline);
    setOwnerName(state.settings.ownerName);
    setPhone(state.settings.phone);
    setAddress(state.settings.address);
    setOpenCash(String(b.cash));
    setOpenBank(String(b.bank));
    setOpenEasypaisa(String(b.easypaisa));
    setOpenJazzcash(String(b.jazzcash));
    setReferenceDate(state.settings.referenceDate);
    setDateFormat(state.settings.dateFormat);
  }, [state.settings]);

  const [newMethod, setNewMethod] = useState('');
  const [selectedCat, setSelectedCat] = useState<ExpenseMainCategory>('raw_materials');
  const [newSubCategory, setNewSubCategory] = useState('');

  const totalOpeningBalance = addMoney(
    addMoney(Number(openCash) || 0, Number(openBank) || 0),
    addMoney(Number(openEasypaisa) || 0, Number(openJazzcash) || 0),
  );

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    const cashVal = Number(openCash) || 0;
    const bankVal = Number(openBank) || 0;
    const epVal = Number(openEasypaisa) || 0;
    const jcVal = Number(openJazzcash) || 0;
    if (!businessName.trim() || cashVal < 0 || bankVal < 0 || epVal < 0 || jcVal < 0) {
      return;
    }
    const openingBalances = {
      cash: cashVal,
      bank: bankVal,
      easypaisa: epVal,
      jazzcash: jcVal,
    };
    await updateSettings({
      businessName: businessName.trim(),
      tagline: tagline.trim(),
      ownerName: ownerName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      openingBalances,
      openingCash: addMoney(addMoney(cashVal, bankVal), addMoney(epVal, jcVal)),
      referenceDate,
      dateFormat,
    });
  };

  const handleAddPaymentMethod = async () => {
    const clean = newMethod.trim();
    if (!clean || state.settings.paymentMethods.includes(clean)) return;
    await updateSettings({
      paymentMethods: [...state.settings.paymentMethods, clean],
    });
    setNewMethod('');
  };

  const handleRemovePaymentMethod = async (method: string) => {
    if (state.settings.paymentMethods.length <= 1) return;
    await updateSettings({
      paymentMethods: state.settings.paymentMethods.filter((m) => m !== method),
    });
  };

  const handleAddSubCategory = async () => {
    const clean = newSubCategory.trim();
    const existing = state.settings.expenseCategories[selectedCat] || [];
    if (!clean || existing.includes(clean)) return;
    await updateSettings({
      expenseCategories: {
        ...state.settings.expenseCategories,
        [selectedCat]: [...existing, clean],
      },
    });
    setNewSubCategory('');
  };

  const handleRemoveSubCategory = async (cat: ExpenseMainCategory, sub: string) => {
    const existing = state.settings.expenseCategories[cat] || [];
    if (existing.length <= 1) return;
    await updateSettings({
      expenseCategories: {
        ...state.settings.expenseCategories,
        [cat]: existing.filter((x) => x !== sub),
      },
    });
  };

  const handleDownloadBackup = async () => {
    const data = await exportBackupData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biryani-house-backup-${state.settings.referenceDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Full JSON backup downloaded.');
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackupJson(String(reader.result || ''));
      if (!res.ok && res.error) showToast(res.error, 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4 lg:space-y-6 max-w-4xl">
      <h1 className="hidden lg:block text-2xl font-extrabold text-[#1E293B]">Settings</h1>

      {/* Shop Details */}
      <form
        onSubmit={handleSaveGeneral}
        className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-4"
      >
        <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
          Shop Details
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 lg:gap-4">
          <div>
            <label htmlFor="set-bname" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Business Name
            </label>
            <input
              id="set-bname"
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label
              htmlFor="set-tagline"
              className="block text-xs font-medium text-[#1E293B] mb-1.5"
            >
              Tagline
            </label>
            <input
              id="set-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="set-owner" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Owner Name
            </label>
            <input
              id="set-owner"
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="set-phone" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Contact Phone
            </label>
            <input
              id="set-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-addr" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Shop Address
            </label>
            <input
              id="set-addr"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Starting Balances */}
          <div className="sm:col-span-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 lg:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1E293B] whitespace-nowrap">
                Starting Balances
              </span>
              <span className="font-mono-num text-xs font-extrabold text-[#1E293B]">
                Total: {formatPKR(totalOpeningBalance)}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-3">
              <div>
                <label
                  htmlFor="set-open-cash"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#1E293B] mb-1.5"
                >
                  <AccountChannelBadge channel="cash" size="xs" />
                  Cash
                </label>
                <input
                  id="set-open-cash"
                  type="number"
                  min="0"
                  value={openCash}
                  onChange={(e) => setOpenCash(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="set-open-bank"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#1E293B] mb-1.5"
                >
                  <AccountChannelBadge channel="bank" size="xs" />
                  Bank
                </label>
                <input
                  id="set-open-bank"
                  type="number"
                  min="0"
                  value={openBank}
                  onChange={(e) => setOpenBank(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="set-open-ep"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#1E293B] mb-1.5"
                >
                  <AccountChannelBadge channel="easypaisa" size="xs" />
                  EasyPaisa
                </label>
                <input
                  id="set-open-ep"
                  type="number"
                  min="0"
                  value={openEasypaisa}
                  onChange={(e) => setOpenEasypaisa(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="set-open-jc"
                  className="flex items-center gap-1.5 text-xs font-medium text-[#1E293B] mb-1.5"
                >
                  <AccountChannelBadge channel="jazzcash" size="xs" />
                  JazzCash
                </label>
                <input
                  id="set-open-jc"
                  type="number"
                  min="0"
                  value={openJazzcash}
                  onChange={(e) => setOpenJazzcash(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white rounded-lg border border-[#E2E8F0] tabular-nums focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="set-refdate"
              className="block text-xs font-medium text-[#1E293B] mb-1.5"
            >
              Today&apos;s Date
            </label>
            <input
              id="set-refdate"
              type="date"
              value={referenceDate}
              onChange={(e) => setReferenceDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label htmlFor="set-dfmt" className="block text-xs font-medium text-[#1E293B] mb-1.5">
              Date Display Format
            </label>
            <select
              id="set-dfmt"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as BusinessSettings['dateFormat'])}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E2E8F0] bg-white focus:outline-none focus:border-[#2563EB]"
            >
              <option value="DD MMM YYYY">{formatDisplayDate(referenceDate, 'DD MMM YYYY')}</option>
              <option value="YYYY-MM-DD">{formatDisplayDate(referenceDate, 'YYYY-MM-DD')}</option>
              <option value="DD/MM/YYYY">{formatDisplayDate(referenceDate, 'DD/MM/YYYY')}</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] active:scale-[0.99] transition-all"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
        </div>
      </form>

      {/* Payment Methods & Expense Subcategories */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5">
        <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3.5">
          <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
            Payment Methods
          </h2>
          <div className="flex flex-wrap gap-2">
            {state.settings.paymentMethods.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F1F5F9] text-xs font-medium text-[#1E293B]"
              >
                {m}
                {state.settings.paymentMethods.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePaymentMethod(m)}
                    aria-label={`Remove payment method ${m}`}
                    className="text-[#64748B] hover:text-[#DC2626]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="New payment method"
              value={newMethod}
              onChange={(e) => setNewMethod(e.target.value)}
              placeholder="e.g. SadaPay"
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              onClick={() => void handleAddPaymentMethod()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </section>

        <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3.5 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
              Expense Categories
            </h2>
            <select
              aria-label="Select main expense category"
              value={selectedCat}
              onChange={(e) => setSelectedCat(e.target.value as ExpenseMainCategory)}
              className="w-full sm:w-auto sm:max-w-[230px] px-3 py-2 text-xs font-medium rounded-xl border border-[#E2E8F0] bg-white text-[#1E293B] focus:outline-none focus:border-[#2563EB]"
            >
              {(Object.keys(MAIN_CATEGORY_META) as ExpenseMainCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {MAIN_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
            {(state.settings.expenseCategories[selectedCat] || []).map((sub) => (
              <span
                key={sub}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1F5F9] text-xs text-[#1E293B]"
              >
                {sub}
                <button
                  type="button"
                  onClick={() => void handleRemoveSubCategory(selectedCat, sub)}
                  aria-label={`Remove subcategory ${sub}`}
                  className="text-[#64748B] hover:text-[#DC2626]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="New expense subcategory"
              value={newSubCategory}
              onChange={(e) => setNewSubCategory(e.target.value)}
              placeholder="Add subcategory..."
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-[#E2E8F0] focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              onClick={() => void handleAddSubCategory()}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </section>
      </div>

      {/* Backup & Reset */}
      <section className="bg-white rounded-[16px] lg:rounded-[14px] border border-[#E2E8F0] p-4 lg:p-5 space-y-3">
        <h2 className="text-[15px] lg:text-base font-bold text-[#1E293B] whitespace-nowrap">
          Backup &amp; Reset
        </h2>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="col-span-2 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] text-white hover:bg-[#1D4ED8] text-xs font-semibold"
          >
            <Download className="w-4 h-4 shrink-0" />
            Download Backup
          </button>

          <label className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1E293B] text-xs font-semibold cursor-pointer whitespace-nowrap">
            <Upload className="w-4 h-4 shrink-0" />
            Restore Backup
            <input
              type="file"
              accept="application/json"
              onChange={handleRestoreBackup}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            Reset All Data
          </button>
        </div>
      </section>

      <Modal
        open={confirmResetOpen}
        onClose={() => {
          if (!isResetting) setConfirmResetOpen(false);
        }}
        title="Reset All Data?"
        subtitle="Everything will be set to 0."
        maxWidthClass="max-w-md"
      >
        <p className="text-xs text-[#64748B] leading-relaxed mb-4">
          This will clear all sales, bookings, customers, expenses, staff records, and starting
          balances so you can start fresh from zero.
        </p>
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={isResetting}
            onClick={() => setConfirmResetOpen(false)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1E293B] text-xs font-semibold disabled:opacity-50 text-center"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isResetting}
            onClick={async () => {
              setIsResetting(true);
              try {
                await resetAllData();
                setConfirmResetOpen(false);
              } finally {
                setIsResetting(false);
              }
            }}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold disabled:opacity-50 text-center"
          >
            {isResetting ? 'Resetting...' : 'Yes, Reset'}
          </button>
        </div>
      </Modal>
    </div>
  );
};
