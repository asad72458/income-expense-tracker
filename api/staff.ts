import type { ServerResponse } from 'node:http';
import type { EmploymentType, Expense, StaffAttendance, StaffMember, StaffPayment } from '../src/types/domain.ts';
import { computeStaffSummary, formatPKR, getTodayLocalIsoDate, sumMoney } from '../src/utils/finance.ts';
import {
  ensureSchema,
  getSqlClient,
  insertAuditLog,
  isDatabaseConfigured,
  mapExpenseRow,
  mapStaffAttendanceRow,
  mapStaffPaymentRow,
  mapStaffRow,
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
      const date = params.get('date') || getTodayLocalIsoDate();
      const salaryMonth = date.slice(0, 7);
      const id = params.get('id');

      if (id) {
        const [sRows, aRows, pRows] = await Promise.all([
          sql`SELECT * FROM staff WHERE id = ${id} LIMIT 1`,
          sql`SELECT * FROM staff_attendance WHERE staff_id = ${id}`,
          sql`SELECT * FROM staff_payments WHERE staff_id = ${id} ORDER BY payment_date DESC, created_at DESC`,
        ]);
        if (!sRows.length) {
          sendJson(res, 404, { error: 'Staff member not found.' });
          return;
        }
        const member = mapStaffRow(sRows[0] as Record<string, unknown>);
        const attendance = (aRows as Record<string, unknown>[]).map(mapStaffAttendanceRow);
        const payments = (pRows as Record<string, unknown>[]).map(mapStaffPaymentRow);
        sendJson(res, 200, {
          configured: true,
          summary: computeStaffSummary(member, attendance, payments, salaryMonth),
          payments,
        });
        return;
      }

      const [sRows, aRows, pRows, eRows] = await Promise.all([
        sql`SELECT * FROM staff ORDER BY created_at DESC`,
        sql`SELECT * FROM staff_attendance`,
        sql`SELECT * FROM staff_payments ORDER BY payment_date DESC, created_at DESC`,
        sql`SELECT * FROM expenses WHERE main_category = 'staff'`,
      ]);
      const staff = (sRows as Record<string, unknown>[]).map(mapStaffRow);
      const attendance = (aRows as Record<string, unknown>[]).map(mapStaffAttendanceRow);
      const payments = (pRows as Record<string, unknown>[]).map(mapStaffPaymentRow);
      const staffExpenses = (eRows as Record<string, unknown>[]).map(mapExpenseRow);

      const tab = (params.get('tab') || 'all') as 'all' | EmploymentType;
      const presentSet = new Set(
        attendance.filter((a) => a.attendanceDate === date && a.present).map((a) => a.staffId),
      );
      const allSummaries = staff.map((m) => ({
        ...computeStaffSummary(m, attendance, payments, salaryMonth),
        presentOnDate: presentSet.has(m.id),
      }));
      const filteredSummaries = allSummaries.filter((s) =>
        tab === 'all' ? true : s.staff.employmentType === tab,
      );

      const accommodationExpenses = sumMoney(
        staffExpenses
          .filter(
            (e) =>
              e.subCategory.toLowerCase().includes('accommodation') &&
              e.expenseDate.startsWith(salaryMonth),
          )
          .map((e) => e.amount),
      );

      const { page, limit } = parsePageParams(params, 10);
      const pagedStaff = paginateArray(filteredSummaries, page, limit);

      const payPage = Math.max(1, Number(params.get('paymentsPage') || 1) || 1);
      const staffNameMap = new Map(staff.map((m) => [m.id, m.name]));
      const paymentsWithNames = payments.map((p) => ({
        ...p,
        staffName: staffNameMap.get(p.staffId) || 'Staff',
      }));
      const pagedPayments = paginateArray(paymentsWithNames, payPage, 10);

      sendJson(res, 200, {
        configured: true,
        items: pagedStaff.items,
        pagination: pagedStaff.pagination,
        recentPayments: pagedPayments.items,
        paymentsPagination: pagedPayments.pagination,
        summary: {
          totalStaff: staff.length,
          totalPaidMonth: sumMoney(filteredSummaries.map((s) => s.paidCurrentMonth)),
          totalOutstandingPayroll: sumMoney(filteredSummaries.map((s) => s.outstandingAmount)),
          accommodationExpenses,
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
      const now = new Date().toISOString();

      // Toggle attendance
      if (body.action === 'attendance') {
        const staffId = String(body.staffId || '');
        const attendanceDate = String(body.attendanceDate || getTodayLocalIsoDate());
        const present = Boolean(body.present);
        const notes = String(body.notes || '').slice(0, 300);

        if (!staffId) {
          sendJson(res, 400, { error: 'staffId is required.' });
          return;
        }
        const sRows = await sql`SELECT * FROM staff WHERE id = ${staffId} LIMIT 1`;
        if (!sRows.length) {
          sendJson(res, 404, { error: 'Staff member not found.' });
          return;
        }
        const member = mapStaffRow(sRows[0] as Record<string, unknown>);

        if (!present) {
          await sql`DELETE FROM staff_attendance WHERE staff_id = ${staffId} AND attendance_date = ${attendanceDate}`;
          sendJson(res, 200, { configured: true, staffId, attendanceDate, present: false });
          return;
        }

        const attId = typeof body.id === 'string' && body.id ? body.id : genId('att');
        await sql`
          INSERT INTO staff_attendance (id, staff_id, attendance_date, present, daily_wage_snapshot, notes, created_at)
          VALUES (${attId}, ${staffId}, ${attendanceDate}, TRUE, ${member.rateAmount}, ${notes}, ${now})
          ON CONFLICT (staff_id, attendance_date) DO UPDATE SET present = TRUE, daily_wage_snapshot = EXCLUDED.daily_wage_snapshot
        `;
        const record: StaffAttendance = {
          id: attId,
          staffId,
          attendanceDate,
          present: true,
          dailyWageSnapshot: member.rateAmount,
          notes,
          createdAt: now,
        };
        sendJson(res, 200, { configured: true, attendance: record });
        return;
      }

      // Record staff payment (+ linked expense)
      if (body.action === 'payment') {
        const staffId = String(body.staffId || '');
        const paymentDate = String(body.paymentDate || getTodayLocalIsoDate());
        const amount = Number(body.amount);
        const paymentMethod = String(body.paymentMethod || 'Cash');
        const salaryMonth = body.salaryMonth ? String(body.salaryMonth) : null;
        if (!staffId || !Number.isFinite(amount) || amount <= 0) {
          sendJson(res, 400, { error: 'Valid staffId and amount > 0 are required.' });
          return;
        }
        const sRows = await sql`SELECT * FROM staff WHERE id = ${staffId} LIMIT 1`;
        if (!sRows.length) {
          sendJson(res, 404, { error: 'Staff member not found.' });
          return;
        }
        const member = mapStaffRow(sRows[0] as Record<string, unknown>);
        const description =
          String(body.description || '').trim().slice(0, 300) ||
          `${member.name} ${member.employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'} Payment`;

        const paymentId = typeof body.id === 'string' && body.id ? body.id : genId('sp');
        const expenseId = typeof body.expenseId === 'string' && body.expenseId ? body.expenseId : genId('exp');

        await sql`
          INSERT INTO staff_payments (id, staff_id, payment_date, amount, payment_method, salary_month, description, created_at)
          VALUES (${paymentId}, ${staffId}, ${paymentDate}, ${amount}, ${paymentMethod}, ${salaryMonth}, ${description}, ${now})
        `;

        const subCategory = member.employmentType === 'daily_wage' ? 'Daily Wages' : 'Monthly Salaries';
        const expDesc = `${member.name}, ${description}`.slice(0, 300);
        const expNotes = salaryMonth ? `Salary Month: ${salaryMonth}` : 'Staff payroll payout';

        await sql`
          INSERT INTO expenses (
            id, expense_date, main_category, sub_category, classification, amount,
            payment_method, description, notes, linked_staff_payment_id, created_at, updated_at
          )
          VALUES (
            ${expenseId}, ${paymentDate}, 'staff', ${subCategory}, 'business', ${amount},
            ${paymentMethod}, ${expDesc}, ${expNotes}, ${paymentId}, ${now}, ${now}
          )
        `;

        await insertAuditLog({
          id: genId('log'),
          timestamp: now,
          entityType: 'staff',
          entityId: paymentId,
          action: 'payment_recorded',
          title: 'Staff Payment Recorded',
          subtitle: `${member.name}, ${formatPKR(amount)}`,
        });

        const payment: StaffPayment = {
          id: paymentId,
          staffId,
          paymentDate,
          amount,
          paymentMethod,
          salaryMonth,
          description,
          createdAt: now,
        };
        const linkedExpense: Expense = {
          id: expenseId,
          expenseDate: paymentDate,
          mainCategory: 'staff',
          subCategory,
          classification: 'business',
          amount,
          paymentMethod,
          description: expDesc,
          notes: expNotes,
          linkedStaffPaymentId: paymentId,
          createdAt: now,
          updatedAt: now,
        };
        sendJson(res, 201, { configured: true, payment, expense: linkedExpense });
        return;
      }

      // Add staff member
      const name = String(body.name || '').trim().slice(0, 120);
      const phone = String(body.phone || '').trim().slice(0, 40);
      const employmentType = (body.employmentType as EmploymentType) || 'daily_wage';
      const rateAmount = Number(body.rateAmount);
      const joiningDate = String(body.joiningDate || getTodayLocalIsoDate());
      const notes = String(body.notes || '').trim().slice(0, 1000);
      const active = body.active !== false;

      if (!name || !Number.isFinite(rateAmount) || rateAmount <= 0) {
        sendJson(res, 400, { error: 'Staff name and rateAmount > 0 are required.' });
        return;
      }

      const id = typeof body.id === 'string' && body.id ? body.id : genId('staff');
      await sql`
        INSERT INTO staff (id, name, phone, employment_type, rate_amount, joining_date, notes, active, created_at, updated_at)
        VALUES (${id}, ${name}, ${phone}, ${employmentType}, ${rateAmount}, ${joiningDate}, ${notes}, ${active}, ${now}, ${now})
      `;

      await insertAuditLog({
        id: genId('log'),
        timestamp: now,
        entityType: 'staff',
        entityId: id,
        action: 'created',
        title: 'Staff Added',
        subtitle: `${name}, ${employmentType === 'daily_wage' ? 'Daily Wage' : 'Monthly Salary'}`,
      });

      const member: StaffMember = {
        id,
        name,
        phone,
        employmentType,
        rateAmount,
        joiningDate,
        notes,
        active,
        createdAt: now,
        updatedAt: now,
      };
      sendJson(res, 201, { configured: true, staff: member });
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
        sendJson(res, 400, { error: 'Staff id is required.' });
        return;
      }
      const rows = await sql`SELECT * FROM staff WHERE id = ${id} LIMIT 1`;
      if (!rows.length) {
        sendJson(res, 404, { error: 'Staff member not found.' });
        return;
      }
      const existing = mapStaffRow(rows[0] as Record<string, unknown>);
      const name = String(body.name ?? existing.name).trim().slice(0, 120);
      const phone = String(body.phone ?? existing.phone).trim().slice(0, 40);
      const employmentType = (body.employmentType as EmploymentType) || existing.employmentType;
      const rateAmount = body.rateAmount !== undefined ? Number(body.rateAmount) : existing.rateAmount;
      const joiningDate = String(body.joiningDate ?? existing.joiningDate);
      const notes = String(body.notes ?? existing.notes).trim().slice(0, 1000);
      const active = body.active !== undefined ? Boolean(body.active) : existing.active;
      const now = new Date().toISOString();

      await sql`
        UPDATE staff
        SET name = ${name}, phone = ${phone}, employment_type = ${employmentType},
            rate_amount = ${rateAmount}, joining_date = ${joiningDate}, notes = ${notes},
            active = ${active}, updated_at = ${now}
        WHERE id = ${id}
      `;
      sendJson(res, 200, { configured: true, id });
      return;
    }

    res.setHeader('Allow', 'GET, POST, PUT');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/staff error:', err);
    sendJson(res, 500, { error: 'Staff operation failed.' });
  }
}
