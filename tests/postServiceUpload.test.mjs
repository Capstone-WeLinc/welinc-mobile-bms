import assert from "node:assert/strict";
import { test } from "node:test";

import { toPostServiceUploadBody } from "../services/postServiceUpload.ts";

const VEHICLE_AT_SUBMISSION = "00000000-0000-4000-8000-000000000001";
const VEHICLE_AFTER_REASSIGNMENT = "00000000-0000-4000-8000-000000000002";

const record = (overrides = {}) => ({
  jobOrderId: "booking-1",
  serviceCompleted: true,
  arrivalTime: "14:30",
  addOnKeys: [],
  paymentMethod: "CASH",
  addOnPayment: null,
  completionNotes: "",
  issueReported: false,
  issueDetails: "",
  submittedAt: "2026-12-16T08:00:00.000Z",
  ...overrides,
});

test("sends the vehicle snapshot captured with a normal post-service submission", () => {
  const body = toPostServiceUploadBody(record({ vmmsVehicleId: VEHICLE_AT_SUBMISSION }), []);

  assert.equal(body.vmmsVehicleId, VEHICLE_AT_SUBMISSION);
});

test("offline upload keeps the saved vehicle ID after the current job-order assignment changes", () => {
  const queuedRecord = record({ vmmsVehicleId: VEHICLE_AT_SUBMISSION });
  const refreshedJobOrder = { vehicleId: VEHICLE_AFTER_REASSIGNMENT };

  const body = toPostServiceUploadBody(queuedRecord, []);

  assert.equal(refreshedJobOrder.vehicleId, VEHICLE_AFTER_REASSIGNMENT);
  assert.equal(body.vmmsVehicleId, VEHICLE_AT_SUBMISSION);
});

test("sends an explicit null snapshot and omits the field for pre-upgrade queued records", () => {
  const unassignedBody = toPostServiceUploadBody(record({ vmmsVehicleId: null }), []);
  const legacyBody = toPostServiceUploadBody(record(), []);

  assert.equal(unassignedBody.vmmsVehicleId, null);
  assert.equal(Object.hasOwn(legacyBody, "vmmsVehicleId"), false);
});
