import { packageName as coreName } from '@cooperationai/core';
import { describe, expect, it } from 'vitest';
import { packageName } from './index.js';

// Guards the workspace setup: a package imports another one by name without a previous build.
describe('cli', () => {
  it('resolves a workspace package from its sources', () => {
    expect(packageName).toBe('cooperationai');
    expect(coreName).toBe('@cooperationai/core');
  });
});
