import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiRouters } from '../src/app.js';
import { operations, type Operation } from '../src/docs/openapi.js';
import { Role } from '../src/generated/prisma/client.js';
import { app, createBranch, createPatient, createStaff, ctx, db, type Api } from './support.js';

afterAll(() => db.$disconnect());

const apis = {} as Record<Role, Api>;
beforeAll(async () => {
  const branchId = (await createBranch()).id;
  await Promise.all(
    Object.values(Role).map(async (role) => {
      const person =
        role === 'PATIENT' ? await createPatient() : await createStaff(role, { branchId });
      apis[role] = person.api;
    }),
  );
});

const pathFor = ({ path }: Operation) => path.replace('{id}', randomUUID());

describe('API documentation', () => {
  it('lists every route, and no route that does not exist', () => {
    const real = apiRouters(ctx).flatMap(([prefix, router]) =>
      router.stack.flatMap(({ route }) => {
        if (!route) return [];
        const { methods } = route as unknown as { methods: Record<string, boolean> };
        const path = `${prefix}${route.path === '/' ? '' : route.path}`.replace(':id', '{id}');
        return Object.keys(methods).map((method) => `${method} ${path}`);
      }),
    );
    const documented = operations
      .filter(({ tag }) => tag !== 'Health')
      .map(({ method, path }) => `${method} ${path}`);
    expect(documented.sort()).toEqual(real.sort());
  });

  it('is served as a page and as a file', async () => {
    expect((await request(app).get('/api/docs/')).text).toContain('MedAxis API');
    const { body } = await request(app).get('/api/openapi.json').expect(200);
    expect(body.paths['/lab/items/{id}/approve'].post.description).toContain('PATHOLOGIST');
  });
});

// The documentation says who may call each route. This holds the API to it.
describe('access rules', () => {
  const restricted = operations.filter(({ access }) => access !== 'public');

  it.each(restricted.map((operation) => [`${operation.method} ${operation.path}`, operation]))(
    '%s',
    async (_name, operation) => {
      const { method, access } = operation as Operation;
      const path = pathFor(operation as Operation);
      expect((await request(app)[method](`/api${path}`).send({})).status).toBe(401);

      const refused = Object.values(Role).filter((role) => !access.includes(role));
      await Promise.all(
        refused.map(async (role) => {
          const { status } = await apis[role][method](path).send({});
          expect([403, 404], `${role} got ${status}`).toContain(status);
        }),
      );
    },
  );
});
