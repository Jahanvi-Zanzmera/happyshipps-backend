import {updateAddressController} from "./updateAddressController";
import {deleteAddressController} from "./deleteAddressController";
import {retrieveAddressesController } from "./retrieveAddressesController";
import { createAddressController } from "./createAddressController";
import { setPrimaryAddressController } from "./setPrimaryAddressController";
import { varifyAddressController } from "./verifyAddressController"


export const reqUpdateAddressController = updateAddressController;
export const reqDeleteAddressController = deleteAddressController;
export const reqRetrieveAddressesController = retrieveAddressesController;
export const reqCreateAddressController = createAddressController;
export const reqSetPrimaryAddressController = setPrimaryAddressController;
export const reqVarifyAddressController = varifyAddressController;