import { describe, expect, test } from 'vitest';
import { format } from '../src/core/num';

describe('format', () => {
  test('small numbers are whole', () => {
    expect(format(0)).toBe('0');
    expect(format(7.9)).toBe('7');
    expect(format(999)).toBe('999');
  });
  test('suffixes up to trillions', () => {
    expect(format(1200)).toBe('1.2K');
    expect(format(12_345)).toBe('12K');
    expect(format(3_400_000)).toBe('3.4M');
    expect(format(5.6e9)).toBe('5.6B');
    expect(format(7.8e12)).toBe('7.8T');
  });
  test('scientific past trillions', () => {
    expect(format(1.2e15)).toBe('1.2e15');
    expect(format(1e48)).toBe('1e48');
  });
  test('negative numbers', () => {
    expect(format(-1500)).toBe('-1.5K');
  });
});
