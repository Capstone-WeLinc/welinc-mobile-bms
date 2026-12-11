import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CODE_LENGTH, CodeInput } from "../components/CodeInput";
import { FormField } from "../components/FormField";
import { SignInButton, SignInFrame, TextLink } from "../components/SignInFrame";
import { CheckCircleIcon } from "../components/BmsIcons";
import { authService } from "../services/AuthService";
import { meetsPasswordRules, PASSWORD_RULES } from "../utils/passwordRules";

interface ForgotPasswordScreenProps {
  onBack: () => void;
}

type Step = "request" | "verify" | "newPassword" | "complete";
const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function invalidCode(error: unknown): boolean {
  return error instanceof Error && /invalid or expired|expired|otp/i.test(error.message);
}

export function ForgotPasswordScreen({ onBack }: ForgotPasswordScreenProps) {
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendWait, setResendWait] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cleanEmail = email.trim().toLowerCase();
  const passwordOk = meetsPasswordRules(newPassword);

  useEffect(() => {
    if (resendWait <= 0) return;
    const timer = setTimeout(() => setResendWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendWait]);

  const back = { label: "Sign in", disabled: loading, onPress: onBack };

  if (step === "request") {
    const request = async () => {
      if (loading) return;
      if (!EMAIL_PATTERN.test(cleanEmail)) {
        setError("Enter a valid email address.");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        await authService.requestPasswordReset(cleanEmail);
        setOtp("");
        setStep("verify");
        setResendWait(RESEND_SECONDS);
      } catch (requestError) {
        setError(message(requestError, "We couldn't send the code."));
      } finally {
        setLoading(false);
      }
    };
    return (
      <SignInFrame title="Reset your password" subtitle="We'll email you a 6 digit code." error={error} back={back}>
        <FormField label="Email" value={email} onChangeText={setEmail} editable={!loading} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="you@welinc.com" />
        <SignInButton label={loading ? "Sending…" : "Send code"} disabled={loading} onPress={() => void request()} />
      </SignInFrame>
    );
  }

  if (step === "verify") {
    const verify = async () => {
      if (loading || otp.length !== CODE_LENGTH) return;
      setLoading(true);
      setError(null);
      try {
        await authService.verifyPasswordResetCode(cleanEmail, otp);
        setStep("newPassword");
      } catch (verifyError) {
        setError(invalidCode(verifyError) ? "That code isn't right or has expired." : message(verifyError, "We couldn't check the code."));
        if (invalidCode(verifyError)) setOtp("");
      } finally {
        setLoading(false);
      }
    };
    const resend = async () => {
      if (loading || resendWait > 0) return;
      setLoading(true);
      setError(null);
      setNotice(null);
      try {
        await authService.requestPasswordReset(cleanEmail);
        setOtp("");
        setResendWait(RESEND_SECONDS);
        setNotice("We sent a new code. The old one no longer works.");
      } catch (resendError) {
        setError(message(resendError, "We couldn't send the code."));
      } finally {
        setLoading(false);
      }
    };
    return (
      <SignInFrame
        title="Check your email"
        subtitle={<>If <Text style={styles.strong}>{cleanEmail}</Text> has a WeLinc account, we sent it a 6 digit code.</>}
        notice={notice}
        error={error}
        back={{ label: "Change email", disabled: loading, onPress: () => { setStep("request"); setOtp(""); setError(null); setNotice(null); setResendWait(0); } }}
        onHardwareBack={() => { setStep("request"); setOtp(""); setError(null); setNotice(null); setResendWait(0); }}
      >
        <Text style={styles.fieldLabel}>6-digit reset code</Text>
        <CodeInput accessibilityLabel="6-digit reset code" editable={!loading} onChange={(value) => { setOtp(value); setError(null); }} onSubmit={() => void verify()} value={otp} />
        <SignInButton label={loading ? "Checking…" : "Verify"} disabled={loading || otp.length !== CODE_LENGTH} onPress={() => void verify()} />
        <TextLink label={resendWait > 0 ? `Resend code in ${resendWait}s` : "Resend code"} disabled={loading || resendWait > 0} onPress={() => void resend()} />
      </SignInFrame>
    );
  }

  if (step === "newPassword") {
    const reset = async () => {
      if (loading) return;
      if (!passwordOk) {
        setError("Your new password doesn't meet all the requirements.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("The passwords don't match.");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        await authService.resetPassword({ email: cleanEmail, otp, newPassword });
        setStep("complete");
      } catch (resetError) {
        if (invalidCode(resetError)) {
          setOtp("");
          setStep("verify");
          setError("That code expired. Send a new one, then set your password.");
        } else {
          setError(message(resetError, "We couldn't change your password."));
        }
      } finally {
        setLoading(false);
      }
    };
    return (
      <SignInFrame title="Create a new password" subtitle="Choose a strong password you haven't used before." error={error} back={{ label: "Back", disabled: loading, onPress: () => setStep("verify") }}>
        <FormField label="New password" value={newPassword} onChangeText={setNewPassword} password editable={!loading} placeholder="Create a new password" />
        <View style={styles.rules}>
          {PASSWORD_RULES.map((rule) => (
            <Text key={rule.label} style={[styles.rule, rule.test(newPassword) && styles.ruleMet]}>• {rule.label}</Text>
          ))}
        </View>
        <FormField label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} password editable={!loading} placeholder="Re-enter your password" />
        <SignInButton label={loading ? "Saving…" : "Update password"} disabled={loading || !passwordOk || newPassword !== confirmPassword} onPress={() => void reset()} />
      </SignInFrame>
    );
  }

  return (
    <SignInFrame title="Password updated" subtitle="You can now sign in with your new password." back={{ label: "Sign in", onPress: onBack }}>
      <View style={styles.success}>
        <CheckCircleIcon size={32} color="#15803d" />
        <Text style={styles.successText}>Your password was changed successfully.</Text>
      </View>
      <SignInButton label="Back to sign in" onPress={onBack} />
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  strong: { color: "#0f172a", fontWeight: "800" },
  fieldLabel: { color: "#334155", fontSize: 15, fontWeight: "700", marginBottom: -10 },
  rules: { marginTop: -8 },
  rule: { color: "#64748b", fontSize: 13, lineHeight: 20 },
  ruleMet: { color: "#15803d" },
  success: { minHeight: 120, borderRadius: 14, backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", alignItems: "center", justifyContent: "center", gap: 10, padding: 20 },
  successText: { color: "#166534", fontSize: 16, lineHeight: 22, textAlign: "center", fontWeight: "700" },
});
