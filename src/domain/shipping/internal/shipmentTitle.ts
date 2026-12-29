import type { OrderContents } from '../../../models/orderModel';

/** Describes the contents on labels and carrier orders, for example "Toys/Car, Toys/Doll". */
export const formatShipmentTitle = ({ category = '', items = [] }: Partial<OrderContents> = {}): string =>
  items.length === 0 ? category : items.map((item) => `${category}/${item}`).join(', ');
