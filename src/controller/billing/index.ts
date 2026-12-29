import { generateBillingController } from "./generateBillingController";
import { listAllUsersBillsForAdmin } from "./listAllUsersBillsForAdmin";
import {markPaidUnpaidUserBills} from "./markPaidUnpaidUserBills";
import {listAllUserBill} from "./listAllUserBill";


export const reqGenerateBillingController = generateBillingController;
export const reqListAllUsersBillsForAdmin = listAllUsersBillsForAdmin;
export const reqMarkPaidUnpaidUserBills = markPaidUnpaidUserBills;
export const reqListAllUserBill = listAllUserBill;
