import { checkAndCreateWeightDiscrepancy } from "./checkAndCreateWeightDiscrepancy";
import { fetchShippingRatesController } from "./fetchShippingRatesController";
import { selectShippingService } from "./selectShippingService";
import { fetchAllWeightDiscrepancyController } from "./fetchAllWeightDiscrepancy";
import { resolveWeightDiscrepancyController } from "./resolveWeightDiscrepancy";
import { fetchAllDiscrepancyStats } from "./fetchAllDiscrepancyStats";

export const reqCheckAndCreateWeightDiscrepancy = checkAndCreateWeightDiscrepancy;
export const reqFetchShippingRatesController = fetchShippingRatesController;
export const reqSelectShippingService = selectShippingService;
export const reqFetchAllWeightDiscrepancyController = fetchAllWeightDiscrepancyController;
export const reqResolveWeightDiscrepancyController = resolveWeightDiscrepancyController;
export const reqFetchAllDiscrepancyStats = fetchAllDiscrepancyStats;
