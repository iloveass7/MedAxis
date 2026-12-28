// @vitest-environment node
import { expect, it } from 'vitest';
import { toCsv } from './csv';

it('quotes special characters and stops formulas', () => {
  expect(toCsv([['Dhanmondi, "Main"', '=SUM(A1)', -5, 'Uttara']])).toBe(
    '\uFEFF"Dhanmondi, ""Main""",\'=SUM(A1),-5,Uttara\r\n',
  );
});
