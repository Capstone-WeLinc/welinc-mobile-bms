import * as Crypto from "expo-crypto";
import axios from "axios";
import { authService, getApiErrorMessage } from "./AuthService";

// Spec bms/0085: the Driver's post-trip inspection for a trip with a recorded start.
export type PostTripChecklist = {
  status: "DRAFT" | "ACTIVE";
  version: string;
  vehicleId: string;
  vehicleLabel: string;
  items: { code: string; description: string }[];
  submitted: boolean;
  latestInspection?: SavedPostTripInspection | null;
};

export type PostTripAnswer = { itemCode: string; passed: boolean; note?: string };
export type SavedPostTripInspection = {
  id: string;
  outcome: "PASS" | "FAIL";
  answers: PostTripAnswer[];
  attested: boolean;
  completedAt: string;
};

const checklistPath = (bookingUuid: string) => `/bms/job-order/mine/${encodeURIComponent(bookingUuid)}/post-trip-checklist`;
const inspectionsPath = (bookingUuid: string) => `/bms/job-order/mine/${encodeURIComponent(bookingUuid)}/post-trip-inspections`;

function postTripApiError(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error) && error.response?.status === 404) {
    return "The connected BMS API does not have the post-trip inspection routes yet. Use the updated BMS API, or wait for its deployment.";
  }
  return getApiErrorMessage(error, fallback);
}

export const postTripInspectionService = {
  async getChecklist(bookingUuid: string): Promise<PostTripChecklist> {
    try {
      const response = await authService.client.get<PostTripChecklist>(checklistPath(bookingUuid));
      if (!response.data || !Array.isArray(response.data.items) || !["DRAFT", "ACTIVE"].includes(response.data.status)) {
        throw new Error("The server returned an invalid post-trip checklist.");
      }
      return response.data;
    } catch (error) {
      throw new Error(postTripApiError(error, "Unable to load the post-trip checklist."));
    }
  },

  createInspectionId(): string {
    return Crypto.randomUUID();
  },

  async submit(bookingUuid: string, input: { inspectionId: string; checklistVersion: string; answers: PostTripAnswer[]; attested: boolean }) {
    try {
      const response = await authService.client.post<{ inspection: SavedPostTripInspection; hold?: { id: string } | null; duplicate: boolean }>(
        inspectionsPath(bookingUuid),
        input,
      );
      return response.data;
    } catch (error) {
      throw new Error(postTripApiError(error, "Unable to submit the post-trip inspection."));
    }
  },
};
