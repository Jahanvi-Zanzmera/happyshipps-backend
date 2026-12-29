import mongoose, { Schema, Document } from 'mongoose';

export interface IUserSecret extends Document {
    userId: mongoose.Types.ObjectId;
    secretKey: string;
    secretValue: string;
}

// Schema definition for UserSecret
const UserSecretSchema: Schema = new Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Users',
        required: true,
        index: true, // Optional: index the userId for performance
    },
    secretKey: {
        type: String,
        required: true,
        trim: true,

    },
    secretValue: {
        type: String,
        required: true,
        trim: true,
    },
}, {
    timestamps: true,
});

const UserSecret = mongoose.model<IUserSecret>('UserSecrets', UserSecretSchema);

export default UserSecret;
