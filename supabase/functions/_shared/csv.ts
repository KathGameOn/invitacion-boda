export type CsvColumn = {
  key: string;
  label: string;
};

export function safeCsvCell(value: unknown): string {
  let text = value === null || value === undefined
    ? ''
    : value instanceof Date
      ? value.toISOString()
      : String(value);

  if (/^[\u0000-\u0020\u007f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function csvResponse(
  rows: readonly Record<string, unknown>[],
  columns: readonly CsvColumn[],
  filename: string,
): Response {
  const contents = [
    columns.map(({ label }) => safeCsvCell(label)).join(','),
    ...rows.map((row) => columns.map(({ key }) => safeCsvCell(row[key])).join(',')),
  ].join('\r\n');

  return new Response(contents, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
