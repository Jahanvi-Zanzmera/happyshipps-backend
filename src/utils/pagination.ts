import type { Request } from 'express';

export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}

export interface PageInfo {
  total: number;
  currentPage: number;
  size: number;
}

export const MAX_PAGE_SIZE = 1000;
const DEFAULT_PAGE_SIZE = 10;

const positiveInteger = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const readPagination = (query: Request['query'], sizeParameter = 'limit'): Pagination => {
  const page = positiveInteger(query.page, 1);
  const limit = Math.min(positiveInteger(query[sizeParameter], DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
  return { page, limit, skip: (page - 1) * limit };
};

export const pageInfo = (total: number, { page, limit }: Pagination): PageInfo => ({
  total,
  currentPage: page,
  size: limit,
});
