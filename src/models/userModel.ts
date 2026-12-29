import mongoose, { Schema, Document } from 'mongoose';
import validator from 'validator';

export interface IUser extends Document {
    userName: string;
    email: string;
    phoneNumber: string;
    password: string;
    role: string;
    isDeleted?: boolean;
    isVerified?: boolean;
    isAdminApproved?: boolean;
    isActive?: boolean;
    shipmentPerDay?: number;
    resetPasswordToken?: string;
    resetPasswordExpires?: Date;
    tokenVersion?: number;
    credit?: number;
    debit?: number;
    balance?: number;
}

const UserSchema: Schema = new Schema({
    userName: {
        type: String,
        required: true,
        trim: true,
        minlength: 3, // Minimum length for userName
        maxlength: 50, // Maximum length for userName
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        validate: {
            validator: (value: string) => validator.isEmail(value),
            message: 'Invalid email format',
        },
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
    password: {
        type: String,
        required: true,
        minlength: 6, // Minimum length for password
    },
    role: {
        type: String,
        required: true,
        enum: ['ADMIN', 'CUSTOMER', 'ORDER_MANAGER', 'DELIVERY_MAN', 'SUPER_ADMIN'],
        default: 'CUSTOMER',
    },
    isDeleted: {
        type: Boolean,
        default: false,
    },
    isVerified: {
        type: Boolean,
        default: false,
    },
    isAdminApproved: {
        type: Boolean,
        default: false,
    },
    isActive: {
        type: Boolean,
        default: false,
    },
    shipmentPerDay: {
        type: Number,
        min: 0, // Minimum value for shipmentPerDay
        default: 0, // Default value if not provided
    },
    resetPasswordToken: {
        type: String,
    },
    resetPasswordExpires: {
        type: Date,
    },
    tokenVersion: {
        type: Number,
        default: 0,
    },
    credit: {
        type: Number,
        default: 0,
    },
    debit: {
        type: Number,
        default: 0,
    },
    balance: {
        type: Number,
        default: 0,
    },
}, {
    timestamps: true
});


// Auto-calculate balance on create/save
UserSchema.pre('save', function (next) {
    const doc: any = this;
    const creditValue = Number(doc.credit || 0);
    const debitValue = Number(doc.debit || 0);
    doc.balance = creditValue - debitValue;
    next();
});

// Auto-calculate balance on findOneAndUpdate and similar atomic updates
UserSchema.pre('findOneAndUpdate', async function (next) {
    const query: any = this;
    let update: any = query.getUpdate() || {};

    // Normalize $set
    const set: any = update.$set || {};

    // Fetch current document to compute derived field if needed
    const currentDoc: any = await query.model.findOne(query.getQuery());
    const currentCredit = Number((currentDoc && currentDoc.credit) || 0);
    const currentDebit = Number((currentDoc && currentDoc.debit) || 0);

    const nextCredit = set.hasOwnProperty('credit') ? Number(set.credit) : (update.hasOwnProperty('credit') ? Number(update.credit) : currentCredit);
    const nextDebit = set.hasOwnProperty('debit') ? Number(set.debit) : (update.hasOwnProperty('debit') ? Number(update.debit) : currentDebit);

    // Only set balance if credit/debit provided or exists
    set.balance = Number(nextCredit) - Number(nextDebit);

    // Write back normalized update
    update.$set = set;
    query.setUpdate(update);

    next();
});


const User = mongoose.model<IUser>('Users', UserSchema);

export default User;
