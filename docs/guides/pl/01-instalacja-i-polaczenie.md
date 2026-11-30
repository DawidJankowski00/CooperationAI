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

> **Uwaga:** Bezpośrednia instalacja przez `npx` z GitHub lub npm nie jest jeszcze dostępna (pakiet buduje `packages/cli/dist` lokalnie; publikacja pod `npx` / npm jest rozpisana w zadaniu `CA-41`).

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
