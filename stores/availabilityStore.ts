import { create } from "zustand";
import axios from "axios";

import { getDatabase } from "../database/database";
import { NO_DAYS_SELECTED } from "../seeders/availability";
import { AvailabilityRepository } from "../repositories/AvailabilityRepository";
import { authService, getApiErrorMessage, USE_SEEDER_AUTH } from "../services/AuthService";
import type {
  TeamMember,
  LeaveRequest,
  LeaveRequestRecord,
  LeaveRequestStatus,
  WeeklyAvailability,
} from "../types/bms";

type ServerWeeklyAvailability = { weekdays?: unknown; isSet?: unknown };
type SaveResult = "saved" | "queued";
type LeaveSubmitResult = "submitted" | "queued";

type AvailabilityState = {
  /** Saved weekly availability, per user id */
  weeklyByUser: Record<string, WeeklyAvailability>;
  /** Submitted leave requests, per user id */
  leaveRequestsByUser: Record<string, LeaveRequestRecord[]>;
  /** Load local cache, then reconcile this user's availability and leave requests when online. */
  loadForUser: (userId: string) => Promise<void>;
  saveWeekly: (userId: string, availability: WeeklyAvailability) => Promise<SaveResult>;
  submitLeave: (userId: string, request: LeaveRequest) => Promise<LeaveSubmitResult>;
};

export const useAvailabilityStore = create<AvailabilityState>((set, get) => ({
  weeklyByUser: {},
  leaveRequestsByUser: {},

  loadForUser: async (userId) => {
    const repository = new AvailabilityRepository(await getDatabase());
    const [weekly, leaveRequests] = await Promise.all([
      repository.getWeekly(userId),
      repository.getLeaveRequests(userId),
    ]);
    setAvailabilityForUser(set, get, userId, weekly);
    set({ leaveRequestsByUser: { ...get().leaveRequestsByUser, [userId]: leaveRequests } });
    if (USE_SEEDER_AUTH) return;

    try {
      const pending = await repository.getPendingWeekly(userId);
      if (pending) {
        await authService.client.put("/bms/crew-availability/self", { weekdays: pending });
        await repository.markWeeklySynced(userId);
      }
      const pendingLeaves = await repository.getPendingLeaveRequests(userId);
      for (const leave of pendingLeaves) {
        try {
          await postLeave(leave.id, leave.request);
          await repository.markLeaveSynced(leave.id);
        } catch (error) {
          if (isTemporaryNetworkError(error)) return;
          throw error;
        }
      }

      const leaveResponse = await authService.client.get<unknown>("/bms/crew-leave/self");
      const existingById = new Map(leaveRequests.map((request) => [request.id, request]));
      const remoteLeaves = readServerLeaveRequests(leaveResponse.data, existingById);
      for (const request of remoteLeaves) {
        await repository.upsertServerLeaveRequest(userId, request);
      }
      const reconciledLeaves = await repository.getLeaveRequests(userId);
      set({ leaveRequestsByUser: { ...get().leaveRequestsByUser, [userId]: reconciledLeaves } });

      const response = await authService.client.get<ServerWeeklyAvailability>("/bms/crew-availability/self");
      const remote = readWeeklyAvailability(response.data);
      if (remote) {
        await repository.saveWeekly(userId, remote, new Date().toISOString(), false);
        setAvailabilityForUser(set, get, userId, remote);
      } else {
        await repository.deleteWeekly(userId);
        setAvailabilityForUser(set, get, userId, null);
      }
    } catch (error) {
      if (axios.isAxiosError(error) && !error.response) return;
      throw new Error(getApiErrorMessage(error, "Unable to load weekly availability."));
    }
  },

  saveWeekly: async (userId, availability) => {
    const repository = new AvailabilityRepository(await getDatabase());
    let queued = false;
    if (!USE_SEEDER_AUTH) {
      try {
        await authService.client.put("/bms/crew-availability/self", { weekdays: availability });
      } catch (error) {
        if (axios.isAxiosError(error) && !error.response) {
          queued = true;
        } else {
          throw new Error(getApiErrorMessage(error, "Unable to save weekly availability."));
        }
      }
    }
    await repository.saveWeekly(userId, availability, new Date().toISOString(), queued);
    set({ weeklyByUser: { ...get().weeklyByUser, [userId]: availability } });
    return queued ? "queued" : "saved";
  },

  submitLeave: async (userId, request) => {
    const stored = { ...request, submittedAt: request.submittedAt ?? new Date().toISOString() };
    const repository = new AvailabilityRepository(await getDatabase());
    const id = await repository.insertLeaveRequest(userId, stored, !USE_SEEDER_AUTH);
    const record: LeaveRequestRecord = {
      ...stored,
      id,
      status: "REQUESTED",
      syncPending: !USE_SEEDER_AUTH,
      decisionReason: null,
    };
    const list = get().leaveRequestsByUser[userId] ?? [];
    set({ leaveRequestsByUser: { ...get().leaveRequestsByUser, [userId]: [record, ...list] } });
    if (USE_SEEDER_AUTH) return "submitted";
    try {
      await postLeave(id, stored);
    } catch (error) {
      if (isTemporaryNetworkError(error)) return "queued";
      await repository.deleteLeaveRequest(id);
      const leaveRequests = await repository.getLeaveRequests(userId);
      set({
        leaveRequestsByUser: { ...get().leaveRequestsByUser, [userId]: leaveRequests },
      });
      throw new Error(getApiErrorMessage(error, "Unable to submit the leave request."));
    }
    await repository.markLeaveSynced(id);
    set({
      leaveRequestsByUser: {
        ...get().leaveRequestsByUser,
        [userId]: (get().leaveRequestsByUser[userId] ?? []).map((request) =>
          request.id === id ? { ...request, syncPending: false } : request,
        ),
      },
    });
    return "submitted";
  },
}));

