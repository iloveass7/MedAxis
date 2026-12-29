import { Role } from '../generated/prisma/client.js';

type Json = Record<string, unknown>;
type Method = 'get' | 'post' | 'put';

export interface Operation {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  /** Who may call it. "public" needs no account. */
  access: 'public' | Role[];
  description?: string;
  query?: Json;
  body?: Json;
  /** Needs an Idempotency-Key header. */
  idempotent?: boolean;
  success?: number;
  errors?: Record<number, string>;
}

const everyone = Object.values(Role);
const desk: Role[] = ['RECEPTIONIST'];
const queueStaff: Role[] = ['DOCTOR', 'RECEPTIONIST'];
const cashiers: Role[] = ['RECEPTIONIST', 'FINANCE', 'ADMIN'];

const text = (example: string, extra: Json = {}) => ({ type: 'string', example, ...extra });
const uuid = { type: 'string', format: 'uuid' };
const day = { type: 'string', format: 'date', example: '2026-12-29' };
const time = { type: 'string', format: 'date-time' };
const whole = (example: number, extra: Json = {}) => ({ type: 'integer', example, ...extra });
const paisa = (example: number) => whole(example, { description: 'In paisa. 100 paisa is ৳1.' });
const choice = (...values: string[]) => ({ type: 'string', enum: values });
const nullable = (schema: Json) => ({ ...schema, nullable: true });
const list = (items: Json) => ({ type: 'array', items });
const reason = text('Family emergency', { minLength: 3, maxLength: 500 });
const version = whole(1, { description: 'The version you last read.' });

const email = text('patient@medaxis.example', { format: 'email' });
const password = text('MedAxis-demo-2026', { minLength: 8 });
const phone = text('01712345678');
const certificate = {
  type: 'object',
  description: 'PDF, PNG or JPEG, up to 2 MB.',
  required: ['fileName', 'contentBase64'],
  properties: { fileName: text('bmdc.pdf'), contentBase64: { type: 'string', format: 'byte' } },
};
const branch = {
  name: text('Mirpur Branch'),
  address: nullable(text('Mirpur 10, Dhaka')),
  latitude: { type: 'number', example: 23.8069 },
  longitude: { type: 'number', example: 90.3687 },
};

const labTest = {
  name: text('Vitamin D'),
  pricePaisa: paisa(180_000),
  isActive: { type: 'boolean' },
  fields: list({
    type: 'object',
    properties: {
      key: text('vitamin_d'),
      label: text('Vitamin D'),
      unit: text('ng/mL'),
      min: nullable({ type: 'number', example: 30 }),
      max: nullable({ type: 'number', example: 100 }),
    },
  }),
};

const paging = { page: whole(1), pageSize: whole(25, { maximum: 100 }) };
const period = { from: day, to: day, branchId: uuid };

const stale = 'Someone else changed the test, or it is at another stage.';

