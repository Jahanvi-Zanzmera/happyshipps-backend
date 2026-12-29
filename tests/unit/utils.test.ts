import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from '../../src/utils/concurrency';
import { MAX_PAGE_SIZE, readPagination } from '../../src/utils/pagination';
import { containsRegExp } from '../../src/utils/strings';

describe('readPagination', () => {
  it('uses defaults for missing and invalid values', () => {
    expect(readPagination({})).toEqual({ page: 1, limit: 10, skip: 0 });
    expect(readPagination({ page: '-1', limit: 'x' })).toEqual({ page: 1, limit: 10, skip: 0 });
  });

  it('limits the page size', () => {
    expect(readPagination({ page: '2', limit: '999999' })).toEqual({ page: 2, limit: MAX_PAGE_SIZE, skip: MAX_PAGE_SIZE });
  });
});

describe('containsRegExp', () => {
  it('matches input literally and without regard to case', () => {
    expect(containsRegExp('a.b').test('xA.Bx')).toBe(true);
    expect(containsRegExp('.*').test('anything')).toBe(false);
  });
});

describe('mapWithConcurrency', () => {
  it('keeps the order and never exceeds the limit', async () => {
    let running = 0;
    let highest = 0;
    const result = await mapWithConcurrency([3, 1, 2, 1], 2, async (value) => {
      highest = Math.max(highest, (running += 1));
      await new Promise((resolve) => setTimeout(resolve, value));
      running -= 1;
      return value * 2;
    });
    expect(result).toEqual([6, 2, 4, 2]);
    expect(highest).toBe(2);
  });
});
