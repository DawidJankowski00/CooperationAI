/** Bytes as gigabytes in the language of the page, e.g. "12.5 GB". */
export function gigabytes(bytes: number, language: string): string {
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} GB`;
}
