import type { Document } from 'mongoose';

/** Returns a copy of a plain document with `_id` exposed as `id`, the API's naming. */
export const renameId = <T extends { _id: unknown }>(document: T): Omit<T, '_id'> & { id: T['_id'] } => {
  const { _id, ...rest } = document;
  return { id: _id, ...rest };
};

/** The fields that were set on a loaded document since it was read, for an update without `save`. */
export const changedFields = (document: Pick<Document, '$getChanges'>): Record<string, unknown> =>
  (document.$getChanges().$set ?? {}) as Record<string, unknown>;
