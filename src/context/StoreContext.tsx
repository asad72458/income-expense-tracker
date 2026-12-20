import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createEmptyState } from '../data/seedData';
import type {
  AppState,
  AuditLog,
  Booking,
  BookingPayment,
  BusinessSettings,
  Customer,
  DailySale,
  Expense,
  PaymentMethod,
  StaffAttendance,
  StaffMember,
  StaffPayment,
} from '../types/domain';
import {
  derivePaymentStatus,
  formatBookingOrderLabel,
  formatPKR,
  getClassificationForCategory,
  getTodayLocalIsoDate,
  hasDuplicateDailySale,
} from '../utils/finance';

const LOCAL_STORAGE_KEY = 'biryani_house_workspace_v2';

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

function normalizeState(parsed: AppState): AppState {
  const methods = parsed.settings.paymentMethods || [];
  const nextMethods =
    methods.length === 4 &&
    methods[0] === 'Cash' &&
    methods[1] === 'Bank' &&
    methods[2] === 'Wallet' &&
    methods[3] === 'Other'
      ? ['Cash', 'Bank', 'EasyPaisa', 'JazzCash']
      : methods;

  return {
    ...parsed,
    settings: {
      ...parsed.settings,
      referenceDate: getTodayLocalIsoDate(),
      paymentMethods: nextMethods.length > 0 ? nextMethods : ['Cash', 'Bank', 'EasyPaisa', 'JazzCash'],
    },
  };
}

function loadLocalState(): AppState {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !parsed.settings || !Array.isArray(parsed.bookings)) {
      return createEmptyState();
    }
    return normalizeState(parsed);
  } catch {
    return createEmptyState();
  }
}