async function postLeave(id: string, request: LeaveRequest): Promise<void> {
  await authService.client.post("/bms/crew-leave/self", {
    id,
    kind: request.leaveType === "EMERGENCY" ? "EMERGENCY" : "LEAVE",
    startDate: request.startDate,
    endDate: request.endDate,
    reason: request.reason,
  });
}

function isTemporaryNetworkError(error: unknown): boolean {
  return axios.isAxiosError(error) && (!error.response || error.response.status >= 500);
}

function readWeeklyAvailability(answer: ServerWeeklyAvailability): WeeklyAvailability | null {
  if (answer.isSet !== true || !answer.weekdays || typeof answer.weekdays !== "object") return null;
  const weekdays = answer.weekdays as Record<string, unknown>;
  const keys = Object.keys(NO_DAYS_SELECTED);
  if (!keys.every((key) => typeof weekdays[key] === "boolean")) {
    throw new Error("The server returned an invalid weekly availability schedule.");
  }
  return Object.fromEntries(keys.map((key) => [key, weekdays[key]])) as WeeklyAvailability;
}

function readServerLeaveRequests(
  answer: unknown,
  existingById: Map<string, LeaveRequestRecord>,
): LeaveRequestRecord[] {
  if (!Array.isArray(answer)) throw new Error("The server returned an invalid leave request list.");

  return answer.map((value) => {
    if (!value || typeof value !== "object") {
      throw new Error("The server returned an invalid leave request.");
    }
    const row = value as Record<string, unknown>;
    if (
      typeof row.id !== "string" ||
      (row.kind !== "LEAVE" && row.kind !== "EMERGENCY") ||
      typeof row.startDate !== "string" ||
      typeof row.endDate !== "string" ||
      typeof row.reason !== "string" ||
      typeof row.requestedAt !== "string" ||
      typeof row.status !== "string"
    ) {
      throw new Error("The server returned an invalid leave request.");
    }
    if (
      row.decisionReason !== undefined &&
      row.decisionReason !== null &&
      typeof row.decisionReason !== "string"
    ) {
      throw new Error("The server returned an invalid leave decision reason.");
    }

    const status = readLeaveStatus(row.status);
    const existing = existingById.get(row.id);
    return {
      id: row.id,
      submittedAt: row.requestedAt,
      leaveType: existing?.leaveType ?? (row.kind === "EMERGENCY" ? "EMERGENCY" : "OTHER"),
      startDate: row.startDate,
      endDate: row.endDate,
      reason: row.reason,
      status,
      syncPending: false,
      decisionReason: typeof row.decisionReason === "string" ? row.decisionReason : null,
    };
  });
}

function readLeaveStatus(status: string): LeaveRequestStatus {
  switch (status.toUpperCase()) {
    case "REQUESTED":
      return "REQUESTED";
    case "APPROVED":
      return "APPROVED";
    case "REJECTED":
      return "REJECTED";
    case "WITHDRAWN":
      return "WITHDRAWN";
    default:
      throw new Error("The server returned an unknown leave request status.");
  }
}

function setAvailabilityForUser(
  set: (partial: Partial<AvailabilityState>) => void,
  get: () => AvailabilityState,
  userId: string,
  availability: WeeklyAvailability | null,
) {
  const weeklyByUser = { ...get().weeklyByUser };
  if (availability) weeklyByUser[userId] = availability;
  else delete weeklyByUser[userId];
  set({ weeklyByUser });
}

/**
 * The signed-in user's saved weekly availability. Until they save their own, no days are picked
 * and `isSet` is false: the app never chooses days for them.
 */
export function useMyWeeklyAvailability(user: TeamMember): { availability: WeeklyAvailability; isSet: boolean } {
  const saved = useAvailabilityStore((s) => s.weeklyByUser[user.id]);
  return { availability: saved ?? NO_DAYS_SELECTED, isSet: Boolean(saved) };
}
