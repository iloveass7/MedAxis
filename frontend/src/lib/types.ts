export type Role =
  'PATIENT' | 'DOCTOR' | 'RECEPTIONIST' | 'LAB_TECHNICIAN' | 'PATHOLOGIST' | 'FINANCE' | 'ADMIN';

export const roleNames: Record<Role, string> = {
  PATIENT: 'Patient',
  DOCTOR: 'Doctor',
  RECEPTIONIST: 'Receptionist',
  LAB_TECHNICIAN: 'Lab technician',
  PATHOLOGIST: 'Pathologist',
  FINANCE: 'Finance',
  ADMIN: 'Admin',
};

export interface User {
  userId: string;
  email: string;
  emailConfirmed: boolean;
  role: Role;
  name: string;
  patientId: string | null;
  patientCode: string | null;
  doctorId: string | null;
  branch: { id: string; name: string } | null;
  isDeptHead: boolean;
  assistedDoctorIds: string[];
}

export interface Branch {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
}

export type StaffStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export interface StaffMember {
  id: string;
  name: string;
  phone: string | null;
  email: string;
  role: Role;
  status: StaffStatus;
  branch: { id: string; name: string } | null;
  department: string | null;
  isDeptHead: boolean;
  doctor: { id: string; bmdcNumber: string; specialty: string } | null;
  assistedDoctorIds: string[];
  credentials: { id: string; fileName: string; status: string }[];
}

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  /** The record in words, such as an invoice number. */
  record: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  createdAt: string;
  branch: string | null;
  actor: { name: string; role: Role } | null;
}

export interface Page<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

export interface PatientProfile {
  patientCode: string;
  name: string;
  phone: string;
  dateOfBirth: string;
  email: string | null;
  gender: 'FEMALE' | 'MALE' | 'OTHER' | null;
  bloodGroup: string | null;
  address: string | null;
  emergencyContact: string | null;
  allergies: string[];
  chronicConditions: string | null;
  medications: string | null;
}

export type SessionStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type AppointmentStatus =
  'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'SKIPPED' | 'NO_SHOW' | 'CANCELLED';

export interface OpenSession {
  id: string;
  room: string | null;
  startsAt: string;
  endsAt: string;
  delayMinutes: number;
  branch: { id: string; name: string };
  distanceKm: number | null;
  matches: boolean;
  placesLeft: number;
  nextSerial: number | null;
}

export interface DoctorResult {
  id: string;
  name: string;
  specialty: string;
  bmdcNumber: string;
  about: string | null;
  feePaisa: number;
  rating: { average: number; count: number } | null;
  sessions: OpenSession[];
}

export interface StaffSession {
  id: string;
  doctorId: string;
  doctor: string;
  specialty: string;
  branch: string;
  room: string | null;
  startsAt: string;
  endsAt: string;
  capacity: number;
  delayMinutes: number;
  status: SessionStatus;
  booked: number;
  placesLeft: number;
  nextSerial: number | null;
  canManage: boolean;
}

export interface MyAppointment {
  id: string;
  serialNo: number;
  status: AppointmentStatus;
  /** The patient's own rating of this visit. */
  rating: number | null;
  session: {
    id: string;
    startsAt: string;
    endsAt: string;
    room: string | null;
    status: SessionStatus;
    delayMinutes: number;
    branch: string;
    doctor: string;
    specialty: string;
  };
}

export interface LiveAppointment {
  id: string;
  serialNo: number;
  status: AppointmentStatus;
  sessionId: string;
  sessionStatus: SessionStatus;
  startsAt: string;
  doctor: string;
  specialty: string;
  branch: string;
  room: string | null;
  delayMinutes: number;
  averageMinutes: number;
  nowServing: number | null;
  peopleAhead: number | null;
  estimatedMinutes: number | null;
}

export interface BasicPatient {
  id: string;
  name: string;
  patientCode: string;
  phone: string;
  dateOfBirth: string;
  gender: string | null;
}

export interface QueueAppointment {
  id: string;
  serialNo: number;
  status: AppointmentStatus;
  calledAt: string | null;
  patient: BasicPatient & {
    notes?: {
      allergies: string[];
      chronicConditions: string | null;
      medications: string | null;
      bloodGroup: string | null;
    };
  };
}

export interface SessionQueue {
  id: string;
  doctor: string;
  specialty: string;
  branch: { id: string; name: string };
  room: string | null;
  startsAt: string;
  endsAt: string;
  status: SessionStatus;
  delayMinutes: number;
  averageMinutes: number;
  canManage: boolean;
  worksAtDesk: boolean;
  appointments: QueueAppointment[];
}

