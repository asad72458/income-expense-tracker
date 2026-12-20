export type PaymentMethod = 'Cash' | 'Bank' | 'EasyPaisa' | 'JazzCash' | string;

export type MoneyChannelId = 'cash' | 'bank' | 'easypaisa' | 'jazzcash';

export interface AccountOpeningBalances {
  cash: number;
  bank: number;
  easypaisa: number;
  jazzcash: number;
}

export type BookingPaymentStatus =
  | 'pending_advance'
  | 'advance_received'
  | 'partially_paid'
  | 'fully_paid';

export type BookingFulfilmentStatus = 'upcoming' | 'completed' | 'cancelled';

export type BookingDisplayStatus =
  | 'Pending Advance'
  | 'Advance Received'
  | 'Partially Paid'
  | 'Fully Paid'
  | 'Completed'
  | 'Cancelled';

export type ExpenseMainCategory =
  | 'shop'
  | 'raw_materials'
  | 'staff'
  | 'home'
  | 'personal';

export type ExpenseClassification = 'business' | 'personal';

export type EmploymentType = 'daily_wage' | 'monthly_salary';

export type DateFilterPreset = 'today' | 'week' | 'month' | 'all' | 'custom';

export type NavSection =
  | 'dashboard'
  | 'bookings'
  | 'customers'
  | 'sales'
  | 'expenses'
  | 'staff'
  | 'reports'
  | 'settings';

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  bookingDate: string; // YYYY-MM-DD
  eventDate: string; // YYYY-MM-DD
  paymentDueDate?: string | null; // Optional YYYY-MM-DD reminder date for payment
  deliveryTime: string; // e.g. "20:00" or "8:00 PM"
  orderTitle?: string; // e.g. "1 Biryani Degh", "2 Degh Korma"
  deghQuantity: number;
  pricePerDegh?: number | null;
  totalAmount: number; // PKR
  paymentStatus: BookingPaymentStatus;
  fulfilmentStatus: BookingFulfilmentStatus;
  notes: string;
  completedDate?: string | null; // YYYY-MM-DD when marked completed
  createdAt: string;
  updatedAt: string;
}

export interface BookingPayment {
  id: string;
  bookingId: string;
  customerId: string;
  paymentDate: string; // YYYY-MM-DD
  amount: number; // PKR
  paymentMethod: PaymentMethod;
  description: string;
  createdAt: string;
}

export interface DailySaleAuditEntry {
  editedAt: string;
  previousAmount: number;
  newAmount: number;
  reason: string;
}