export const operations: Operation[] = [
  {
    method: 'get',
    path: '/health',
    tag: 'Health',
    access: 'public',
    summary: 'The API is running',
  },
  {
    method: 'get',
    path: '/health/ready',
    tag: 'Health',
    access: 'public',
    summary: 'The API and database are ready',
    errors: { 503: 'The database cannot be reached.' },
  },

  {
    method: 'post',
    path: '/auth/login',
    tag: 'Accounts',
    access: 'public',
    summary: 'Sign in',
    description:
      'Returns a 15-minute access token and sets a refresh token in an httpOnly cookie. Copy `accessToken` into **Authorize** to try the other requests.',
    body: { email, password },
    errors: {
      401: 'Wrong email or password.',
      403: 'Not approved yet, or suspended.',
      429: 'Too many tries.',
    },
  },
  {
    method: 'post',
    path: '/auth/signup/patient',
    tag: 'Accounts',
    access: 'public',
    summary: 'Create a patient account and sign in',
    body: { email, password, name: text('Farhana Rahman'), phone, dateOfBirth: day },
    success: 201,
    errors: { 409: 'The email is already used.' },
  },
  {
    method: 'post',
    path: '/auth/signup/staff',
    tag: 'Accounts',
    access: 'public',
    summary: 'Ask for a staff account',
    description:
      'The account stays PENDING until an admin approves it. Doctors send `bmdcNumber`, `specialty` and `certificate`. Lab staff send `branchId` and `certificate`. Others send `branchId`.',
    body: {
      role: choice('DOCTOR', 'RECEPTIONIST', 'LAB_TECHNICIAN', 'PATHOLOGIST', 'FINANCE'),
      email,
      password,
      name: text('Dr. Imran Hossain'),
      phone,
      'bmdcNumber?': text('BMDC-55102'),
      'specialty?': text('Neurology'),
      'branchId?': uuid,
      'certificate?': certificate,
    },
    success: 201,
    errors: { 409: 'The email or BMDC number is already used.' },
  },
  {
    method: 'post',
    path: '/auth/refresh',
    tag: 'Accounts',
    access: 'public',
    summary: 'Get a new access token from the cookie',
    description: 'Each refresh token works once. Using an old one again ends every session.',
    errors: { 401: 'Sign in again.' },
  },
  {
    method: 'post',
    path: '/auth/logout',
    tag: 'Accounts',
    access: 'public',
    summary: 'Sign out',
    success: 204,
  },
  {
    method: 'post',
    path: '/auth/forgot-password',
    tag: 'Accounts',
    access: 'public',
    summary: 'Ask for a link to choose a new password',
    description: 'Always answers the same, whether or not the account exists.',
    body: { email },
    success: 204,
  },
  {
    method: 'post',
    path: '/auth/set-password',
    tag: 'Accounts',
    access: 'public',
    summary: 'Choose a password with an emailed link',
    description: 'Each link works once. Every other session of the account ends.',
    body: { token: text('from the link'), password },
    success: 204,
  },
  {
    method: 'post',
    path: '/auth/confirm-email',
    tag: 'Accounts',
    access: 'public',
    summary: 'Confirm an email address with an emailed link',
    body: { token: text('from the link') },
    success: 204,
  },
  {
    method: 'post',
    path: '/auth/resend-confirmation',
    tag: 'Accounts',
    access: everyone,
    summary: 'Send the confirmation email again',
    success: 204,
  },
  {
    method: 'get',
    path: '/auth/me',
    tag: 'Accounts',
    access: everyone,
    summary: 'Who is signed in',
  },

  {
    method: 'get',
    path: '/patients/me',
    tag: 'Patients',
    access: ['PATIENT'],
    summary: 'My profile',
  },
  {
    method: 'put',
    path: '/patients/me',
    tag: 'Patients',
    access: ['PATIENT'],
    summary: 'Change my profile',
    body: {
      name: text('Farhana Rahman'),
      phone,
      dateOfBirth: day,
      gender: nullable(choice('FEMALE', 'MALE', 'OTHER')),
      bloodGroup: nullable(text('O+')),
      address: nullable(text('Dhanmondi, Dhaka')),
      emergencyContact: nullable(text('Tariq, 01712993311')),
      allergies: list(text('Penicillin')),
      chronicConditions: nullable(text('')),
      medications: nullable(text('')),
    },
  },
  {
    method: 'get',
    path: '/patients',
    tag: 'Patients',
    access: desk,
    summary: 'Find a patient of any branch, with basic details only',
    query: { search: text('Salma', { minLength: 3 }) },
  },
  {
    method: 'post',
    path: '/patients',
    tag: 'Patients',
    access: desk,
    summary: 'Register a walk-in patient',
    body: { name: text('Salma Begum'), phone, dateOfBirth: day, email: nullable(email) },
    success: 201,
    errors: { 409: 'Already registered with this name, phone and birth date.' },
  },

  {
    method: 'get',
    path: '/doctors',
    tag: 'Doctors and sessions',
    access: 'public',
    summary: 'Find doctors with their sessions for the next 7 days',
    description:
      'Sessions that match the branch and date come first, then others by day and distance.',
    query: {
      doctorId: uuid,
      search: text('Nusrat'),
      specialty: text('Cardiology'),
      branchId: uuid,
      date: day,
    },
  },
  {
    method: 'get',
    path: '/doctors/specialties',
    tag: 'Doctors and sessions',
    access: 'public',
    summary: 'List the specialties',
  },
  {
    method: 'get',
    path: '/doctors/{id}/reviews',
    tag: 'Doctors and sessions',
    access: 'public',
    summary: 'Reviews of a doctor, without names',
  },
  {
    method: 'put',
    path: '/doctors/{id}',
    tag: 'Doctors and sessions',
    access: queueStaff,
    summary: 'Change a doctor’s specialty, fee and description',
    body: { specialty: text('Cardiology'), about: nullable(text('')), feePaisa: paisa(120_000) },
    success: 204,
  },
  {
    method: 'get',
    path: '/sessions',
    tag: 'Doctors and sessions',
    access: queueStaff,
    summary: 'My sessions, or my branch’s, from today',
  },
  {
    method: 'post',
    path: '/sessions',
    tag: 'Doctors and sessions',
    access: queueStaff,
    summary: 'Publish a session',
    body: {
      doctorId: uuid,
      branchId: uuid,
      room: nullable(text('304')),
      startsAt: time,
      endsAt: time,
      slotMinutes: whole(15),
      capacity: whole(16),
    },
    success: 201,
    errors: { 409: 'The doctor already has a session at this time.' },
  },
  {
    method: 'post',
    path: '/sessions/{id}/delay',
    tag: 'Doctors and sessions',
    access: queueStaff,
    summary: 'Announce a delay and email waiting patients',
    body: { delayMinutes: whole(15, { minimum: 5, maximum: 240 }), reason },
    success: 204,
  },
  {
    method: 'post',
    path: '/sessions/{id}/cancel',
    tag: 'Doctors and sessions',
    access: queueStaff,
    summary: 'Cancel a session and its appointments, and tell the patients',
    description: 'Everything is saved together, or nothing is.',
    body: { reason },
    errors: { 409: 'A patient is inside, or the session is already closed.' },
  },

  {
    method: 'post',
    path: '/sessions/{id}/appointments',
    tag: 'Booking and queue',
    access: ['PATIENT', 'RECEPTIONIST'],
    summary: 'Book the next free serial',
    description: 'Patients book for themselves. Reception sends `patientId`.',
    idempotent: true,
    body: { 'patientId?': uuid },
    success: 201,
    errors: { 409: 'Full, closed, or already booked.' },
  },
  {
    method: 'get',
    path: '/appointments/mine',
    tag: 'Booking and queue',
    access: ['PATIENT'],
    summary: 'My appointments',
  },
  {
    method: 'get',
    path: '/appointments/{id}/live',
    tag: 'Booking and queue',
    access: ['PATIENT'],
    summary: 'My place in the queue and estimated wait',
  },
  {
    method: 'post',
    path: '/appointments/{id}/cancel',
    tag: 'Booking and queue',
    access: ['PATIENT', 'RECEPTIONIST'],
    summary: 'Cancel an appointment',
    body: { 'reason?': reason },
    success: 204,
  },
  {
    method: 'post',
    path: '/appointments/{id}/review',
    tag: 'Booking and queue',
    access: ['PATIENT'],
    summary: 'Review a completed visit, once',
    body: {
      rating: whole(5, { minimum: 1, maximum: 5 }),
      comment: nullable(text('Kind and clear')),
    },
    success: 201,
    errors: { 409: 'Not completed, or already reviewed.' },
  },
  {
    method: 'get',
    path: '/sessions/{id}/display',
    tag: 'Booking and queue',
    access: 'public',
    summary: 'The waiting-room screen: serials only, no names',
  },
  {
    method: 'get',
    path: '/sessions/{id}/queue',
    tag: 'Booking and queue',
    access: ['DOCTOR', 'RECEPTIONIST', 'ADMIN'],
    summary: 'The full queue. Only the doctor sees medical notes',
  },
  {
    method: 'post',
    path: '/sessions/{id}/call-next',
    tag: 'Booking and queue',
    access: queueStaff,
    summary: 'Complete the current patient and call the next',
    description:
      'Send who you believe is inside, or null. If two people press together, only one succeeds.',
    body: { currentAppointmentId: nullable(uuid) },
    errors: { 409: 'The queue has changed.' },
  },
  {
    method: 'post',
    path: '/sessions/{id}/finish',
    tag: 'Booking and queue',
    access: queueStaff,
    summary: 'Finish a session and mark absent patients',
    success: 204,
    errors: { 409: 'Patients are still waiting.' },
  },
  ...(
    [
      ['check-in', 'Check a patient in'],
      ['skip', 'Skip the patient who was called but is not there'],
      ['rejoin', 'Return a skipped patient, after the next two'],
      ['no-show', 'Mark a patient as not present'],
    ] as const
  ).map(([path, summary]): Operation => ({
    method: 'post',
    path: `/appointments/{id}/${path}`,
    tag: 'Booking and queue',
    access: queueStaff,
    summary,
    success: 204,
    errors: { 409: 'The queue has changed.' },
  })),

  {
    method: 'get',
    path: '/lab/tests',
    tag: 'Laboratory',
    access: desk,
    summary: 'Tests that can be ordered, with prices',
  },
  {
    method: 'get',
    path: '/lab/orders',
    tag: 'Laboratory',
    access: desk,
    summary: 'Recent lab orders of the branch',
    query: { search: text('PT-20001') },
  },
  {
    method: 'post',
    path: '/lab/orders',
    tag: 'Laboratory',
    access: desk,
    summary: 'Order tests, which also creates the invoice',
    idempotent: true,
    body: { patientId: uuid, testIds: list(uuid) },
    success: 201,
  },
  {
    method: 'get',
    path: '/lab/items',
    tag: 'Laboratory',
    access: ['LAB_TECHNICIAN', 'PATHOLOGIST'],
    summary: 'The branch’s tests and how many are at each stage',
    query: {
      stage: choice(
        'ORDERED',
        'SAMPLE_COLLECTED',
        'PROCESSING',
        'RESULT_ENTERED',
        'APPROVED',
        'DELIVERED',
      ),
    },
  },
  {
    method: 'get',
    path: '/lab/items/{id}',
    tag: 'Laboratory',
    access: ['LAB_TECHNICIAN', 'PATHOLOGIST'],
    summary: 'One test with its results and history',
  },
  ...(
    [
      ['collect', 'LAB_TECHNICIAN', 'Record that the sample was collected', {}],
      ['start', 'LAB_TECHNICIAN', 'Start processing', {}],
      ['reject-sample', 'LAB_TECHNICIAN', 'Reject the sample and ask for a new one', { reason }],
      [
        'result',
        'LAB_TECHNICIAN',
        'Enter the result',
        {
          values: {
            type: 'object',
            additionalProperties: { type: 'number' },
            example: { hba1c: 6.1 },
          },
        },
      ],
      ['approve', 'PATHOLOGIST', 'Approve the result and release the report', {}],
      ['return', 'PATHOLOGIST', 'Return the result to the technician', { reason }],
      ['correct', 'PATHOLOGIST', 'Withdraw an approved report to correct it', { reason }],
      ['hand-over', 'RECEPTIONIST', 'Record that a printed report was handed over', {}],
    ] as const
  ).map(([path, role, summary, extra]): Operation => ({
    method: 'post',
    path: `/lab/items/{id}/${path}`,
    tag: 'Laboratory',
    access: [role],
    summary,
    body: { version, ...extra },
    success: 204,
    errors: { 409: stale },
  })),
  {
    method: 'get',
    path: '/lab/reports',
    tag: 'Laboratory',
    access: ['PATIENT'],
    summary: 'My tests and how far they are',
  },
  {
    method: 'post',
    path: '/lab/reports/{id}/open',
    tag: 'Laboratory',
    access: ['PATIENT', 'RECEPTIONIST', 'DOCTOR'],
    summary: 'Read an approved report',
    description: 'A POST because every view is recorded, and the patient’s first one delivers it.',
    errors: { 409: 'The report is not ready.' },
  },

  {
    method: 'get',
    path: '/lab/patients/{id}/reports',
    tag: 'Laboratory',
    access: ['DOCTOR'],
    summary: 'Approved reports of a patient the doctor is treating',
    description: 'From check-in until 30 days after a session with this doctor.',
  },
  {
    method: 'get',
    path: '/lab/catalogue',
    tag: 'Laboratory',
    access: ['ADMIN'],
    summary: 'All tests with prices, units and normal ranges',
  },
  {
    method: 'post',
    path: '/lab/catalogue',
    tag: 'Laboratory',
    access: ['ADMIN'],
    summary: 'Add a test',
    body: labTest,
    success: 201,
    errors: { 409: 'Another test has this name.' },
  },
  {
    method: 'put',
    path: '/lab/catalogue/{id}',
    tag: 'Laboratory',
    access: ['ADMIN'],
    summary: 'Change a test or switch it off',
    description: 'Earlier reports and invoices keep their own ranges and prices.',
    body: labTest,
    errors: { 409: 'Another test has this name.' },
  },

  {
    method: 'get',
    path: '/billing/invoices',
    tag: 'Finance',
    access: cashiers,
    summary: 'Invoices of the branch. Admins see all',
    query: { ...paging, filter: choice('all', 'due', 'refund'), search: text('INV-9001') },
  },
  {
    method: 'get',
    path: '/billing/invoices/mine',
    tag: 'Finance',
    access: ['PATIENT'],
    summary: 'My bills',
  },
  {
    method: 'get',
    path: '/billing/invoices/{id}',
    tag: 'Finance',
    access: ['PATIENT', ...cashiers],
    summary: 'One invoice with its lines and payments',
  },
  {
    method: 'post',
    path: '/billing/invoices/{id}/payments',
    tag: 'Finance',
    access: cashiers,
    summary: 'Record a payment, in full or in part',
    idempotent: true,
    body: { amountPaisa: paisa(50_000) },
    success: 201,
    errors: { 409: 'More than is due, or the invoice is closed.' },
  },
  {
    method: 'post',
    path: '/billing/invoices/{id}/refunds',
    tag: 'Finance',
    access: ['FINANCE', 'ADMIN'],
    summary: 'Record a refund',
    idempotent: true,
    body: { amountPaisa: paisa(50_000), reason },
    success: 201,
    errors: { 409: 'More than was paid.' },
  },
  {
    method: 'put',
    path: '/billing/invoices/{id}/discount',
    tag: 'Finance',
    access: cashiers,
    summary: 'Set the discount. Above 10% needs a department head or admin',
    body: { discountPaisa: paisa(10_000), reason },
    success: 204,
  },
  {
    method: 'get',
    path: '/billing/report',
    tag: 'Finance',
    access: ['FINANCE', 'ADMIN'],
    summary: 'Collection by day and branch',
    query: period,
  },

  {
    method: 'get',
    path: '/notifications/to-phone',
    tag: 'Notifications',
    access: desk,
    summary: 'Patients whom an email could not reach',
  },
  {
    method: 'post',
    path: '/notifications/{id}/phoned',
    tag: 'Notifications',
    access: desk,
    summary: 'Record that a patient was phoned',
    success: 204,
  },
  {
    method: 'get',
    path: '/notifications',
    tag: 'Notifications',
    access: ['ADMIN'],
    summary: 'Every email the system has written',
    query: { ...paging, status: choice('PENDING', 'SENT', 'FAILED', 'NO_EMAIL') },
  },
  {
    method: 'post',
    path: '/notifications/{id}/retry',
    tag: 'Notifications',
    access: ['ADMIN'],
    summary: 'Send a failed email again',
    success: 204,
  },

  {
    method: 'get',
    path: '/branches',
    tag: 'Administration',
    access: 'public',
    summary: 'List the branches',
  },
  {
    method: 'post',
    path: '/branches',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Add a branch',
    body: branch,
    success: 201,
  },
  {
    method: 'put',
    path: '/branches/{id}',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Change a branch',
    body: branch,
  },
  {
    method: 'get',
    path: '/staff',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'List staff accounts',
    query: { status: choice('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED') },
  },
  {
    method: 'get',
    path: '/staff/credentials/{id}',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Open an uploaded certificate',
  },
  {
    method: 'post',
    path: '/staff/{id}/decision',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Approve, reject, suspend or reactivate an account',
    description: 'Rejecting and suspending need a reason. Suspending signs the person out at once.',
    body: { decision: choice('APPROVE', 'REJECT', 'SUSPEND', 'REACTIVATE'), 'reason?': reason },
    success: 204,
    errors: { 409: 'Another admin has already decided.' },
  },
  {
    method: 'put',
    path: '/staff/{id}/department-head',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Name or remove a department head',
    body: { isDeptHead: { type: 'boolean' } },
    success: 204,
  },
  {
    method: 'put',
    path: '/staff/{id}/assisted-doctors',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Choose the doctors a receptionist assists',
    body: { doctorIds: list(uuid) },
    success: 204,
  },
  {
    method: 'post',
    path: '/staff/admins',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Invite another admin by email',
    body: { name: text('Farzana Haque'), email },
    success: 201,
    errors: { 409: 'The email is already used.' },
  },
  {
    method: 'get',
    path: '/logs',
    tag: 'Administration',
    access: ['DOCTOR', 'RECEPTIONIST', 'LAB_TECHNICIAN', 'PATHOLOGIST', 'FINANCE'],
    summary: 'The log of my department and branch. Doctors see their own sessions',
    query: { ...paging, action: text('PATIENT_CALLED'), person: text('Tanjila'), date: day },
  },
  {
    method: 'get',
    path: '/audit-logs',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Who changed what, when and why',
    query: { ...paging, search: text('refund'), branchId: uuid, role: choice(...everyone) },
  },
  {
    method: 'get',
    path: '/dashboard',
    tag: 'Administration',
    access: ['ADMIN'],
    summary: 'Figures for a period of up to 92 days',
    query: period,
  },
];

