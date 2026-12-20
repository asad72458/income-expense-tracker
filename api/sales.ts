import type { ServerResponse } from 'node:http';
import type { DailySale, DateFilterPreset } from '../src/types/domain.ts';
import {
  formatPKR,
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
  mapDailySaleRow,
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
      const rows = await sql`SELECT * FROM daily_sales ORDER BY sale_date DESC, created_at DESC`;
      const allSales = (rows as Record<string, unknown>[]).map(mapDailySaleRow);

      const preset = (params.get('preset') as DateFilterPreset) || 'month';
      const refDate = params.get('referenceDate') || getTodayLocalIsoDate();
      const customStart = params.get('start') || undefined;
      const customEnd = params.get('end') || undefined;
      const range = getDateRangeForPreset(preset, refDate, customStart, customEnd);

      const filtered = allSales.filter((s) => isDateInRange(s.saleDate, range));
      const totalSales = sumMoney(filtered.map((s) => s.totalAmount));
      const averageSale = filtered.length > 0 ? totalSales / filtered.length : 0;
      const highestSale = filtered.length > 0 ? Math.max(...filtered.map((s) => s.totalAmount)) : 0;

      const { page, limit } = parsePageParams(params, 10);
      const paged = paginateArray(filtered, page, limit);

      sendJson(res, 200, {
        configured: true,
        items: paged.items,
        pagination: paged.pagination,
        summary: {
          count: filtered.length,
          totalSales,
          averageSale,
          highestSale,
        },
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
      const saleDate = String(body.saleDate || '');
      const totalAmount = Number(body.totalAmount);
      const allowDuplicate = Boolean(body.allowDuplicate);
      const notes = String(body.notes || '').trim().slice(0, 1000);
      const bd = body.paymentBreakdown as DailySale['paymentBreakdown'] | undefined;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(saleDate) || !Number.isFinite(totalAmount) || totalAmount <= 0) {
        sendJson(res, 400, { error: 'Valid saleDate and totalAmount > 0 are required.' });
        return;
      }

      if (!allowDuplicate) {
        const dup = await sql`SELECT id FROM daily_sales WHERE sale_date = ${saleDate} LIMIT 1`;
        if (dup.length) {
          sendJson(res, 409, {
            error: `A daily sale already exists for ${saleDate}. Edit the existing entry or allow an additional entry.`,
          });
          return;
        }
      }

      const id = typeof body.id === 'string' && body.id ? body.id : genId('sale');
      const now = new Date().toISOString();
      const hasBreakdown = Boolean(bd);
      const cashAmt = bd ? Number(bd.cash) || 0 : totalAmount;
      const bankAmt = bd ? Number(bd.bank) || 0 : 0;
      const epAmt = bd ? Number(bd.easypaisa) || 0 : 0;
      const jcAmt = bd ? (Number(bd.jazzcash) || 0) + (Number(bd.wallet) || 0) : 0;

      if (cashAmt < 0 || bankAmt < 0 || epAmt < 0 || jcAmt < 0) {
        sendJson(res, 400, { error: 'Payment split amounts cannot be negative.' });
        return;
      }

      await sql`
        INSERT INTO daily_sales (
          id, sale_date, total_amount, cash_amount, bank_amount, easypaisa_amount, jazzcash_amount,
          has_breakdown, notes, audit_history, created_at, updated_at
        )
        VALUES (
          ${id}, ${saleDate}, ${totalAmount}, ${cashAmt}, ${bankAmt}, ${epAmt}, ${jcAmt},
          ${hasBreakdown}, ${notes}, '[]'::jsonb, ${now}, ${now}
        )
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'sale',
        entityId: id,
        action: 'created',
        title: 'Daily Sale Added',
        subtitle: `${saleDate}, ${formatPKR(totalAmount)}`,
      });

      const sale: DailySale = {
        id,
        saleDate,
        totalAmount,
        paymentBreakdown: hasBreakdown
          ? { cash: cashAmt, bank: bankAmt, easypaisa: epAmt, jazzcash: jcAmt }
          : undefined,
        notes,
        auditHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      sendJson(res, 201, { configured: true, sale });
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
        sendJson(res, 400, { error: 'Sale id is required.' });
        return;
      }

      const rows = await sql`SELECT * FROM daily_sales WHERE id = ${id} LIMIT 1`;
      if (!rows.length) {
        sendJson(res, 404, { error: 'Daily sale not found.' });
        return;
      }
      const existing = mapDailySaleRow(rows[0] as Record<string, unknown>);
      const saleDate = String(body.saleDate || existing.saleDate);
      const totalAmount = Number(body.totalAmount);
      const notes = String(body.notes ?? existing.notes).trim().slice(0, 1000);
      const editReason = String(body.editReason || '').trim() || 'Manual correction';
      const bd = body.paymentBreakdown as DailySale['paymentBreakdown'] | undefined;
      const now = new Date().toISOString();

      const nextHistory =
        existing.totalAmount !== totalAmount
          ? [
              { editedAt: now, previousAmount: existing.totalAmount, newAmount: totalAmount, reason: editReason },
              ...existing.auditHistory,
            ].slice(0, 50)
          : existing.auditHistory;

      const hasBreakdown = Boolean(bd);
      const cashAmt = bd ? Number(bd.cash) || 0 : totalAmount;
      const bankAmt = bd ? Number(bd.bank) || 0 : 0;
      const epAmt = bd ? Number(bd.easypaisa) || 0 : 0;
      const jcAmt = bd ? (Number(bd.jazzcash) || 0) + (Number(bd.wallet) || 0) : 0;

      await sql`
        UPDATE daily_sales
        SET sale_date = ${saleDate},
            total_amount = ${totalAmount},
            cash_amount = ${cashAmt},
            bank_amount = ${bankAmt},
            easypaisa_amount = ${epAmt},
            jazzcash_amount = ${jcAmt},
            has_breakdown = ${hasBreakdown},
            notes = ${notes},
            audit_history = ${JSON.stringify(nextHistory)}::jsonb,
            updated_at = ${now}
        WHERE id = ${id}
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'sale',
        entityId: id,
        action: 'updated',
        title: 'Sale Updated',
        subtitle: `${saleDate}: ${formatPKR(existing.totalAmount)} to ${formatPKR(totalAmount)}`,
      });

      sendJson(res, 200, { configured: true, id });
      return;
    }

    if (req.method === 'DELETE') {
      const id = params.get('id') || '';
      if (!id) {
        sendJson(res, 400, { error: 'Sale id is required.' });
        return;
      }
      await sql`DELETE FROM daily_sales WHERE id = ${id}`;
      sendJson(res, 200, { configured: true, deleted: id });
      return;
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/sales error:', err);
    sendJson(res, 500, { error: 'Daily sale operation failed.' });
  }
}
