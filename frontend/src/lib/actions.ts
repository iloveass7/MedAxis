import { sentenceCase } from './format';

/** Codes whose plain wording would be unclear on its own. */
const names: Record<string, string> = {
  LAB_COLLECT: 'Sample collected',
  LAB_START: 'Processing started',
  LAB_REJECT_SAMPLE: 'Sample rejected',
  LAB_ENTER_RESULT: 'Result entered',
  LAB_RETURN: 'Result returned to the lab',
  LAB_APPROVE: 'Report approved',
  LAB_CORRECT: 'Report withdrawn for correction',
  LAB_DELIVER: 'Printed report handed over',
  LAB_ORDER_CREATED: 'Lab tests ordered',
  PATIENT_NO_SHOW: 'Patient did not come',
  SESSION_CLOSED_AUTOMATICALLY: 'Session closed by the system',
};

export const actionName = (action: string) => names[action] ?? sentenceCase(action);
