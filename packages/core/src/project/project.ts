import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { readProjectConfig, type ProjectConfig } from '../config/project-config.js';
import { parseOwnerQuestions, type OwnerQuestion } from '../config/questions.js';
import { TaskGraph } from '../graph/graph.js';
import { parseTaskFile, type TaskFileProblem } from '../tasks/parse.js';
import type { Task } from '../tasks/schema.js';

/**
 * An expected failure of a project operation. `kind` says why, so each front end can answer in
 * its own way (CLI exit code, MCP error result, HTTP status).
 */
export class CoopError extends Error {
  constructor(
    readonly kind: 'refused' | 'usage' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

export interface Project {
  root: string;
  config: ProjectConfig;
  tasksDir: string;
  planFile: string;
  coopDir: string;
}

/** A task file name: `CA-07-progress-view.md`, `CA-E1-board.md` (README, _template… are not tasks). */
export const TASK_FILE_NAME = /^[A-Z][A-Z0-9]*-E?\d{1,4}(-.*)?\.md$/;

const hasCoop = (dir: string) => existsSync(join(dir, '.coop'));

/**
 * The connected project for a folder: the nearest parent with `.coop/`; inside a task worktree
 * (where `.coop/` does not exist) the main checkout found through git.
 */
export function findProjectRoot(start: string): string {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    if (hasCoop(dir)) return dir;
    if (dirname(dir) === dir) break;
  }
  try {
    const common = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      {
        cwd: start,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true,
      },
    ).trim();
    // git prints "C:/…" on Windows: resolve() gives the platform's own form.
    const main = resolve(dirname(common));
    if (hasCoop(main)) return main;
  } catch {
    // Not in a git repository.
  }
  throw new CoopError(
    'not_found',
    `No CooperationAI project here (no .coop folder in ${resolve(start)} or above). Connect one with "coop connect".`,
  );
}

/** Opens the project of a folder (or exactly `explicit`, when given) and reads its config. */
export async function openProject(cwd: string, explicit?: string): Promise<Project> {
  const root = explicit ? resolve(cwd, explicit) : findProjectRoot(cwd);
  if (explicit && !hasCoop(root)) {
    throw new CoopError('not_found', `${root} is not a CooperationAI project (no .coop folder).`);
  }
  const parsed = await readProjectConfig(root);
  if (!parsed.ok) throw new CoopError('not_found', `${parsed.path}: ${parsed.reason}`);
  const inRoot = (path: string) => (isAbsolute(path) ? path : join(root, path));
  return {
    root,
    config: parsed.config,
    tasksDir: inRoot(parsed.config.tasksDir),
    planFile: inRoot(parsed.config.planFile),
    coopDir: join(root, '.coop'),
  };
}

export interface LoadedTask {
  file: string;
  task: Task;
  body: string;
}

export interface ProjectState {
  tasks: LoadedTask[];
  problems: TaskFileProblem[];
  questions: OwnerQuestion[];
  graph: TaskGraph;
}

/** Reads every task file and the owner questions, and builds the graph. Bad files are reported. */
export function loadProjectState(project: Project): ProjectState {
  const tasks: LoadedTask[] = [];
  const problems: TaskFileProblem[] = [];
  const names = existsSync(project.tasksDir)
    ? readdirSync(project.tasksDir).filter((n) => TASK_FILE_NAME.test(n))
    : [];
  for (const name of names.sort()) {
    const file = join(project.tasksDir, name);
    const parsed = parseTaskFile(readFileSync(file, 'utf8'), file);
    if (parsed.ok) tasks.push({ file, task: parsed.task, body: parsed.document.body });
    else problems.push(...parsed.problems);
  }
  const questions = existsSync(project.planFile)
    ? parseOwnerQuestions(readFileSync(project.planFile, 'utf8'))
    : [];
  const answered = new Set(questions.filter((q) => q.answered).map((q) => q.id));
  const graph = new TaskGraph(
    tasks.map((t) => t.task),
    { answeredQuestions: answered },
  );
  return { tasks, problems, questions, graph };
}

export function findLoadedTask(state: ProjectState, id: string): LoadedTask {
  const wanted = id.trim().toUpperCase();
  const found = state.tasks.find((t) => t.task.id === wanted);
  if (!found) throw new CoopError('not_found', `There is no task ${wanted}.`);
  return found;
}
