const STORAGE_KEY = 'coop.lastProject';

/** Keeps the project that is open, so `/` (the desktop shortcut) comes back to it (CA-49). */
export function rememberProject(id: string): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage may be blocked: then the first project opens.
  }
}

/** The project opened last when it is still connected, else the first one. */
export function projectToOpen<T extends { id: string }>(projects: readonly T[]): T | undefined {
  let last: string | null = null;
  try {
    last = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage may be blocked.
  }
  return projects.find((p) => p.id === last) ?? projects[0];
}
