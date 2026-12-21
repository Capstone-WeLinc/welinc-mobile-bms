// Shared data types for the BMS driver/helper mobile app.

export type TeamRole = "driver" | "helper";

export type TeamMember = {
  /** Sign-in account id */
  id: string;
  /** Fleet driver / dispatch helper record id. Job orders list team members by this id. */
  teamMemberId?: string;
  /** e.g. "DRV-001" */
  employeeId?: string;
  firstName: string;
  lastName: string;
  /** "First Last", kept in sync with firstName/lastName */
  name: string;
  role: TeamRole;
  email: string;
  /** E.164 format, e.g. "+639171234567"; empty if not on record */
  phone: string;
  /** Local date in YYYY-MM-DD */
  joinedDate?: string;
};

export type BookingStatus = "PENDING" | "ONGOING" | "COMPLETED";

export type ChargeLine = {
  label: string;
  /** Amount in Philippine pesos */
  amount: number;
};

/** A booking/job order assigned to the driver or helper. Used by Home and Job Orders. */
export type JobOrder = {
  /** The booking UUID; the same key in dispatch and completion (spec bms/0022) */
  id: string;
  jobOrderNumber: string;
  bookingNumber: string;
  status: BookingStatus;
  postServiceFormSubmitted: boolean;
  /** The office finalized the post-service record on the web; the form is read-only */
  postServiceLocked: boolean;
  postServiceReturned?: boolean;
  postServiceReturnReason?: string | null;

  // Client
  clientName: string;
  contactNumber: string;

  // Schedule
  /** Local date in YYYY-MM-DD */
  date: string;
  /** 24h time in HH:mm */
  pickupTime: string;
  /** 24h time in HH:mm */
  dispatchTime: string;

  // Vehicle and team
  /**
   * Assigned driver's team member record id (dispatch `drivers.id`), not the login id.
   * Seeder job orders use the login id. Empty for a subcontractor trip.
   */
  driverId: string;
  driverName: string;
  /** Assigned helpers' team member record ids (dispatch `helpers.id`), same order as helperNames */
  helperIds: string[];
  helperNames: string[];
  garage: string;
  vehicle: string;
  /** Existing VMMMS vehicle ID from the confirmed dispatch assignment; null for subcontracted trips. */
  vehicleId?: string | null;

  // Route
  /** Short city/area name, e.g. "Marikina" */
  pickupArea: string;
  pickupAddress: string;
  deliveryArea: string;
  deliveryAddress: string;

  // Job details
  estimatedItems: number;
  itemDescription: string;
  customerInstruction: string;

  // Insurance and payment
  insured: boolean;
  paymentMethod: string;
  charges: ChargeLine[];
  downPayment: number;
};

export type Weekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type WeeklyAvailability = Record<Weekday, boolean>;

export type LeaveType = "SICK" | "VACATION" | "EMERGENCY" | "PERSONAL" | "OTHER";

export type LeaveRequest = {
  /** ISO timestamp, set when submitted */
  submittedAt?: string;
  leaveType: LeaveType;
  /** Local date in YYYY-MM-DD */
  startDate: string;
  /** Local date in YYYY-MM-DD */
  endDate: string;
  reason: string;
};

export type LeaveRequestStatus = "REQUESTED" | "APPROVED" | "REJECTED" | "WITHDRAWN";

export type LeaveRequestRecord = Omit<LeaveRequest, "submittedAt"> & {
  id: string;
  submittedAt: string;
  status: LeaveRequestStatus;
  syncPending: boolean;
  decisionReason: string | null;
};

export type AddOn = {
  key: string;
  label: string;
  /** Price in Philippine pesos */
  price: number;
};

export type PaymentMethod = "CASH" | "GCASH" | "BANK_TRANSFER" | "XENDIT";

/** How the add-ons availed during the trip were (or will be) paid. */
export type AddOnPayment = "COD" | "GCASH" | "BANK_TRANSFER" | "XENDIT" | "UNPAID";

export const MAX_POST_SERVICE_ADD_ON_UNITS = 50;

/** What the driver/helper submits after a service is done. */
export type PostServiceRecord = {
  jobOrderId: string;
  serviceCompleted: boolean;
  /** 24h time in HH:mm */
  arrivalTime: string;
  /** Keys of the add-ons availed during the trip */
  addOnKeys: string[];
  /** How the client paid for the booking */
  paymentMethod: PaymentMethod;
  /** How the add-ons were paid; null when no add-ons were availed */
  addOnPayment: AddOnPayment | null;
  completionNotes: string;
  issueReported: boolean;
  issueDetails: string;
  /** Driver-submitted closing odometer in kilometres. */
  odometerKm?: number | null;
  /** VMMMS vehicle ID from the job-order snapshot when this submission was made. */
  vmmsVehicleId?: string | null;
  /** ISO timestamp */
  submittedAt: string;

  // Sync state on this phone (spec bms/0022). Not part of what the driver fills in.
  /** Saved on the phone, not yet accepted by the server */
  syncPending?: boolean;
  /** Stopped retrying (invalid details, or finalized by office) until the driver submits again */
  syncBlocked?: boolean;
  /** Why the last upload wasn't accepted, or that the office updated the record */
  lastError?: string | null;
  /** The server version this copy is based on, sent with the next submission */
  baseVersion?: string | null;
};

export type NotificationType = "ASSIGNMENT" | "SCHEDULE_CHANGE" | "REMINDER" | "COMPLETED" | "ACCOUNT";

/** A piece of notification text; bold pieces are highlighted. */
export type NotificationTextPart = { text: string; bold?: boolean };

/** The part of the profile an account notification is about. */
export type ProfileField = "name" | "email" | "contact" | "password" | "license";

export type AppNotification = {
  id: string;
  type: NotificationType;
  /** Who the notification is from (shown as initials in the avatar) */
  actorName: string;
  message: NotificationTextPart[];
  /** ISO timestamp */
  createdAt: string;
  read: boolean;
  /** Job order this notification is about, if any */
  jobOrderId?: string;
  /** Only shown to drivers (e.g. post-service reminders) */
  driversOnly?: boolean;
  /** Account notifications about a profile change: tapping opens Profile at this field */
  profileField?: ProfileField;
};
