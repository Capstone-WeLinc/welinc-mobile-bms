import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { CheckIcon, ChevronIcon } from "../components/BmsIcons";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FormField } from "../components/FormField";
import { MobilePageHeader } from "../components/MobilePageHeader";
import { PhoneField } from "../components/PhoneField";
import { COLORS } from "../constants/colors";
import { useKeyboardAwareScroll } from "../hooks/useKeyboardAwareScroll";
import { AvailabilityScreen, LeaveRequestScreen } from "./AvailabilityScreen";
import { fetchCrewProfile, saveEmergencyContact, submitLicenseRenewal, type CrewProfile } from "../services/CrewProfileService";
import { useCurrentUser, useUserStore } from "../stores/userStore";
import type { ProfileField, TeamMember } from "../types/bms";
import { PASSWORD_RULES, meetsPasswordRules } from "../utils/passwordRules";
import { formatPhMobile, isValidPhLocal, phLocalDigits } from "../utils/phone";
import { logHandled } from "../utils/log";

const ROLE_LABELS: Record<TeamMember["role"], string> = { driver: "Driver", helper: "Helper" };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_PHONE = "Enter a valid Philippine mobile number.";
/** How long the field a notification was about stays highlighted. */
const HIGHLIGHT_MS = 6000;

type Message = { type: "success" | "error"; text: string } | null;

function initials(user: TeamMember): string {
  return `${user.firstName[0] ?? ""}${user.lastName.split(/\s+/).map((p) => p[0]).join("")}`.slice(0, 3).toUpperCase();
}

function WarningIcon() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M12 3 2 20.5h20L12 3Z" fill="#dc2626" />
      <Path d="M12 9.5v5" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M12 17.6v.1" stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

function StatusMessage({ message }: { message: Message }) {
  if (!message) return null;
  return <Text style={message.type === "success" ? styles.successText : styles.errorText}>{message.text}</Text>;
}

const profileFormFrom = (user: TeamMember) => ({
  firstName: user.firstName,
  lastName: user.lastName,
  email: user.email,
  /** The 10 digits after +63 ("" when there is no number on record). */
  phone: phLocalDigits(user.phone),
});

const EMPTY_PASSWORDS = { current: "", next: "", confirm: "" };

interface ProfileScreenProps {
  /** Opened from a notification about this field: scroll to it and highlight it for a few seconds. */
  focusField?: ProfileField | null;
  /** Shows a "Back to notifications" link (when opened from a notification). */
  onBackToNotifications?: () => void;
}

