import { CARRIER_SERVICES } from '../../constants/statuses';

const LABEL_CARRIER = 'USPS';

/** Labels show the carrier, not the service the shipment was booked through. */
export const labelServiceName = (serviceName: string | null): string =>
  CARRIER_SERVICES.some((service) => service === serviceName?.toUpperCase()) ? LABEL_CARRIER : (serviceName ?? '');
