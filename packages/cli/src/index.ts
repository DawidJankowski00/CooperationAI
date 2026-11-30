export { run, HELP } from './run.js';
export { EXIT, CliError, processIo, type Io } from './io.js';
export { renderHtml, renderMarkdown, progressView } from './progress.js';
export { checkReleaseFolder, releaseDependencies, RELEASE_SKILLS } from './release/check.js';

/** Package name, used by the workspace smoke tests. */
export const packageName = 'cooperationai';
