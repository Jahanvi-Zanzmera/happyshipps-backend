import { Schema, model } from 'mongoose';
import validator from 'validator';

// Helper function to validate future date
const isFutureDate = (date: Date) => {
    return date > new Date();
};

const ShipmentSchema = new Schema({
    label_id: {
        type: String,
        required: false,
        trim: true,
        minlength: [5, 'Label ID must be at least 5 characters long']
    },
    status: {
        type: String,
        enum: ['completed', 'pending', 'failed', 'ready_to_dispatch'],
        default: 'pending',
        required: true
    },
    shipment_id: {
        type: String,
        required: false,
        trim: true
    },
    ship_date: {
        type: Date,
        required: false,
        validate: {
            validator: isFutureDate,
            message: 'Ship date must be a future date'
        }
    },
    created_at: {
        type: Date,
        default: Date.now
    },
    tracking_number: {
        type: String,
        required: false,
        trim: true
    },
    is_return_label: {
        type: Boolean,
        required: false
    },
    carrier_id: {
        type: String,
        required: false,
        trim: true
    },
    service_code: {
        type: String,
        required: true,
        trim: true
    },
    package_code: {
        type: String,
        required: false,
        trim: true
    },
    voided: {
        type: Boolean,
        default: false
    },
    label_format: {
        type: String,
        enum: ['pdf', 'png', 'zpl'],
        required: false
    },
    display_scheme: {
        type: String,
        required: false,
        trim: true
    },
    label_layout: {
        type: String,
        required: false,
        trim: true
    },
    trackable: {
        type: Boolean,
        required: false
    },
    label_image_id: {
        type: String,
        default: null,
        trim: true
    },
    carrier_code: {
        type: String,
        required: false,
        trim: true
    },
    tracking_status: {
        type: String,
        required: false,
        trim: true
    },
    label_download: {
        pdf: {
            type: String,
            required: false,
            validate: {
                validator: (v: string) => validator.isURL(v),
                message: 'Invalid URL for PDF label download'
            }
        },
        png: {
            type: String,
            required: false,
            validate: {
                validator: (v: string) => validator.isURL(v),
                message: 'Invalid URL for PNG label download'
            }
        },
        zpl: {
            type: String,
            required: false,
            validate: {
                validator: (v: string) => validator.isURL(v),
                message: 'Invalid URL for ZPL label download'
            }
        },
        href: {
            type: String,
            required: false,
            validate: {
                validator: (v: string) => validator.isURL(v),
                message: 'Invalid URL for label download'
            }
        }
    },
    qr_code_download: {
        type: String,
        required: false,
        validate: {
            validator: (v: string) => validator.isURL(v),
            message: 'Invalid URL for QR code download'
        }
    },
    barcode_download: {
        type: String,
        required: false,
        validate: {
            validator: (v: string) => validator.isURL(v),
            message: 'Invalid URL for barcode download'
        }
    },
    orderId: { 
        type: Schema.Types.ObjectId, 
        ref: 'Orders', 
        default: null,
      },
    packages: [{
        package_id: {
            type: Number,
            required: false
        },
        package_code: {
            type: String,
            required: false,
            trim: true
        },
        label_download: {
            pdf: {
                type: String,
                required: false,
                validate: {
                    validator: (v: string) => validator.isURL(v),
                    message: 'Invalid URL for PDF label download'
                }
            },
            png: {
                type: String,
                required: false,
                validate: {
                    validator: (v: string) => validator.isURL(v),
                    message: 'Invalid URL for PNG label download'
                }
            },
            zpl: {
                type: String,
                required: false,
                validate: {
                    validator: (v: string) => validator.isURL(v),
                    message: 'Invalid URL for ZPL label download'
                }
            }
        },
        qr_code_download: {
            type: String,
            required: false,
            validate: {
                validator: (v: string) => validator.isURL(v),
                message: 'Invalid URL for QR code download'
            }
        },
        label_messages: {
            type: Map,
            of: String
        },
        sequence: {
            type: Number,
            required: false,
            min: [1, 'Sequence number must be greater than 0']
        }
    }],
    charge_event: {
        type: String,
        required: false,
        trim: true
    }
});

const Shipment = model('Shipment', ShipmentSchema);

export default Shipment;
