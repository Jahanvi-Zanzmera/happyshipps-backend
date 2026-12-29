export const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Case-insensitive "contains" expression that is safe for untrusted input. */
export const containsRegExp = (value: string): RegExp => new RegExp(escapeRegExp(value), 'i');
