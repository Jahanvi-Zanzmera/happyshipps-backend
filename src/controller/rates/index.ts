import {createRate} from "./createRatesController";
import {updateRate} from "./updateRates";
import { deleteRates } from "./deleteRates";
import {getAllRates} from "./getAllRates";


export const reqCreateRate = createRate;
export const reqUpdateRate = updateRate;
export const reqDeleteRates = deleteRates;
export const reqGetAllRates = getAllRates;