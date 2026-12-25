# 2. Przydzielanie zadań, worktree, review i merge

[English version](../en/02-dispatch-and-review.md) · [Wszystkie poradniki](README.md)

## Widoki w aplikacji webowej (`coop serve --open`)

- **Kokpit** — pierwsza strona projektu: % ukończenia, co czeka na Ciebie, zadania w toku i pięć następnych (**Pokaż wszystkie** po resztę). Kliknij zadanie, żeby działać na miejscu: przydzielić, uruchomić, skopiować prompt, zablokować, odblokować, zmienić status, scalić. W trybach pracy innych niż Safe jest też **Uruchom sprawdzenia teraz**: jedno uruchomienie `checks` projektu w głównym checkoucie, z wynikiem, gdy nie przejdą; scalanie wtedy czeka.
- **O projekcie** — podsumowanie projektu, wykryty stack, link do repozytorium, podłączeni agenci.
- **Postęp** — procent zmergowanych zadań, karty agentów (kto co robi: aktywny / wolny / nieaktywny), sekcja **Twój ruch** (otwarte pytania, zadania do merge, zablokowane lub proponowane) oraz kolejka pozostałych zadań.
- **Graf** — graf zależności z kolorami stanów, ścieżką krytyczną, epikami, zoom/dopasowanie i podglądem szczegółów po kliknięciu.
- **Przydzielanie (Dispatch)** — gotowe zadania (`READY`), ostrzeżenia o nakładających się plikach, prompty do skopiowania, **Otwórz w aplikacji**, **Uruchom** dla agentów CLI, **Auto-przydzielanie**, skrzynka propozycji od agentów oraz prompty do planowania.
- **Uruchomienia (Runs)** — historia uruchomień i metryki per agent i per zadanie (czas trwania, wyniki, rundy review, tokeny gdy narzędzie je raportuje).
- **Ustawienia** — dla tego komputera: domyślny folder na worktree; dla projektu: tryb pracy, własny folder i lista worktree, limit uruchomień i flagi uprawnień, agenci automatycznego przydzielania, akceptacja zadań od agentów.

## Przekazywanie zadania agentowi

1. Otwórz **Przydzielanie** i wybierz gotowe zadanie (zależności zmergowane, brak konfliktu plików z zadaniami w toku).
2. Wybierz agenta i kliknij:
   - **Kopiuj prompt** — wklej do czatu dowolnego agenta;
   - **Otwórz w aplikacji** — otwiera aplikację desktopową agenta, gdy wspiera ona deep link;
   - **Uruchom** — uruchamia agenta CLI w trybie headless w worktree zadania (dostępne dla narzędzi z potwierdzonym w dokumentacji przekazywaniem promptu przez stdin: Claude Code, Gemini CLI, Codex).
3. Przed pisaniem kodu utwórz izolowany worktree zadania:

   ```powershell
   coop worktree CA-07
   ```

   Tworzy `<repo>-wt\CA-07` na nowej gałęzi `<type>/<name>` z wykluczonymi plikami instrukcji, MCP i skillami. Agenci pracują wyłącznie w worktree zadania i commitują lokalnie.

   Jeśli worktree mają być gdzie indziej (np. na innym dysku), ustaw **Ustawienia → Ten komputer → Domyślny folder na worktree**: każdy projekt dostanie tam `<folder>\<repo>-wt`. Projekt może mieć zamiast tego własny folder (**Ten projekt → Worktree**). Oba ustawienia dotyczą tylko tego komputera. Zmiana domyślnego niczego nie przenosi; żeby przenieść istniejące worktree, zapisz lokalizację w ustawieniach projektu. „Przenieś też worktree otwartych zadań” przenosi istniejące razem z niezatwierdzonymi zmianami; `node_modules` się nie przenosi, więc zainstaluj tam zależności od nowa.

   Panel **Worktree** usuwa też worktree pojedynczo albo wszystkie nieużywane (scalone zadania i pozostałe foldery). Worktree z niezatwierdzonymi zmianami, otwartym zadaniem albo działającym agentem zostaje, a gałęzie nigdy nie są usuwane.

