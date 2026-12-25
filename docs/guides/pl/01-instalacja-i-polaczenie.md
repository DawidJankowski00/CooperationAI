# 1. Instalacja i podłączenie projektu

[English version](../en/01-install-and-connect.md) · [Wszystkie poradniki](README.md)

## Wymagania

- **Node.js 24+** (`.nvmrc`: 26)
- **git** dostępny w `PATH`
- Opcjonalnie: zalogowany **GitHub CLI (`gh`)**, jeśli chcesz importować i zamykać GitHub issues

## Instalacja `coop`

### Z lokalnego klonu

```powershell
git clone https://github.com/DawidJankowski00/CooperationAI.git
cd CooperationAI
pnpm install --frozen-lockfile
pnpm build
npm install -g ./packages/cli
```

Sprawdzenie:

```powershell
coop --help
```

### Z npm (po opublikowaniu pakietu)

```powershell
npx -y cooperationai help
npm install -g cooperationai
```

### Z pliku pakietu (`.tgz`)

Pakiet zbudowany przez `pnpm release:pack` (albo dołączony do wydania na GitHubie) instaluje się tak samo:

```powershell
npm install -g .\cooperationai-0.2.0.tgz
npx -y --package .\cooperationai-0.2.0.tgz coop help
```

Z plikiem albo adresem URL `npx` potrzebuje `--package <plik>` i nazwy komendy (`coop`).

`npx github:DawidJankowski00/CooperationAI` **nie** działa: repozytorium to workspace pnpm, którego
pakiety trzeba najpierw zbudować.

### Publikacja pakietu (właściciel)

```powershell
pnpm install --frozen-lockfile
pnpm release:pack      # buduje, składa packages/cli/release/ i zapisuje packages/cli/cooperationai-<wersja>.tgz
pnpm release:verify    # instaluje ten plik w folderze tymczasowym i sprawdza coop help, connect i serve
npm publish packages\cli\cooperationai-<wersja>.tgz
```

`pnpm release:pack` odrzuca pakiet z zależnością `workspace:`, z niezbundlowanym importem
`@cooperationai/*` albo bez aplikacji webowej czy własnych skilli. `release:verify` potrzebuje rejestru
npm dla zależności pakietu.

## Podłączenie projektu

Każdy projekt możesz podłączyć na dwa sposoby: **jedną komendą** albo **jednym zdaniem na czacie agenta**.

### Opcja A — komendą (`coop connect`)

- **Istniejące repozytorium git:**

  ```powershell
  cd C:\dev\moj-projekt
  coop connect
  ```

- **Nowy folder (jeszcze bez gita):**

  ```powershell
  mkdir C:\dev\nowa-aplikacja
  cd C:\dev\nowa-aplikacja
  coop connect --init-git
  ```

- **Klonowanie z URL-a git i podłączenie:**

  ```powershell
  coop connect https://github.com/owner/repo.git --into C:\dev\repo
  ```

Co tworzy `coop connect` (i lokalnie wyklucza w `.git/info/exclude`, dzięki czemu `git status` zostaje czysty):
- `.coop/config.json`, `.coop/plan.md`, `.coop/tasks/_template.md`, `.coop/AGENTS.md`
- pliki instrukcji (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`) wskazujące na `.coop/AGENTS.md` (jeśli plik jest już śledzony przez git, dopisywany jest krótki blok zarządzany — nic nie jest nadpisywane)
- nieśledzone konfiguracje MCP agentów (`.mcp.json`, `.codex/config.toml`, `opencode.json`, …) oraz własne skille CooperationAI (`coop-workflow`, `coop-plan`, `coop-skill-scout`). Pliki konfiguracyjne śledzone przez git pozostają nietknięte i są raportowane z podpowiedzią.
- wpis w rejestrze projektów na komputerze (`%APPDATA%\CooperationAI\projects.json` na Windows)

### Opcja B — jednym zdaniem na czacie agenta

Uruchom raz na swoim komputerze:

```powershell
coop setup
```

(Dodaj `--mcp`, jeśli chcesz również globalnie zarejestrować serwer MCP CooperationAI w narzędziach agentów; `--remove` czysto cofa zmiany.)

Następnie otwórz dowolnego agenta (Claude Code, Antigravity, Gemini CLI, Codex, OpenCode) w folderze projektu i napisz:

> **„Podłącz CooperationAI do tego projektu”**

Agent załaduje globalny skill `coop-connect`, uruchomi `coop connect` i zaproponuje rozpisanie pierwszego planu.

## Sprawdzenie i uruchomienie strony

```powershell
coop doctor
coop serve --open
```

`coop serve` uruchamia lokalny serwer na `http://127.0.0.1:4747` (lub kolejnym wolnym porcie) z wbudowaną aplikacją webową. Zatrzymasz go w dowolnej chwili przez `Ctrl+C`.

### Bez terminala

```powershell
coop shortcut
```

tworzy na pulpicie Windows skrót **CooperationAI**. Podwójne kliknięcie uruchamia serwer w tle (albo znajduje już działający) i otwiera aplikację we własnym oknie (Edge albo Chrome, a bez nich domyślna przeglądarka). `coop shortcut --remove` usuwa skrót. `coop app` robi to samo z terminala, na każdym systemie. Najpierw zainstaluj pakiet (`npm install -g cooperationai`), bo `npx` trzyma go w folderze tymczasowym. Zamknięcie okna nie zatrzymuje serwera; zatrzymasz go w **Ustawienia → CooperationAI na tym komputerze**.

### Aktualizacja

Gdy na npm jest nowsza wersja, na górze każdej strony pojawia się link **Nowa wersja**. **Ustawienia** pokazują obie wersje, komendy do aktualizacji i projekty, w których trzeba ponownie uruchomić `coop connect`, bo mają starsze zasady dla agentów. Aplikacja pyta npm o numer wersji najwyżej raz dziennie, nie wysyła nic o Tobie ani o projektach i sama niczego nie instaluje; sprawdzanie można tam wyłączyć. `coop --version` pokazuje zainstalowaną wersję.
