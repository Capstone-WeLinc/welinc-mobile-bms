import type { PostServiceRecord } from "../types/bms";

/** The record as the BMS backend expects it. Add-ons are already mapped to their server names. */
export function toPostServiceUploadBody(record: PostServiceRecord, addOns: string[]) {
  return {
    serviceCompleted: record.serviceCompleted,
    arrivalTime: record.arrivalTime,
    addOns,
    paymentMethod: record.paymentMethod,
    addOnPayment: record.addOnPayment,
    completionNotes: record.completionNotes,
    issueReported: record.issueReported,
    issueDetails: record.issueDetails,
    odometerKm: record.odometerKm ?? null,
    ...(record.vmmsVehicleId !== undefined && { vmmsVehicleId: record.vmmsVehicleId }),
    submittedAt: record.submittedAt,
    baseVersion: record.baseVersion ?? null,
  };
}
