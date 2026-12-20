import type { ServerResponse } from 'node:http';
import type {
  DateFilterPreset,
  Expense,
  ExpenseClassification,
  ExpenseMainCategory,
} from '../src/types/domain.ts';
import {
  computeAccountBalances,
  formatPKR,
  getClassificationForCategory,
  getDateRangeForPreset,
  getTodayLocalIsoDate,
  isDateInRange,
  sumMoney,
} from '../src/utils/finance.ts';
import {
  ensureSchema,
  getSqlClient,
  insertAuditLog,
  isDatabaseConfigured,
  loadAllTablesAsState,
  mapExpenseRow,
} from './_lib/db.ts';
import {
  type ApiRequest,
  getQueryParams,
  paginateArray,
  parsePageParams,
  readJsonBody,
  sendJson,
} from './_lib/http.ts';

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  if (!isDatabaseConfigured()) {
    sendJson(res, 200, { configured: false });
    return;
  }

  try {
    await ensureSchema();
    const sql = getSqlClient();
    const params = getQueryParams(req);

    if (req.method === 'GET') {
      const state = await loadAllTablesAsState();
      const preset = (params.get('preset') as DateFilterPreset) || 'month';
      const scope = (params.get('scope') || 'all') as 'all' | ExpenseClassification;
      const category = (params.get('category') || 'all') as 'all' | ExpenseMainCategory;
      const search = (params.get('search') || '').trim().toLowerCase();
      const refDate = params.get('referenceDate') || state.settings.referenceDate || getTodayLocalIsoDate();
      const range = getDateRangeForPreset(preset, refDate);

      const filtered = state.expenses.filter((e) => {
        if (!isDateInRange(e.expenseDate, range)) return false;
        if (scope !== 'all' && e.classification !== scope) return false;
        if (category !== 'all' && e.mainCategory !== category) return false;
        if (search) {
          const hit =
            e.description.toLowerCase().includes(search) ||
            e.subCategory.toLowerCase().includes(search) ||
            e.notes.toLowerCase().includes(search) ||
            e.paymentMethod.toLowerCase().includes(search);
          if (!hit) return false;
        }
        return true;
      });

      const business = sumMoney(filtered.filter((e) => e.classification === 'business').map((e) => e.amount));
      const personal = sumMoney(filtered.filter((e) => e.classification === 'personal').map((e) => e.amount));
      const cats: ExpenseMainCategory[] = ['raw_materials', 'shop', 'staff', 'home', 'personal'];
      const byCategory = Object.fromEntries(
        cats.map((cat) => [
          cat,
          sumMoney(filtered.filter((e) => e.mainCategory === cat).map((e) => e.amount)),
        ]),
      );

      const { page, limit } = parsePageParams(params, 10);
      const paged = paginateArray(filtered, page, limit);

      sendJson(res, 200, {
        configured: true,
        items: paged.items,
        pagination: paged.pagination,
        summary: {
          business,
          personal,
          all: business + personal,
          byCategory,
        },
        accountBalances: computeAccountBalances(state),
      });
      return;
    }

    if (req.method === 'POST') {
      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { error: bodyResult.error });
        return;
      }
      const body = bodyResult.data as Record<string, unknown>;
      const expenseDate = String(body.expenseDate || getTodayLocalIsoDate());
      const mainCategory = body.mainCategory as ExpenseMainCategory;
      const subCategory = String(body.subCategory || 'Other').trim().slice(0, 100);
      const amount = Number(body.amount);
      const paymentMethod = String(body.paymentMethod || 'Cash');
      const description = String(body.description || '').trim().slice(0, 300);
      const notes = String(body.notes || '').trim().slice(0, 1000);
      const linkedStaffPaymentId = body.linkedStaffPaymentId ? String(body.linkedStaffPaymentId) : null;

      if (!mainCategory || !Number.isFinite(amount) || amount <= 0 || !description) {
        sendJson(res, 400, { error: 'Category, description, and amount > 0 are required.' });
        return;
      }

      const id = typeof body.id === 'string' && body.id ? body.id : genId('exp');
      const classification = getClassificationForCategory(mainCategory);
      const now = new Date().toISOString();

      await sql`
        INSERT INTO expenses (
          id, expense_date, main_category, sub_category, classification, amount,
          payment_method, description, notes, linked_staff_payment_id, created_at, updated_at
        )
        VALUES (
          ${id}, ${expenseDate}, ${mainCategory}, ${subCategory}, ${classification}, ${amount},
          ${paymentMethod}, ${description}, ${notes}, ${linkedStaffPaymentId}, ${now}, ${now}
        )
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'expense',
        entityId: id,
        action: 'created',
        title: 'Expense Added',
        subtitle: `${subCategory}, ${formatPKR(amount)}`,
      });

      const expense: Expense = {
        id,
        expenseDate,
        mainCategory,
        subCategory,
        classification,
        amount,
        paymentMethod,
        description,
        notes,
        linkedStaffPaymentId,
        createdAt: now,
        updatedAt: now,
      };
      sendJson(res, 201, { configured: true, expense });
      return;
    }

    if (req.method === 'PUT') {
      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { error: bodyResult.error });
        return;
      }
      const body = bodyResult.data as Record<string, unknown>;
      const id = String(body.id || '');
      if (!id) {
        sendJson(res, 400, { error: 'Expense id is required.' });
        return;
      }
      const rows = await sql`SELECT * FROM expenses WHERE id = ${id} LIMIT 1`;
      if (!rows.length) {
        sendJson(res, 404, { error: 'Expense not found.' });
        return;
      }
      const existing = mapExpenseRow(rows[0] as Record<string, unknown>);
      const mainCategory = (body.mainCategory as ExpenseMainCategory) || existing.mainCategory;
      const classification = getClassificationForCategory(mainCategory);
      const expenseDate = String(body.expenseDate ?? existing.expenseDate);
      const subCategory = String(body.subCategory ?? existing.subCategory).trim().slice(0, 100);
      const amount = body.amount !== undefined ? Number(body.amount) : existing.amount;
      const paymentMethod = String(body.paymentMethod ?? existing.paymentMethod);
      const description = String(body.description ?? existing.description).trim().slice(0, 300);
      const notes = String(body.notes ?? existing.notes).trim().slice(0, 1000);
      const now = new Date().toISOString();

      await sql`
        UPDATE expenses
        SET expense_date = ${expenseDate},
            main_category = ${mainCategory},
            sub_category = ${subCategory},
            classification = ${classification},
            amount = ${amount},
            payment_method = ${paymentMethod},
            description = ${description},
            notes = ${notes},
            updated_at = ${now}
        WHERE id = ${id}
      `;
      sendJson(res, 200, { configured: true, id });
      return;
    }

    if (req.method === 'DELETE') {
      const id = params.get('id') || '';
      if (!id) {
        sendJson(res, 400, { error: 'Expense id is required.' });
        return;
      }
      const rows = await sql`SELECT linked_staff_payment_id FROM expenses WHERE id = ${id} LIMIT 1`;
      const linkedSpId = rows[0] ? (rows[0] as { linked_staff_payment_id?: string | null }).linked_staff_payment_id : null;
      await sql`DELETE FROM expenses WHERE id = ${id}`;
      if (linkedSpId) {
        await sql`DELETE FROM staff_payments WHERE id = ${linkedSpId}`;
      }
      sendJson(res, 200, { configured: true, deleted: id });
      return;
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/expenses error:', err);
    sendJson(res, 500, { error: 'Expense operation failed.' });
  }
}
