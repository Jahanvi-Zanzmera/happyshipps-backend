import { updateShipmentStatusController } from "./updateShipmentStatusController";
import { createShipmentLabelController } from "./createShipmentLabelController";
import { getShippingLabels } from "./getShippingLabels"
import { matchTrackingCodeController } from "./trackingCodeMatchController";


export const reqUpdateShipmentStatusController = updateShipmentStatusController;
export const reqCreateShipmentLableController = createShipmentLabelController;
export const reqGetShippingLabels = getShippingLabels;
export const reqMatchTrackingCodeController = matchTrackingCodeController;

