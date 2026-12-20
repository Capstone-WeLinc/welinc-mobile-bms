import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { COLORS } from "../constants/colors";
import type { JobOrder } from "../types/bms";
import { postTripInspectionService, type PostTripAnswer, type PostTripChecklist } from "../services/PostTripInspectionService";

// Spec bms/0085: one post-trip inspection per trip. A failed item holds the vehicle from its next trip;
// the completed trip is unchanged.
type Props = { jobOrder: JobOrder; onBack: () => void };

function answersByCode(answers: PostTripAnswer[]): Record<string, PostTripAnswer> {
  return answers.reduce<Record<string, PostTripAnswer>>((indexed, answer) => {
    indexed[answer.itemCode] = answer;
    return indexed;
  }, {});
}

export function PostTripInspectionScreen({ jobOrder, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const [checklist, setChecklist] = useState<PostTripChecklist | null>(null);
  const [answers, setAnswers] = useState<Record<string, PostTripAnswer>>({});
  const [attested, setAttested] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspectionId, setInspectionId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<"PASS" | "FAIL" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const current = await postTripInspectionService.getChecklist(jobOrder.id);
      setChecklist(current);
      setAnswers(answersByCode(current.latestInspection?.answers ?? []));
      setAttested(current.latestInspection?.attested ?? false);
      setInspectionId(current.latestInspection?.id ?? null);
      setOutcome(current.latestInspection?.outcome ?? null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load the post-trip checklist.");
    } finally {
      setLoading(false);
    }
  }, [jobOrder.id]);

  useEffect(() => { void load(); }, [load]);

  const complete = useMemo(
    () => !!checklist && checklist.items.every((item) => {
      const answer = answers[item.code];
      return answer !== undefined && (answer.passed || Boolean(answer.note?.trim()));
    }),
    [answers, checklist],
  );

  const setAnswer = (itemCode: string, passed: boolean) => {
    setAnswers((current) => ({
      ...current,
      [itemCode]: { itemCode, passed, ...(!passed && current[itemCode]?.note ? { note: current[itemCode].note } : {}) },
    }));
  };

  const submit = async () => {
    if (!checklist || checklist.status !== "ACTIVE" || !complete || !attested || submitting || outcome) return;
    setSubmitting(true);
    setError(null);
    try {
      const id = inspectionId ?? postTripInspectionService.createInspectionId();
      setInspectionId(id);
      const result = await postTripInspectionService.submit(jobOrder.id, {
        inspectionId: id,
        checklistVersion: checklist.version,
        answers: checklist.items.map((item) => answers[item.code]),
        attested,
      });
      setOutcome(result.inspection.outcome);
      setAnswers(answersByCode(result.inspection.answers));
      setAttested(result.inspection.attested);
      setInspectionId(result.inspection.id);
      setChecklist((current) => current ? { ...current, submitted: true, latestInspection: result.inspection } : current);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to complete the post-trip inspection.");
    } finally {
      setSubmitting(false);
    }
  };

  const saved = checklist?.latestInspection ?? null;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to job order details" style={styles.back}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Post-trip Inspection</Text>
          <Text style={styles.subtitle}>
            {jobOrder.jobOrderNumber} · {checklist ? checklist.vehicleLabel : loading ? "Loading vehicle..." : "Trip vehicle"}
          </Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {loading ? <ActivityIndicator color={COLORS.navy} /> : null}
        {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        {!loading && checklist ? (
          <>
            <View style={checklist.status === "DRAFT" ? styles.draftBanner : styles.infoBanner}>
              <Text style={styles.bannerTitle}>{checklist.status === "DRAFT" ? "Draft — not for operational use" : "Trip vehicle"}</Text>
              <Text style={styles.bannerText}>
                {checklist.status === "DRAFT"
                  ? "BMS Fleet/maintenance approval is required before this checklist can be submitted."
                  : `Vehicle: ${checklist.vehicleLabel}. Inspect it now that the trip is over.`}
              </Text>
            </View>
            {outcome && saved ? (
              <View style={outcome === "FAIL" ? styles.draftBanner : styles.infoBanner}>
                <Text style={styles.bannerTitle}>Post-trip inspection recorded</Text>
                <Text style={styles.bannerText}>
                  {outcome === "PASS" ? "Passed" : "Defect found"} · {new Date(saved.completedAt).toLocaleString()} · {saved.answers.length} checks · {saved.answers.filter((answer) => !answer.passed).length} defects
                </Text>
                {saved.answers.filter((answer) => !answer.passed && answer.note).map((answer) => (
                  <Text key={answer.itemCode} style={styles.bannerText}>{answer.itemCode.replace(/_/g, " ")}: {answer.note}</Text>
                ))}
              </View>
            ) : null}
            {outcome === "FAIL" ? (
              <Text style={styles.notice} accessibilityRole="alert">
                Vehicle held. This vehicle cannot start another trip until Operations clears the hold after a passing pre-trip inspection. The completed trip is not changed.
              </Text>
            ) : null}
            {outcome === "PASS" ? <Text style={styles.notice}>No defects found. Nothing further is needed for this trip.</Text> : null}
            {!outcome ? checklist.items.map((item) => {
              const answer = answers[item.code];
              return (
                <View key={item.code} style={styles.item}>
                  <Text style={styles.itemTitle}>{item.code.replace(/_/g, " ")}</Text>
                  <Text style={styles.itemText}>{item.description}</Text>
                  {checklist.status === "ACTIVE" ? (
                    <>
                      <View style={styles.answerRow}>
                        <AnswerButton label="Pass" selected={answer?.passed === true} onPress={() => setAnswer(item.code, true)} />
                        <AnswerButton label="Defect found" selected={answer?.passed === false} danger onPress={() => setAnswer(item.code, false)} />
                      </View>
                      {answer?.passed === false ? (
                        <>
                          <Text style={styles.noteLabel}>Defect note<Text style={styles.requiredMark}> *</Text></Text>
                          <Text style={styles.noteHint}>Enter a note for every defect found. Describe the vehicle issue only; do not include customer, booking, or route details.</Text>
                          <TextInput
                            accessibilityLabel={`Required defect note for ${item.code}`}
                            placeholder="Required defect note (500 characters max)"
                            value={answer.note ?? ""}
                            maxLength={500}
                            multiline
                            onChangeText={(note) => setAnswers((current) => ({ ...current, [item.code]: { ...current[item.code], itemCode: item.code, passed: false, note } }))}
                            style={styles.noteInput}
                          />
                        </>
                      ) : null}
                    </>
                  ) : null}
                </View>
              );
            }) : null}
            {checklist.status === "ACTIVE" && !outcome ? (
              <>
                <TouchableOpacity
                  style={styles.attestationRow}
                  onPress={() => setAttested((value) => !value)}
                  accessibilityRole="checkbox"
                  accessibilityLabel="I confirm these answers reflect the vehicle's condition after this trip. Required"
                  accessibilityState={{ checked: attested }}
                >
                  <View style={[styles.checkbox, attested && styles.checkboxChecked]}>{attested ? <Text style={styles.checkmark}>✓</Text> : null}</View>
                  <Text style={styles.attestationText}>
                    I confirm these answers reflect the vehicle's condition after this trip.<Text style={styles.requiredMark}> *</Text>
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={!complete || !attested || submitting}
                  onPress={() => void submit()}
                  style={[styles.submitButton, (!complete || !attested || submitting) && styles.disabledButton]}
                >
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit inspection</Text>}
                </TouchableOpacity>
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function AnswerButton({ label, selected, danger = false, onPress }: { label: string; selected: boolean; danger?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.answerButton, selected && (danger ? styles.answerDefectSelected : styles.answerSelected)]}
    >
      <Text style={[styles.answerText, selected && (danger ? styles.answerTextDefectSelected : styles.answerTextSelected)]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  back: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" },
  backText: { color: COLORS.navy, fontSize: 28, lineHeight: 30, marginTop: -4 },
  headerCopy: { flex: 1 },
  title: { color: COLORS.navy, fontSize: 21, fontWeight: "800" },
  subtitle: { color: COLORS.muted, fontSize: 13, marginTop: 2 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  draftBanner: { backgroundColor: "#fff7e6", borderColor: "#f0d7a2", borderWidth: 1, borderRadius: 10, padding: 14 },
  infoBanner: { backgroundColor: "#eef3ff", borderColor: "#d4def2", borderWidth: 1, borderRadius: 10, padding: 14 },
  bannerTitle: { color: COLORS.navy, fontSize: 15, fontWeight: "800" },
  bannerText: { color: COLORS.text, fontSize: 14, lineHeight: 20, marginTop: 4 },
  item: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 14, gap: 8 },
  itemTitle: { color: COLORS.navy, fontWeight: "800", fontSize: 14 },
  itemText: { color: COLORS.text, fontSize: 14, lineHeight: 20 },
  noteLabel: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  noteHint: { color: COLORS.muted, fontSize: 12, lineHeight: 17 },
  requiredMark: { color: "#C62828", fontWeight: "800" },
  noteInput: { minHeight: 64, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: COLORS.text, textAlignVertical: "top" },
  answerRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  answerButton: { flex: 1, alignItems: "center", borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingVertical: 10 },
  answerSelected: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  answerDefectSelected: { backgroundColor: "#FDECEC", borderColor: "#E57373" },
  answerText: { color: COLORS.navy, fontWeight: "700" },
  answerTextSelected: { color: "#fff" },
  answerTextDefectSelected: { color: "#B42318" },
  attestationRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: COLORS.muted, borderRadius: 4, alignItems: "center", justifyContent: "center" },
  checkboxChecked: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  checkmark: { color: "#fff", fontWeight: "800" },
  attestationText: { flex: 1, color: COLORS.text, fontSize: 14, lineHeight: 19 },
  submitButton: { backgroundColor: COLORS.navy, borderRadius: 9, padding: 14, alignItems: "center", minHeight: 48, justifyContent: "center" },
  disabledButton: { opacity: 0.45 },
  submitText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  error: { color: "#a52222", backgroundColor: "#fff0f0", borderRadius: 8, padding: 12, lineHeight: 19 },
  notice: { color: COLORS.navy, backgroundColor: "#eef3ff", borderRadius: 8, padding: 12, lineHeight: 19 },
});