export interface DailySale {
  id: string;
  saleDate: string; // YYYY-MM-DD
  totalAmount: number; // PKR
  paymentBreakdown?: {
    cash: number;
    bank: number;
    easypaisa?: number;
    jazzcash?: number;
    wallet?: number; // Legacy field mapped to jazzcash
    other?: number;
  };
  notes: string;
  auditHistory: DailySaleAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  expenseDate: string; // YYYY-MM-DD
  mainCategory: ExpenseMainCategory;
  subCategory: string;
  classification: ExpenseClassification;
  amount: number; // PKR
  paymentMethod: PaymentMethod;
  description: string;
  notes: string;
  linkedStaffPaymentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  employmentType: EmploymentType;
  rateAmount: number; // Daily wage or fixed monthly salary in PKR
  joiningDate: string; // YYYY-MM-DD
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAttendance {
  id: string;
  staffId: string;
  attendanceDate: string; // YYYY-MM-DD
  present: boolean;
  dailyWageSnapshot: number; // PKR
  notes: string;
  createdAt: string;
}

export interface StaffPayment {
  id: string;
  staffId: string;
  paymentDate: string; // YYYY-MM-DD
  amount: number; // PKR
  paymentMethod: PaymentMethod;
  salaryMonth?: string | null; // YYYY-MM for monthly salary staff
  description: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string; // ISO string
  entityType: 'sale' | 'booking' | 'payment' | 'expense' | 'customer' | 'staff' | 'settings';
  entityId: string;
  action: 'created' | 'updated' | 'deleted' | 'completed' | 'cancelled' | 'payment_recorded';
  title: string;
  subtitle: string;
}

export interface ExpenseCategoryConfig {
  shop: string[];
  raw_materials: string[];
  staff: string[];
  home: string[];
  personal: string[];
}

export interface BusinessSettings {
  businessName: string;
  tagline: string;
  ownerName: string;
  phone: string;
  address: string;
  currency: 'PKR';
  dateFormat: 'DD MMM YYYY' | 'YYYY-MM-DD' | 'DD/MM/YYYY';
  openingCash: number; // Total opening balance across all accounts in PKR
  openingBalances?: AccountOpeningBalances;
  referenceDate: string; // Active business date (defaults to today's local date)
  paymentMethods: string[];
  expenseCategories: ExpenseCategoryConfig;
}

export interface AppState {
  customers: Customer[];
  bookings: Booking[];
  bookingPayments: BookingPayment[];
  dailySales: DailySale[];
  expenses: Expense[];
  staff: StaffMember[];
  staffAttendance: StaffAttendance[];
  staffPayments: StaffPayment[];
  auditLogs: AuditLog[];
  settings: BusinessSettings;
}

export const MONEY_CHANNELS: Array<{
  id: MoneyChannelId;
  label: string;
  shortLabel: string;
  bg: string;
  accent: string;
}> = [
  { id: 'cash', label: 'Cash', shortLabel: 'Cash', bg: '#F0FDF4', accent: '#16A34A' },
  { id: 'bank', label: 'Bank', shortLabel: 'Bank', bg: '#EFF6FF', accent: '#2563EB' },
  { id: 'easypaisa', label: 'EasyPaisa', shortLabel: 'EasyPaisa', bg: '#F8FAFC', accent: '#16A34A' },
  { id: 'jazzcash', label: 'JazzCash', shortLabel: 'JazzCash', bg: '#F8FAFC', accent: '#1E293B' },
];

export const MAIN_CATEGORY_META: Record<
  ExpenseMainCategory,
  { label: string; classification: ExpenseClassification; color: string }
> = {
  raw_materials: {
    label: 'Raw Material Purchases',
    classification: 'business',
    color: '#2563EB',
  },
  staff: {
    label: 'Staff Expenses',
    classification: 'business',
    color: '#60A5FA',
  },
  shop: {
    label: 'Shop Expenses',
    classification: 'business',
    color: '#93C5FD',
  },
  home: {
    label: 'Home Expenses',
    classification: 'personal',
    color: '#CBD5E1',
  },
  personal: {
    label: 'Personal Expenses',
    classification: 'personal',
    color: '#E2E8F0',
  },
};

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategoryConfig = {
  shop: ['Shop Rent', 'Electricity', 'Gas', 'Maintenance', 'Other Shop Expenses'],
  raw_materials: [
    'Rice',
    'Oil',
    'Ghee',
    'Onions',
    'Flour',
    'Sugar',
    'Spices',
    'Meat & Chicken',
    'Other Ingredients',
  ],
  staff: [
    'Daily Wages',
    'Monthly Salaries',
    'Staff Accommodation / Hotel Rent',
    'Other Staff Expenses',
  ],
  home: ['Home Rent', 'Household Grocery', 'Utility Bills', 'Other Home Expenses'],
  personal: ['Daily Personal Spending', 'Personal Withdrawals', 'Other Personal Expenses'],
};

function getLocalTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'Biryani House',
  tagline: 'Taste Beyond Time',
  ownerName: 'Khubaib Shah',
  phone: '+92 300 4128950',
  address: 'Main Boulevard, Gulberg III, Lahore',
  currency: 'PKR',
  dateFormat: 'DD MMM YYYY',
  openingCash: 0,
  openingBalances: {
    cash: 0,
    bank: 0,
    easypaisa: 0,
    jazzcash: 0,
  },
  referenceDate: getLocalTodayIso(),
  paymentMethods: ['Cash', 'Bank', 'EasyPaisa', 'JazzCash'],
  expenseCategories: DEFAULT_EXPENSE_CATEGORIES,
};
