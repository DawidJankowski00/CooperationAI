import { describe, expect, it } from 'vitest';
import { packageName } from './index.js';

describe('core', () => {
  it('exports its package name', () => {
    expect(packageName).toBe('@cooperationai/core');
  });
});
