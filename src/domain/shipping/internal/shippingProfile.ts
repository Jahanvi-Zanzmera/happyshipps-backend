import type { PostalAddress } from '../../../types/address';

/** Fixed data that every label uses, whatever the customer entered. */

const CONTACT = { name: 'HappyShipps', company: 'HappyShipps', street2: '', country: 'US', phone: '551-758-8178' };

export const WAREHOUSE_ADDRESS: PostalAddress = {
  ...CONTACT,
  street1: '218 W 37th St # 6',
  city: 'New York',
  state: 'NY',
  zip: '10018-6607',
};

export const RETURN_ADDRESS: PostalAddress = {
  ...CONTACT,
  street1: '1016 Lenox Pl',
  city: 'Goodlettsville',
  state: 'Tennessee',
  zip: '37072-1898',
};

/** Inches and ounces. */
export const LABEL_PARCEL = { length: 10, width: 8, height: 1, weight: 4 };

/** The same parcel in the format Shippo expects when creating orders and labels. */
export const SHIPPO_PARCEL = {
  length: '10',
  width: '8',
  height: '1',
  distance_unit: 'in',
  weight: '4',
  mass_unit: 'oz',
};

export const DECLARED_VALUE = { total_price: '20.00', currency: 'USD' };
export const SHIPPO_CARRIER_ACCOUNT = '274cad69c2284c528784c008b33fc1ab';
export const SHIPPO_SERVICE_LEVEL = 'usps_first';
export const SHIPPO_SHIPPING_METHOD = 'USPS First Class Package';
export const SHIPPO_REFERENCE_LENGTH = 30;

/** Price of a fulfilment order when none is known. */
export const DEFAULT_ORDER_PRICE = 580;
