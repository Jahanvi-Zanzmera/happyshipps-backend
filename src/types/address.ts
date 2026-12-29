/** Postal address fields accepted from clients and returned by the address provider. */
export interface PostalAddress {
  name?: string;
  company?: string;
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
  phone?: string;
  email?: string;
}

export interface VerificationResult {
  success: boolean;
  errors?: { message: string }[];
}

/** An address as stored by the address provider. */
export interface ProviderAddress extends PostalAddress {
  id: string;
  verifications?: Record<string, VerificationResult | undefined>;
}