## Tryby pracy: jak rygorystyczna jest praca

W **Ustawienia → Tryb pracy** (albo `coop mode turbo`) wybierasz dla każdego projektu:

| Tryb | Testy | Review innej rodziny | Scalanie |
|------|-------|----------------------|----------|
| **Safe** (domyślny) | agenci je uruchamiają | tak | Ty; uruchamia sprawdzenia |
| **No tests** | napisane, nieuruchomione | tak, przez czytanie kodu | Ty; bez sprawdzeń |
| **Turbo auto** | decyduje agent | nie | Ty; uruchamia sprawdzenia |
| **Turbo** | napisane, nieuruchomione | nie | Ty; bez sprawdzeń |
| **Turbo plus** | napisane, nieuruchomione | nie | samo, gdy agent odda zadanie; bez sprawdzeń |

- Zmiana działa od razu, także dla podłączonych agentów. Zadanie, które już czeka na review, nadal je dostanie.
- Turbo plus scala do gałęzi, na której stoi główny checkout, i nigdy nie wypycha. Oddanie z niezatwierdzonymi zmianami jest odrzucane. Przy konflikcie albo gdy masz niezatwierdzone zmiany w głównym checkoucie, nic się nie scala: zadanie zostaje jako `done` dla Ciebie, z powodem w historii.
- Strona zadania pokazuje tryb, w którym je oddano („bez review”, „testy nieuruchomione”).
- W projektach podłączonych przed tą wersją uruchom raz `coop connect`, żeby agenci dostali nowe zasady.

## Zasada review innej rodziny modeli

- Każde zadanie przechodzi cykl `todo → in_progress → review → done` (z maksymalnie jedną rundą `repair`, zanim trafi do `blocked` po decyzję właściciela).
- **Agent nigdy nie może recenzować zadania napisanego przez własną rodzinę modeli** (`claude`, `gemini`, `gpt`, …), niezależnie od tego, w jakim edytorze czy CLI działa.
- Regułę egzekwuje serwer MCP (`coop mcp`), CLI (`coop review`) oraz strona webowa.

## Merge ze strony

Tylko właściciel merguje zadania do `main` (w trybie Turbo plus oddane zadanie scala się samo). Gdy zadanie ma status `done`:
1. Otwórz zadanie w **Kokpicie** (lub jego stronę).
2. Kliknij **Scal (Merge)**.
3. CooperationAI uruchamia lokalne sprawdzenia `checks` (oprócz trybów No tests, Turbo i Turbo plus) z `.coop/config.json` (domyślnie `pnpm check`), wykonuje `git merge --no-ff`, zapisuje SHA w polu `merged:`, usuwa worktree zadania i zamyka powiązane zgłoszenie GitHub. Jeśli któreś sprawdzenie nie przejdzie, merge jest blokowany z pełnym logiem błędu.

## Auto-przydzielanie (domyślnie wyłączone)

W panelu **Przydzielanie → Auto-przydzielanie** włączasz i wstrzymujesz automat; agentów, których może uruchamiać, wybierasz w **Ustawieniach**. Włączony automat uruchamia najpierw review (wyłącznie innej rodziny modeli), potem naprawy (tylko do autora zadania), a na końcu gotowe zadania po krokach bez konfliktów plików — nigdy powyżej `runs.maxParallel` i nigdy bez automatycznego merge.

## Powiadomienia Windows (toast) i godziny ciszy

W `.coop/config.json` możesz włączyć powiadomienia systemowe Windows podczas działania `coop serve`:

```json
{
  "notifications": {
    "toast": true,
    "quietHours": { "start": "22:00", "end": "07:00" }
  }
}
```

Powiadomienia są domyślnie wyłączone (`toast: false`), działają wyłącznie na Windows i są wstrzymywane w godzinach ciszy (`HH:MM` w formacie 24-godzinnym, okno może przechodzić przez północ) aż do ich zakończenia.