export interface SentEmail {
  id: string;
  type: string;
  recipient: string | null;
  subject: string;
  body: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'NO_EMAIL';
  attempts: number;
  lastError: string | null;
  sendAfter: string;
  sentAt: string | null;
  createdAt: string;
  name: string;
}

export interface PatientToPhone {
  id: string;
  type: 'SESSION_CANCELLED' | 'SESSION_DELAYED' | 'REPORT_READY';
  status: 'FAILED' | 'NO_EMAIL';
  /** Empty for reports, which have no session. */
  doctor: string | null;
  startsAt: string | null;
  patient: { name: string; phone: string; patientCode: string };
}

export type LabStage =
  'ORDERED' | 'SAMPLE_COLLECTED' | 'PROCESSING' | 'RESULT_ENTERED' | 'APPROVED' | 'DELIVERED';

export interface LabTest {
  id: string;
  name: string;
  pricePaisa: number;
}

export interface CatalogueField {
  key: string;
  label: string;
  unit: string;
  min: number | null;
  max: number | null;
}

export interface CatalogueTest extends LabTest {
  isActive: boolean;
  fields: CatalogueField[];
}

export interface PatientReport {
  id: string;
  test: string;
  branch: string;
  orderedAt: string;
}

export interface LogEntry {
  id: string;
  action: string;
  reason: string | null;
  record: string | null;
  createdAt: string;
  actor: { name: string; role: Role } | null;
}

export interface DepartmentLog extends Page<LogEntry> {
  department: string;
  actions: string[];
}

export interface LabPatient {
  patientCode: string;
  dateOfBirth: string;
  gender: string | null;
}

export interface LabWorkItem {
  id: string;
  stage: LabStage;
  version: number;
  test: string;
  orderedAt: string;
  patient: LabPatient;
  barcode: string | null;
}

export interface ResultRow {
  key: string;
  label: string;
  unit: string;
  min: number | null;
  max: number | null;
  value: number | null;
  flag: 'LOW' | 'NORMAL' | 'HIGH' | null;
}

export interface LabItemDetail extends LabWorkItem {
  fields: Omit<ResultRow, 'value' | 'flag'>[];
  results: {
    version: number;
    enteredBy: string | null;
    approvedBy: string | null;
    correctionReason: string | null;
    createdAt: string;
    rows: ResultRow[];
  }[];
  events: {
    fromStage: LabStage | null;
    toStage: LabStage;
    reason: string | null;
    createdAt: string;
    actor: string;
  }[];
}

export interface LabOrder {
  id: string;
  createdAt: string;
  patient: { name: string; patientCode: string; phone: string };
  items: {
    id: string;
    stage: LabStage;
    version: number;
    handedOverAt: string | null;
    test: { name: string };
  }[];
}

export interface MyReport {
  id: string;
  stage: LabStage;
  isReady: boolean;
  isNew: boolean;
  test: string;
  branch: string;
  orderedAt: string;
}

export interface Report {
  id: string;
  test: string;
  branch: string;
  orderedAt: string;
  patient: LabPatient & { name: string };
  version: number;
  approvedAt: string;
  approvedBy: string | null;
  correctionReason: string | null;
  rows: ResultRow[];
}

export interface InvoiceSummary {
  id: string;
  number: string;
  status: 'OPEN' | 'VOID';
  createdAt: string;
  branch: { name: string };
  patient: { name: string; patientCode: string; phone: string };
  grossPaisa: number;
  totalPaisa: number;
  paidPaisa: number;
  duePaisa: number;
  refundDuePaisa: number;
}

export interface InvoiceDetail extends InvoiceSummary {
  discountPaisa: number;
  staffDiscountLimitPaisa: number;
  items: { id: string; description: string; amountPaisa: number }[];
  payments: {
    id: string;
    type: 'PAYMENT' | 'REFUND';
    amountPaisa: number;
    reason: string | null;
    createdAt: string;
    recordedBy: string | null;
  }[];
}

export interface FinanceReport {
  outstandingPaisa: number;
  refundsDuePaisa: number;
  days: {
    day: string;
    branch: string;
    collectedPaisa: number;
    refundedPaisa: number;
    payments: number;
  }[];
}

export interface Review {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface Dashboard {
  now: { waiting: number; expected: number; seen: number; sessions: number };
  patients: { seen: number; returning: number; registered: number };
  lab: { ordered: number; approved: number; pending: number; medianHours: number | null };
  days: { day: string; completed: number; noShows: number; collectedPaisa: number }[];
  branches: {
    id: string;
    name: string;
    completed: number;
    noShows: number;
    averageWaitMinutes: number | null;
    collectedPaisa: number;
    reports: number;
  }[];
  doctors: {
    id: string;
    name: string;
    specialty: string;
    completed: number;
    sessions: number;
    cancelled: number;
    delays: number;
    rating: number | null;
    reviews: number;
  }[];
}
