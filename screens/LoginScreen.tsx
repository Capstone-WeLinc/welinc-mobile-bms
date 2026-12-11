import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CODE_LENGTH, CodeInput } from "../components/CodeInput";
import { FormField } from "../components/FormField";
import { SignInButton, SignInFrame, TextLink } from "../components/SignInFrame";
import { SEEDER_ACCOUNTS } from "../seeders/user";
import {
  USE_SEEDER_AUTH,
  authService,
  isEmailVerificationChallenge,
  type EmailVerificationChallenge,
} from "../services/AuthService";
import type { TeamMember } from "../types/bms";

interface LoginScreenProps {
  onAuthenticated: (user: TeamMember) => void | Promise<void>;
  onBack: () => void;
  onForgotPassword: () => void;
}

const RESEND_SECONDS = 60;

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function LoginScreen({ onAuthenticated, onBack, onForgotPassword }: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<EmailVerificationChallenge | null>(null);
  const [code, setCode] = useState("");
  const [resendWait, setResendWait] = useState(0);

  useEffect(() => {
    if (resendWait <= 0) return;
    const timer = setTimeout(() => setResendWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendWait]);

  const login = async () => {
    if (!email.trim() || !password) {
      setError("Enter your email address and password.");
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const result = await authService.login(email, password);
      if (isEmailVerificationChallenge(result)) {
        setChallenge(result);
        setCode("");
        setResendWait(RESEND_SECONDS);
        return;
      }
      await onAuthenticated(result);
    } catch (loginError) {
      setError(message(loginError, "Unable to sign in."));
    } finally {
      setLoading(false);
    }
  };

  const verifyEmail = async () => {
    if (!challenge || loading || code.length !== CODE_LENGTH) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      await onAuthenticated(await authService.verifyEmail(challenge.challengeId, code));
    } catch (verifyError) {
      setError(message(verifyError, "Unable to verify the code."));
      setCode("");
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    if (!challenge || loading || resendWait > 0) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      await authService.resendEmailCode(challenge.challengeId);
      setCode("");
      setResendWait(RESEND_SECONDS);
      setInfo("We sent a new code. The old one no longer works.");
    } catch (resendError) {
      setError(message(resendError, "Unable to send a new code."));
    } finally {
      setLoading(false);
    }
  };

  if (challenge) {
    const cancelVerification = () => {
      setChallenge(null);
      setCode("");
      setError(null);
      setInfo(null);
      setResendWait(0);
    };
    return (
      <SignInFrame
        title="Verify your email"
        subtitle={<>Enter the 6 digit code sent to <Text style={styles.strong}>{challenge.email}</Text>. You only need to do this once.</>}
        notice={info}
        error={error}
        back={{ label: "Sign in", disabled: loading, onPress: cancelVerification }}
      >
        <Text style={styles.fieldLabel}>Verification code</Text>
        <CodeInput accessibilityLabel="6-digit verification code" editable={!loading} onChange={(value) => { setCode(value); setError(null); }} onSubmit={() => void verifyEmail()} value={code} />
        <SignInButton label={loading ? "Checking…" : "Verify and sign in"} disabled={loading || code.length !== CODE_LENGTH} onPress={() => void verifyEmail()} />
        <TextLink label={resendWait > 0 ? `Resend code in ${resendWait}s` : "Resend code"} disabled={loading || resendWait > 0} onPress={() => void resendCode()} />
      </SignInFrame>
    );
  }

  return (
    <SignInFrame title="Sign in" subtitle="Use your WeLinc work account." notice={info} error={error} back={{ label: "Back", disabled: loading, onPress: onBack }}>
      <FormField
        label="Email address"
        value={email}
        onChangeText={(text) => { setEmail(text); setError(null); }}
        editable={!loading}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        placeholder="you@welinc.com"
        returnKeyType="next"
      />
      <View>
        <FormField
          label="Password"
          value={password}
          onChangeText={(text) => { setPassword(text); setError(null); }}
          editable={!loading}
          autoCapitalize="none"
          autoComplete="password"
          autoCorrect={false}
          placeholder="Enter your password"
          returnKeyType="go"
          password
          onSubmitEditing={() => void login()}
        />
        <TextLink
          label="Forgot password?"
          align="end"
          disabled={loading}
          onPress={() => {
            setError(null);
            setInfo(null);
            if (USE_SEEDER_AUTH) {
              setInfo("Password reset needs the server. Seeder accounts use the password shown below.");
              return;
            }
            onForgotPassword();
          }}
        />
      </View>
      <SignInButton label={loading ? "Signing in…" : "Sign in"} disabled={loading} onPress={() => void login()} />
      {USE_SEEDER_AUTH ? (
        <View style={styles.seederBox}>
          <Text style={styles.seederTitle}>Test mode: seeder accounts</Text>
          {SEEDER_ACCOUNTS.map(({ user, password: seederPassword }) => (
            <TextLink
              key={user.email}
              align="center"
              label={`${user.role === "driver" ? "Driver" : "Helper"} · ${user.email}`}
              onPress={() => { setEmail(user.email); setPassword(seederPassword); setError(null); }}
            />
          ))}
        </View>
      ) : null}
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  strong: { color: "#0f172a", fontWeight: "800" },
  fieldLabel: { color: "#334155", fontSize: 15, fontWeight: "700", marginBottom: -10 },
  seederBox: { borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingTop: 12, gap: 2 },
  seederTitle: { color: "#475569", fontSize: 13, fontWeight: "700", textAlign: "center" },
});
