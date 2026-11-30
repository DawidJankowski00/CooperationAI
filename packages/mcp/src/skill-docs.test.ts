import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { NEVER_BREAK } from '@cooperationai/core';
import { createCoopMcpServer } from './server.js';

// The own skills (CA-16) checked against the real MCP tools (moved here from the adapters, CA-17).
const ownSkillsDir = () => resolve(dirname(fileURLToPath(import.meta.url)), '../../../skills');
const temps: string[] = [];
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'coop-skill-docs-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  while (temps.length) rmSync(temps.pop() as string, { recursive: true, force: true });
});
function put(root: string, rel: string, text: string) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, 'utf8');
}
const get = (root: string, rel: string) => readFileSync(join(root, rel), 'utf8');

describe('CooperationAI own skills and the MCP tools', () => {
  it('coop-workflow agrees with the rules: every MCP tool it names exists', async () => {
    const text = get(ownSkillsDir(), 'coop-workflow/SKILL.md');
    const named = new Set(text.match(/coop_[a-z_]+/g));
    const server = createCoopMcpServer({ cwd: temp() });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientSide);
    const tools = new Set((await client.listTools()).tools.map((t) => t.name));
    await client.close();
    for (const name of named) expect([name, tools.has(name)]).toEqual([name, true]);
    expect(named.size).toBeGreaterThanOrEqual(8);
    expect(NEVER_BREAK.length).toBeGreaterThan(0);
  });

  it('the example plan of coop-plan passes the real coop_plan validation (DoD)', async () => {
    const text = get(ownSkillsDir(), 'coop-plan/SKILL.md');
    const block = /```json coop_plan\n([\s\S]*?)\n```/.exec(text)?.[1];
    expect(block).toBeDefined();
    const plan = JSON.parse(block as string) as { tasks: { estimate: string }[] };

    const root = join(temp(), 'demo');
    put(
      root,
      '.coop/config.json',
      JSON.stringify({ prefix: 'AP', tasksDir: '.coop/tasks', planFile: '.coop/plan.md' }),
    );
    put(root, '.coop/plan.md', '# Plan\n');
    const server = createCoopMcpServer({ cwd: root, now: () => new Date('2026-11-29T12:00:00Z') });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientSide);
    const call = async (name: string, args: Record<string, unknown>) =>
      (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        content: { text: string }[];
      };
    try {
      expect(
        (await call('coop_hello', { agent: 'claude-code', tool: 'claude-code' })).isError,
      ).not.toBe(true);
      const result = await call('coop_plan', plan as unknown as Record<string, unknown>);
      expect([result.isError === true, result.content[0]?.text]).toEqual([
        false,
        expect.stringMatching(/^Created AP-E\d+, AP-\d+/),
      ]);
      const files = readdirSync(join(root, '.coop/tasks'));
      expect(files).toHaveLength(1 + plan.tasks.length);
      expect(get(root, '.coop/plan.md')).toMatch(/Which columns should the CSV have/);
      // The same plan with a task above 2 days is refused, so the check is real.
      const tooBig = structuredClone(plan);
      (tooBig.tasks[0] as { estimate: string }).estimate = '3d';
      expect((await call('coop_plan', tooBig as unknown as Record<string, unknown>)).isError).toBe(
        true,
      );
    } finally {
      await client.close();
    }
  });
});
