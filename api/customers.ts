import type { ServerResponse } from 'node:http';
import type { Customer } from '../src/types/domain.ts';
import { computeBookingFinancials, computeCustomerLedger } from '../src/utils/finance.ts';
import {
  ensureSchema,
  getSqlClient,
  insertAuditLog,
  isDatabaseConfigured,
  mapBookingPaymentRow,
  mapBookingRow,
  mapCustomerRow,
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
      const id = params.get('id');
      if (id) {
        const [cRows, bRows, pRows] = await Promise.all([
          sql`SELECT * FROM customers WHERE id = ${id} LIMIT 1`,
          sql`SELECT * FROM bookings WHERE customer_id = ${id} ORDER BY event_date DESC`,
          sql`SELECT * FROM booking_payments WHERE customer_id = ${id} ORDER BY payment_date ASC`,
        ]);
        if (!cRows.length) {
          sendJson(res, 404, { error: 'Customer not found.' });
          return;
        }
        const customer = mapCustomerRow(cRows[0] as Record<string, unknown>);
        const bookings = (bRows as Record<string, unknown>[]).map(mapBookingRow);
        const payments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);
        const summary = computeCustomerLedger(customer, bookings, payments);
        const bookingsWithFin = bookings.map((b) => ({
          booking: b,
          financials: computeBookingFinancials(b, payments),
        }));
        sendJson(res, 200, { configured: true, summary, bookings: bookingsWithFin });
        return;
      }

      const [cRows, bRows, pRows] = await Promise.all([
        sql`SELECT * FROM customers ORDER BY created_at DESC`,
        sql`SELECT * FROM bookings`,
        sql`SELECT * FROM booking_payments`,
      ]);
      const customers = (cRows as Record<string, unknown>[]).map(mapCustomerRow);
      const bookings = (bRows as Record<string, unknown>[]).map(mapBookingRow);
      const payments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);

      const allSummaries = customers.map((c) => {
        const full = computeCustomerLedger(c, bookings, payments);
        // Strip heavy ledger rows from list payload
        return {
          customer: full.customer,
          totalBookings: full.totalBookings,
          activeBookings: full.activeBookings,
          totalBookingValue: full.totalBookingValue,
          totalPaymentsReceived: full.totalPaymentsReceived,
          outstandingBalance: full.outstandingBalance,
          lastBookingDate: full.lastBookingDate,
        };
      });

      const unpaidCount = allSummaries.filter((s) => s.outstandingBalance > 0).length;
      const search = (params.get('search') || '').trim().toLowerCase();
      const onlyOutstanding = params.get('onlyOutstanding') === 'true';

      const filtered = allSummaries
        .filter((s) => {
          if (onlyOutstanding && s.outstandingBalance <= 0) return false;
          if (!search) return true;
          return (
            s.customer.fullName.toLowerCase().includes(search) ||
            s.customer.phone.toLowerCase().includes(search) ||
            s.customer.address.toLowerCase().includes(search)
          );
        })
        .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

      const { page, limit } = parsePageParams(params, 10);
      const paged = paginateArray(filtered, page, limit);

      sendJson(res, 200, {
        configured: true,
        items: paged.items,
        pagination: paged.pagination,
        counts: { total: allSummaries.length, unpaid: unpaidCount },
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
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const phone = String(body.phone || '').trim().slice(0, 40);
      const address = String(body.address || '').trim().slice(0, 300);
      const notes = String(body.notes || '').trim().slice(0, 1000);

      if (!fullName || !phone) {
        sendJson(res, 400, { error: 'Full name and phone are required.' });
        return;
      }

      const id = typeof body.id === 'string' && body.id ? body.id : genId('cust');
      const now = new Date().toISOString();

      await sql`
        INSERT INTO customers (id, full_name, phone, address, notes, created_at, updated_at)
        VALUES (${id}, ${fullName}, ${phone}, ${address}, ${notes}, ${now}, ${now})
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'customer',
        entityId: id,
        action: 'created',
        title: 'Customer Added',
        subtitle: `${fullName}, ${phone}`,
      });

      const customer: Customer = { id, fullName, phone, address, notes, createdAt: now, updatedAt: now };
      sendJson(res, 201, { configured: true, customer });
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
        sendJson(res, 400, { error: 'Customer id is required.' });
        return;
      }
      const rows = await sql`SELECT * FROM customers WHERE id = ${id} LIMIT 1`;
      if (!rows.length) {
        sendJson(res, 404, { error: 'Customer not found.' });
        return;
      }
      const existing = mapCustomerRow(rows[0] as Record<string, unknown>);
      const fullName = body.fullName !== undefined ? String(body.fullName).trim().slice(0, 120) : existing.fullName;
      const phone = body.phone !== undefined ? String(body.phone).trim().slice(0, 40) : existing.phone;
      const address = body.address !== undefined ? String(body.address).trim().slice(0, 300) : existing.address;
      const notes = body.notes !== undefined ? String(body.notes).trim().slice(0, 1000) : existing.notes;
      const now = new Date().toISOString();

      await sql`
        UPDATE customers
        SET full_name = ${fullName}, phone = ${phone}, address = ${address}, notes = ${notes}, updated_at = ${now}
        WHERE id = ${id}
      `;
      sendJson(res, 200, { configured: true, id });
      return;
    }

    if (req.method === 'DELETE') {
      const id = params.get('id') || '';
      if (!id) {
        sendJson(res, 400, { error: 'Customer id is required.' });
        return;
      }
      const bkRows = await sql`SELECT id FROM bookings WHERE customer_id = ${id} LIMIT 1`;
      if (bkRows.length) {
        sendJson(res, 409, {
          error: 'Cannot delete a customer with existing catering bookings or account history.',
        });
        return;
      }
      await sql`DELETE FROM customers WHERE id = ${id}`;
      sendJson(res, 200, { configured: true, deleted: id });
      return;
    }

    res.setHeader('Allow', 'GET, POST, PUT, DELETE');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/customers error:', err);
    sendJson(res, 500, { error: 'Customer operation failed.' });
  }
}
