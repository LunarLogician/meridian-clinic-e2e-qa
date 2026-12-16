export type UserRole = 'patient' | 'doctor' | 'staff' | 'admin' | 'management';

export type AppointmentStatus = 'booked' | 'cancelled' | 'rescheduled' | 'completed';

export type NotificationType =
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'booking_rescheduled';

export type NotificationStatus = 'sent' | 'failed' | 'skipped';

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserListItem extends SafeUser {
  doctorProfile: {
    doctorId: string;
    specialty: string | null;
    roomNumber: string | null;
    bio: string | null;
    isAcceptingBookings: boolean | null;
  } | null;
}

export interface SlotItem {
  id: string;
  doctorId: string;
  startTime: string;
  endTime: string;
  isBooked: boolean;
}

export interface DoctorListing {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  specialty: string;
  bio: string | null;
  roomNumber: string | null;
  isAcceptingBookings: boolean;
  isActive: boolean;
  availableSlots: SlotItem[];
}

export interface AppointmentItem {
  id: string;
  slotId: string;
  patientId: string;
  patientName: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  roomNumber: string | null;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
  rescheduledFromId: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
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
