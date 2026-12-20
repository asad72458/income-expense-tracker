import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Home,
  LayoutDashboard,
  LayoutGrid,
  Plus,
  Search,
  Settings,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Modal } from './Modal';
import { useStore } from '../context/StoreContext';
import type { NavSection } from '../types/domain';
import { useCachedApi } from '../utils/apiCache';
import {
  type BookingAlertItem,
  computeBookingAlerts,
  computeFinancialMetrics,
  formatBookingOrderLabel,
  formatDisplayDate,
  formatPKR,
  formatShortDate,
} from '../utils/finance';

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onSelectCustomerFromSearch: (customerId: string) => void;
  onSelectBookingFromSearch: (bookingId: string) => void;
  onQuickAddSale?: () => void;
  onQuickAddBooking?: () => void;
  onQuickAddExpense?: () => void;
  onQuickRecordPayment?: () => void;
  onQuickAddCustomer?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'bookings', label: 'Bookings', icon: CalendarDays },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'sales', label: 'Daily Sales', icon: TrendingUp },
  { id: 'expenses', label: 'Expenses', icon: Wallet },
  { id: 'staff', label: 'Staff', icon: UserCheck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MOBILE_PAGE_TITLES: Record<NavSection, string> = {
  dashboard: 'Home',
  bookings: 'Bookings',
  customers: 'Customers',
  sales: 'Daily Sales',
  expenses: 'Expenses',
  staff: 'Staff',
  reports: 'Reports',
  settings: 'Settings',
};

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onNavigate,
  onSelectCustomerFromSearch,
  onSelectBookingFromSearch,
  onQuickAddSale,
  onQuickAddBooking,
  onQuickAddExpense,
  onQuickRecordPayment,
  onQuickAddCustomer,
  children,
}) => {
  const { state, apiConfigured, dataVersion, toast, clearToast } = useStore();
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [mobileQuickOpen, setMobileQuickOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileNotifOpen, setMobileNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const shellDashUrl = `/api/dashboard?preset=today&expensePeriod=month&referenceDate=${encodeURIComponent(state.settings.referenceDate)}`;
  const { data: shellDash } = useCachedApi<{
    configured?: boolean;
    todayProfit?: number;
    alerts?: BookingAlertItem[];
  }>(shellDashUrl, dataVersion, apiConfigured);

  const todayMetrics = useMemo(() => {
    const local = computeFinancialMetrics(state, {
      start: state.settings.referenceDate,
      end: state.settings.referenceDate,
    });
    if (shellDash && typeof shellDash.todayProfit === 'number') {
      return { ...local, businessOperatingProfit: shellDash.todayProfit };
    }
    return local;
  }, [state, shellDash]);

  const alerts = useMemo(
    () =>
      shellDash?.alerts ??
      computeBookingAlerts(
        state.bookings,
        state.bookingPayments,
        state.settings.referenceDate,
      ).slice(0, 10),
    [shellDash, state.bookings, state.bookingPayments, state.settings.referenceDate],
  );

  const alertDotColor = (severity: 'urgent' | 'warning' | 'info') => {
    if (severity === 'urgent') return 'bg-[#DC2626]';
    if (severity === 'warning') return 'bg-[#D97706]';
    return 'bg-[#2563EB]';
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { customers: [], bookings: [] };
    const matchedCustomers = state.customers
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q),
      )
      .slice(0, 5);
    const matchedBookings = state.bookings
      .filter(
        (b) =>
          b.customerName.toLowerCase().includes(q) ||
          b.customerPhone.toLowerCase().includes(q) ||
          (b.orderTitle || '').toLowerCase().includes(q) ||
          b.eventDate.includes(q) ||
          b.notes.toLowerCase().includes(q),
      )
      .slice(0, 5);
    return { customers: matchedCustomers, bookings: matchedBookings };
  }, [searchQuery, state.customers, state.bookings]);

  const ownerDisplayName = state.settings.ownerName || 'Khubaib Shah';
  const initials = ownerDisplayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const formattedToday = formatDisplayDate(state.settings.referenceDate, state.settings.dateFormat);

  const isMoreSectionActive =
    activeSection === 'customers' ||
    activeSection === 'sales' ||
    activeSection === 'staff' ||
    activeSection === 'reports' ||
    activeSection === 'settings';

  const quickActions = [
    {
      id: 'sale',
      label: 'Add Sale',
      icon: TrendingUp,
      onClick: () => onQuickAddSale?.(),
    },
    {
      id: 'booking',
      label: 'New Booking',
      icon: CalendarDays,
      onClick: () => onQuickAddBooking?.(),
    },
    {
      id: 'expense',
      label: 'Add Expense',
      icon: Wallet,
      onClick: () => onQuickAddExpense?.(),
    },
    {
      id: 'payment',
      label: 'Payment',
      icon: CreditCard,
      onClick: () => onQuickRecordPayment?.(),
    },
    {
      id: 'customer',
      label: 'Add Customer',
      icon: UserPlus,
      onClick: () => onQuickAddCustomer?.(),
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: BarChart3,
      onClick: () => onNavigate('reports'),
    },
  ];

  const mobileContextualAdd = useMemo(() => {
    switch (activeSection) {
      case 'bookings':
        return { label: 'New Booking', onClick: () => onQuickAddBooking?.() };
      case 'customers':
        return { label: 'Add Customer', onClick: () => onQuickAddCustomer?.() };
      case 'sales':
        return { label: 'Add Sale', onClick: () => onQuickAddSale?.() };
      case 'expenses':
        return { label: 'Add Expense', onClick: () => onQuickAddExpense?.() };
      default:
        return null;
    }
  }, [activeSection, onQuickAddBooking, onQuickAddCustomer, onQuickAddSale, onQuickAddExpense]);

  const moreNavItems: Array<{
    id: NavSection;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'sales', label: 'Daily Sales', icon: TrendingUp },
    { id: 'staff', label: 'Staff', icon: UserCheck },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0]">
      {/* Minimal Date Header */}
      <div className="px-5 h-16 flex items-center border-b border-[#F1F5F9]">
        <span className="text-[15px] font-bold tracking-tight text-[#1E293B]">
          {formattedToday}
        </span>
      </div>

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[10px] text-sm transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                  : 'text-[#475569] font-medium hover:bg-[#F8FAFC] hover:text-[#1E293B]'
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#2563EB]' : 'text-[#64748B]'}`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Today's Profit Card */}
      <div className="px-3.5 pb-5 pt-2">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="w-full text-left rounded-[12px] bg-[#F0FDF4] hover:bg-[#DCFCE7]/70 border border-[#BBF7D0] p-4 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#15803D]">Today&apos;s Profit</span>
            <ArrowUpRight className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
          </div>
          <p
            className={`font-mono-num text-[17px] font-bold mt-1.5 whitespace-nowrap ${
              todayMetrics.businessOperatingProfit < 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
            }`}
          >
            {formatPKR(todayMetrics.businessOperatingProfit)}
          </p>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#1E293B] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[236px] shrink-0 fixed inset-y-0 left-0 z-30">
        {renderSidebarContent()}
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[236px]">
        {/* Mobile Top Bar (< lg) — Clean Date Only on Home, Page Title on Inner Pages */}
        <header className="lg:hidden sticky top-0 z-20 h-[52px] bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 flex items-center justify-between gap-2 pt-safe">
          <h1 className="text-[17px] font-bold tracking-tight text-[#1E293B] truncate">
            {activeSection === 'dashboard' ? formattedToday : MOBILE_PAGE_TITLES[activeSection]}
          </h1>

          {/* Compact Top-Right Action Icons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label="Search"
              onClick={() => setMobileSearchOpen(true)}
              className="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#475569] active:scale-95 transition-transform"
            >
              <Search className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              aria-label="Reminders"
              onClick={() => setMobileNotifOpen(true)}
              className="relative w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#475569] active:scale-95 transition-transform"
            >
              <Bell className="w-[17px] h-[17px]" />
              {alerts.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#DC2626] text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white">
                  {alerts.length}
                </span>
              )}
            </button>

            {mobileContextualAdd ? (
              <button
                type="button"
                aria-label={mobileContextualAdd.label}
                onClick={mobileContextualAdd.onClick}
                className="w-9 h-9 rounded-full bg-[#2563EB] text-white flex items-center justify-center active:scale-95 transition-transform"
              >
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.4} />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Settings"
                onClick={() => onNavigate('settings')}
                className="w-9 h-9 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] text-[11px] font-bold flex items-center justify-center active:scale-95 transition-transform"
              >
                {initials}
              </button>
            )}
          </div>
        </header>

        {/* Desktop Top Bar (lg+) */}
        <header className="hidden lg:flex sticky top-0 z-20 h-16 bg-white border-b border-[#E2E8F0] px-8 items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search customers and bookings"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Search customers, bookings..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-[10px] text-[#1E293B] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none transition-colors"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-[12px] border border-[#E2E8F0] py-2 z-40 max-h-80 overflow-y-auto">
                  {searchResults.customers.length === 0 && searchResults.bookings.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-[#64748B]">
                      Nothing found for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    <>
                      {searchResults.customers.length > 0 && (
                        <div className="px-3 py-1">
                          <p className="px-2 pb-1 text-[11px] font-semibold text-[#64748B]">
                            Customers
                          </p>
                          {searchResults.customers.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={() => {
                                onSelectCustomerFromSearch(c.id);
                                setSearchQuery('');
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F8FAFC] flex items-center justify-between gap-2"
                            >
                              <span className="text-sm font-medium text-[#1E293B] truncate">
                                {c.fullName}
                              </span>
                              <span className="text-xs text-[#64748B] shrink-0">{c.phone}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.bookings.length > 0 && (
                        <div className="px-3 py-1 border-t border-[#F1F5F9] mt-1 pt-2">
                          <p className="px-2 pb-1 text-[11px] font-semibold text-[#64748B]">
                            Bookings
                          </p>
                          {searchResults.bookings.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onMouseDown={() => {
                                onSelectBookingFromSearch(b.id);
                                setSearchQuery('');
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F8FAFC] flex items-center justify-between gap-2"
                            >
                              <span className="text-sm font-medium text-[#1E293B] truncate">
                                {b.customerName} · {formatBookingOrderLabel(b)}
                              </span>
                              <span className="text-xs text-[#64748B] shrink-0 tabular-nums">
                                {formatShortDate(b.eventDate)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Quick Add + Alerts + Profile */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                aria-expanded={quickMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setQuickMenuOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Quick Add
                <ChevronDown className="w-3.5 h-3.5 opacity-85" />
              </button>

              {quickMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setQuickMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-2 w-52 bg-white rounded-[12px] border border-[#E2E8F0] p-1.5 z-40 space-y-0.5"
                  >
                    {quickActions.slice(0, 5).map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setQuickMenuOpen(false);
                            action.onClick();
                          }}
                          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-[8px] hover:bg-[#F8FAFC] text-left transition-colors"
                        >
                          <span className="w-7 h-7 rounded-[8px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-sm font-medium text-[#1E293B]">{action.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Reminders"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                  setQuickMenuOpen(false);
                }}
                className="relative w-10 h-10 rounded-[10px] flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC] transition-colors"
              >
                <Bell className="w-5 h-5" />
                {alerts.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 top-full mt-2 w-72 max-w-[90vw] bg-white rounded-[12px] border border-[#E2E8F0] z-40">
                    <div className="px-4 py-3 border-b border-[#F1F5F9] flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1E293B]">Reminders</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-[#64748B] hover:text-[#1E293B]"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9]">
                      {alerts.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                          No pending reminders.
                        </p>
                      ) : (
                        alerts.map((al) => (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => {
                              onSelectBookingFromSearch(al.bookingId);
                              setNotifOpen(false);
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] transition-colors flex items-start gap-2.5"
                          >
                            <span
                              className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${alertDotColor(al.severity)}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#1E293B]">{al.title}</p>
                              <p className="text-xs text-[#64748B] mt-0.5">{al.detail}</p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Account menu"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                  setQuickMenuOpen(false);
                }}
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 rounded-[10px] hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] text-xs font-bold flex items-center justify-center">
                  {initials}
                </div>
                <span className="text-sm font-medium text-[#1E293B] whitespace-nowrap">
                  {ownerDisplayName}
                </span>
                <ChevronDown className="w-4 h-4 text-[#64748B]" />
              </button>

              {profileOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-[12px] border border-[#E2E8F0] py-1.5 z-40">
                    <div className="p-1.5 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onNavigate('reports');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1E293B] transition-colors"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        Reports
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onNavigate('settings');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1E293B] transition-colors"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        Settings
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 pt-3 lg:pt-6 pb-[104px] lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-[58px] px-1">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            aria-current={activeSection === 'dashboard' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 h-full active:scale-95 transition-transform ${
              activeSection === 'dashboard' ? 'text-[#2563EB]' : 'text-[#64748B]'
            }`}
          >
            <Home
              className="w-[21px] h-[21px]"
              strokeWidth={activeSection === 'dashboard' ? 2.4 : 1.8}
            />
            <span className="text-[10px] font-semibold leading-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            aria-current={activeSection === 'bookings' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 h-full active:scale-95 transition-transform ${
              activeSection === 'bookings' ? 'text-[#2563EB]' : 'text-[#64748B]'
            }`}
          >
            <CalendarDays
              className="w-[21px] h-[21px]"
              strokeWidth={activeSection === 'bookings' ? 2.4 : 1.8}
            />
            <span className="text-[10px] font-semibold leading-tight">Bookings</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              aria-label="Quick Actions"
              onClick={() => setMobileQuickOpen(true)}
              className="w-12 h-9 rounded-full bg-[#2563EB] active:scale-95 text-white flex items-center justify-center transition-transform"
            >
              <Plus className="w-5 h-5" strokeWidth={2.5} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            aria-current={activeSection === 'expenses' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 h-full active:scale-95 transition-transform ${
              activeSection === 'expenses' ? 'text-[#2563EB]' : 'text-[#64748B]'
            }`}
          >
            <Wallet
              className="w-[21px] h-[21px]"
              strokeWidth={activeSection === 'expenses' ? 2.4 : 1.8}
            />
            <span className="text-[10px] font-semibold leading-tight">Expenses</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreSheetOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 h-full active:scale-95 transition-transform ${
              isMoreSectionActive ? 'text-[#2563EB]' : 'text-[#64748B]'
            }`}
          >
            <LayoutGrid
              className="w-[21px] h-[21px]"
              strokeWidth={isMoreSectionActive ? 2.4 : 1.8}
            />
            <span className="text-[10px] font-semibold leading-tight">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Menu Bottom Sheet */}
      <Modal
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="More"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3.5">
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              onNavigate('reports');
            }}
            className="w-full text-left rounded-[14px] bg-[#F0FDF4] border border-[#BBF7D0] p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
          >
            <div>
              <p className="text-xs font-semibold text-[#15803D]">Today&apos;s Profit</p>
              <p
                className={`font-mono-num text-[21px] font-extrabold mt-0.5 whitespace-nowrap ${
                  todayMetrics.businessOperatingProfit < 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
                }`}
              >
                {formatPKR(todayMetrics.businessOperatingProfit)}
              </p>
            </div>
            <span className="w-9 h-9 rounded-full bg-white border border-[#BBF7D0] flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4 text-[#16A34A]" />
            </span>
          </button>

          <div className="bg-white rounded-[14px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {moreNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMoreSheetOpen(false);
                    onNavigate(item.id);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-[#F8FAFC] transition-colors ${
                    isActive ? 'bg-[#EFF6FF]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-[#2563EB] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </span>
                    <span className="text-[14px] font-semibold text-[#1E293B] truncate">
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Mobile Search Sheet */}
      <Modal
        open={mobileSearchOpen}
        onClose={() => {
          setMobileSearchOpen(false);
          setSearchQuery('');
        }}
        title="Search"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name, phone, or date..."
              className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[10px] text-[#1E293B] placeholder:text-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {searchQuery.trim().length === 0 ? (
            <p className="py-5 text-center text-xs text-[#64748B]">
              Search customers or bookings.
            </p>
          ) : searchResults.customers.length === 0 && searchResults.bookings.length === 0 ? (
            <p className="py-5 text-center text-xs text-[#64748B]">
              Nothing found for &ldquo;{searchQuery}&rdquo;.
            </p>
          ) : (
            <div className="space-y-3">
              {searchResults.customers.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-[#64748B] mb-1.5 px-1">Customers</p>
                  <div className="bg-white rounded-[14px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
                    {searchResults.customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onSelectCustomerFromSearch(c.id);
                          setSearchQuery('');
                          setMobileSearchOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-3 bg-white active:bg-[#F8FAFC] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1E293B] truncate">
                            {c.fullName}
                          </p>
                          <p className="text-xs text-[#64748B] truncate">{c.phone}</p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.bookings.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-[#64748B] mb-1.5 px-1">Bookings</p>
                  <div className="bg-white rounded-[14px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
                    {searchResults.bookings.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onSelectBookingFromSearch(b.id);
                          setSearchQuery('');
                          setMobileSearchOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-3 bg-white active:bg-[#F8FAFC] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1E293B] truncate">
                            {b.customerName}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {formatBookingOrderLabel(b)} · {formatShortDate(b.eventDate)}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Mobile Reminders Sheet */}
      <Modal
        open={mobileNotifOpen}
        onClose={() => setMobileNotifOpen(false)}
        title="Reminders"
        maxWidthClass="max-w-md"
      >
        {alerts.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#64748B]">No pending reminders.</p>
        ) : (
          <div className="bg-white rounded-[14px] border border-[#E2E8F0] divide-y divide-[#F1F5F9] overflow-hidden">
            {alerts.map((al) => (
              <button
                key={al.id}
                type="button"
                onClick={() => {
                  onSelectBookingFromSearch(al.bookingId);
                  setMobileNotifOpen(false);
                }}
                className="w-full text-left px-4 py-3.5 bg-white active:bg-[#F8FAFC] flex items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${alertDotColor(al.severity)}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1E293B] truncate">{al.title}</p>
                    <p className="text-xs text-[#64748B] mt-0.5 truncate">{al.detail}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* Mobile Quick Actions Sheet */}
      <Modal
        open={mobileQuickOpen}
        onClose={() => setMobileQuickOpen(false)}
        title="Quick Actions"
        maxWidthClass="max-w-md"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  setMobileQuickOpen(false);
                  action.onClick();
                }}
                className="rounded-[14px] bg-[#F8FAFC] hover:bg-[#EFF6FF] border border-[#E2E8F0] p-3.5 flex flex-col items-center justify-center gap-2 text-center active:scale-95 transition-transform"
              >
                <span className="w-10 h-10 rounded-[12px] bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[13px] font-semibold text-[#1E293B]">{action.label}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Live Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-[72px] lg:bottom-5 right-3.5 lg:right-5 left-3.5 sm:left-auto z-40 flex items-center gap-3 px-4 py-3 rounded-[12px] text-sm font-medium sm:max-w-sm ${
            toast.type === 'error'
              ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]'
              : toast.type === 'info'
                ? 'bg-white border border-[#E2E8F0] text-[#1E293B]'
                : 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D]'
          }`}
        >
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss message"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
