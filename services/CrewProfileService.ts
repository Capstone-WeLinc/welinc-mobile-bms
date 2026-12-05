import * as SecureStore from "expo-secure-store";

import { getApiErrorMessage, authService } from "./AuthService";
import { USER_KEY } from "./mobileAuthRefresh";
import type { TeamRole } from "../types/bms";

export type CrewLicense = {
  number: string | null;
  type: string;
  expiry: string | null;
};

export type LicenseRenewal = {
  id: string;
  status: "Requested" | "Approved" | "Rejected";
  proposedExpiry: string | null;
  decisionReason: string | null;
  requestedAt: string;
};

export type CrewProfile = {
  role: "DRIVER" | "HELPER";
  emergencyName: string;
  emergencyContact: string;
  license?: CrewLicense;
  renewalRequest?: LicenseRenewal | null;
};

const PROFILE_PATH = "/bms/crew-profile";
const PROFILE_CACHE_KEY = "bms_crew_profile_cache";

function isCrewProfile(value: unknown, role: TeamRole): value is CrewProfile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Record<string, unknown>;
  if (
    profile.role !== (role === "driver" ? "DRIVER" : "HELPER") ||
    typeof profile.emergencyName !== "string" ||
    typeof profile.emergencyContact !== "string"
  ) return false;
  if (role === "helper") return true;
  if (!profile.license || typeof profile.license !== "object") return false;
  const license = profile.license as Record<string, unknown>;
  if (
    !(license.number === null || typeof license.number === "string") ||
    typeof license.type !== "string" ||
    !(license.expiry === null || typeof license.expiry === "string")
  ) return false;
  if (profile.renewalRequest === null) return true;
  if (!profile.renewalRequest || typeof profile.renewalRequest !== "object") return false;
  const renewal = profile.renewalRequest as Record<string, unknown>;
  return typeof renewal.id === "string" &&
    ["Requested", "Approved", "Rejected"].includes(String(renewal.status)) &&
    (renewal.proposedExpiry === null || typeof renewal.proposedExpiry === "string") &&
    (renewal.decisionReason === null || typeof renewal.decisionReason === "string") &&
    typeof renewal.requestedAt === "string";
}

async function saveCache(userId: string, profile: CrewProfile) {
  const storedUser = await SecureStore.getItemAsync(USER_KEY);
  if (!storedUser) return;
  const activeUser = JSON.parse(storedUser) as { id?: unknown };
  if (activeUser.id !== userId) return;
  await SecureStore.setItemAsync(PROFILE_CACHE_KEY, JSON.stringify({ userId, profile }));
}

async function readCache(userId: string, role: TeamRole): Promise<CrewProfile | null> {
  const cached = await SecureStore.getItemAsync(PROFILE_CACHE_KEY);
  if (!cached) return null;
  const storedUser = await SecureStore.getItemAsync(USER_KEY);
  if (!storedUser || (JSON.parse(storedUser) as { id?: unknown }).id !== userId) {
    await SecureStore.deleteItemAsync(PROFILE_CACHE_KEY);
    return null;
  }
  let parsed: { userId?: unknown; profile?: unknown };
  try {
    parsed = JSON.parse(cached) as { userId?: unknown; profile?: unknown };
  } catch {
    await SecureStore.deleteItemAsync(PROFILE_CACHE_KEY);
    return null;
  }
  if (parsed.userId !== userId || !isCrewProfile(parsed.profile, role)) {
    await SecureStore.deleteItemAsync(PROFILE_CACHE_KEY);
    return null;
  }
  return parsed.profile;
}

/** Returns the profile for this account, using its account-scoped secure cache while offline. */
export async function fetchCrewProfile(
  userId: string,
  role: TeamRole,
): Promise<{ profile: CrewProfile; stale: boolean; warning?: string }> {
  const cached = await readCache(userId, role);
  try {
    const response = await authService.client.get<unknown>(`${PROFILE_PATH}/self`);
    if (!isCrewProfile(response.data, role)) throw new Error("The server returned an invalid crew profile.");
    await saveCache(userId, response.data);
    return { profile: response.data, stale: false };
  } catch (error) {
    if (cached) return {
      profile: cached,
      stale: true,
      warning: getApiErrorMessage(error, "Unable to refresh your crew profile."),
    };
    throw new Error(getApiErrorMessage(error, "Unable to load your crew profile."));
  }
}

export async function saveEmergencyContact(
  userId: string,
  role: TeamRole,
  name: string,
  phone: string,
): Promise<CrewProfile> {
  try {
    const response = await authService.client.patch<unknown>(`${PROFILE_PATH}/self/emergency-contact`, { name, phone });
    if (!isCrewProfile(response.data, role)) throw new Error("The server returned an invalid crew profile.");
    await saveCache(userId, response.data);
    return response.data;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, "Unable to save your emergency contact."));
  }
}

export async function submitLicenseRenewal(userId: string, proposedExpiry: string): Promise<CrewProfile> {
  try {
    const response = await authService.client.post<unknown>(`${PROFILE_PATH}/self/license-renewals`, { proposedExpiry });
    if (!isCrewProfile(response.data, "driver")) throw new Error("The server returned an invalid license renewal response.");
    await saveCache(userId, response.data);
    return response.data;
  } catch (error) {
    throw new Error(getApiErrorMessage(error, "Unable to submit your license renewal."));
  }
}
