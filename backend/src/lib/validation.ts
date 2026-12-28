import type { Request } from 'express';
import { z } from 'zod';

export const idSchema = z.uuid();
export const idParams = z.object({ id: idSchema });

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(
    z.string().regex(/^01[3-9]\d{8}$/, 'Enter an 11-digit mobile number, such as 01712345678.'),
  );

export const nameSchema = z.string().trim().min(2).max(100);

export const dateOfBirthSchema = z.iso
  .date()
  .transform((value) => new Date(`${value}T00:00:00Z`))
  .refine(
    (date) => date <= new Date() && date.getUTCFullYear() >= 1900,
    'Enter a real birth date.',
  );

export const reasonSchema = z.string().trim().min(3, 'Give a short reason.').max(500);

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/** Lets a repeated request be recognised, so it books or charges only once. */
export const idempotencyKeyOf = (req: Request): string =>
  z.uuid({ error: 'Send a unique Idempotency-Key header.' }).parse(req.get('Idempotency-Key'));