export function ProfileScreen({ focusField = null, onBackToNotifications }: ProfileScreenProps) {
  const user = useCurrentUser();
  const signOut = useUserStore((s) => s.signOut);
  const updateProfile = useUserStore((s) => s.updateProfile);
  const refreshProfile = useUserStore((s) => s.refreshProfile);
  const changePassword = useUserStore((s) => s.changePassword);
  const requestAccountDeletion = useUserStore((s) => s.requestAccountDeletion);
  const deletionRequested = useUserStore((s) => s.deletionRequested);

  const keyboard = useKeyboardAwareScroll();
  const fieldFocus = { onInputFocus: keyboard.onInputFocus, onInputBlur: keyboard.onInputBlur };

  const [confirm, setConfirm] = useState<"logOut" | "delete" | null>(null);
  const [profileView, setProfileView] = useState<"summary" | "personal" | "password" | "emergency" | "license" | "availability" | "leave">("summary");
  const [deletionMessage, setDeletionMessage] = useState<Message>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [crewProfile, setCrewProfile] = useState<CrewProfile | null>(null);
  const [crewProfileOwnerId, setCrewProfileOwnerId] = useState<string | null>(null);
  const [crewProfileLoading, setCrewProfileLoading] = useState(true);
  const [crewProfileError, setCrewProfileError] = useState<string | null>(null);
  const [crewProfileStale, setCrewProfileStale] = useState(false);

  const loadCrewProfile = useCallback(async () => {
    setCrewProfileLoading(true);
    setCrewProfileError(null);
    try {
      const result = await fetchCrewProfile(user.id, user.role);
      if (useUserStore.getState().user?.id !== user.id) return;
      setCrewProfile(result.profile);
      setCrewProfileOwnerId(user.id);
      setCrewProfileStale(result.stale);
      setCrewProfileError(result.warning ?? null);
    } catch (error) {
      if (useUserStore.getState().user?.id !== user.id) return;
      setCrewProfileError(error instanceof Error ? error.message : "Unable to load your crew profile.");
    } finally {
      if (useUserStore.getState().user?.id === user.id) setCrewProfileLoading(false);
    }
  }, [user.id, user.role]);

  useEffect(() => {
    setCrewProfile(null);
    setCrewProfileOwnerId(null);
    setCrewProfileStale(false);
    void loadCrewProfile();
  }, [loadCrewProfile]);

  // ----- Opened from a notification -----
  const [highlight, setHighlight] = useState<ProfileField | null>(focusField);
  const scrolledToFocus = useRef(false);

  /** Scroll the card holding the notification's field to the top, once, after it is laid out. */
  const scrollToCard = (y: number) => {
    if (scrolledToFocus.current) return;
    scrolledToFocus.current = true;
    requestAnimationFrame(() => keyboard.scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true }));
  };

  useEffect(() => {
    setHighlight(focusField);
    scrolledToFocus.current = false;
    if (!focusField) return;
    const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [focusField]);

  // ----- Personal details (locked until Edit is tapped) -----
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState(() => profileFormFrom(user));
  const [profileTried, setProfileTried] = useState(false);
  const [profileMessage, setProfileMessage] = useState<Message>(null);
  const [profileSaving, setProfileSaving] = useState(false);

  // Show the newest saved details (e.g. after pull to refresh) unless the person is editing.
  useEffect(() => {
    if (!editing) setProfile(profileFormFrom(user));
  }, [user, editing]);

  const saved = profileFormFrom(user);
  const profileChanged = (Object.keys(saved) as Array<keyof typeof saved>).some((k) => profile[k].trim() !== saved[k]);
  const profileErrors = {
    firstName: !profile.firstName.trim() ? "This field is required" : null,
    lastName: !profile.lastName.trim() ? "This field is required" : null,
    email: !profile.email.trim()
      ? "This field is required"
      : !EMAIL_PATTERN.test(profile.email.trim())
        ? "Enter a valid email address"
        : null,
    phone: !profile.phone ? "This field is required" : !isValidPhLocal(profile.phone) ? INVALID_PHONE : null,
  };
  // A first digit other than 9 is wrong straight away; a missing or short number shows after tapping Save.
  const phoneError = profileTried
    ? profileErrors.phone
    : profile.phone.length > 0 && profile.phone[0] !== "9"
      ? INVALID_PHONE
      : null;

  const editProfile = (patch: Partial<typeof profile>) => {
    setProfile((current) => ({ ...current, ...patch }));
    setProfileMessage(null);
  };

  const startEditing = () => {
    setProfile(profileFormFrom(user));
    setProfileTried(false);
    setProfileMessage(null);
    setEditing(true);
  };

  const cancelProfile = () => {
    setProfile(profileFormFrom(user));
    setProfileTried(false);
    setProfileMessage(null);
    setEditing(false);
  };

  const saveProfile = async () => {
    setProfileTried(true);
    if (Object.values(profileErrors).some(Boolean)) return;
    setProfileSaving(true);
    try {
      await updateProfile({
        firstName: profile.firstName.trim(),
        lastName: profile.lastName.trim(),
        email: profile.email.trim(),
        phone: `+63${profile.phone}`,
      });
      setProfileTried(false);
      setEditing(false);
      setProfileMessage({ type: "success", text: "Personal details saved." });
    } catch (error) {
      setProfileMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to save personal details." });
    } finally {
      setProfileSaving(false);
    }
  };

  // ----- Crew emergency contact -----
  const [emergencyEditing, setEmergencyEditing] = useState(false);
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [emergencyTried, setEmergencyTried] = useState(false);
  const [emergencyMessage, setEmergencyMessage] = useState<Message>(null);
  const [emergencySaving, setEmergencySaving] = useState(false);
  const emergencyNameError = !emergencyName.trim() ? "This field is required" : emergencyName.trim().length > 160 ? "Use 160 characters or fewer" : null;
  const emergencyPhoneError = !emergencyPhone ? "This field is required" : !isValidPhLocal(emergencyPhone) ? INVALID_PHONE : null;

  const startEmergencyEdit = () => {
    setEmergencyName(crewProfile?.emergencyName ?? "");
    setEmergencyPhone(phLocalDigits(crewProfile?.emergencyContact));
    setEmergencyTried(false);
    setEmergencyMessage(null);
    setEmergencyEditing(true);
  };

  const cancelEmergencyEdit = () => {
    setEmergencyName(crewProfile?.emergencyName ?? "");
    setEmergencyPhone(phLocalDigits(crewProfile?.emergencyContact));
    setEmergencyTried(false);
    setEmergencyMessage(null);
    setEmergencyEditing(false);
  };

  const saveEmergency = async () => {
    setEmergencyTried(true);
    if (emergencyNameError || emergencyPhoneError) return;
    setEmergencySaving(true);
    try {
      const savedCrewProfile = await saveEmergencyContact(user.id, user.role, emergencyName.trim(), `+63${emergencyPhone}`);
      if (useUserStore.getState().user?.id !== user.id) return;
      setCrewProfile(savedCrewProfile);
      setCrewProfileOwnerId(user.id);
      setEmergencyEditing(false);
      setEmergencyTried(false);
      setEmergencyMessage({ type: "success", text: "Emergency contact saved." });
    } catch (error) {
      if (useUserStore.getState().user?.id !== user.id) return;
      setEmergencyMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to save your emergency contact." });
    } finally {
      if (useUserStore.getState().user?.id === user.id) setEmergencySaving(false);
    }
  };

  // ----- Driver license renewal -----
  const [renewalFormOpen, setRenewalFormOpen] = useState(false);
  const [newLicenseExpiry, setNewLicenseExpiry] = useState("");
  const [renewalTried, setRenewalTried] = useState(false);
  const [renewalMessage, setRenewalMessage] = useState<Message>(null);
  const [renewalSaving, setRenewalSaving] = useState(false);
  const accountId = useRef(user.id);
  const ownCrewProfile = crewProfileOwnerId === user.id ? crewProfile : null;
  useEffect(() => {
    if (accountId.current === user.id) return;
    accountId.current = user.id;
    setCrewProfile(null);
    setCrewProfileStale(false);
    setCrewProfileError(null);
    setEmergencyEditing(false);
    setEmergencyName("");
    setEmergencyPhone("");
    setEmergencyTried(false);
    setEmergencyMessage(null);
    setEmergencySaving(false);
    setRenewalFormOpen(false);
    setNewLicenseExpiry("");
    setRenewalTried(false);
    setRenewalMessage(null);
    setRenewalSaving(false);
    setEditing(false);
    setProfile(profileFormFrom(user));
    setProfileTried(false);
    setProfileMessage(null);
    setProfileSaving(false);
    setPasswords(EMPTY_PASSWORDS);
    setPasswordTried(false);
    setPasswordMessage(null);
    setPasswordSaving(false);
    setConfirm(null);
  }, [user, user.id]);
  const expiryToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const parsedNewExpiry = new Date(`${newLicenseExpiry}T00:00:00.000Z`);
  const validNewExpiry = /^\d{4}-\d{2}-\d{2}$/.test(newLicenseExpiry) &&
    Number.isFinite(parsedNewExpiry.getTime()) &&
    parsedNewExpiry.toISOString().slice(0, 10) === newLicenseExpiry &&
    newLicenseExpiry > expiryToday;
  const renewalError = !newLicenseExpiry
    ? "This field is required"
    : !validNewExpiry
      ? "Enter a valid future date as YYYY-MM-DD"
      : null;

  const sendRenewal = async () => {
    setRenewalTried(true);
    if (renewalError) return;
    setRenewalSaving(true);
    try {
      const updatedProfile = await submitLicenseRenewal(user.id, newLicenseExpiry);
      if (useUserStore.getState().user?.id !== user.id) return;
      setCrewProfile(updatedProfile);
      setCrewProfileOwnerId(user.id);
      setRenewalFormOpen(false);
      setNewLicenseExpiry("");
      setRenewalTried(false);
      setRenewalMessage({ type: "success", text: "Renewal submitted to Admin for approval." });
    } catch (error) {
      if (useUserStore.getState().user?.id !== user.id) return;
      setRenewalMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to submit your license renewal." });
    } finally {
      if (useUserStore.getState().user?.id === user.id) setRenewalSaving(false);
    }
  };

  // ----- Password -----
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [passwordTried, setPasswordTried] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<Message>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const passwordTyped = Object.values(passwords).some((v) => v.length > 0);
  // Update stays off until all three are filled in and the new password is typed the same twice.
  const passwordReady = Boolean(
    passwords.current && passwords.next && passwords.confirm && passwords.next === passwords.confirm,
  );
  const passwordErrors = {
    current: !passwords.current ? "This field is required" : null,
    next: !passwords.next
      ? "This field is required"
      : !meetsPasswordRules(passwords.next)
        ? "Password doesn't meet all the rules below"
        : passwords.next === passwords.current
          ? "New password must be different from the current one"
          : null,
    confirm: !passwords.confirm ? "This field is required" : passwords.confirm !== passwords.next ? "Passwords do not match" : null,
  };
  // The rules checklist gives live feedback while typing; the red error under New password
  // only appears after tapping Update (or once a different mistake applies, like matching the current one).
  const showPasswordError = (key: keyof typeof passwordErrors) => {
    if (passwordTried) return passwordErrors[key];
    if (key === "next" && passwords.next.length > 0 && meetsPasswordRules(passwords.next)) return passwordErrors.next;
    if (key === "confirm" && passwords.confirm.length > 0) return passwordErrors.confirm;
    return null;
  };

  const editPasswords = (patch: Partial<typeof passwords>) => {
    setPasswords((current) => ({ ...current, ...patch }));
    setPasswordMessage(null);
  };

  const savePassword = async () => {
    setPasswordTried(true);
    if (Object.values(passwordErrors).some(Boolean)) return;
    setPasswordSaving(true);
    try {
      await changePassword(passwords.current, passwords.next);
      setPasswords(EMPTY_PASSWORDS);
      setPasswordTried(false);
      setPasswordMessage({ type: "success", text: "Password updated." });
    } catch (error) {
      setPasswordMessage({ type: "error", text: error instanceof Error ? error.message : "Unable to update password." });
    } finally {
      setPasswordSaving(false);
    }
  };

  const cancelPassword = () => {
    setPasswords(EMPTY_PASSWORDS);
    setPasswordTried(false);
    setPasswordMessage(null);
  };

  // ----- Pull to refresh -----
  const refresh = async () => {
    setRefreshing(true);
    try {
      const results = await Promise.allSettled([refreshProfile(), loadCrewProfile()]);
      if (results[0].status === "rejected") logHandled("[Profile] Refresh failed; showing saved data", results[0].reason);
    } finally {
      setRefreshing(false);
    }
  };

  const closeProfileView = () => setProfileView("summary");

  if (profileView === "availability") {
    return <AvailabilityScreen onBack={closeProfileView} />;
  }

  if (profileView === "leave") {
    return <LeaveRequestScreen onBack={closeProfileView} />;
  }

  if (profileView === "personal") {
    return (
      <View style={styles.flex}>
        <MobilePageHeader title="Personal details" onBack={closeProfileView} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          <FormField label="First name" required value={profile.firstName} onChangeText={(firstName) => editProfile({ firstName })} autoCapitalize="words" error={profileTried ? profileErrors.firstName : null} {...fieldFocus} />
          <FormField label="Last name" required value={profile.lastName} onChangeText={(lastName) => editProfile({ lastName })} autoCapitalize="words" error={profileTried ? profileErrors.lastName : null} {...fieldFocus} />
          <FormField label="Email address" readOnly value={profile.email} />
          <PhoneField label="Mobile number" required digits={profile.phone} onChangeDigits={(phone) => editProfile({ phone })} error={phoneError} {...fieldFocus} />
          <FormField label="Role" readOnly value={ROLE_LABELS[user.role]} />
          <StatusMessage message={profileMessage} />
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.secondaryButton} onPress={closeProfileView}><Text style={styles.secondaryButtonText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, (!profileChanged || profileSaving) && styles.buttonDisabled]} onPress={() => void saveProfile()} disabled={!profileChanged || profileSaving}>
              <Text style={styles.primaryButtonText}>{profileSaving ? "Saving…" : "Save"}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (profileView === "password") {
    return (
      <View style={styles.flex}>
        <MobilePageHeader title="Password and security" onBack={closeProfileView} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          <FormField label="Current password" required value={passwords.current} onChangeText={(current) => editPasswords({ current })} password error={showPasswordError("current")} {...fieldFocus} />
          <FormField label="New password" required value={passwords.next} onChangeText={(next) => editPasswords({ next })} password error={showPasswordError("next")} {...fieldFocus} />
          <View style={styles.rules}>
            {PASSWORD_RULES.map((rule) => {
              const met = rule.test(passwords.next);
              return <Text key={rule.label} style={[styles.ruleText, met && styles.ruleTextMet]}>• {rule.label}</Text>;
            })}
          </View>
          <FormField label="Confirm new password" required value={passwords.confirm} onChangeText={(confirm) => editPasswords({ confirm })} password error={showPasswordError("confirm")} {...fieldFocus} />
          <StatusMessage message={passwordMessage} />
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.secondaryButton} onPress={closeProfileView}><Text style={styles.secondaryButtonText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.primaryButton, (!passwordReady || passwordSaving) && styles.buttonDisabled]} onPress={() => void savePassword()} disabled={!passwordReady || passwordSaving}>
              <Text style={styles.primaryButtonText}>{passwordSaving ? "Updating…" : "Update"}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (profileView === "emergency") {
    return (
      <View style={styles.flex}>
        <MobilePageHeader title="Emergency contact" onBack={closeProfileView} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          {crewProfileLoading ? <Text style={styles.infoValueEmpty}>Loading crew profile…</Text> : crewProfileError ? (
            <><StatusMessage message={{ type: "error", text: crewProfileError }} /><TouchableOpacity style={styles.primaryButton} onPress={() => void loadCrewProfile()}><Text style={styles.primaryButtonText}>Retry</Text></TouchableOpacity></>
          ) : ownCrewProfile ? (
            <>
              {crewProfileStale ? <StatusMessage message={{ type: "error", text: `Showing saved crew details. ${crewProfileError ?? "Refresh when online."}` }} /> : null}
              <FormField label="Contact name" required value={emergencyEditing ? emergencyName : ownCrewProfile.emergencyName} onChangeText={setEmergencyName} readOnly={!emergencyEditing} autoCapitalize="words" error={emergencyTried ? emergencyNameError : null} />
              <PhoneField label="Contact mobile number" required digits={emergencyEditing ? emergencyPhone : phLocalDigits(ownCrewProfile.emergencyContact)} onChangeDigits={setEmergencyPhone} readOnly={!emergencyEditing} error={emergencyTried ? emergencyPhoneError : null} />
              <StatusMessage message={emergencyMessage} />
              {emergencyEditing ? (
                <View style={styles.buttonRow}>
                  <TouchableOpacity style={styles.secondaryButton} onPress={cancelEmergencyEdit}><Text style={styles.secondaryButtonText}>Cancel</Text></TouchableOpacity>
                  <TouchableOpacity style={[styles.primaryButton, emergencySaving && styles.buttonDisabled]} onPress={() => void saveEmergency()} disabled={emergencySaving}><Text style={styles.primaryButtonText}>{emergencySaving ? "Saving…" : "Save"}</Text></TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.primaryButton} onPress={startEmergencyEdit}><Text style={styles.primaryButtonText}>Edit emergency contact</Text></TouchableOpacity>
              )}
            </>
          ) : null}
        </ScrollView>
      </View>
    );
  }

  if (profileView === "license") {
    return (
      <View style={styles.flex}>
        <MobilePageHeader title="Driver license" onBack={closeProfileView} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          {ownCrewProfile?.license ? (
            <>
              <FormField label="License number" value={ownCrewProfile.license.number ?? "Not on record"} readOnly />
              <FormField label="License type" value={ownCrewProfile.license.type} readOnly />
              <FormField label="Expiry date" value={ownCrewProfile.license.expiry ?? "Not on record"} readOnly />
              {ownCrewProfile.renewalRequest?.status === "Requested" ? <StatusMessage message={{ type: "success", text: "Renewal request submitted. Waiting for Admin approval." }} /> : null}
              {ownCrewProfile.renewalRequest?.status === "Rejected" ? <StatusMessage message={{ type: "error", text: `Renewal rejected: ${ownCrewProfile.renewalRequest.decisionReason ?? "Please review and resubmit."}` }} /> : null}
              <StatusMessage message={renewalMessage} />
              {renewalFormOpen ? (
                <>
                  <FormField label="New license expiry date" required value={newLicenseExpiry} onChangeText={(value) => { setNewLicenseExpiry(value); setRenewalMessage(null); }} placeholder="YYYY-MM-DD" error={renewalTried ? renewalError : null} />
                  <View style={styles.buttonRow}>
                    <TouchableOpacity style={styles.secondaryButton} onPress={() => setRenewalFormOpen(false)}><Text style={styles.secondaryButtonText}>Cancel</Text></TouchableOpacity>
                    <TouchableOpacity style={[styles.primaryButton, renewalSaving && styles.buttonDisabled]} onPress={() => void sendRenewal()} disabled={renewalSaving}><Text style={styles.primaryButtonText}>{renewalSaving ? "Submitting…" : "Submit"}</Text></TouchableOpacity>
                  </View>
                </>
              ) : ownCrewProfile.renewalRequest?.status !== "Requested" ? (
                <TouchableOpacity style={styles.primaryButton} onPress={() => { setNewLicenseExpiry(""); setRenewalMessage(null); setRenewalFormOpen(true); }}><Text style={styles.primaryButtonText}>Renewed</Text></TouchableOpacity>
              ) : null}
            </>
          ) : crewProfileLoading ? <Text style={styles.infoValueEmpty}>Loading license details…</Text> : <StatusMessage message={{ type: "error", text: crewProfileError ?? "License details unavailable." }} />}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      {onBackToNotifications ? (
        <TouchableOpacity style={styles.backLink} onPress={onBackToNotifications} hitSlop={10} accessibilityRole="button">
          <ChevronIcon size={16} direction="left" color={COLORS.navy} strokeWidth={2.4} />
          <Text style={styles.backLinkText}>Back to notifications</Text>
        </TouchableOpacity>
      ) : null}
      <MobilePageHeader title="Profile" subtitle="Manage your account and BMS information." />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[COLORS.navy]} tintColor={COLORS.navy} />}
      >
        <View style={styles.identityCard}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{initials(user)}</Text></View>
          <View style={styles.identityText}>
            <Text style={styles.name}>{user.name}</Text>
            <Text style={styles.rolePillText}>{ROLE_LABELS[user.role]}</Text>
            <Text style={styles.identityEmail}>{user.email}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.settingsCard}>
          <SettingRow title="Personal details" caption={user.phone ? formatPhMobile(user.phone) : "No mobile number yet"} onPress={() => { setProfile(profileFormFrom(user)); setProfileView("personal"); }} />
          <View style={styles.rowDivider} />
          <SettingRow title="Password and security" caption="Change your password" onPress={() => setProfileView("password")} />
        </View>

        <Text style={styles.sectionTitle}>BMS Information</Text>
        <View style={styles.settingsCard}>
          <SettingRow title="Emergency contact" caption={ownCrewProfile?.emergencyName || (crewProfileLoading ? "Loading…" : "View contact details")} onPress={() => setProfileView("emergency")} />
          <View style={styles.rowDivider} />
          <SettingRow title="Availability" caption="Manage your work availability" onPress={() => setProfileView("availability")} />
          <View style={styles.rowDivider} />
          <SettingRow title="File a Leave" caption="Submit a leave request" onPress={() => setProfileView("leave")} />
          {user.role === "driver" ? (
            <>
              <View style={styles.rowDivider} />
              <SettingRow title="Driver license" caption={ownCrewProfile?.license?.expiry ? `Expires ${ownCrewProfile.license.expiry}` : "View license details"} onPress={() => setProfileView("license")} />
            </>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>Account actions</Text>
        <View style={styles.settingsCard}>
          <SettingRow title={deletionRequested ? "Deletion requested" : "Request account deletion"} caption="Administrator review required" danger={true} onPress={() => !deletionRequested && setConfirm("delete")} />
          <View style={styles.rowDivider} />
          <SettingRow title="Log out" caption="Sign out of BMS on this phone" danger={true} onPress={() => setConfirm("logOut")} />
        </View>
      </ScrollView>

      <ConfirmDialog visible={confirm === "logOut"} title="Log out of BMS?" message="Are you sure you want to sign out?" confirmLabel="Log out" variant="danger" onCancel={() => setConfirm(null)} onConfirm={() => { setConfirm(null); void signOut(); }} />
      <ConfirmDialog visible={confirm === "delete"} title="Request account deletion?" message="Your administrator will review this request. Once approved, your account can't be recovered." confirmLabel="Send request" variant="danger" onCancel={() => setConfirm(null)} onConfirm={async () => { setConfirm(null); await requestAccountDeletion(); setDeletionMessage({ type: "success", text: "Request sent." }); }} />
    </View>
  );
}

