import {AlertTriangle, MailCheck} from 'lucide-react';
import {NotificationItem} from '../types/api';

interface EmailStatusNoteProps {
  notification: NotificationItem | null | undefined;
  /** e.g. "confirmation", "cancellation", "rescheduling" */
  kind: string;
}

/**
 * Says truthfully what happened to the email (TC-32): sent, or not sent and why.
 * The booking/cancel/reschedule itself has already succeeded either way.
 */
export function EmailStatusNote({notification, kind}: EmailStatusNoteProps) {
  if (notification?.status === 'sent') {
    return (
      <p className="flex items-start gap-2 text-sm text-teal-800" role="status" data-testid="email-status">
        <MailCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          A {kind} email was sent to <strong>{notification.recipientEmail}</strong>. You can read it
          under <strong>My emails</strong>.
        </span>
      </p>
    );
  }

  return (
    <p className="flex items-start gap-2 text-sm text-amber-800" role="status" data-testid="email-status">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        We could <strong>not</strong> send the {kind} email, but your appointment itself was saved.
        {notification?.errorMessage && (
          <span className="block text-xs mt-0.5">Reason: {notification.errorMessage}</span>
        )}
      </span>
    </p>
  );
}
