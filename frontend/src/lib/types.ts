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
