/**
 * English UI texts. Every text the page shows lives here (and in `pl.ts`, which must have the
 * same keys and the same `{placeholders}`); components only refer to keys.
 */
export const en = {
  'app.name': 'CooperationAI',
  'app.skipToContent': 'Skip to content',
  'app.mainNav': 'Views',
  'app.settings': 'Display settings',
  'app.loading': 'Loading…',
  'app.error': 'The data could not be loaded: {message}',
  'app.notFound': 'There is no project "{id}" on this computer.',
  'app.noProjects': 'No project is connected yet. Run "{command}" in a repository to connect one.',
  'app.backToProjects': 'Go to the first project',

  'nav.about': 'About',

  'switcher.label': 'Project',

  'language.label': 'Language',
  'language.en': 'English',
  'language.pl': 'Polski',

  'theme.label': 'Theme',
  'theme.system': 'As the system',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'about.title': 'About {name}',
  'about.description': 'Description',
  'about.noDescription': 'No description yet: add one to the project plan.',
  'about.repository': 'Repository',
  'about.repositoryLink': 'Open the repository',
  'about.defaultBranch': 'Default branch: {branch}',
  'about.noRepository': 'No remote repository: the project lives only on this computer.',
  'about.path': 'Folder: {path}',
  'about.stack': 'Stack',
  'about.noStack': 'Nothing detected yet.',
  'about.agents': 'Agents',
  'about.noAgents': 'No agent has worked on this project yet.',
  'about.agentFamily': 'model family: {family}',
  'about.agentFamilyUnknown': 'model family: declared per session',
  'about.agentModel': 'model: {model}',
  'about.connection.mcp': 'works through the MCP server',
  'about.connection.files': 'works through the task files and the CLI',
  'about.rules': 'Rules in short',
  'about.rule.small': 'Tasks are small (0.5–1.5 days) with 3–7 sub-points; bigger work is an epic.',
  'about.rule.ready': 'A task can start when everything it depends on is merged.',
  'about.rule.oneTask': 'An agent works on one task at a time.',
  'about.rule.review':
    'A finished task is reviewed by a model of another family — never by the family that wrote it.',
  'about.rule.repair': 'One repair round; anything still open goes to the owner.',
  'about.rule.merge': 'Only the owner merges.',
  'about.connect': 'Connect another agent',
  'about.connectIntro': 'Paste this sentence into the chat of any agent opened in this repository:',
  'about.connectSentence': 'Connect CooperationAI to this project.',
  'about.connectManual': 'Or run it yourself:',
  'about.copy': 'Copy the sentence',
  'about.copied': 'Copied.',
  'about.copyFailed': 'Copying did not work: select the sentence and copy it by hand.',
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
