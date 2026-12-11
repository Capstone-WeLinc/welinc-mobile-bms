import type { ReactNode } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useEffect, useRef } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Polygon } from "react-native-svg";

import { ChevronIcon } from "./BmsIcons";
import { COLORS } from "../constants/colors";

type Props = {
  title: string;
  subtitle?: ReactNode;
  error?: string | null;
  notice?: string | null;
  back?: { label: string; onPress: () => void; disabled?: boolean };
  onHardwareBack?: () => void;
  children: ReactNode;
};

export function SignInFrame({ title, subtitle, error, notice, back, onHardwareBack, children }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const run = onHardwareBack ?? back?.onPress;
  const busy = Boolean(back?.disabled);
  const hardwareBack = useRef<{ run: () => void; busy: boolean } | null>(run ? { run, busy } : null);

  useEffect(() => {
    hardwareBack.current = run ? { run, busy } : null;
  }, [run, busy]);

  useEffect(() => {
    if (!run) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      const current = hardwareBack.current;
      if (!current) return false;
      if (!current.busy) current.run();
      return true;
    });
    return () => listener.remove();
  }, [run]);

  return (
    <View style={styles.page}>
      <View style={[styles.top, { height: Math.min(290, height * 0.34) }]}>
        <RouteLines />
        <View style={styles.brand}>
          <WelincMark />
          <Text style={styles.brandName}>WeLinc Logistics</Text>
        </View>
      </View>
      <View style={[styles.panel, { minHeight: Math.max(height - Math.min(290, height * 0.34), 0), paddingBottom: insets.bottom + 32 }]}>
        <View>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {notice ? <Text style={[styles.message, styles.notice]}>{notice}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={[styles.message, styles.error]}>{error}</Text> : null}
        {children}
      </View>
      {back ? (
        <Pressable
          onPress={back.onPress}
          disabled={back.disabled}
          accessibilityRole="button"
          style={[styles.back, { top: insets.top + 4 }]}
        >
          <ChevronIcon size={22} direction="left" color="#ffffff" />
          <Text style={styles.backText}>{back.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function WelincMark() {
  return (
    <Svg width={76} height={43} viewBox="120 285 790 450" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Polygon points="310,288 460,288 272,731 122,731" fill={COLORS.gold} />
      <Polygon points="541,288 693,288 505,731 355,731" fill={COLORS.gold} />
      <Polygon points="754,288 906,288 762,627 907,627 907,731 566,731" fill={COLORS.gold} />
    </Svg>
  );
}

function RouteLines() {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 400 290" preserveAspectRatio="xMidYMid slice" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M-10 70 C60 60,90 120,150 110 S260 40,330 70 S400 120,420 100" stroke="#252c7a" strokeWidth={1.5} fill="none" />
      <Path d="M-10 210 C50 190,110 240,170 220 S280 170,340 200 S400 250,420 240" stroke="#252c7a" strokeWidth={1.5} strokeDasharray="4 6" fill="none" />
      {[[150, 110], [330, 70], [80, 200], [340, 200]].map(([cx, cy]) => (
        <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={4.5} stroke="#3a4296" strokeWidth={2} fill="#0f1445" />
      ))}
    </Svg>
  );
}

export function SignInButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, (pressed || disabled) && styles.buttonDisabled]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function TextLink({ label, onPress, disabled = false, align = "center" }: { label: string; onPress: () => void; disabled?: boolean; align?: "center" | "end" }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.link, align === "end" && styles.linkEnd]}>
      <Text style={[styles.linkText, disabled && styles.linkDisabled]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0f1445" },
  top: { overflow: "hidden" },
  brand: { position: "absolute", top: 78, left: 0, right: 0, alignItems: "center", gap: 8 },
  brandName: { color: "#ffffff", fontSize: 19, fontWeight: "700" },
  panel: { flexGrow: 1, backgroundColor: "#ffffff", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 32, paddingHorizontal: 24, gap: 18 },
  back: { position: "absolute", left: 8, flexDirection: "row", alignItems: "center", minHeight: 48, paddingRight: 12 },
  backText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
  title: { color: COLORS.text, fontSize: 28, lineHeight: 34, fontWeight: "800", letterSpacing: -0.6 },
  subtitle: { color: "#475569", fontSize: 15, lineHeight: 21, marginTop: 6 },
  message: { fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 10, overflow: "hidden" },
  notice: { backgroundColor: "#eef2ff", color: COLORS.navy },
  error: { backgroundColor: "#fef2f2", color: "#b42318" },
  button: { minHeight: 54, borderRadius: 14, backgroundColor: COLORS.navy, alignItems: "center", justifyContent: "center" },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: "#ffffff", fontSize: 17, fontWeight: "800" },
  link: { alignSelf: "center", minHeight: 44, paddingHorizontal: 12, justifyContent: "center" },
  linkEnd: { alignSelf: "flex-end", paddingRight: 0 },
  linkText: { color: COLORS.navy, fontSize: 15, fontWeight: "700" },
  linkDisabled: { color: COLORS.muted },
});
