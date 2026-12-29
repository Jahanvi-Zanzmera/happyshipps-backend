
export interface ShipmentLabelData {
    orderId: string;
    shipper: {
        name: string;
        company: string;
        street1: string;
        street2: string;
        city: string;
        state: string;
        zip: string;
        country: string;
    };
    consignee: {
        name: string;
        street1: string;
        street2: string;
        city: string;
        state: string;
        zip: string;
        country: string;
        phone: string;
    };
    shipment: {
        trackingNumber: string;
        weight: string;
        dimensions: string;
        serviceName: string;
        price: number;
        date: string;
    };
}