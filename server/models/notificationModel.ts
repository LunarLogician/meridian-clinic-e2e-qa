import {query} from '../config/db.ts';

export type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'booking_rescheduled';

export type NotificationStatus = 'sent' | 'failed' | 'skipped';

export interface NotificationRecord {
  id: string;
  appointment_id: string;
  recipient_user_id: string;
  recipient_email: string | null;
  type: NotificationType;
  status: NotificationStatus;
  subject: string | null;
  body_text: string | null;
  recipient_name?: string | null;
  error_message: string | null;
  sent_at: Date | null;
  created_at: Date;
}

export interface NotificationDto {
  id: string;
  appointmentId: string;
  recipientUserId: string;
  recipientEmail: string | null;
  type: NotificationType;
  status: NotificationStatus;
  subject: string | null;
  bodyText: string | null;
  recipientName: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
}

function toDto(row: NotificationRecord): NotificationDto {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    recipientUserId: row.recipient_user_id,
    recipientEmail: row.recipient_email,
    type: row.type,
    status: row.status,
    subject: row.subject,
    bodyText: row.body_text,
    recipientName: row.recipient_name ?? null,
    errorMessage: row.error_message,
    sentAt: row.sent_at ? row.sent_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createNotificationLog(input: {
  appointmentId: string;
  recipientUserId: string;
  recipientEmail: string | null;
  type: NotificationType;
  status: NotificationStatus;
  subject: string | null;
  bodyText?: string | null;
  errorMessage?: string | null;
  sentAt?: Date | null;
}): Promise<NotificationDto> {
  const res = await query<NotificationRecord>(
    `
    INSERT INTO notifications (
      appointment_id, recipient_user_id, recipient_email, type,
      status, subject, error_message, sent_at, body_text
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING *
    `,
    [
      input.appointmentId,
      input.recipientUserId,
      input.recipientEmail,
      input.type,
      input.status,
      input.subject,
      input.errorMessage ?? null,
      input.sentAt ? input.sentAt.toISOString() : null,
      input.bodyText ?? null,
    ]
  );
  return toDto(res.rows[0]);
}

export async function listNotifications(filters: {
  recipientUserId?: string;
  appointmentId?: string;
}): Promise<NotificationDto[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.recipientUserId) {
    params.push(filters.recipientUserId);
    conditions.push(`n.recipient_user_id = $${params.length}`);
  }
  if (filters.appointmentId) {
    params.push(filters.appointmentId);
    conditions.push(`n.appointment_id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const res = await query<NotificationRecord>(
    `
    SELECT n.*, u.full_name AS recipient_name
      FROM notifications n
      JOIN users u ON u.id = n.recipient_user_id
      ${whereClause}
     ORDER BY n.created_at DESC
     LIMIT 200
    `,
    params
  );
  return res.rows.map(toDto);
}