const errorNames: Record<number, string> = {
  400: 'Something sent is not valid.',
  401: 'Sign in first.',
  403: 'This role may not do this.',
  404: 'Not found, or it belongs to someone else.',
};

/** A name that ends in "?" is optional. */
function bodySchema(fields: Json) {
  const names = Object.keys(fields);
  return {
    type: 'object',
    required: names.filter((name) => !name.endsWith('?')),
    properties: Object.fromEntries(names.map((name) => [name.replace('?', ''), fields[name]])),
  };
}

function describe(operation: Operation): Json {
  const { access, body, query, errors, success = 200 } = operation;
  const isPublic = access === 'public';
  const hasId = operation.path.includes('{id}');
  const failures: Partial<Record<number, string>> = {
    ...((body || query || operation.idempotent) && { 400: errorNames[400]! }),
    ...(!isPublic && { 401: errorNames[401]!, 403: errorNames[403]! }),
    ...(hasId && { 404: errorNames[404]! }),
    ...errors,
  };
  const who = isPublic
    ? 'Anyone, without an account.'
    : access.length === everyone.length
      ? 'Any signed-in person.'
      : `Roles: ${access.join(', ')}.`;
  return {
    tags: [operation.tag],
    summary: operation.summary,
    description: [who, operation.description].filter(Boolean).join('\n\n'),
    security: isPublic ? [] : [{ accessToken: [] }],
    parameters: [
      ...(hasId ? [{ name: 'id', in: 'path', required: true, schema: uuid }] : []),
      ...Object.entries(query ?? {}).map(([name, schema]) => ({ name, in: 'query', schema })),
      ...(operation.idempotent
        ? [
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: true,
              schema: uuid,
              description:
                'A new UUID for each intended action. Send the same one when retrying, and the first result is returned.',
            },
          ]
        : []),
    ],
    ...(body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: bodySchema(body) } },
      },
    }),
    responses: {
      [success]: { description: success === 204 ? 'Done. Nothing is returned.' : 'Success' },
      ...Object.fromEntries(
        Object.entries(failures).map(([status, description]) => [
          status,
          {
            description,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        ]),
      ),
    },
  };
}

export function createOpenApiDocument(): Json {
  const paths: Record<string, Json> = {};
  for (const operation of operations) {
    (paths[operation.path] ??= {})[operation.method] = describe(operation);
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'MedAxis API',
      version: '1.0.0',
      description: [
        'All people and records are fictional.',
        '**To try it:** send `POST /auth/login` with a demo account from the README, copy `accessToken`, and paste it into **Authorize**.',
        'Money is in paisa. Times are UTC. Every error has a `code`, a `message` that is safe to show, and a `requestId` that matches the server log.',
        'Records that belong to someone else answer 404, not 403, so the API does not confirm that they exist.',
      ].join('\n\n'),
    },
    servers: [{ url: '/api' }],
    tags: [...new Set(operations.map(({ tag }) => tag))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: { accessToken: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: text('SESSION_FULL'),
                message: text('This session is full.'),
                details: list({
                  type: 'object',
                  properties: { field: text('phone'), message: text('Enter an 11-digit number.') },
                }),
                requestId: uuid,
              },
            },
          },
        },
      },
    },
  };
}
