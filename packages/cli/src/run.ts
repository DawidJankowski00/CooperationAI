import { parseArgs, type ParseArgsConfig } from 'node:util';
import { doctor, formatDoctor } from '@cooperationai/adapters';
import {
  addQuestions,
  applyAction,
  autoMergeTasks,
  autoMergeText,
  CoopError,
  createTasks,
  isWorkMode,
  loadProjectState,
  openProject,
  setWorkMode,
  WORK_MODE_LABELS,
  WORK_MODES,
  workModePolicy,
  type Actor,
  type TaskAction,
} from '@cooperationai/core';
import { runStdioMcpServer } from '@cooperationai/mcp';
import { ownerActor, resolveAgent } from './actors.js';
import { boardRows, formatBrief, formatTable, mine } from './board.js';
import { connectProject, formatReport } from './connect/connect.js';
import { formatSetupReport, setupMachine } from './setup/index.js';
import { createTaskWorktree, formatWorktreeReport } from './worktree/worktree.js';
import { CliError, EXIT, type ExitCode, type Io } from './io.js';
import { writeProgress } from './progress.js';
import {
  cliVersion,
  ensureServer,
  newServerId,
  openAppWindow,
  removeServerRecord,
  writeServerRecord,
} from './app.js';
import { openBrowser, startCoopServer } from './serve.js';
import { desktopShortcut } from './shortcut.js';

const EXIT_BY_KIND = {
  refused: EXIT.refused,
  usage: EXIT.usage,
  not_found: EXIT.notFound,
} as const;

export const HELP = `coop — CooperationAI from the command line

Usage: coop <command> [options]

Owner
  setup [--mcp] [--remove]        install global coop-connect skill per detected tool (--remove undoes)
  connect [folder | git URL]      connect a project: .coop/, git exclude, registry, stack, agent configs
          [--into <folder>]         where to clone a URL (required for a URL)
          [--init-git]              run git init in a folder that is not a repository
          [--prefix <XX>]           task id prefix of a new project (default from the name)
          [--hook]                  also add Claude Code's optional SessionStart hook
  doctor [--project <folder>]     check what each agent tool expects and what is configured
  board [--mine <agent> [--brief]] the tasks, READY marks what can be taken now
  progress                        write .coop/PROGRESS.md and .coop/PROGRESS.html
  serve [--open] [--port <n>]     start the local web app and API on http://127.0.0.1
  app [--no-open]                 open the app in its own window; starts the server in the background
  shortcut [--remove]             a desktop shortcut for "coop app" (Windows)
  accept <id>                     accept a proposed task
  release <id>                    free a task an agent holds (stale claim)
  block <id> --reason <text>      block a task; unblock <id> --to <status>
  task new --title <t> [...]      a new task with the next free number
  mode [safe|no_tests|turbo_auto|turbo|turbo_plus]
                                  show or set how strict the work is (tests, reviews, merging)
  worktree <id> [--branch t/name] the task's worktree next to the repo, with the rules for agents
  mcp [--project <folder>]        start the MCP server over stdio

Agents (without MCP) — add --as <agent> [--family <f>] or set COOP_AGENT / COOP_FAMILY
  take <id>                       start writing a ready task
  submit <id>                     hand your task to review
  review <id>                     take the review of another family's task
  review <id> --verdict done|repair|blocked [--reason <text>]
  repair <id>                     hand your repaired task back to review
  ask "<question>"                add an owner question (tasks can wait for it)
  task new … --as <agent>         a task you found outside your own

task new options: --title, --area, --depends CA-01,CA-02, --files "a/**,b", --estimate 1d,
  --scope "first;second;third", --done "how it is checked", --goal <text>, --parent CA-E1, --epic

Every command: --project <folder> (default: found from the current folder), --json
coop --version                    the installed version
Exit codes: 0 done · 1 refused by the rules · 2 wrong command line · 3 no project, task or file
`;

