import { StyleSheet, Text, View } from "react-native";

export type StatusTone = "neutral" | "success" | "warning" | "danger" | "info";

export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: StatusTone }) {
  return (
    <View style={[styles.badge, styles[tone]]}>
      <Text style={[styles.text, toneStyles[tone]]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", minHeight: 24, borderRadius: 12, paddingHorizontal: 9, alignItems: "center", justifyContent: "center" },
  neutral: { backgroundColor: "#eef2f7" },
  success: { backgroundColor: "#dcfce7" },
  warning: { backgroundColor: "#fef3c7" },
  danger: { backgroundColor: "#fee2e2" },
  info: { backgroundColor: "#e9edfb" },
  text: { fontSize: 12, lineHeight: 16, fontWeight: "800" },
});

const toneStyles = {
  neutral: { color: "#475569" },
  success: { color: "#166534" },
  warning: { color: "#92400e" },
  danger: { color: "#b42318" },
  info: { color: "#1a1f6e" },
};
