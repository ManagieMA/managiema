const FORMULA_PREFIX = /^[=+\-@\t\r]/

/** Prevent spreadsheet formula injection by prefixing a single quote. */
export function neutralizeSpreadsheetCell(value: string): string {
  if (FORMULA_PREFIX.test(value.trimStart())) return `'${value}`
  return value
}

function escapeCsvCell(value: string): string {
  const safe = neutralizeSpreadsheetCell(value)
  if (/[",\r\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`
  return safe
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')
}
