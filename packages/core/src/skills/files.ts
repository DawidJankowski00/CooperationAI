import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Every regular file of a skill folder, by path relative to it (forward slashes), sorted.
 * Uses `lstatSync` and never follows symbolic links (or non-regular entries); any skipped
 * symlink paths are appended to `skippedLinks` when provided.
 */
export function readSkillFiles(dir: string, skippedLinks?: string[]): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (folder: string) => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name);
      let st;
      try {
        st = lstatSync(path);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) {
        skippedLinks?.push(relative(dir, path).replaceAll('\\', '/'));
        continue;
      }
      if (st.isDirectory()) walk(path);
      else if (st.isFile())
        files.set(relative(dir, path).replaceAll('\\', '/'), readFileSync(path, 'utf8'));
    }
  };
  walk(dir);
  skippedLinks?.sort((a, b) => a.localeCompare(b));
  return new Map([...files].sort(([a], [b]) => a.localeCompare(b)));
}

/** A content hash of a skill folder: names and texts, line endings ignored. */
export function hashSkill(files: ReadonlyMap<string, string>): string {
  const hash = createHash('sha256');
  for (const [name, text] of files) hash.update(`${name}\0${text.replaceAll('\r\n', '\n')}\0`);
  return `sha256:${hash.digest('hex')}`;
}

export function hashSkillDir(dir: string): string | null {
  return existsSync(join(dir, 'SKILL.md')) ? hashSkill(readSkillFiles(dir)) : null;
}

/** The front matter fields of a SKILL.md (simple `key: value` lines), or null without one. */
export function skillFrontMatter(text: string): Record<string, string> | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(text);
  if (!match) return null;
  const fields: Record<string, string> = {};
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (field) fields[field[1] as string] = (field[2] ?? '').trim();
  }
  return fields;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Problems with a skill folder against the Agent Skills format (agentskills.io; the tools of §8
 * read it): `SKILL.md` starting with front matter, a `name` of 1–64 lowercase letters, digits and
 * single hyphens equal to the folder name, a `description` of 1–1024 characters.
 */
export function skillFormatProblems(dir: string): string[] {
  const folder = dir.replaceAll('\\', '/').split('/').pop() ?? '';
  const file = join(dir, 'SKILL.md');
  if (!existsSync(file)) return [`${folder}: no SKILL.md`];
  const front = skillFrontMatter(readFileSync(file, 'utf8'));
  if (!front) return [`${folder}: SKILL.md must start with front matter between --- lines`];
  const problems: string[] = [];
  const name = front['name'] ?? '';
  if (!NAME.test(name) || name.length > 64)
    problems.push(`${folder}: name "${name}" must be 1–64 lowercase letters, digits and hyphens`);
  if (name !== folder) problems.push(`${folder}: name "${name}" must equal the folder name`);
  const description = front['description'] ?? '';
  if (!description) problems.push(`${folder}: description is missing`);
  if (description.length > 1024)
    problems.push(`${folder}: description is ${description.length} characters (at most 1024)`);
  return problems;
}
