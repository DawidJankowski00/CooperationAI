import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  parseOwnerQuestions,
  parseTaskFile,
  readProjectConfig,
  TaskGraph,
  type OwnerQuestion,
  type ProjectConfig,
  type Task,
  type TaskFileProblem,
} from '@cooperationai/core';
import { CliError, EXIT } from './io.js';

export interface Project {
  root: string;
  config: ProjectConfig;
  tasksDir: string;
  planFile: string;
  coopDir: string;
}

/** A task file name: `CA-07-progress-view.md`, `CA-E1-board.md` (README, _template… are not tasks). */
const TASK_FILE = /^[A-Z][A-Z0-9]*-E?\d{1,4}(-.*)?\.md$/;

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
      },
    ).trim();
    const main = dirname(common);
    if (hasCoop(main)) return main;
  } catch {
    // Not in a git repository.
  }
  throw new CliError(
    EXIT.notFound,
    `No CooperationAI project here (no .coop folder in ${resolve(start)} or above). Connect one with "coop connect".`,
  );
}

export async function openProject(cwd: string, explicit?: string): Promise<Project> {
  const root = explicit ? resolve(cwd, explicit) : findProjectRoot(cwd);
  if (explicit && !hasCoop(root)) {
    throw new CliError(EXIT.notFound, `${root} is not a CooperationAI project (no .coop folder).`);
  }
  const parsed = await readProjectConfig(root);
  if (!parsed.ok) throw new CliError(EXIT.notFound, `${parsed.path}: ${parsed.reason}`);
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
export function loadState(project: Project): ProjectState {
  const tasks: LoadedTask[] = [];
  const problems: TaskFileProblem[] = [];
  const names = existsSync(project.tasksDir)
    ? readdirSync(project.tasksDir).filter((n) => TASK_FILE.test(n))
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

export function findTask(state: ProjectState, id: string): LoadedTask {
  const wanted = id.toUpperCase();
  const found = state.tasks.find((t) => t.task.id === wanted);
  if (!found) throw new CliError(EXIT.notFound, `There is no task ${wanted}.`);
  return found;
}
