# 3. GitHub issues i skille

[English version](../en/03-issues-and-skills.md) · [Wszystkie poradniki](README.md)

## GitHub issues

CooperationAI korzysta z lokalnie zalogowanego GitHub CLI (`gh`) — nie wymaga dodatkowych tokenów ani aplikacji chmurowych.

### Import zgłoszeń jako zadań

- Otwórz widok **Issues** w aplikacji webowej (domyślna etykieta `coop`, konfigurowana w `.coop/config.json` → `issues.label`).
- Kliknij **Importuj** przy wybranym zgłoszeniu lub **Importuj wszystkie**, aby utworzyć pliki zadań powiązane przez `issue: <numer>`.
- Treść zgłoszeń jest cytowana jako niezaufane dane, nigdy jako instrukcje dla agentów.
- Opcjonalny import okresowy: ustaw `issues.autoImportMinutes` w `.coop/config.json` (domyślnie `0`, wyłączony).

### Automatyczne zamykanie po merge

Gdy klikniesz **Scal (Merge)** dla zadania powiązanego ze zgłoszeniem GitHub (przy domyślnym `issues.closeOnMerge: true`):
- CooperationAI dodaje komentarz z ID zadania oraz SHA commitu merge i zamyka zgłoszenie.
- Jeśli zamknięcie się nie powiedzie (np. brak sieci), merge nadal pozostaje zapisany; nieudane zamknięcie pojawia się w **Postęp → Twój ruch** i jest ponawiane przy kolejnym starcie `coop serve`.

## Skille

### Własne skille CooperationAI

`coop connect` oraz `coop worktree` automatycznie instalują trzy lokalne skille dla wykrytych narzędzi agentów (wykluczone w `.git/info/exclude`):
- `coop-workflow` — pobieranie, oddawanie do review, recenzowanie i naprawianie zadań
- `coop-plan` — tworzenie planu projektu lub rozbijanie funkcji na małe zadania
- `coop-skill-scout` — zgłaszanie potrzeby nowego skilla, gdy agent napotka nieznaną bibliotekę lub narzędzie

### Wyszukiwanie, instalacja i aktualizacje skilli

Otwórz widok **Skille** w aplikacji webowej (lub pozwól agentowi wywołać `coop_request_skill`):
- **Szukaj** skanuje stack projektu i odpytuje katalog skilli (`skills.sh`).
- Dopasowania z **zaufanych źródeł** (`.coop/config.json` → `trustedSkillSources`, domyślnie: `anthropics/skills`, `openai/skills`, `vercel-labs/agent-skills`) są instalowane automatycznie i przypinane do konkretnego commitu git w `.coop/skills-lock.json`.
- Dopasowania z pozostałych źródeł są **tylko proponowane**: przed kliknięciem **Zainstaluj** lub **Odrzuć** widzisz źródło, commit, listę plików, ostrzeżenie o skryptach i podgląd.
- **Przypięcie commitu i bezpieczeństwo symlinków:** kliknięcie **Zainstaluj** instaluje dokładnie ten commit, który był na podglądzie, a dowiązania symboliczne (symlinki) nigdy nie są podążane ani instalowane.
- **Sprawdź aktualizacje / Aktualizuj / Usuń:** przed aktualizacją widzisz diff zmian per plik; zewnętrzne skille możesz w każdej chwili czysto usunąć.