const OPTIONS = {
  as: { type: 'string' },
  family: { type: 'string' },
  project: { type: 'string' },
  json: { type: 'boolean' },
  mine: { type: 'string' },
  brief: { type: 'boolean' },
  open: { type: 'boolean' },
  'no-open': { type: 'boolean' },
  version: { type: 'boolean', short: 'v' },
  port: { type: 'string' },
  verdict: { type: 'string' },
  reason: { type: 'string' },
  to: { type: 'string' },
  title: { type: 'string' },
  area: { type: 'string' },
  depends: { type: 'string' },
  files: { type: 'string' },
  estimate: { type: 'string' },
  scope: { type: 'string' },
  done: { type: 'string' },
  goal: { type: 'string' },
  parent: { type: 'string' },
  epic: { type: 'boolean' },
  into: { type: 'string' },
  'init-git': { type: 'boolean' },
  prefix: { type: 'string' },
  hook: { type: 'boolean' },
  mcp: { type: 'boolean' },
  remove: { type: 'boolean' },
  branch: { type: 'string' },
  base: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} satisfies ParseArgsConfig['options'];

const csv = (value: string | undefined, separator = ',') =>
  (value ?? '')
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);

/** Runs one `coop` command; returns the exit code. Never throws for expected failures. */
export async function run(argv: readonly string[], io: Io): Promise<ExitCode> {
  let json = argv.includes('--json');
  try {
    const { values, positionals } = parseArgs({
      args: [...argv],
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
    json = values.json === true;
    const [command, ...rest] = positionals;
    if (values.version) {
      const version = cliVersion();
      io.stdout(json ? `${JSON.stringify({ version })}\n` : `${version ?? 'unknown'}\n`);
      return EXIT.ok;
    }
    if (!command || command === 'help' || values.help) {
      io.stdout(HELP);
      return EXIT.ok;
    }
    const print = (data: unknown, text: string) =>
      io.stdout(json ? `${JSON.stringify(data, null, 2)}\n` : text);
    if (command === 'setup') {
      const report = await setupMachine({
        env: io.env,
        ...(values.mcp ? { mcp: true } : {}),
        ...(values.remove ? { remove: true } : {}),
      });
      print(report, formatSetupReport(report));
      return EXIT.ok;
    }
    if (command === 'connect') {
      const report = await connectProject({
        cwd: io.cwd,
        env: io.env,
        ...(rest[0] ? { target: rest[0] } : {}),
        ...(values.into ? { into: values.into } : {}),
        ...(values['init-git'] ? { initGit: true } : {}),
        ...(values.prefix ? { prefix: values.prefix } : {}),
        ...(values.hook ? { hook: true } : {}),
      });
      print(report, formatReport(report));
      return EXIT.ok;
    }
    if (command === 'mcp') {
      await runStdioMcpServer({
        cwd: io.cwd,
        ...(values.project ? { project: values.project } : {}),
        now: io.now,
      });
      return EXIT.ok;
    }
    if (command === 'app') {
      const { url, started } = await ensureServer({ env: io.env });
      if (!values['no-open']) openAppWindow(url, io.env);
      print(
        { url, started },
        `CooperationAI on ${url} (${started ? 'started in the background' : 'already running'}). Stop it on the Settings page.\n`,
      );
      return EXIT.ok;
    }
    if (command === 'shortcut') {
      const report = await desktopShortcut({ env: io.env, remove: values.remove === true });
      const text = {
        created: `Created ${report.path}. A double click opens CooperationAI in its own window.`,
        removed: `Removed ${report.path}.`,
        none: 'There is no CooperationAI shortcut on the desktop.',
      }[report.result];
      print(report, `${text}\n`);
      return EXIT.ok;
    }
    if (command === 'serve') {
      let project = null;
      try {
        project = await openProject(io.cwd, values.project);
      } catch (error) {
        if (values.project) throw error;
      }
      const port = values.port === undefined ? (project?.config.port ?? 4747) : Number(values.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535)
        throw new CliError(EXIT.usage, `--port must be a port number, not "${values.port}".`);
      let requestStop = () => {};
      const stopRequested = new Promise<void>((done) => (requestStop = done));
      const instanceId = newServerId();
      const version = cliVersion();
      const {
        server,
        url,
        port: actualPort,
      } = await startCoopServer({
        project,
        port,
        env: io.env,
        now: io.now,
        instanceId,
        ...(version ? { version } : {}),
        onStopRequest: requestStop,
      });
      await writeServerRecord(io.env, { id: instanceId, url, pid: process.pid });
      print({ url, port: actualPort }, `CooperationAI on ${url} (Ctrl+C stops it).\n`);
      if (values.open) openBrowser(url);
      await new Promise<void>((resolveStop) => {
        const stop = () => {
          process.off('SIGINT', stop);
          process.off('SIGTERM', stop);
          removeServerRecord(io.env, instanceId);
          void server.close().finally(resolveStop);
        };
        void stopRequested.then(stop);
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
      });
      return EXIT.ok;
    }
    const project = await openProject(io.cwd, values.project);
    const agentActor = (): Actor & { kind: 'agent' } => {
      const agent = resolveAgent(values.as, values.family, io.env);
      return { kind: 'agent', id: agent.id, family: agent.family };
    };
    const needId = () => {
      const id = rest[0];
      if (!id)
        throw new CliError(
          EXIT.usage,
          `"coop ${command}" needs a task id, e.g. coop ${command} CA-07.`,
        );
      return id;
    };
    const step = async (action: TaskAction, actor: Actor) => {
      const result = await applyAction(project, needId(), action, actor, io.now());
      const handedIn = action.type === 'submit' || action.type === 'repair_done';
      const autoMerge = handedIn
        ? await autoMergeTasks(project, { now: io.now(), env: io.env })
        : { merged: [], waiting: [] };
      await writeProgress(project, loadProjectState(project), io.now());
      const merge = autoMergeText(autoMerge, result.id);
      print(
        handedIn ? { ...result, autoMerge } : result,
        `${result.id}: ${result.from} → ${result.to} (${action.type}).\n${merge ? `${merge}\n` : ''}`,
      );
      return EXIT.ok;
    };

    switch (command) {
      case 'doctor': {
        const home = io.env['HOME'] ?? io.env['USERPROFILE'];
        const report = doctor(project.root, {
          env: io.env,
          ...(home ? { home } : {}),
        });
        print(report, formatDoctor(report));
        return EXIT.ok;
      }
      case 'board': {
        const state = loadProjectState(project);
        if (values.mine) {
          const agent = resolveAgent(values.mine, values.family, io.env);
          const result = mine(state, agent.id, agent.family);
          const rows = boardRows(state).filter((r) =>
            [...result.waiting, ...result.canTake].includes(r.id),
          );
          print(
            { agent: agent.id, ...result },
            values.brief
              ? formatBrief(rows, agent.id, result)
              : result.waiting.length
                ? `Waiting for ${agent.id}:\n${formatTable(rows)}`
                : `Nothing waits for ${agent.id}. Tasks it can take now:\n${rows.length ? formatTable(rows) : '(none)\n'}`,
          );
          return EXIT.ok;
        }
        const rows = boardRows(state);
        const problems = [
          ...state.graph.problems.map((p) => p.message),
          ...state.problems.map((p) => `${p.file}:${p.line} ${p.reason}`),
        ];
        print(
          { tasks: rows, problems },
          formatTable(rows) +
            (problems.length ? `\nProblems:\n${problems.map((p) => `  ${p}`).join('\n')}\n` : ''),
        );
        return EXIT.ok;
      }
      case 'mode': {
        const wanted = rest[0]?.toLowerCase().replaceAll('-', '_');
        if (wanted !== undefined && !isWorkMode(wanted))
          throw new CliError(
            EXIT.usage,
            `"${rest[0]}" is not a work mode: ${WORK_MODES.join(', ')}.`,
          );
        const mode = wanted ? await setWorkMode(project.root, wanted) : project.config.workMode;
        const policy = workModePolicy(mode);
        const tests = {
          required: 'agents run tests',
          agent: 'agents decide about tests',
          never: 'no tests',
        }[policy.tests];
        print(
          { mode, ...policy },
          `Work mode: ${WORK_MODE_LABELS[mode]} (${mode}) — ${tests}, ${policy.review ? 'review by another model family' : 'no reviews'}, ${policy.autoMerge ? 'merged as soon as handed in' : 'you merge'}.\n`,
        );
        return EXIT.ok;
      }
      case 'worktree': {
        const report = await createTaskWorktree(project, {
          taskId: needId(),
          env: io.env,
          now: io.now(),
          ...(values.branch ? { branch: values.branch } : {}),
          ...(values.base ? { base: values.base } : {}),
        });
        print(report, formatWorktreeReport(report));
        return EXIT.ok;
      }
      case 'progress': {
        const { md, html, view } = await writeProgress(
          project,
          loadProjectState(project),
          io.now(),
        );
        print(
          { md, html, progress: view.progress },
          `${view.progress.percent} % merged (${view.progress.mergedDays} of ${view.progress.totalDays} d). Wrote ${md} and ${html}.\n`,
        );
        return EXIT.ok;
      }
      case 'take':
        return await step({ type: 'take' }, agentActor());
      case 'submit':
        return await step({ type: 'submit' }, agentActor());
      case 'repair':
        return await step({ type: 'repair_done' }, agentActor());
      case 'review': {
        if (!values.verdict) return await step({ type: 'take_review' }, agentActor());
        if (!['done', 'repair', 'blocked'].includes(values.verdict))
          throw new CliError(EXIT.usage, '--verdict is done, repair or blocked.');
        const verdict = values.verdict as 'done' | 'repair' | 'blocked';
        return await step(
          values.reason
            ? { type: 'review', verdict, reason: values.reason }
            : { type: 'review', verdict },
          agentActor(),
        );
      }
      case 'accept':
        return await step({ type: 'accept' }, ownerActor);
      case 'release':
        return await step({ type: 'release' }, ownerActor);
      case 'block':
        return await step({ type: 'block', reason: values.reason ?? '' }, ownerActor);
      case 'unblock': {
        const to = values.to;
        if (!to || !['todo', 'in_progress', 'review', 'repair', 'done'].includes(to))
          throw new CliError(EXIT.usage, '--to is todo, in_progress, review, repair or done.');
        return await step({ type: 'unblock', to: to as 'todo' }, ownerActor);
      }
      case 'ask': {
        const agent =
          values.as || io.env['COOP_AGENT'] ? resolveAgent(values.as, values.family, io.env) : null;
        const [result] = await addQuestions(project, [rest.join(' ')], agent);
        const added = result as { id: string; text: string };
        print(
          added,
          `Added ${added.id} to ${project.planFile}. Tasks can wait for it with blocked_by: [${added.id}].\n`,
        );
        return EXIT.ok;
      }
      case 'task': {
        if (rest[0] !== 'new')
          throw new CliError(EXIT.usage, 'Did you mean "coop task new --title …"?');
        const agent =
          values.as || io.env['COOP_AGENT'] ? resolveAgent(values.as, values.family, io.env) : null;
        const created = await createTasks(
          project,
          [
            {
              title: values.title ?? '',
              dependsOn: csv(values.depends).map((d) => d.toUpperCase()),
              files: csv(values.files),
              scope: csv(values.scope, ';'),
              definitionOfDone: csv(values.done, ';'),
              ...(values.area ? { area: values.area } : {}),
              ...(values.estimate ? { estimate: values.estimate } : {}),
              ...(values.goal ? { goal: values.goal } : {}),
              ...(values.parent ? { parent: values.parent.toUpperCase() } : {}),
              ...(values.epic ? { kind: 'epic' as const } : {}),
            },
          ],
          agent,
          io.now(),
        );
        const result = created.tasks[0] as { id: string; file: string; status: string };
        await writeProgress(project, loadProjectState(project), io.now());
        print(result, `Created ${result.id} (${result.status}): ${result.file}\n`);
        return EXIT.ok;
      }
      default:
        throw new CliError(EXIT.usage, `Unknown command "${command}". See "coop help".`);
    }
  } catch (error) {
    const known =
      error instanceof CliError
        ? error
        : error instanceof CoopError
          ? new CliError(EXIT_BY_KIND[error.kind], error.message)
          : error instanceof Error &&
              'code' in error &&
              error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION'
            ? new CliError(EXIT.usage, `${error.message} See "coop help".`)
            : error instanceof Error &&
                /^ERR_PARSE_ARGS/.test(String((error as { code?: unknown }).code))
              ? new CliError(EXIT.usage, error.message)
              : null;
    if (!known) throw error;
    io.stderr(
      json
        ? `${JSON.stringify({ error: known.message, code: known.code })}\n`
        : `coop: ${known.message}\n`,
    );
    return known.code;
  }
}
