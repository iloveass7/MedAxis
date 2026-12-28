import { expect, it } from 'vitest';
import type { Role } from '../lib/types';
import { homePath, navItems } from './AppShell';

const pagesFor = (role: Role) =>
  navItems.filter((item) => item.roles.includes(role)).map((item) => item.to);

it('gives each role a home page and only its own menu', () => {
  const roles: Role[] = [
    'PATIENT',
    'DOCTOR',
    'RECEPTIONIST',
    'LAB_TECHNICIAN',
    'PATHOLOGIST',
    'FINANCE',
    'ADMIN',
  ];
  for (const role of roles) expect(homePath(role)).not.toBe('/welcome');
  expect(pagesFor('DOCTOR')).toEqual(['/queue', '/sessions', '/logs']);
  expect(pagesFor('LAB_TECHNICIAN')).toEqual(['/lab', '/logs']);
  expect(pagesFor('FINANCE')).toEqual(['/invoices', '/collection', '/logs']);
  expect(pagesFor('PATIENT').some((path) => path.startsWith('/admin'))).toBe(false);
});
