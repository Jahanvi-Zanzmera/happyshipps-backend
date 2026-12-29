import { Schema, model, type Types } from 'mongoose';

/** Reference issued by the OTP provider for a user's pending email verification. */
export interface UserSecret {
  userId: Types.ObjectId;
  secretKey: string;
  secretValue: string;
}

const userSecretSchema = new Schema<UserSecret>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    secretKey: { type: String, required: true, trim: true },
    secretValue: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

export const UserSecretModel = model<UserSecret>('UserSecrets', userSecretSchema);
