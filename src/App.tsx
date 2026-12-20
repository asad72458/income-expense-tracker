import React, { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  BookingModal,
  CustomerModal,
  DailySaleModal,
  ExpenseModal,
  RecordPaymentModal,
} from './components/QuickModals';
import { StoreProvider } from './context/StoreContext';
import { BookingsPage } from './pages/BookingsPage';
import { CustomersPage } from './pages/CustomersPage';
import { DailySalesPage } from './pages/DailySalesPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StaffPage } from './pages/StaffPage';
import type {
  Booking,
  Customer,
  DailySale,
  Expense,
  ExpenseMainCategory,
  NavSection,
} from './types/domain';

const BiryaniHouseApp: React.FC = () => {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [highlightedBookingId, setHighlightedBookingId] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeSection, selectedCustomerId]);

  // Global Quick Modals State
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<DailySale | null>(null);

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [bookingCustomer, setBookingCustomer] = useState<Customer | null>(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentBookingId, setPaymentBookingId] = useState<string | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [defaultExpenseCategory, setDefaultExpenseCategory] =
    useState<ExpenseMainCategory>('raw_materials');

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const openAddSale = () => {
    setEditingSale(null);
    setSaleModalOpen(true);
  };

  const openEditSale = (sale: DailySale) => {
    setEditingSale(sale);
    setSaleModalOpen(true);
  };

  const openAddBooking = (customer: Customer | null = null) => {
    setEditingBooking(null);
    setBookingCustomer(customer);
    setBookingModalOpen(true);
  };

  const openEditBooking = (booking: Booking) => {
    setEditingBooking(booking);
    setBookingCustomer(null);
    setBookingModalOpen(true);
  };

  const openRecordPayment = (bookingId?: string) => {
    setPaymentBookingId(bookingId || null);
    setPaymentModalOpen(true);
  };

  const openAddExpense = (cat: ExpenseMainCategory = 'raw_materials') => {
    setEditingExpense(null);
    setDefaultExpenseCategory(cat);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setDefaultExpenseCategory(expense.mainCategory);
    setExpenseModalOpen(true);
  };

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setCustomerModalOpen(true);
  };

  const openEditCustomer = (customer: Customer) => {
    setEditingCustomer(customer);
    setCustomerModalOpen(true);
  };

  const handleNavigate = (section: NavSection) => {
    setActiveSection(section);
    if (section !== 'customers') setSelectedCustomerId(null);
    if (section !== 'bookings') setHighlightedBookingId(null);
  };

  return (
    <AppShell
      activeSection={activeSection}
      onNavigate={handleNavigate}
      onSelectCustomerFromSearch={(custId) => {
        setSelectedCustomerId(custId);
        setActiveSection('customers');
      }}
      onSelectBookingFromSearch={(bkId) => {
        setHighlightedBookingId(bkId);
        setActiveSection('bookings');
      }}
      onQuickAddSale={openAddSale}
      onQuickAddBooking={() => openAddBooking(null)}
      onQuickAddExpense={() => openAddExpense('raw_materials')}
      onQuickRecordPayment={() => openRecordPayment()}
      onQuickAddCustomer={openAddCustomer}
    >
      {activeSection === 'dashboard' && (
        <DashboardPage
          onNavigate={handleNavigate}
          onOpenAddSale={openAddSale}
          onOpenAddBooking={() => openAddBooking(null)}
          onOpenAddExpense={() => openAddExpense('raw_materials')}
          onOpenAddCustomer={openAddCustomer}
          onOpenRecordPayment={openRecordPayment}
        />
      )}

      {activeSection === 'bookings' && (
        <BookingsPage
          onOpenNewBooking={() => openAddBooking(null)}
          onEditBooking={openEditBooking}
          onRecordPayment={(bkId) => openRecordPayment(bkId)}
          highlightedBookingId={highlightedBookingId}
        />
      )}

      {activeSection === 'customers' && (
        <CustomersPage
          selectedCustomerId={selectedCustomerId}
          onSelectCustomer={setSelectedCustomerId}
          onOpenAddCustomer={openAddCustomer}
          onEditCustomer={openEditCustomer}
          onCreateBookingForCustomer={(c) => openAddBooking(c)}
          onRecordPayment={(bkId) => openRecordPayment(bkId)}
        />
      )}

      {activeSection === 'sales' && (
        <DailySalesPage onOpenAddSale={openAddSale} onEditSale={openEditSale} />
      )}

      {activeSection === 'expenses' && (
        <ExpensesPage onOpenAddExpense={openAddExpense} onEditExpense={openEditExpense} />
      )}

      {activeSection === 'staff' && (
        <StaffPage onOpenAccommodationExpense={() => openAddExpense('staff')} />
      )}

      {activeSection === 'reports' && (
        <ReportsPage
          onOpenCustomerLedger={(custId) => {
            setSelectedCustomerId(custId);
            setActiveSection('customers');
          }}
        />
      )}

      {activeSection === 'settings' && <SettingsPage />}

      {/* Global Reusable Modals */}
      <DailySaleModal
        open={saleModalOpen}
        onClose={() => setSaleModalOpen(false)}
        editingSale={editingSale}
      />
      <BookingModal
        open={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        editingBooking={editingBooking}
        preselectedCustomer={bookingCustomer}
      />
      <RecordPaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        preselectedBookingId={paymentBookingId}
      />
      <ExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        editingExpense={editingExpense}
        defaultCategory={defaultExpenseCategory}
      />
      <CustomerModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        editingCustomer={editingCustomer}
      />
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <BiryaniHouseApp />
      </StoreProvider>
    </ErrorBoundary>
  );
}
