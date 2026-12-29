import type { PostalAddress } from '../../../types/address';
import { isValidDate } from '../../../utils/dates';

/** Day 0 of spreadsheet serial dates. */
const SPREADSHEET_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_MONTH_YEAR = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/;
const PHONE = /\+?\d{10,15}/;
const CITY_AND_ZIP = /([A-Za-z\s]+)[- ]([A-Z0-9\s]+)/;

const startOfDay = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const parseDayMonthYear = (value: string): Date | undefined => {
  const match = DAY_MONTH_YEAR.exec(value);
  if (!match) return undefined;
  const [, day, month, year] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/** Reads an import date (`DD/MM/YYYY` or ISO). Falls back to now when it cannot be read. */
export const parseImportDate = (value?: string): Date => {
  if (!value) return new Date();
  const date = parseDayMonthYear(value) ?? new Date(value);
  return isValidDate(date) ? date : new Date();
};

/** Reads a spreadsheet date: a date cell, a serial number, or text. */
export const parseSpreadsheetDate = (value: unknown): Date => {
  if (value instanceof Date) return value;
  const serial = typeof value === 'number' ? value : Number(value || NaN);
  if (!Number.isNaN(serial)) return new Date(SPREADSHEET_EPOCH + serial * DAY_MS);
  const text = String(value);
  return parseDayMonthYear(text) ?? startOfDay(parseImportDate(text));
};

type ParsedAddress = Required<Pick<PostalAddress, 'street1' | 'street2' | 'city' | 'state' | 'zip' | 'phone'>>;

/** The text of a spreadsheet cell; anything that is not a simple value counts as empty. */
export const cellText = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value).trim() : '';
};

/** Splits a free-text address into fields. Best effort: the source has no fixed format. */
export const parseAddressText = (value: unknown): ParsedAddress => {
  const address: ParsedAddress = { street1: '', street2: '', city: '', state: '', zip: '', phone: '' };
  const text = cellText(value);
  if (!text) return address;
  if (!Number.isNaN(Number(text))) return { ...address, zip: text };

  let lines = text
    .split(/[\r\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  address.street1 = lines[0] ?? '';

  const phoneLine = lines.findIndex((line) => PHONE.test(line));
  if (phoneLine >= 0) {
    address.phone = PHONE.exec(lines[phoneLine])?.[0] ?? '';
    lines[phoneLine] = lines[phoneLine].replace(PHONE, '').trim();
    lines = lines.filter(Boolean);
  }

  const cityAndZip = lines.length > 1 ? CITY_AND_ZIP.exec(lines[lines.length - 1]) : null;
  if (cityAndZip) {
    address.city = cityAndZip[1].trim();
    address.zip = cityAndZip[2].trim();
    lines.pop();
  }
  address.street2 = lines[1] ?? '';
  if (!address.city && lines.length > 2) {
    address.city = lines[2];
    address.state = lines[3] ?? '';
  }
  return address;
};

const STREET_FIELDS = ['street1', 'city', 'state', 'zip', 'country'] as const;
const ALL_FIELDS = [...STREET_FIELDS, 'street2', 'company', 'name', 'phone'] as const;

const hasAny = (address: PostalAddress, fields: readonly (keyof PostalAddress)[]): boolean =>
  fields.some((field) => {
    const value = address[field];
    return typeof value === 'string' && value.trim() !== '';
  });

export const isEmptyAddress = (address?: PostalAddress): boolean => !address || !hasAny(address, ALL_FIELDS);

export const isNameOnly = (address: PostalAddress): boolean =>
  hasAny(address, ['name']) && !hasAny(address, STREET_FIELDS);

export const isSameAddress = (first: PostalAddress, second: PostalAddress): boolean =>
  STREET_FIELDS.every((field) => first[field] === second[field]);
