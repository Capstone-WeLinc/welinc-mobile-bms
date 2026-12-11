import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { ReactElement } from "react";
import { COLORS } from "../constants/colors";

export type ShellTab<T extends string> = {
  key: T;
  label: string;
  labelLines?: number;
  labelFontSize?: number;
  Icon: (props: { color: string; size?: number }) => ReactElement;
};

type Props<T extends string> = {
  tabs: ShellTab<T>[];
  active: T;
  unreadCount?: number;
  onPress: (key: T) => void;
};

export function ShellTabBar<T extends string>({ tabs, active, unreadCount = 0, onPress }: Props<T>) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: insets.bottom + 8 }]}>
      {tabs.map((tab) => {
        const selected = tab.key === active;
        const badge = tab.key === "notifications" && unreadCount > 0 ? (unreadCount > 99 ? "99+" : String(unreadCount)) : null;
        const labelFontSize = tab.labelFontSize ?? 11;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={badge ? `${tab.label}, ${badge} unread` : tab.label}
            accessibilityState={{ selected }}
            onPress={() => onPress(tab.key)}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <View style={[styles.pill, selected && styles.pillActive]}>
              <tab.Icon size={24} color={selected ? COLORS.navy : COLORS.muted} />
            </View>
            <Text
              numberOfLines={tab.labelLines ?? 1}
              style={[
                styles.label,
                { fontSize: labelFontSize, lineHeight: labelFontSize < 11 ? 12 : 14 },
                selected && styles.labelActive,
              ]}
            >
              {tab.label}
            </Text>
            {badge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{badge}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e6e9f1",
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  tab: { flex: 1, minWidth: 0, alignItems: "center", minHeight: 58, gap: 3 },
  pressed: { opacity: 0.72 },
  pill: { width: 58, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  pillActive: { backgroundColor: "#dde2f3" },
  label: { maxWidth: "100%", fontSize: 11, lineHeight: 14, fontWeight: "600", color: COLORS.text, textAlign: "center" },
  labelActive: { color: COLORS.navy, fontWeight: "800" },
  badge: {
    position: "absolute",
    top: -2,
    left: "50%",
    marginLeft: 7,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: "#b42318",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#ffffff", fontSize: 9, lineHeight: 11, fontWeight: "800" },
});
