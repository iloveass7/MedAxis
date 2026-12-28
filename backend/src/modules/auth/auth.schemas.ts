import { z } from 'zod';
import {
  dateOfBirthSchema,
  emailSchema,
  idSchema,
  nameSchema,
  phoneSchema,
} from '../../lib/validation.js';

const passwordSchema = z.string().min(8, 'Use at least 8 characters.').max(200);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export const patientSignUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: nameSchema,
  phone: phoneSchema,
  dateOfBirth: dateOfBirthSchema,
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

const linkTokenSchema = z.string().min(20).max(100);
export const setPasswordSchema = z.object({ token: linkTokenSchema, password: passwordSchema });
export const confirmEmailSchema = z.object({ token: linkTokenSchema });

const certificateSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentBase64: z.base64(),
});

const staffBase = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: nameSchema,
  phone: phoneSchema,
});

// There is no ADMIN here: nobody can sign up as an admin.
export const staffSignUpSchema = z.discriminatedUnion('role', [
  staffBase.extend({
    role: z.literal('DOCTOR'),
    bmdcNumber: z.string().trim().toUpperCase().min(3).max(30),
    specialty: z.string().trim().min(2).max(100),
    certificate: certificateSchema,
  }),
  staffBase.extend({
    role: z.enum(['LAB_TECHNICIAN', 'PATHOLOGIST']),
    branchId: idSchema,
    certificate: certificateSchema,
  }),
  staffBase.extend({
    role: z.enum(['RECEPTIONIST', 'FINANCE']),
    branchId: idSchema,
  }),
]);

export type PatientSignUp = z.infer<typeof patientSignUpSchema>;
export type StaffSignUp = z.infer<typeof staffSignUpSchema>;
