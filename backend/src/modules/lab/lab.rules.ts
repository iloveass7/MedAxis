import { z } from 'zod';
import type { LabStage } from '../../generated/prisma/client.js';
import { AppError } from '../../lib/errors.js';

export type LabAction =
  | 'COLLECT'
  | 'START'
  | 'REJECT_SAMPLE'
  | 'ENTER_RESULT'
  | 'RETURN'
  | 'APPROVE'
  | 'CORRECT'
  | 'DELIVER';

/** The only moves a test can make. Anything else is refused. */
const moves: Record<LabAction, { from: LabStage[]; to: LabStage }> = {
  COLLECT: { from: ['ORDERED'], to: 'SAMPLE_COLLECTED' },
  START: { from: ['SAMPLE_COLLECTED'], to: 'PROCESSING' },
  REJECT_SAMPLE: { from: ['SAMPLE_COLLECTED', 'PROCESSING'], to: 'ORDERED' },
  ENTER_RESULT: { from: ['PROCESSING'], to: 'RESULT_ENTERED' },
  RETURN: { from: ['RESULT_ENTERED'], to: 'PROCESSING' },
  APPROVE: { from: ['RESULT_ENTERED'], to: 'APPROVED' },
  CORRECT: { from: ['APPROVED', 'DELIVERED'], to: 'PROCESSING' },
  DELIVER: { from: ['APPROVED'], to: 'DELIVERED' },
};

export function nextStage(stage: LabStage, action: LabAction): LabStage {
  const { from, to } = moves[action];
  if (!from.includes(stage)) {
    throw new AppError(409, 'WRONG_STAGE', 'This test is at a different stage. Please reload.');
  }
  return to;
}

/** Patients may read a report only at these stages. A report being corrected is hidden. */
export const isReleased = (stage: LabStage) => stage === 'APPROVED' || stage === 'DELIVERED';

export const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  unit: z.string(),
  min: z.number().nullable(),
  max: z.number().nullable(),
});
export type LabField = z.infer<typeof fieldSchema>;
export type LabValues = Record<string, number>;

export const readFields = (json: unknown): LabField[] => z.array(fieldSchema).parse(json);
export const readValues = (json: unknown): LabValues =>
  z.record(z.string(), z.number()).parse(json);

/** Checks a result against the test's own list of fields: every one, and nothing else. */
export function checkValues(fields: LabField[], values: LabValues): LabValues {
  const shape = Object.fromEntries(
    fields.map(({ key }) => [key, z.number().min(0).max(10_000_000)]),
  );
  return z.object({ values: z.strictObject(shape) }).parse({ values }).values as LabValues;
}

export type Flag = 'LOW' | 'NORMAL' | 'HIGH';
export function flagOf({ min, max }: LabField, value: number): Flag {
  if (min !== null && value < min) return 'LOW';
  if (max !== null && value > max) return 'HIGH';
  return 'NORMAL';
}
