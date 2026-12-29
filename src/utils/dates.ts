/** All calendar calculations use UTC, so results do not depend on the server's time zone. */

export interface DateRange {
  $gte: Date;
  $lte: Date;
}

export const endOfDay = (value: string | Date): Date => {
  const date = new Date(value);
  date.setUTCHours(23, 59, 59, 999);
  return date;
};

/** Mongo range covering both days in full, or undefined unless both ends are given. */
export const dateRange = (startDate?: string, endDate?: string): DateRange | undefined =>
  startDate && endDate ? { $gte: new Date(startDate), $lte: endOfDay(endDate) } : undefined;

export const formatDateOnly = (date: Date): string => date.toISOString().slice(0, 10);

/** First instant of the month that is `offset` months away from the date's month. */
export const startOfMonth = (date: Date, offset = 0): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));

export const isValidDate = (date: Date): boolean => !Number.isNaN(date.getTime());
