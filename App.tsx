import NetInfo from "@react-native-community/netinfo";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { ActivityIndicator, AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import {
  BellIcon,
  DocumentIcon,
  HomeIcon,
  ListIcon,
  ProfileIcon,
} from "./components/BmsIcons";
import { ShellTabBar } from "./components/ShellTabBar";
import { HomeScreen } from "./screens/HomeScreen";
import { JobOrdersScreen } from "./screens/JobOrdersScreen";
import { NotificationsScreen } from "./screens/NotificationsScreen";
import { PostServiceScreen } from "./screens/PostServiceScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { SplashScreen } from "./screens/SplashScreen";
import { initializeDatabase } from "./database/database";
import { loadCachedAddOns } from "./services/AddOnCatalog";
import { authService, USE_SEEDER_AUTH } from "./services/AuthService";
import { syncService } from "./services/SyncService";
import { COLORS } from "./constants/colors";
import { useAvailabilityStore } from "./stores/availabilityStore";
import { useJobOrdersStore } from "./stores/jobOrdersStore";
import { useUserStore } from "./stores/userStore";
import { useNotificationsStore, useUnreadCount } from "./stores/notificationsStore";
import type { ProfileField } from "./types/bms";

type TabKey = "home" | "job-orders" | "forms" | "notifications" | "profile";

/** How often the app syncs while it is open and in the foreground (spec bms/0022). */
const AUTO_REFRESH_MS = 45_000;

const TABS: Array<{
  key: TabKey;
  label: string;
  labelLines?: number;
  labelFontSize?: number;
  Icon: (props: { color: string; size?: number }) => ReactElement;
}> = [
  { key: "home", label: "Home", Icon: HomeIcon },
  { key: "job-orders", label: "Job Orders", Icon: ListIcon },
  { key: "forms", label: "Post Service", labelLines: 2, Icon: DocumentIcon },
  { key: "notifications", label: "Notifications", Icon: BellIcon },
  { key: "profile", label: "Profile", Icon: ProfileIcon },
];


export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [openJobOrderId, setOpenJobOrderId] = useState<string | null>(null);
  const [fromNotification, setFromNotification] = useState(false);
  /** The profile field a tapped notification was about (Profile scrolls to and highlights it). */
  const [profileFocus, setProfileFocus] = useState<ProfileField | null>(null);
  const [navKey, setNavKey] = useState(0);
  const user = useUserStore((s) => s.user);
  const unreadCount = useUnreadCount();
  const loadNotificationsFor = useNotificationsStore((s) => s.loadForUser);
  const refreshJobOrders = useJobOrdersStore((s) => s.refresh);
  /** Job orders, then the notifications about them (spec bms/0023). */
  const refreshAll = useNotificationsStore((s) => s.refresh);
  const loadAvailabilityFor = useAvailabilityStore((s) => s.loadForUser);
  // Post Service Completion is for drivers only.
  const isDriver = user?.role === "driver";
  const visibleTabs = TABS.filter((tab) => tab.key !== "forms" || isDriver);
  const setUser = useUserStore((s) => s.setUser);
  const [restoring, setRestoring] = useState(true);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [loadedDataUserId, setLoadedDataUserId] = useState<string | null>(null);

  // Load local data in order: availability may write while the job-order sync owns an exclusive transaction.
  useEffect(() => {
    if (restoring || databaseError) return;
    let active = true;
    if (!user) {
      setLoadedDataUserId(null);
      void loadNotificationsFor(null);
      return () => {
        active = false;
      };
    }
    setLoadedDataUserId(null);
    (async () => {
      await refreshJobOrders();
      await loadAvailabilityFor(user.id);
      await loadNotificationsFor(user);
    })()
      .catch((error) => console.error("[App] Failed to load local data", error))
      .finally(() => {
        if (active) setLoadedDataUserId(user.id);
      });
    return () => {
      active = false;
    };
  }, [user, restoring, databaseError, refreshJobOrders, loadAvailabilityFor, loadNotificationsFor]);

  // Sync again whenever the app comes back to the foreground (e.g. after the driver regains signal).
  // The notifications refresh syncs job orders first, then the notices about them (spec bms/0023).
  useEffect(() => {
    if (!user || loadedDataUserId !== user.id || restoring || databaseError) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshAll();
    });
    return () => subscription.remove();
  }, [user, loadedDataUserId, restoring, databaseError, refreshAll]);

  // Spec bms/0022: send waiting forms as soon as the phone is online again (mobile data or Wi-Fi),
  // and refresh every 45 seconds while the app is open, so new job orders and their notifications
  // show up almost live. Seeder accounts have no server, so neither runs for them.
  useEffect(() => {
    if (!user || loadedDataUserId !== user.id || restoring || databaseError || USE_SEEDER_AUTH) return;
    let wasOnline: boolean | null = null;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (online && wasOnline === false) void refreshAll();
      wasOnline = online;
    });
    let timer: ReturnType<typeof setInterval> | null = null;
    const startTimer = () => {
      if (!timer) timer = setInterval(() => void refreshAll(), AUTO_REFRESH_MS);
    };
    const stopTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === "active") startTimer();
    const appState = AppState.addEventListener("change", (state) => (state === "active" ? startTimer() : stopTimer()));
    return () => {
      unsubscribe();
      appState.remove();
      stopTimer();
    };
  }, [user, loadedDataUserId, restoring, databaseError, refreshAll]);

  // Open the local SQLite database, and sign back in automatically if a session was saved on this phone.
  useEffect(() => {
    let mounted = true;
    const restore = authService.restoreSession().catch(() => null);
    // The add-on list saved by the last sync, for the post-service form offline (spec bms/0039)
    Promise.all([initializeDatabase().then(async (db) => { await loadCachedAddOns(db); return db; }), restore])
      .then(([, restored]) => mounted && setUser(restored))
      .catch((error) => {
        console.error("[App] Startup failed", error);
        if (mounted) setDatabaseError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => mounted && setRestoring(false));
    return () => {
      mounted = false;
    };
  }, [setUser]);

  /** Switch tabs and open a job order there (details on Job Orders, the form on Post Service). */
  const openJobOrderIn = (tab: "job-orders" | "forms", jobOrderId: string, { viaNotification = false } = {}) => {
    setOpenJobOrderId(jobOrderId);
    setFromNotification(viaNotification);
    setActiveTab(tab);
    setNavKey((k) => k + 1);
  };

  /** Open Profile at the field a notification was about. */
  const openProfileAt = (field: ProfileField) => {
    setOpenJobOrderId(null);
    setFromNotification(true);
    setProfileFocus(field);
    setActiveTab("profile");
    setNavKey((k) => k + 1);
  };

  const goToTab = (key: TabKey) => {
    setProfileFocus(null);
    setOpenJobOrderId(null);
    setFromNotification(false);
    setActiveTab(key);
    setNavKey((k) => k + 1);
  };

  if (restoring) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color="#f4c400" />
        </View>
        <StatusBar style="light" />
      </SafeAreaProvider>
    );
  }

  if (databaseError) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <Text style={styles.errorTitle}>Unable to initialize offline storage.</Text>
          <Text style={styles.errorDetails}>{databaseError}</Text>
        </View>
        <StatusBar style="light" />
      </SafeAreaProvider>
    );
  }

  if (showSplash) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.splash}>
          <SplashScreen onContinue={() => setShowSplash(false)} />
        </SafeAreaView>
        <StatusBar style="light" />
      </SafeAreaProvider>
    );
  }

  if (!user) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.signIn}>
          {showForgotPassword ? (
            <ForgotPasswordScreen onBack={() => setShowForgotPassword(false)} />
          ) : (
            <LoginScreen
              onAuthenticated={async (signedIn) => {
                // A different team member on this phone must not see the previous user's cached data.
                await syncService.prepareFor(signedIn.id);
                setUser(signedIn);
                goToTab("home");
              }}
              onBack={() => setShowSplash(true)}
              onForgotPassword={() => setShowForgotPassword(true)}
            />
          )}
        </SafeAreaView>
        <StatusBar style="dark" />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={["left", "right"]}>
        <View style={styles.body}>
          {activeTab === "home" ? (
            <HomeScreen
              key={navKey}
              user={user}
              onOpenBooking={(jobOrder) => openJobOrderIn("job-orders", jobOrder.id)}
            />
          ) : activeTab === "job-orders" ? (
            <JobOrdersScreen
              key={navKey}
              initialJobOrderId={openJobOrderId}
              fromNotification={fromNotification}
              isDriver={isDriver}
              onBackToNotifications={() => goToTab("notifications")}
            />
          ) : activeTab === "forms" && isDriver ? (
            <PostServiceScreen
              key={navKey}
              initialJobOrderId={openJobOrderId}
              fromNotification={fromNotification}
              onBackToNotifications={() => goToTab("notifications")}
            />
          ) : activeTab === "notifications" ? (
            <NotificationsScreen
              key={navKey}
              onOpenNotification={(notification) => {
                if (notification.profileField) {
                  openProfileAt(notification.profileField);
                  return;
                }
                if (!notification.jobOrderId) return;
                openJobOrderIn(notification.type === "REMINDER" && isDriver ? "forms" : "job-orders", notification.jobOrderId, {
                  viaNotification: true,
                });
              }}
            />
          ) : (
            <ProfileScreen
              key={navKey}
              focusField={profileFocus}
              onBackToNotifications={fromNotification ? () => goToTab("notifications") : undefined}
            />
          )}
        </View>
        <ShellTabBar
          tabs={visibleTabs}
          active={activeTab}
          unreadCount={unreadCount}
          onPress={(key) => goToTab(key)}
        />
      </SafeAreaView>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.page },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#101958", padding: 24 },
  errorTitle: { color: "#ffffff", fontSize: 16, fontWeight: "800", textAlign: "center" },
  errorDetails: { color: "#b8c0e0", fontSize: 13, marginTop: 8, textAlign: "center" },
  splash: { flex: 1, backgroundColor: "#101958" },
  signIn: { flex: 1, backgroundColor: "#ffffff" },
  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#070b45",
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  tabBadge: {
    position: "absolute",
    top: -6,
    right: -10,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: "#dc2626",
    borderWidth: 2,
    borderColor: "#070b45",
    alignItems: "center",
    justifyContent: "center",
  },
  tabBadgeText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  tabButton: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52 },
  body: { flex: 1, backgroundColor: COLORS.page },
});
