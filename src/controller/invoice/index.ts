import { retrieveInvoicesController } from "./retrieveInvoicesController";
import { markInvoiceAsPaidController } from "./markInvoiceAsPaidController";
import {listAllUsersUnestimated } from "./listUserUnestimated";
import { listAllUnEstimatedForAdmin } from "./listAllUnEstimatedForAdmin";
import { listUserEstimated } from "./listUserEstimated";
import { listAllUsersEstimated } from "./listAllUsersEstimatedForAdmin";
import {getEstimatedUnEstimatedStats} from "./getEstimatedUnEstimatedStats"


export const reqRetrieveInvoicesController = retrieveInvoicesController;
export const reqMarkInvoiceAsPaidController = markInvoiceAsPaidController;
export const reqListAllUsersUnestimated = listAllUsersUnestimated;
export const reqListAllEstimatedForAdmin = listAllUnEstimatedForAdmin;
export const reqListUserEstimated = listUserEstimated;
export const reqListAllUsersEstimated = listAllUsersEstimated;
export const reqGetEstimatedUnEstimatedStats = getEstimatedUnEstimatedStats