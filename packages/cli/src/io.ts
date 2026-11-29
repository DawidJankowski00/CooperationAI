/** Everything a command touches outside its arguments, so tests can run commands in-process. */
export interface Io {
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdout(text: string): void;
  stderr(text: string): void;
  now(): Date;
}

export function processIo(): Io {
  return {
    cwd: process.cwd(),
    env: process.env,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    now: () => new Date(),
  };
}

/** Exit codes of `coop` (also in `coop help`). */
export const EXIT = {
  ok: 0,
  /** The rules refused the action (not ready, wrong family, one task at a time, …). */
  refused: 1,
  /** Wrong command line. */
  usage: 2,
  /** No project, unknown task, invalid file. */
  notFound: 3,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** An expected failure: printed as one clear line (or JSON), never as a stack trace. */
export class CliError extends Error {
  constructor(
    readonly code: ExitCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}
