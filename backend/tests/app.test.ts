import express from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { requestLogger } from '../src/lib/logger.js';
import { createDatabase } from '../src/lib/prisma.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { createTestDatabase } from './test-database.js';

const logger = pino({ level: 'silent' });
const db = createTestDatabase();
const unreachableDb = createDatabase('postgresql://nobody@127.0.0.1:1/none_test');
const app = createApp({ db, logger });

afterAll(() => Promise.all([db.$disconnect(), unreachableDb.$disconnect()]));

describe('health', () => {
  it('reports ready when the database answers', async () => {
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready' });
  });

  it('stays alive but not ready when the database is down', async () => {
    const broken = createApp({ db: unreachableDb, logger });
    expect((await request(broken).get('/api/health')).status).toBe(200);

    const ready = await request(broken).get('/api/health/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });
});

describe('errors', () => {
  it('returns 404 with a request ID that matches the header', async () => {
    const res = await request(app).get('/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('rejects broken JSON', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken"');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('names invalid fields, and hides the cause of unexpected errors', async () => {
    const failing = express();
    failing.use(requestLogger(logger));
    failing.get('/invalid', () => {
      z.object({ phone: z.string() }).parse({});
    });
    failing.get('/crash', () => {
      throw new Error('secret connection string');
    });
    failing.use(errorHandler);

    const invalid = await request(failing).get('/invalid');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.details[0].field).toBe('phone');

    const crash = await request(failing).get('/crash');
    expect(crash.status).toBe(500);
    expect(crash.text).not.toContain('secret');
  });
});

describe('request log', () => {
  it('leaves out query strings and headers', async () => {
    const lines: string[] = [];
    const logged = createApp({ db, logger: pino({}, { write: (line) => lines.push(line) }) });
    await request(logged)
      .get('/api/health?phone=01700000000')
      .set('Authorization', 'Bearer hidden-token');

    expect(lines.join()).toContain('/api/health');
    expect(lines.join()).not.toContain('01700000000');
    expect(lines.join()).not.toContain('hidden-token');
  });
});
