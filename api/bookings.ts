import type { ServerResponse } from 'node:http';
import type { Booking, BookingDisplayStatus, BookingPayment, Customer } from '../src/types/domain.ts';
import {
  computeBookingFinancials,
  derivePaymentStatus,
  formatBookingOrderLabel,
  formatPKR,
  getTodayLocalIsoDate,
  shiftDate,
  sumMoney,
} from '../src/utils/finance.ts';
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
        const [bRows, pRows] = await Promise.all([
          sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`,
          sql`SELECT * FROM booking_payments WHERE booking_id = ${id} ORDER BY payment_date ASC, created_at ASC`,
        ]);
        if (!bRows.length) {
          sendJson(res, 404, { error: 'Booking not found.' });
          return;
        }
        const booking = mapBookingRow(bRows[0] as Record<string, unknown>);
        const payments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);
        sendJson(res, 200, {
          configured: true,
          booking,
          financials: computeBookingFinancials(booking, payments),
          payments,
        });
        return;
      }

      const [bRows, pRows] = await Promise.all([
        sql`SELECT * FROM bookings ORDER BY event_date ASC, created_at DESC`,
        sql`SELECT * FROM booking_payments ORDER BY payment_date DESC, created_at DESC`,
      ]);
      const allBookings = (bRows as Record<string, unknown>[]).map(mapBookingRow);
      const allPayments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);

      const refDate = params.get('referenceDate') || getTodayLocalIsoDate();
      const period = params.get('period') || 'all';
      const statusFilter = (params.get('status') || 'all') as 'all' | BookingDisplayStatus;
      const search = (params.get('search') || '').trim().toLowerCase();
      const customStart = params.get('start') || '';
      const customEnd = params.get('end') || '';
      const weekEnd = shiftDate(refDate, 7);
      const monthPrefix = refDate.slice(0, 7);

      const filtered = allBookings
        .map((b) => ({ booking: b, financials: computeBookingFinancials(b, allPayments) }))
        .filter(({ booking: b, financials: fin }) => {
          if (search) {
            const hit =
              b.customerName.toLowerCase().includes(search) ||
              b.customerPhone.toLowerCase().includes(search) ||
              b.customerAddress.toLowerCase().includes(search) ||
              (b.orderTitle || '').toLowerCase().includes(search) ||
              b.notes.toLowerCase().includes(search);
            if (!hit) return false;
          }
          if (statusFilter !== 'all' && fin.displayStatus !== statusFilter) return false;
          if (period === 'today' && b.eventDate !== refDate) return false;
          if (period === 'upcoming' && (b.fulfilmentStatus !== 'upcoming' || b.eventDate < refDate)) {
            return false;
          }
          if (period === 'week' && (b.eventDate < refDate || b.eventDate > weekEnd)) return false;
          if (period === 'month' && !b.eventDate.startsWith(monthPrefix)) return false;
          if (period === 'custom') {
            if (customStart && b.eventDate < customStart) return false;
            if (customEnd && b.eventDate > customEnd) return false;
          }
          return true;
        });

      const active = filtered.filter((x) => x.booking.fulfilmentStatus !== 'cancelled');
      const summary = {
        totalOrders: filtered.length,
        totalDeghs: active.reduce((acc, x) => acc + x.booking.deghQuantity, 0),
        totalVal: sumMoney(active.map((x) => x.booking.totalAmount)),
        totalReceived: sumMoney(active.map((x) => x.financials.totalPaid)),
        totalDue: sumMoney(active.map((x) => x.financials.remainingAmount)),
      };

      const { page, limit } = parsePageParams(params, 10);
      const paged = paginateArray(filtered, page, limit);

      sendJson(res, 200, {
        configured: true,
        items: paged.items,
        pagination: paged.pagination,
        summary,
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

      // Record booking payment
      if (body.action === 'payment') {
        const bookingId = String(body.bookingId || '');
        const amount = Number(body.amount);
        const paymentDate = String(body.paymentDate || getTodayLocalIsoDate());
        const paymentMethod = String(body.paymentMethod || 'Cash');
        const description = String(body.description || 'Additional Booking Payment').trim().slice(0, 300);

        if (!bookingId || !Number.isFinite(amount) || amount <= 0) {
          sendJson(res, 400, { error: 'Valid bookingId and amount > 0 are required.' });
          return;
        }

        const bRows = await sql`SELECT * FROM bookings WHERE id = ${bookingId} LIMIT 1`;
        if (!bRows.length) {
          sendJson(res, 404, { error: 'Booking not found.' });
          return;
        }
        const booking = mapBookingRow(bRows[0] as Record<string, unknown>);
        const paymentId = typeof body.id === 'string' && body.id ? body.id : genId('bp');
        const now = new Date().toISOString();

        await sql`
          INSERT INTO booking_payments (id, booking_id, customer_id, payment_date, amount, payment_method, description, created_at)
          VALUES (${paymentId}, ${booking.id}, ${booking.customerId}, ${paymentDate}, ${amount}, ${paymentMethod}, ${description}, ${now})
        `;

        const pRows = await sql`SELECT * FROM booking_payments WHERE booking_id = ${booking.id}`;
        const payments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);
        const nextStatus = derivePaymentStatus(booking.totalAmount, payments);

        await sql`
          UPDATE bookings
          SET payment_status = ${nextStatus}, updated_at = ${now}
          WHERE id = ${booking.id}
        `;

        await insertAuditLog({
          id: genId('log'),
          timestamp: now,
          entityType: 'payment',
          entityId: paymentId,
          action: 'payment_recorded',
          title: 'Payment Received',
          subtitle: `${booking.customerName}, ${formatPKR(amount)} ${paymentMethod}`,
        });

        const payment: BookingPayment = {
          id: paymentId,
          bookingId: booking.id,
          customerId: booking.customerId,
          paymentDate,
          amount,
          paymentMethod,
          description,
          createdAt: now,
        };
        sendJson(res, 201, { configured: true, payment, paymentStatus: nextStatus });
        return;
      }

      // Create new booking
      const customerName = String(body.customerName || '').trim().slice(0, 120);
      const customerPhone = String(body.customerPhone || '').trim().slice(0, 40);
      const customerAddress = String(body.customerAddress || '').trim().slice(0, 300);
      const bookingDate = String(body.bookingDate || getTodayLocalIsoDate());
      const eventDate = String(body.eventDate || getTodayLocalIsoDate());
      const paymentDueDate = body.paymentDueDate ? String(body.paymentDueDate) : null;
      const deliveryTime = String(body.deliveryTime || '').slice(0, 20);
      const orderTitle = body.orderTitle ? String(body.orderTitle).trim().slice(0, 120) || undefined : undefined;
      const deghQuantity = Math.max(1, Number(body.deghQuantity) || 1);
      const pricePerDegh = body.pricePerDegh ? Number(body.pricePerDegh) : null;
      const totalAmount = Number(body.totalAmount);
      const advancePayment = Math.max(0, Number(body.advancePayment) || 0);
      const paymentMethod = String(body.paymentMethod || 'Cash');
      const notes = String(body.notes || '').trim().slice(0, 1000);

      if (!customerName || !customerPhone || !Number.isFinite(totalAmount) || totalAmount <= 0) {
        sendJson(res, 400, { error: 'Customer name, phone, and total amount > 0 are required.' });
        return;
      }
      if (advancePayment > totalAmount) {
        sendJson(res, 400, { error: 'Advance payment cannot exceed total amount.' });
        return;
      }

      const now = new Date().toISOString();
      let customerId = body.customerId ? String(body.customerId) : '';
      let createdCustomer: Customer | null = null;

      if (customerId) {
        const existingCust = await sql`SELECT id FROM customers WHERE id = ${customerId} LIMIT 1`;
        if (!existingCust.length) {
          await sql`
            INSERT INTO customers (id, full_name, phone, address, notes, created_at, updated_at)
            VALUES (${customerId}, ${customerName}, ${customerPhone}, ${customerAddress}, '', ${now}, ${now})
          `;
        }
      } else {
        const existingCustRows = await sql`
          SELECT * FROM customers
          WHERE LOWER(full_name) = LOWER(${customerName}) AND REPLACE(phone, ' ', '') = REPLACE(${customerPhone}, ' ', '')
          LIMIT 1
        `;
        if (existingCustRows.length) {
          customerId = mapCustomerRow(existingCustRows[0] as Record<string, unknown>).id;
        } else {
          customerId = genId('cust');
          await sql`
            INSERT INTO customers (id, full_name, phone, address, notes, created_at, updated_at)
            VALUES (${customerId}, ${customerName}, ${customerPhone}, ${customerAddress}, '', ${now}, ${now})
          `;
          createdCustomer = {
            id: customerId,
            fullName: customerName,
            phone: customerPhone,
            address: customerAddress,
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
        }
      }

      const bookingId = typeof body.id === 'string' && body.id ? body.id : genId('bk');
      const orderLabel = formatBookingOrderLabel({ orderTitle, deghQuantity });
      const initialPaymentId =
        typeof body.initialPaymentId === 'string' && body.initialPaymentId
          ? body.initialPaymentId
          : genId('bp');
      const initialPayment: BookingPayment | null =
        advancePayment > 0
          ? {
              id: initialPaymentId,
              bookingId,
              customerId,
              paymentDate: bookingDate,
              amount: advancePayment,
              paymentMethod,
              description: `Advance · ${orderLabel}`,
              createdAt: now,
            }
          : null;

      const paymentStatus = derivePaymentStatus(totalAmount, initialPayment ? [initialPayment] : []);

      await sql`
        INSERT INTO bookings (
          id, customer_id, customer_name, customer_phone, customer_address,
          booking_date, event_date, payment_due_date, delivery_time, order_title,
          degh_quantity, price_per_degh, total_amount, payment_status, fulfilment_status,
          notes, completed_date, created_at, updated_at
        )
        VALUES (
          ${bookingId}, ${customerId}, ${customerName}, ${customerPhone}, ${customerAddress},
          ${bookingDate}, ${eventDate}, ${paymentDueDate}, ${deliveryTime}, ${orderTitle ?? null},
          ${deghQuantity}, ${pricePerDegh}, ${totalAmount}, ${paymentStatus}, 'upcoming',
          ${notes}, NULL, ${now}, ${now}
        )
      `;

      if (initialPayment) {
        await sql`
          INSERT INTO booking_payments (id, booking_id, customer_id, payment_date, amount, payment_method, description, created_at)
          VALUES (${initialPayment.id}, ${bookingId}, ${customerId}, ${initialPayment.paymentDate}, ${initialPayment.amount}, ${initialPayment.paymentMethod}, ${initialPayment.description}, ${now})
        `;
      }

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'booking',
        entityId: bookingId,
        action: 'created',
        title: 'New Booking',
        subtitle: `${orderLabel} · ${customerName}`,
      });

      const booking: Booking = {
        id: bookingId,
        customerId,
        customerName,
        customerPhone,
        customerAddress,
        bookingDate,
        eventDate,
        paymentDueDate,
        deliveryTime,
        orderTitle,
        deghQuantity,
        pricePerDegh,
        totalAmount,
        paymentStatus,
        fulfilmentStatus: 'upcoming',
        notes,
        completedDate: null,
        createdAt: now,
        updatedAt: now,
      };

      sendJson(res, 201, { configured: true, booking, customer: createdCustomer, initialPayment });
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
        sendJson(res, 400, { error: 'Booking id is required.' });
        return;
      }

      const bRows = await sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`;
      if (!bRows.length) {
        sendJson(res, 404, { error: 'Booking not found.' });
        return;
      }
      const existing = mapBookingRow(bRows[0] as Record<string, unknown>);
      const now = new Date().toISOString();

      if (body.action === 'complete') {
        const compDate = String(body.completedDate || getTodayLocalIsoDate());
        await sql`
          UPDATE bookings
          SET fulfilment_status = 'completed', completed_date = ${compDate}, updated_at = ${now}
          WHERE id = ${id}
        `;
        await insertAuditLog({
          id: genId('log'),
          timestamp: now,
          entityType: 'booking',
          entityId: id,
          action: 'completed',
          title: 'Booking Completed',
          subtitle: `${formatBookingOrderLabel(existing)} · ${existing.customerName}`,
        });
        sendJson(res, 200, { configured: true, id, fulfilmentStatus: 'completed', completedDate: compDate });
        return;
      }

      if (body.action === 'cancel') {
        await sql`
          UPDATE bookings
          SET fulfilment_status = 'cancelled', updated_at = ${now}
          WHERE id = ${id}
        `;
        await insertAuditLog({
          id: genId('log'),
          timestamp: now,
          entityType: 'booking',
          entityId: id,
          action: 'cancelled',
          title: 'Booking Cancelled',
          subtitle: `${formatBookingOrderLabel(existing)} · ${existing.customerName}`,
        });
        sendJson(res, 200, { configured: true, id, fulfilmentStatus: 'cancelled' });
        return;
      }

      const customerName = body.customerName !== undefined ? String(body.customerName).trim().slice(0, 120) : existing.customerName;
      const customerPhone = body.customerPhone !== undefined ? String(body.customerPhone).trim().slice(0, 40) : existing.customerPhone;
      const customerAddress = body.customerAddress !== undefined ? String(body.customerAddress).trim().slice(0, 300) : existing.customerAddress;
      const eventDate = body.eventDate !== undefined ? String(body.eventDate) : existing.eventDate;
      const paymentDueDate = body.paymentDueDate !== undefined ? (body.paymentDueDate ? String(body.paymentDueDate) : null) : (existing.paymentDueDate ?? null);
      const deliveryTime = body.deliveryTime !== undefined ? String(body.deliveryTime).slice(0, 20) : existing.deliveryTime;
      const orderTitle = body.orderTitle !== undefined ? (String(body.orderTitle).trim().slice(0, 120) || null) : (existing.orderTitle ?? null);
      const deghQuantity = body.deghQuantity !== undefined ? Math.max(1, Number(body.deghQuantity) || 1) : existing.deghQuantity;
      const pricePerDegh = body.pricePerDegh !== undefined ? (body.pricePerDegh ? Number(body.pricePerDegh) : null) : (existing.pricePerDegh ?? null);
      const totalAmount = body.totalAmount !== undefined ? Number(body.totalAmount) : existing.totalAmount;
      const notes = body.notes !== undefined ? String(body.notes).trim().slice(0, 1000) : existing.notes;

      const pRows = await sql`SELECT * FROM booking_payments WHERE booking_id = ${id}`;
      const payments = (pRows as Record<string, unknown>[]).map(mapBookingPaymentRow);
      const nextPaymentStatus = derivePaymentStatus(totalAmount, payments);

      await sql`
        UPDATE bookings
        SET customer_name = ${customerName},
            customer_phone = ${customerPhone},
            customer_address = ${customerAddress},
            event_date = ${eventDate},
            payment_due_date = ${paymentDueDate},
            delivery_time = ${deliveryTime},
            order_title = ${orderTitle},
            degh_quantity = ${deghQuantity},
            price_per_degh = ${pricePerDegh},
            total_amount = ${totalAmount},
            payment_status = ${nextPaymentStatus},
            notes = ${notes},
            updated_at = ${now}
        WHERE id = ${id}
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'booking',
        entityId: id,
        action: 'updated',
        title: 'Booking Updated',
        subtitle: `${formatBookingOrderLabel({ orderTitle: orderTitle || undefined, deghQuantity })} · ${customerName}`,
      });

      sendJson(res, 200, { configured: true, id, paymentStatus: nextPaymentStatus });
      return;
    }

    res.setHeader('Allow', 'GET, POST, PUT');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/bookings error:', err);
    sendJson(res, 500, { error: 'Booking operation failed.' });
  }
}
