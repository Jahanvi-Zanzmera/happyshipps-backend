import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import validator from 'validator';
import { ROLES, type Role } from '../constants/roles';

export interface User {
  _id: Types.ObjectId;
  userName: string;
  email: string;
  phoneNumber: string;
  password: string;
  role: Role;
  isDeleted: boolean;
  isVerified: boolean;
  isAdminApproved: boolean;
  isActive: boolean;
  shipmentPerDay: number;
  /** SHA-256 hash of the reset token; the token itself is only ever emailed. */
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  /** Incremented to invalidate every token issued before a password change. */
  tokenVersion: number;
  credit: number;
  debit: number;
  balance: number;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;

const userSchema = new Schema<User>(
  {
    userName: { type: String, required: true, trim: true, minlength: 3, maxlength: 50 },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      validate: { validator: (value: string) => validator.isEmail(value), message: 'Invalid email format' },
    },
    phoneNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      validate: {
        validator: (value: string) => validator.isMobilePhone(value, 'any', { strictMode: false }),
        message: 'Invalid phone number format',
      },
    },
    password: { type: String, required: true },
    role: { type: String, required: true, enum: ROLES, default: 'CUSTOMER' },
    isDeleted: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    isAdminApproved: { type: Boolean, default: false },
    isActive: { type: Boolean, default: false },
    shipmentPerDay: { type: Number, min: 0, default: 0 },
    resetPasswordToken: { type: String },
    resetPasswordExpires: { type: Date },
    tokenVersion: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    debit: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
  },
  { timestamps: true },
);

userSchema.pre('save', function updateBalance() {
  this.balance = (this.credit ?? 0) - (this.debit ?? 0);
});

export const UserModel = model<User>('Users', userSchema);
