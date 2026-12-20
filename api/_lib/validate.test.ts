import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyState, createSeedState } from '../../src/data/seedData.ts';
import { sanitizeWorkspaceKey, validateWorkspaceState } from './validate.ts';

test('validateWorkspaceState accepts a valid Biryani House workspace state', () => {
  const seed = createSeedState();
  const result = validateWorkspaceState(seed);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.state.settings.businessName, 'Biryani House');
    assert.equal(result.state.settings.currency, 'PKR');
    assert.equal(result.state.bookings.length, seed.bookings.length);
  }
});

test('createEmptyState clears all records and balances to zero and passes validation', () => {
  const seed = createSeedState();
  const empty = createEmptyState(seed.settings);
  const result = validateWorkspaceState(empty);
  assert.equal(result.ok, true);
  assert.equal(empty.settings.openingCash, 0);
  assert.deepEqual(empty.settings.openingBalances, {
    cash: 0,
    bank: 0,
    easypaisa: 0,
    jazzcash: 0,
  });
  assert.equal(empty.customers.length, 0);
  assert.equal(empty.bookings.length, 0);
  assert.equal(empty.bookingPayments.length, 0);
  assert.equal(empty.dailySales.length, 0);
  assert.equal(empty.expenses.length, 0);
  assert.equal(empty.staff.length, 0);
  assert.equal(empty.staffAttendance.length, 0);
  assert.equal(empty.staffPayments.length, 0);
  assert.equal(empty.auditLogs.length, 0);
});

test('validateWorkspaceState rejects malformed payloads and negative financial amounts', () => {
  assert.equal(validateWorkspaceState(null).ok, false);
  assert.equal(validateWorkspaceState([]).ok, false);

  const negativeExpenseState = createSeedState();
  negativeExpenseState.expenses[0] = {
    ...negativeExpenseState.expenses[0],
    amount: -500,
  };
  const negRes = validateWorkspaceState(negativeExpenseState);
  assert.equal(negRes.ok, false);

  const badDateState = createSeedState();
  badDateState.dailySales[0] = {
    ...badDateState.dailySales[0],
    saleDate: '16-12-2026',
  };
  const dateRes = validateWorkspaceState(badDateState);
  assert.equal(dateRes.ok, false);

  const badCurrencyState = createSeedState();
  (badCurrencyState.settings as unknown as { currency: string }).currency = 'USD';
  assert.equal(validateWorkspaceState(badCurrencyState).ok, false);

  const badSplitState = createSeedState();
  badSplitState.dailySales[0] = {
    ...badSplitState.dailySales[0],
    paymentBreakdown: { cash: -100, bank: 500 },
  };
  assert.equal(validateWorkspaceState(badSplitState).ok, false);

  const badDueDateState = createSeedState();
  badDueDateState.bookings[0] = {
    ...badDueDateState.bookings[0],
    paymentDueDate: 'not-a-date',
  };
  assert.equal(validateWorkspaceState(badDueDateState).ok, false);
});

test('sanitizeWorkspaceKey allows safe keys and falls back to default for unsafe input', () => {
  assert.equal(sanitizeWorkspaceKey('main_shop-1'), 'main_shop-1');
  assert.equal(sanitizeWorkspaceKey('  MainShop  '), 'mainshop');
  assert.equal(sanitizeWorkspaceKey('../drop;table'), 'default');
  assert.equal(sanitizeWorkspaceKey(undefined), 'default');
});