function SettingRow({ title, caption, danger = false, onPress }: { title: string; caption: string; danger?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} style={styles.settingRow} activeOpacity={0.75}>
      <View style={styles.settingText}>
        <Text style={[styles.settingTitle, danger && styles.settingTitleDanger]}>{title}</Text>
        <Text style={styles.settingCaption}>{caption}</Text>
      </View>
      <ChevronIcon size={18} color={danger ? COLORS.danger : "#94a3b8"} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flex: 1, backgroundColor: COLORS.page },
  content: { paddingHorizontal: 16, paddingBottom: 36 },
  formContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 36 },

  backLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginBottom: 14 },
  backLinkText: { color: COLORS.navy, fontSize: 15, fontWeight: "700" },

  card: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 16,
    backgroundColor: "#ffffff",
  },
  cardHighlighted: { borderColor: COLORS.gold, borderWidth: 2 },
  cardTitle: { fontSize: 19, fontWeight: "800", color: COLORS.navy, marginBottom: 14 },
  cardTitleNoMargin: { fontSize: 19, fontWeight: "800", color: COLORS.navy },

  identityCard: {
    marginHorizontal: 0,
    marginTop: 4,
    marginBottom: 18,
    minHeight: 104,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
  },
  identityText: { flex: 1, minWidth: 0, marginLeft: 14 },
  identityEmail: { marginTop: 4, color: COLORS.muted, fontSize: 13 },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#1f2a6b",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#ffffff", fontSize: 28, fontWeight: "800" },
  name: { fontSize: 21, fontWeight: "800", color: COLORS.navy, marginTop: 12 },
  rolePill: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.navy,
  },
  rolePillText: { fontSize: 13, fontWeight: "800", color: COLORS.navy, letterSpacing: 0.8 },
  sectionTitle: { marginTop: 8, marginBottom: 8, color: "#334155", fontSize: 14, fontWeight: "800" },
  settingsCard: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, backgroundColor: "#ffffff", overflow: "hidden" },
  settingRow: { minHeight: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 },
  settingText: { flex: 1, minWidth: 0 },
  settingTitle: { color: COLORS.text, fontSize: 15, fontWeight: "700" },
  settingTitleDanger: { color: COLORS.danger },
  settingCaption: { marginTop: 3, color: COLORS.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  rowDivider: { height: 1, marginLeft: 16, backgroundColor: "#edf0f5" },
  infoList: { alignSelf: "stretch", marginTop: 18, borderTopWidth: 1, borderTopColor: COLORS.border },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  infoRowLast: { borderBottomWidth: 0, paddingBottom: 0 },
  infoLabel: { fontSize: 15, color: COLORS.muted, fontWeight: "600" },
  infoValue: { flexShrink: 1, fontSize: 15, color: COLORS.text, fontWeight: "600", textAlign: "right" },
  infoValueEmpty: { color: COLORS.muted, fontWeight: "400", fontStyle: "italic" },

  rules: { gap: 8, marginTop: -4, marginBottom: 16, paddingHorizontal: 2 },
  ruleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  ruleIcon: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  ruleIconMet: { backgroundColor: COLORS.success },
  ruleIconUnmet: { borderWidth: 2, borderColor: "#c3c9d6" },
  ruleText: { flex: 1, fontSize: 15, color: COLORS.muted },
  ruleTextMet: { color: COLORS.success, fontWeight: "600" },
  buttonRow: { flexDirection: "row", gap: 12, marginTop: 6 },
  primaryButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  primaryButtonText: { color: "#ffffff", fontSize: 16, fontWeight: "700" },
  secondaryButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: { color: COLORS.navy, fontSize: 16, fontWeight: "700" },
  buttonDisabled: { opacity: 0.45 },

  dangerTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dangerText: { fontSize: 15, lineHeight: 22, color: COLORS.muted, marginTop: 8 },
  deleteButton: {
    marginTop: 16,
    alignSelf: "center",
    minHeight: 46,
    paddingHorizontal: 22,
    borderRadius: 10,
    backgroundColor: "#fde2e2",
    borderWidth: 1,
    borderColor: "#f3a5a5",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteText: { color: COLORS.danger, fontSize: 15, fontWeight: "700" },
  logOutButton: {
    marginTop: 18,
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: "#fde2e2",
    borderWidth: 1,
    borderColor: "#f3a5a5",
    alignItems: "center",
    justifyContent: "center",
  },

  successText: { color: COLORS.success, fontSize: 15, fontWeight: "700", marginBottom: 12, marginTop: 4 },
  errorText: { color: COLORS.danger, fontSize: 15, fontWeight: "700", marginBottom: 12, marginTop: 4 },
});
