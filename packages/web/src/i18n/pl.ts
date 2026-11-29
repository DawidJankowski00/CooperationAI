import type { Messages } from './en.js';

/** Polish UI texts — the same keys and `{placeholders}` as `en.ts`. */
export const pl: Messages = {
  'app.name': 'CooperationAI',
  'app.skipToContent': 'Przejdź do treści',
  'app.mainNav': 'Widoki',
  'app.settings': 'Ustawienia wyświetlania',
  'app.loading': 'Wczytywanie…',
  'app.error': 'Nie udało się wczytać danych: {message}',
  'app.notFound': 'Na tym komputerze nie ma projektu „{id}”.',
  'app.noProjects':
    'Żaden projekt nie jest jeszcze podłączony. Uruchom „{command}” w repozytorium, aby go podłączyć.',
  'app.backToProjects': 'Przejdź do pierwszego projektu',

  'nav.about': 'O projekcie',

  'switcher.label': 'Projekt',

  'language.label': 'Język',
  'language.en': 'English',
  'language.pl': 'Polski',

  'theme.label': 'Motyw',
  'theme.system': 'Jak w systemie',
  'theme.light': 'Jasny',
  'theme.dark': 'Ciemny',

  'about.title': 'O projekcie {name}',
  'about.description': 'Opis',
  'about.noDescription': 'Brak opisu: dodaj go w planie projektu.',
  'about.repository': 'Repozytorium',
  'about.repositoryLink': 'Otwórz repozytorium',
  'about.defaultBranch': 'Główna gałąź: {branch}',
  'about.noRepository': 'Brak zdalnego repozytorium: projekt jest tylko na tym komputerze.',
  'about.path': 'Folder: {path}',
  'about.stack': 'Technologie',
  'about.noStack': 'Na razie nic nie wykryto.',
  'about.agents': 'Agenci',
  'about.noAgents': 'Żaden agent jeszcze nie pracował nad tym projektem.',
  'about.agentFamily': 'rodzina modelu: {family}',
  'about.agentFamilyUnknown': 'rodzina modelu: podawana w każdej sesji',
  'about.agentModel': 'model: {model}',
  'about.connection.mcp': 'pracuje przez serwer MCP',
  'about.connection.files': 'pracuje przez pliki zadań i CLI',
  'about.rules': 'Zasady w skrócie',
  'about.rule.small':
    'Zadania są małe (0,5–1,5 dnia) i mają 3–7 podpunktów; większa praca to epik.',
  'about.rule.ready': 'Zadanie można zacząć, gdy wszystko, od czego zależy, jest scalone.',
  'about.rule.oneTask': 'Agent pracuje nad jednym zadaniem naraz.',
  'about.rule.review':
    'Skończone zadanie sprawdza model innej rodziny — nigdy rodzina, która je napisała.',
  'about.rule.repair': 'Jedna runda poprawek; to, co zostanie otwarte, rozstrzyga właściciel.',
  'about.rule.merge': 'Scala tylko właściciel.',
  'about.connect': 'Podłącz kolejnego agenta',
  'about.connectIntro': 'Wklej to zdanie do czatu dowolnego agenta otwartego w tym repozytorium:',
  'about.connectSentence': 'Podłącz CooperationAI do tego projektu.',
  'about.connectManual': 'Albo uruchom samodzielnie:',
  'about.copy': 'Kopiuj zdanie',
  'about.copied': 'Skopiowano.',
  'about.copyFailed': 'Kopiowanie nie zadziałało: zaznacz zdanie i skopiuj je ręcznie.',
};
