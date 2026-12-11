import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChevronIcon } from "./BmsIcons";
import { COLORS } from "../constants/colors";

export function MobilePageHeader({
  title,
  titleNumberOfLines = 1,
  horizontalBleed = 0,
  subtitle,
  onBack,
  action,
}: {
  title: string;
  titleNumberOfLines?: number;
  horizontalBleed?: number;
  subtitle?: string;
  onBack?: () => void;
  action?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.container, horizontalBleed > 0 && { marginHorizontal: -horizontalBleed }, { paddingTop: insets.top + 12 }]}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable accessibilityRole="button" onPress={onBack} style={styles.back} hitSlop={8}>
            <ChevronIcon size={22} direction="left" color={COLORS.text} />
          </Pressable>
        ) : null}
        <Text accessibilityRole="header" numberOfLines={titleNumberOfLines} style={[styles.title, onBack && styles.titleWithBack]}>{title}</Text>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.page, paddingHorizontal: 20, paddingBottom: 10, gap: 4 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center" },
  back: { width: 44, height: 44, marginLeft: -12, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 32, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8, color: COLORS.text },
  titleWithBack: { fontSize: 20, lineHeight: 24 },
  subtitle: { color: COLORS.text, fontSize: 15, lineHeight: 21 },
  action: { marginLeft: "auto" },
});
