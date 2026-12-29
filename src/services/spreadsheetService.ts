import { readSheet } from 'read-excel-file/node';
import { badRequest } from '../utils/appError';

/** Reads the first sheet as objects keyed by the titles in its first row. Empty rows are skipped. */
export const readSpreadsheet = async (source: Buffer | string): Promise<Record<string, unknown>[]> => {
  const [titles = [], ...rows] = await readSheet(source).catch((cause: unknown) => {
    throw badRequest('The Excel file could not be read', { cause });
  });
  const columns = titles.map((title) => String(title ?? '').trim());
  return rows
    .filter((row) => row.some((cell) => cell !== null))
    .map((row) =>
      Object.fromEntries(columns.flatMap((column, index) => (column ? [[column, row[index] ?? undefined]] : []))),
    );
};
