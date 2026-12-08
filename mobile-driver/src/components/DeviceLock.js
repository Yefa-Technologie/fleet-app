import React, { useEffect, useRef, useState } from "react";
import { AppState, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import FleetBackground, { FleetMark } from "./FleetBackground";
import { useAuth } from "../context/AuthContext";

const Button = ({ title, onPress, disabled }) => (
  <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={onPress} disabled={disabled}>
    <Text style={styles.buttonText}>{title}</Text>
  </TouchableOpacity>
);
const PinInput = ({ pin, setPin }) => (
  <TextInput style={styles.input} value={pin} onChangeText={setPin} keyboardType="number-pad"
    maxLength={8} secureTextEntry placeholder="PIN local" placeholderTextColor="#64748b" accessibilityLabel="PIN local" />
);

export default function DeviceLock({ locked = false }) {
  const { localLockMode, configureLock, unlock, login, loginWithFingerprint, rememberedAccount, logout } = useAuth();
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef(null);
  const hasAccount = Boolean(rememberedAccount);

  useEffect(() => {
    if (!locked || !hasAccount) return undefined;
    let timer;
    const focusOnReturn = state => {
      clearTimeout(timer);
      if (state === "active") timer = setTimeout(() => passwordInput.current?.focus(), 180);
    };
    focusOnReturn(AppState.currentState);
    const subscription = AppState.addEventListener("change", focusOnReturn);
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [locked, hasAccount]);

  async function perform(action) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) { setMessage(error?.response?.data?.message || error.message || "Impossible de terminer l’opération."); }
    finally { setBusy(false); setPin(""); }
  }
  async function configure(mode) {
    await configureLock(mode, pin);
    setMessage(mode === "off" ? "Le mot de passe sera demandé au retour dans l’application." : mode === "fingerprint" ? "Empreinte activée pour déverrouiller et se reconnecter." : "Verrouillage activé sur ce téléphone.");
  }

  const submitPassword = () => {
    if (!password || busy) return;
    const entered = password;
    setPassword("");
    perform(() => login(null, entered, "", false));
  };

  const panel = (
    <View style={[styles.panel, locked && styles.locked]}>
      {locked && <><FleetBackground /><FleetMark /></>}
      <Text style={styles.title}>{locked ? "Déverrouiller FleetEnergy" : "Options de déverrouillage"}</Text>
      {locked && <Text style={styles.message}>Choisis comment rouvrir l’application.</Text>}
      {(!locked || localLockMode === "pin") && <PinInput pin={pin} setPin={setPin} />}
      {locked ? (
        <>
          {!!localLockMode && <Button title={localLockMode === "pin" ? "Déverrouiller" : "Utiliser l’empreinte"} disabled={busy} onPress={() => perform(async () => {
            Keyboard.dismiss();
            if (localLockMode === "fingerprint" && rememberedAccount?.biometric) await loginWithFingerprint();
            else if (!(await unlock(pin))) setMessage("PIN incorrect. Après cinq essais, reconnecte-toi.");
          })} />}
          {rememberedAccount ? (
            <>
              <TextInput ref={passwordInput} autoFocus={AppState.currentState === "active"} style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
                placeholder="Mot de passe mobile" placeholderTextColor="#64748b" accessibilityLabel="Mot de passe mobile"
                autoCapitalize="none" autoCorrect={false} returnKeyType="go" onSubmitEditing={submitPassword} />
              <Button title="Déverrouiller avec le mot de passe" disabled={busy || !password} onPress={submitPassword} />
            </>
          ) : <Button title="Revenir à la connexion" disabled={busy} onPress={() => perform(logout)} />}
        </>
      ) : (
        <>
          <Button title="Activer le PIN local" disabled={busy} onPress={() => perform(() => configure("pin"))} />
          <Button title="Activer l’empreinte" disabled={busy} onPress={() => perform(() => configure("fingerprint"))} />
          {!!localLockMode && <Button title="Utiliser uniquement le mot de passe" disabled={busy} onPress={() => perform(() => configure("off"))} />}
        </>
      )}
      {!!message && <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>}
    </View>
  );

  if (!locked) return panel;
  return (
    <KeyboardAvoidingView style={styles.full} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.fullContent} keyboardShouldPersistTaps="handled">{panel}</ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  fullContent: { flexGrow: 1 },
  panel: { padding: 14, gap: 8, backgroundColor: "#fff", borderRadius: 10 },
  locked: { flex: 1, justifyContent: "center", padding: 24, borderRadius: 0 },
  title: { color: "#0f172a", fontWeight: "800", fontSize: 16 },
  input: { backgroundColor: "#fff", minHeight: 44, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 9, color: "#0f172a" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#eff6ff" },
  buttonText: { color: "#1d4ed8", fontWeight: "700" },
  message: { color: "#334155" },
});
