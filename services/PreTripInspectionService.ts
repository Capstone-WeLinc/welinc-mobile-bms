import * as Crypto from "expo-crypto";
import axios from "axios";
import { authService, getApiErrorMessage } from "./AuthService";

export type PreTripChecklist = {
  status: "DRAFT" | "ACTIVE";
  version: string;
  vehicleId: string | null;
  vehicleLabel: string;
  items: { code: string; description: string }[];
  tripStarted: boolean;
  openHold: boolean;
  /** Spec bms/0085: an open post-trip hold on this vehicle blocks trip start; inspecting is still allowed. */
  vehicleHold?: boolean;
  latestInspection?: SavedPreTripInspection | null;
};

export type PreTripAnswer = { itemCode: string; passed: boolean; note?: string };
export type SavedPreTripInspection = {
  id: string;
  revision: number;
  outcome: "PASS" | "FAIL";
  answers: PreTripAnswer[];
  attested: boolean;
  completedAt: string;
};

const checklistPath = (bookingUuid: string) => `/bms/job-order/mine/${encodeURIComponent(bookingUuid)}/pre-trip-checklist`;
const inspectionsPath = (bookingUuid: string) => `/bms/job-order/mine/${encodeURIComponent(bookingUuid)}/pre-trip-inspections`;
const tripStartPath = (bookingUuid: string) => `/bms/job-order/mine/${encodeURIComponent(bookingUuid)}/start-trip`;

function createInspectionId(): string {
  return Crypto.randomUUID();
}

function inspectionApiError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error) && error.response?.status === 404) {
    return "The connected BMS API does not have the Flow F pre-trip routes yet. Use the updated local BMS API for local testing, or wait for the staging PR deployment.";
  }
  return getApiErrorMessage(error, fallback);
}

export const preTripInspectionService = {
  async getChecklist(bookingUuid: string): Promise<PreTripChecklist> {
    try {
      const response = await authService.client.get<PreTripChecklist>(checklistPath(bookingUuid));
      if (!response.data || !Array.isArray(response.data.items) || !["DRAFT", "ACTIVE"].includes(response.data.status)) {
        throw new Error("The server returned an invalid pre-trip checklist.");
      }
      return response.data;
    } catch (error) {
      throw new Error(inspectionApiError(error, "Unable to load the pre-trip checklist."));
    }
  },

  createInspectionId,

  async submit(bookingUuid: string, input: { inspectionId: string; checklistVersion: string; answers: PreTripAnswer[]; attested: boolean }) {
    try {
      const response = await authService.client.post<{ inspection: SavedPreTripInspection; hold?: { id: string } | null; duplicate: boolean }>(
        inspectionsPath(bookingUuid),
        input,
      );
      return response.data;
    } catch (error) {
      throw new Error(inspectionApiError(error, "Unable to submit the pre-trip inspection."));
    }
  },

  async startTrip(bookingUuid: string, inspectionId: string) {
    try {
      const response = await authService.client.post<{ trip: { id: string }; duplicate: boolean }>(tripStartPath(bookingUuid), { inspectionId });
      return response.data;
    } catch (error) {
      throw new Error(inspectionApiError(error, "Unable to start the trip."));
    }
  },
};