async function persistToNeon(nextState: AppState): Promise<boolean> {
  try {
    const response = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextState),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

export interface AddBookingInput {
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  bookingDate: string;
  eventDate: string;
  paymentDueDate?: string | null;
  deliveryTime: string;
  orderTitle?: string;
  deghQuantity: number;
  pricePerDegh?: number | null;
  totalAmount: number;
  advancePayment: number;
  paymentMethod: PaymentMethod;
  notes: string;
}

export interface StoreContextValue {
  state: AppState;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  clearToast: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  resetAllData: () => Promise<void>;
  importBackupJson: (jsonText: string) => { ok: boolean; error?: string };

  // Customers
  addCustomer: (input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Customer>;
  updateCustomer: (
    id: string,
    input: Partial<Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  deleteCustomer: (id: string) => Promise<{ ok: boolean; error?: string }>;

  // Bookings & Payments
  addBooking: (input: AddBookingInput) => Promise<Booking>;
  updateBooking: (
    id: string,
    input: Partial<Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  recordBookingPayment: (input: {
    bookingId: string;
    paymentDate: string;
    amount: number;
    paymentMethod: PaymentMethod;
    description: string;
  }) => Promise<BookingPayment>;
  markBookingCompleted: (id: string, completedDate?: string) => Promise<void>;
  cancelBooking: (id: string) => Promise<void>;

  // Daily Sales
  addDailySale: (input: {
    saleDate: string;
    totalAmount: number;
    paymentBreakdown?: DailySale['paymentBreakdown'];
    notes: string;
    allowDuplicate?: boolean;
  }) => Promise<{ ok: boolean; error?: string; sale?: DailySale }>;
  updateDailySale: (
    id: string,
    input: {
      saleDate: string;
      totalAmount: number;
      paymentBreakdown?: DailySale['paymentBreakdown'];
      notes: string;
      editReason: string;
    },
  ) => Promise<void>;
  deleteDailySale: (id: string) => Promise<void>;

  // Expenses
  addExpense: (
    input: Omit<Expense, 'id' | 'classification' | 'createdAt' | 'updatedAt'>,
  ) => Promise<Expense>;
  updateExpense: (
    id: string,
    input: Partial<Omit<Expense, 'id' | 'classification' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  // Staff
  addStaffMember: (
    input: Omit<StaffMember, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<StaffMember>;
  updateStaffMember: (
    id: string,
    input: Partial<Omit<StaffMember, 'id' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
  toggleStaffAttendance: (
    staffId: string,
    attendanceDate: string,
    present: boolean,
    notes?: string,
  ) => Promise<void>;
  recordStaffPayment: (input: {
    staffId: string;
    paymentDate: string;
    amount: number;
    paymentMethod: PaymentMethod;
    salaryMonth?: string | null;
    description: string;
  }) => Promise<StaffPayment>;

  // Settings
  updateSettings: (partial: Partial<BusinessSettings>) => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(
    null,
  );

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const neonConfiguredRef = useRef(false);
  const hydratedRef = useRef(false);
  const skipNextRemoteSaveRef = useRef(false);
  const localMutationVersionRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Hydrate workspace from Neon PostgreSQL (/api/state) when configured on server/Vercel
  useEffect(() => {
    let cancelled = false;
    const versionAtStart = localMutationVersionRef.current;

    async function hydrateFromDatabase() {
      try {
        const res = await fetch('/api/state', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;

        const payload = (await res.json()) as {
          configured?: boolean;
          data?: AppState | null;
        };

        if (cancelled) return;

        if (payload.configured) {
          neonConfiguredRef.current = true;
          // Do not overwrite if user already mutated or reset workspace locally while GET was in-flight
          if (localMutationVersionRef.current !== versionAtStart) {
            return;
          }
          if (payload.data && payload.data.settings && Array.isArray(payload.data.bookings)) {
            skipNextRemoteSaveRef.current = true;
            setState(normalizeState(payload.data));
          } else {
            // First-time Neon initialization: start at clean zero state in PostgreSQL
            const freshZeroState = createEmptyState();
            skipNextRemoteSaveRef.current = true;
            setState(freshZeroState);
            void persistToNeon(freshZeroState);
          }
        }
      } catch {
        // Fallback silently to local browser storage when backend DB is unavailable
      } finally {
        if (!cancelled) {
          hydratedRef.current = true;
        }
      }
    }

    void hydrateFromDatabase();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist locally and sync changes to Neon PostgreSQL when configured
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore browser storage quota errors
    }

    if (!hydratedRef.current || !neonConfiguredRef.current) return;
    if (skipNextRemoteSaveRef.current) {
      skipNextRemoteSaveRef.current = false;
      return;
    }

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistToNeon(stateRef.current).then((ok) => {
        if (!ok) {
          setToast({
            message: 'Cloud sync failed — saved locally. Check your connection.',
            type: 'error',
          });
        }
      });
    }, 300);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [state]);

  // Flush any pending debounced cloud save before tab hide/unload
  useEffect(() => {
    const flushPendingSave = () => {
      if (saveTimerRef.current !== null && neonConfiguredRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        void persistToNeon(stateRef.current);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPendingSave();
    };
    window.addEventListener('pagehide', flushPendingSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPendingSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const appendAudit = (
    prev: AppState,
    entry: Omit<AuditLog, 'id' | 'timestamp'>,
  ): AuditLog[] => {
    const createdLog: AuditLog = {
      id: generateId('log'),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    return [createdLog, ...prev.auditLogs].slice(0, 150);
  };

  const resetAllData = async () => {
    localMutationVersionRef.current += 1;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const empty = createEmptyState(stateRef.current.settings);
    stateRef.current = empty;
    skipNextRemoteSaveRef.current = true;

    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(empty));
    } catch {
      // Ignore browser storage quota errors
    }

    setState(empty);
    await persistToNeon(empty);
    showToast('All data cleared. Everything is now reset to 0.', 'info');
  };

  const importBackupJson = (jsonText: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(jsonText) as AppState;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.settings ||
        !Array.isArray(parsed.bookings) ||
        !Array.isArray(parsed.customers) ||
        !Array.isArray(parsed.dailySales) ||
        !Array.isArray(parsed.expenses)
      ) {
        return { ok: false, error: 'Invalid backup file structure.' };
      }
      setState(normalizeState(parsed));
      showToast('Backup restored successfully.');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not parse JSON backup file.' };
    }
  };

  // --- CUSTOMERS ---
  const addCustomer: StoreContextValue['addCustomer'] = async (input) => {
    const now = new Date().toISOString();
    const customer: Customer = {
      id: generateId('cust'),
      fullName: input.fullName.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 40),
      address: input.address.trim().slice(0, 300),
      notes: input.notes.trim().slice(0, 1000),
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      customers: [customer, ...prev.customers],
      auditLogs: appendAudit(prev, {
        entityType: 'customer',
        entityId: customer.id,
        action: 'created',
        title: 'Customer Added',
        subtitle: `${customer.fullName}, ${customer.phone}`,
      }),
    }));

    showToast(`Customer "${customer.fullName}" added.`);
    return customer;
  };

  const updateCustomer: StoreContextValue['updateCustomer'] = async (id, input) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === id
          ? {
              ...c,
              ...input,
              fullName: (input.fullName ?? c.fullName).trim().slice(0, 120),
              phone: (input.phone ?? c.phone).trim().slice(0, 40),
              address: (input.address ?? c.address).trim().slice(0, 300),
              notes: (input.notes ?? c.notes).trim().slice(0, 1000),
              updatedAt: now,
            }
          : c,
      ),
    }));
    showToast('Customer profile updated.');
  };

  const deleteCustomer: StoreContextValue['deleteCustomer'] = async (id) => {
    const hasBookings = stateRef.current.bookings.some((b) => b.customerId === id);
    if (hasBookings) {
      return {
        ok: false,
        error: 'Cannot delete a customer with existing catering bookings or account history.',
      };
    }
    setState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }));
    showToast('Customer removed.', 'info');
    return { ok: true };
  };

  // --- BOOKINGS & PAYMENTS ---
  const addBooking: StoreContextValue['addBooking'] = async (input) => {
    const now = new Date().toISOString();
    const current = stateRef.current;
    let customerId = input.customerId;
    let newCustomer: Customer | null = null;

    if (!customerId) {
      const match = current.customers.find(
        (c) =>
          c.phone.replace(/\s+/g, '') === input.customerPhone.replace(/\s+/g, '') &&
          c.fullName.toLowerCase() === input.customerName.trim().toLowerCase(),
      );
      if (match) {
        customerId = match.id;
      } else {
        newCustomer = {
          id: generateId('cust'),
          fullName: input.customerName.trim().slice(0, 120),
          phone: input.customerPhone.trim().slice(0, 40),
          address: input.customerAddress.trim().slice(0, 300),
          notes: '',
          createdAt: now,
          updatedAt: now,
        };
        customerId = newCustomer.id;
      }
    }

    const bookingId = generateId('bk');
    const cleanOrderTitle = input.orderTitle?.trim().slice(0, 120) || undefined;
    const orderLabel = formatBookingOrderLabel({
      orderTitle: cleanOrderTitle,
      deghQuantity: input.deghQuantity,
    });
    const initialPayment: BookingPayment | null =
      input.advancePayment > 0
        ? {
            id: generateId('bp'),
            bookingId,
            customerId,
            paymentDate: input.bookingDate,
            amount: input.advancePayment,
            paymentMethod: input.paymentMethod,
            description: `Advance · ${orderLabel}`,
            createdAt: now,
          }
        : null;

    const paymentStatus = derivePaymentStatus(
      input.totalAmount,
      initialPayment ? [initialPayment] : [],
    );

    const booking: Booking = {
      id: bookingId,
      customerId,
      customerName: input.customerName.trim().slice(0, 120),
      customerPhone: input.customerPhone.trim().slice(0, 40),
      customerAddress: input.customerAddress.trim().slice(0, 300),
      bookingDate: input.bookingDate,
      eventDate: input.eventDate,
      paymentDueDate: input.paymentDueDate || null,
      deliveryTime: input.deliveryTime.slice(0, 20),
      orderTitle: cleanOrderTitle,
      deghQuantity: input.deghQuantity,
      pricePerDegh: input.pricePerDegh ?? null,
      totalAmount: input.totalAmount,
      paymentStatus,
      fulfilmentStatus: 'upcoming',
      notes: input.notes.trim().slice(0, 1000),
      completedDate: null,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      customers: newCustomer ? [newCustomer, ...prev.customers] : prev.customers,
      bookings: [booking, ...prev.bookings],
      bookingPayments: initialPayment
        ? [initialPayment, ...prev.bookingPayments]
        : prev.bookingPayments,
      auditLogs: appendAudit(prev, {
        entityType: 'booking',
        entityId: booking.id,
        action: 'created',
        title: 'New Booking',
        subtitle: `${orderLabel} · ${booking.customerName}`,
      }),
    }));

    showToast(`Booking created for ${booking.customerName}, ${formatPKR(booking.totalAmount)}.`);
    return booking;
  };

  const updateBooking: StoreContextValue['updateBooking'] = async (id, input) => {
    const now = new Date().toISOString();
    const current = stateRef.current;
    const existing = current.bookings.find((b) => b.id === id);
    if (!existing) return;

    const merged: Booking = {
      ...existing,
      ...input,
      orderTitle:
        input.orderTitle !== undefined
          ? input.orderTitle.trim().slice(0, 120) || undefined
          : existing.orderTitle,
      updatedAt: now,
    };
    const paymentsForBooking = current.bookingPayments.filter((p) => p.bookingId === id);
    merged.paymentStatus = derivePaymentStatus(merged.totalAmount, paymentsForBooking);

    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => (b.id === id ? merged : b)),
      auditLogs: appendAudit(prev, {
        entityType: 'booking',
        entityId: id,
        action: 'updated',
        title: 'Booking Updated',
        subtitle: `${formatBookingOrderLabel(merged)} · ${merged.customerName}`,
      }),
    }));

    showToast('Booking details updated.');
  };

  const recordBookingPayment: StoreContextValue['recordBookingPayment'] = async (input) => {
    const current = stateRef.current;
    const booking = current.bookings.find((b) => b.id === input.bookingId);
    if (!booking) throw new Error('Booking not found');

    const now = new Date().toISOString();
    const payment: BookingPayment = {
      id: generateId('bp'),
      bookingId: booking.id,
      customerId: booking.customerId,
      paymentDate: input.paymentDate,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      description: (input.description || 'Additional Booking Payment').trim().slice(0, 300),
      createdAt: now,
    };

    setState((prev) => {
      const updatedPayments = [
        payment,
        ...prev.bookingPayments.filter((p) => p.bookingId === booking.id),
      ];
      const nextPaymentStatus = derivePaymentStatus(booking.totalAmount, updatedPayments);
      return {
        ...prev,
        bookingPayments: [payment, ...prev.bookingPayments],
        bookings: prev.bookings.map((b) =>
          b.id === booking.id ? { ...b, paymentStatus: nextPaymentStatus, updatedAt: now } : b,
        ),
        auditLogs: appendAudit(prev, {
          entityType: 'payment',
          entityId: payment.id,
          action: 'payment_recorded',
          title: 'Payment Received',
          subtitle: `${booking.customerName}, ${formatPKR(payment.amount)} ${payment.paymentMethod}`,
        }),
      };
    });

    showToast(`Recorded ${formatPKR(payment.amount)} payment for ${booking.customerName}.`);
    return payment;
  };

  const markBookingCompleted: StoreContextValue['markBookingCompleted'] = async (
    id,
    completedDate,
  ) => {
    const current = stateRef.current;
    const booking = current.bookings.find((b) => b.id === id);
    if (!booking) return;
    const compDate = completedDate || current.settings.referenceDate;
    const now = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === id
          ? { ...b, fulfilmentStatus: 'completed', completedDate: compDate, updatedAt: now }
          : b,
      ),
      auditLogs: appendAudit(prev, {
        entityType: 'booking',
        entityId: id,
        action: 'completed',
        title: 'Booking Completed',
        subtitle: `${formatBookingOrderLabel(booking)} · ${booking.customerName}`,
      }),
    }));

    showToast(`Booking marked completed, ${formatPKR(booking.totalAmount)}.`);
  };

  const cancelBooking: StoreContextValue['cancelBooking'] = async (id) => {
    const booking = stateRef.current.bookings.find((b) => b.id === id);
    if (!booking) return;
    const now = new Date().toISOString();

    setState((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) =>
        b.id === id ? { ...b, fulfilmentStatus: 'cancelled', updatedAt: now } : b,
      ),
      auditLogs: appendAudit(prev, {
        entityType: 'booking',
        entityId: id,
        action: 'cancelled',
        title: 'Booking Cancelled',
        subtitle: `${formatBookingOrderLabel(booking)} · ${booking.customerName}`,
      }),
    }));

    showToast(`Booking for ${booking.customerName} cancelled.`, 'info');
  };

  // --- DAILY SALES ---
  const addDailySale: StoreContextValue['addDailySale'] = async (input) => {
    if (!input.allowDuplicate && hasDuplicateDailySale(stateRef.current.dailySales, input.saleDate)) {
      return {
        ok: false,
        error: `A daily sale already exists for ${input.saleDate}. Edit the existing entry or allow an additional entry.`,
      };
    }

    const now = new Date().toISOString();
    const sale: DailySale = {
      id: generateId('sale'),
      saleDate: input.saleDate,
      totalAmount: input.totalAmount,
      paymentBreakdown: input.paymentBreakdown,
      notes: input.notes.trim().slice(0, 1000),
      auditHistory: [],
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      dailySales: [sale, ...prev.dailySales].sort((a, b) => b.saleDate.localeCompare(a.saleDate)),
      auditLogs: appendAudit(prev, {
        entityType: 'sale',
        entityId: sale.id,
        action: 'created',
        title: 'Daily Sale Added',
        subtitle: `${sale.saleDate}, ${formatPKR(sale.totalAmount)}`,
      }),
    }));

    showToast(`Daily shop sale recorded, ${formatPKR(sale.totalAmount)}.`);
    return { ok: true, sale };
  };

  const updateDailySale: StoreContextValue['updateDailySale'] = async (id, input) => {
    const existing = stateRef.current.dailySales.find((s) => s.id === id);
    if (!existing) return;
    const now = new Date().toISOString();

    const newAuditHistory =
      existing.totalAmount !== input.totalAmount
        ? [
            {
              editedAt: now,
              previousAmount: existing.totalAmount,
              newAmount: input.totalAmount,
              reason: input.editReason.trim() || 'Manual correction',
            },
            ...existing.auditHistory,
          ].slice(0, 50)
        : existing.auditHistory;

    const updated: DailySale = {
      ...existing,
      saleDate: input.saleDate,
      totalAmount: input.totalAmount,
      paymentBreakdown: input.paymentBreakdown,
      notes: input.notes.trim().slice(0, 1000),
      auditHistory: newAuditHistory,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      dailySales: prev.dailySales
        .map((s) => (s.id === id ? updated : s))
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate)),
      auditLogs: appendAudit(prev, {
        entityType: 'sale',
        entityId: id,
        action: 'updated',
        title: 'Sale Updated',
        subtitle: `${updated.saleDate}: ${formatPKR(existing.totalAmount)} to ${formatPKR(updated.totalAmount)}`,
      }),
    }));

    showToast('Daily sale updated.');
  };

  const deleteDailySale: StoreContextValue['deleteDailySale'] = async (id) => {
    setState((prev) => ({
      ...prev,
      dailySales: prev.dailySales.filter((s) => s.id !== id),
    }));
    showToast('Daily sale entry deleted.', 'info');
  };

  // --- EXPENSES ---
  const addExpense: StoreContextValue['addExpense'] = async (input) => {
    const now = new Date().toISOString();
    const classification = getClassificationForCategory(input.mainCategory);
    const expense: Expense = {
      id: generateId('exp'),
      expenseDate: input.expenseDate,
      mainCategory: input.mainCategory,
      subCategory: input.subCategory.trim().slice(0, 100),
      classification,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      description: input.description.trim().slice(0, 300),
      notes: input.notes.trim().slice(0, 1000),
      linkedStaffPaymentId: input.linkedStaffPaymentId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      expenses: [expense, ...prev.expenses].sort((a, b) =>
        b.expenseDate.localeCompare(a.expenseDate),
      ),
      auditLogs: appendAudit(prev, {
        entityType: 'expense',
        entityId: expense.id,
        action: 'created',
        title: 'Expense Added',
        subtitle: `${expense.subCategory}, ${formatPKR(expense.amount)}`,
      }),
    }));

    showToast(`Expense saved: ${expense.subCategory}, ${formatPKR(expense.amount)}.`);
    return expense;
  };

  const updateExpense: StoreContextValue['updateExpense'] = async (id, input) => {
    const existing = stateRef.current.expenses.find((e) => e.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const mainCategory = input.mainCategory ?? existing.mainCategory;
    const updated: Expense = {
      ...existing,
      ...input,
      mainCategory,
      classification: getClassificationForCategory(mainCategory),
      subCategory: (input.subCategory ?? existing.subCategory).trim().slice(0, 100),
      description: (input.description ?? existing.description).trim().slice(0, 300),
      notes: (input.notes ?? existing.notes).trim().slice(0, 1000),
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === id ? updated : e)),
    }));
    showToast('Expense updated.');
  };

  const deleteExpense: StoreContextValue['deleteExpense'] = async (id) => {
    const target = stateRef.current.expenses.find((e) => e.id === id);
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
      staffPayments: target?.linkedStaffPaymentId
        ? prev.staffPayments.filter((sp) => sp.id !== target.linkedStaffPaymentId)
        : prev.staffPayments,
    }));
    showToast('Expense deleted.', 'info');
  };

  // --- STAFF ---
  const addStaffMember: StoreContextValue['addStaffMember'] = async (input) => {
    const now = new Date().toISOString();
    const member: StaffMember = {
      id: generateId('staff'),
      name: input.name.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 40),
      employmentType: input.employmentType,
      rateAmount: input.rateAmount,
      joiningDate: input.joiningDate,
      notes: input.notes.trim().slice(0, 1000),
      active: input.active,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      staff: [member, ...prev.staff],
      auditLogs: appendAudit(prev, {
        entityType: 'staff',
        entityId: member.id,
        action: 'created',
        title: 'Staff Added',
        subtitle: `${member.name}, ${member.employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'}`,
      }),
    }));

    showToast(`Staff member "${member.name}" added.`);
    return member;
  };

  const updateStaffMember: StoreContextValue['updateStaffMember'] = async (id, input) => {
    const existing = stateRef.current.staff.find((s) => s.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const updated: StaffMember = {
      ...existing,
      ...input,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.id === id ? updated : s)),
    }));
    showToast('Staff record updated.');
  };

  const toggleStaffAttendance: StoreContextValue['toggleStaffAttendance'] = async (
    staffId,
    attendanceDate,
    present,
    notes = '',
  ) => {
    const current = stateRef.current;
    const member = current.staff.find((s) => s.id === staffId);
    if (!member) return;
    const existing = current.staffAttendance.find(
      (a) => a.staffId === staffId && a.attendanceDate === attendanceDate,
    );

    if (!present) {
      if (!existing) return;
      setState((prev) => ({
        ...prev,
        staffAttendance: prev.staffAttendance.filter((a) => a.id !== existing.id),
      }));
      showToast(`Attendance removed for ${member.name}, ${attendanceDate}.`, 'info');
      return;
    }

    if (existing) return;
    const now = new Date().toISOString();
    const record: StaffAttendance = {
      id: generateId('att'),
      staffId,
      attendanceDate,
      present: true,
      dailyWageSnapshot: member.rateAmount,
      notes: notes.slice(0, 300),
      createdAt: now,
    };

    setState((prev) => ({
      ...prev,
      staffAttendance: [record, ...prev.staffAttendance],
    }));

    showToast(`Marked ${member.name} present on ${attendanceDate}, ${formatPKR(member.rateAmount)}.`);
  };

  const recordStaffPayment: StoreContextValue['recordStaffPayment'] = async (input) => {
    const member = stateRef.current.staff.find((s) => s.id === input.staffId);
    if (!member) throw new Error('Staff member not found');

    const now = new Date().toISOString();
    const payment: StaffPayment = {
      id: generateId('sp'),
      staffId: member.id,
      paymentDate: input.paymentDate,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      salaryMonth: input.salaryMonth ?? null,
      description:
        input.description.trim().slice(0, 300) ||
        `${member.name} ${member.employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'} Payment`,
      createdAt: now,
    };

    const linkedExpense: Expense = {
      id: generateId('exp'),
      expenseDate: input.paymentDate,
      mainCategory: 'staff',
      subCategory: member.employmentType === 'daily_wage' ? 'Daily Wages' : 'Monthly Salaries',
      classification: 'business',
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      description: `${member.name}, ${payment.description}`.slice(0, 300),
      notes: input.salaryMonth ? `Salary Month: ${input.salaryMonth}` : 'Staff payroll payout',
      linkedStaffPaymentId: payment.id,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      staffPayments: [payment, ...prev.staffPayments],
      expenses: [linkedExpense, ...prev.expenses].sort((a, b) =>
        b.expenseDate.localeCompare(a.expenseDate),
      ),
      auditLogs: appendAudit(prev, {
        entityType: 'staff',
        entityId: payment.id,
        action: 'payment_recorded',
        title: 'Staff Payment Recorded',
        subtitle: `${member.name}, ${formatPKR(payment.amount)}`,
      }),
    }));

    showToast(`Paid ${formatPKR(payment.amount)} to ${member.name}.`);
    return payment;
  };

  // --- SETTINGS ---
  const updateSettings: StoreContextValue['updateSettings'] = async (partial) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...partial,
        currency: 'PKR',
      },
    }));
    showToast('Business settings saved.');
  };

  const value = useMemo<StoreContextValue>(
    () => ({
      state,
      toast,
      clearToast: () => setToast(null),
      showToast,
      resetAllData,
      importBackupJson,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      addBooking,
      updateBooking,
      recordBookingPayment,
      markBookingCompleted,
      cancelBooking,
      addDailySale,
      updateDailySale,
      deleteDailySale,
      addExpense,
      updateExpense,
      deleteExpense,
      addStaffMember,
      updateStaffMember,
      toggleStaffAttendance,
      recordStaffPayment,
      updateSettings,
    }),
    [state, toast],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
