import { describe, test, expect } from 'bun:test';
import * as path from 'path';
import { TEMP_DIR, isPathWithin, IS_WINDOWS } from '../src/platform';

describe('platform constants', () => {
  test('TEMP_DIR is /tmp on non-Windows', () => {
    if (!IS_WINDOWS) {
      expect(TEMP_DIR).toBe('/tmp');
    }
  });

  test('IS_WINDOWS reflects process.platform', () => {
    expect(IS_WINDOWS).toBe(process.platform === 'win32');
  });
});

describe('isPathWithin', () => {
  test('path inside directory returns true', () => {
    const dir = path.resolve('tmp-fixture');
    expect(isPathWithin(path.join(dir, 'foo'), dir)).toBe(true);
  });

  test('path outside directory returns false', () => {
    expect(isPathWithin(path.resolve('other', 'foo'), path.resolve('tmp-fixture'))).toBe(false);
  });

  test('exact match returns true', () => {
    const dir = path.resolve('tmp-fixture');
    expect(isPathWithin(dir, dir)).toBe(true);
  });

  test('partial prefix does not match (path traversal)', () => {
    // /tmp-evil should NOT match /tmp
    expect(isPathWithin(path.resolve('tmp-fixture-evil', 'foo'), path.resolve('tmp-fixture'))).toBe(false);
  });

  test('nested path returns true', () => {
    const dir = path.resolve('tmp-fixture');
    expect(isPathWithin(path.join(dir, 'a', 'b', 'c'), dir)).toBe(true);
  });
});
