import {withTransaction} from '../config/db.ts';
import {getNow} from '../utils/clock.ts';
import {transitionEndedAppointments} from './appointmentModel.ts';

export interface ManagementMetrics {
  appointmentsByStatus: {
    booked: number;
    completed: number;
    cancelled: number;
    rescheduled: number;
    total: number;
  };
  slotUtilization: {
    totalFutureSlots: number;
    bookedFutureSlots: number;
    openFutureSlots: number;
    utilizationRatePercent: number;
  };
  activeUsers: {
    patients: number;
    doctors: number;
    staff: number;
  };
  specialtyBreakdown: Array<{
    specialty: string;
    totalAppointments: number;
    activeBooked: number;
  }>;
  notificationsSummary: {
    sent: number;
    failed: number;
    skipped: number;
  };
}

export async function getManagementMetrics(): Promise<ManagementMetrics> {
  return withTransaction(async (client) => {
    await transitionEndedAppointments(client);

    const apptStatusRes = await client.query<{status: string; cnt: string}>(
      `SELECT status, COUNT(*)::text AS cnt FROM appointments GROUP BY status`
    );

    const counts = {booked: 0, completed: 0, cancelled: 0, rescheduled: 0, total: 0};
    for (const row of apptStatusRes.rows) {
      const n = Number.parseInt(row.cnt, 10);
      if (row.status === 'booked') counts.booked = n;
      if (row.status === 'completed') counts.completed = n;
      if (row.status === 'cancelled') counts.cancelled = n;
      if (row.status === 'rescheduled') counts.rescheduled = n;
      counts.total += n;
    }

    const slotRes = await client.query<{total: string; booked: string}>(
      `SELECT COUNT(*)::text AS total,
              COUNT(*) FILTER (WHERE is_booked = TRUE)::text AS booked
         FROM availability_slots
        WHERE start_time > $1`,
      [(await getNow()).toISOString()]
    );
    const totalFutureSlots = Number.parseInt(slotRes.rows[0]?.total ?? '0', 10);
    const bookedFutureSlots = Number.parseInt(slotRes.rows[0]?.booked ?? '0', 10);
    const openFutureSlots = Math.max(0, totalFutureSlots - bookedFutureSlots);
    const utilizationRatePercent =
      totalFutureSlots > 0
        ? Math.round((bookedFutureSlots / totalFutureSlots) * 1000) / 10
        : 0;

    const usersRes = await client.query<{role: string; cnt: string}>(
      `SELECT role, COUNT(*)::text AS cnt
         FROM users
        WHERE is_active = TRUE
        GROUP BY role`
    );
    const activeUsers = {patients: 0, doctors: 0, staff: 0};
    for (const row of usersRes.rows) {
      const n = Number.parseInt(row.cnt, 10);
      if (row.role === 'patient') activeUsers.patients = n;
      if (row.role === 'doctor') activeUsers.doctors = n;
      if (row.role === 'staff') activeUsers.staff = n;
    }

    const specialtyRes = await client.query<{
      specialty: string;
      total_appointments: string;
      active_booked: string;
    }>(
      `SELECT d.specialty,
              COUNT(a.id)::text AS total_appointments,
              COUNT(a.id) FILTER (WHERE a.status = 'booked')::text AS active_booked
         FROM doctors d
         LEFT JOIN appointments a ON a.doctor_id = d.id
        GROUP BY d.specialty
        ORDER BY COUNT(a.id) DESC, d.specialty ASC`
    );

    const notifRes = await client.query<{status: string; cnt: string}>(
      `SELECT status, COUNT(*)::text AS cnt FROM notifications GROUP BY status`
    );
    const notificationsSummary = {sent: 0, failed: 0, skipped: 0};
    for (const row of notifRes.rows) {
      const n = Number.parseInt(row.cnt, 10);
      if (row.status === 'sent') notificationsSummary.sent = n;
      if (row.status === 'failed') notificationsSummary.failed = n;
      if (row.status === 'skipped') notificationsSummary.skipped = n;
    }

    return {
      appointmentsByStatus: counts,
      slotUtilization: {
        totalFutureSlots,
        bookedFutureSlots,
        openFutureSlots,
        utilizationRatePercent,
      },
      activeUsers,
      specialtyBreakdown: specialtyRes.rows.map((r) => ({
        specialty: r.specialty,
        totalAppointments: Number.parseInt(r.total_appointments, 10),
        activeBooked: Number.parseInt(r.active_booked, 10),
      })),
      notificationsSummary,
    };
  });
}
