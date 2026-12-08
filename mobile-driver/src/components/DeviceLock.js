import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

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

  return (
    <View style={[styles.panel, locked && styles.locked]}>
      {locked && <><FleetBackground /><FleetMark /></>}
      <Text style={styles.title}>{locked ? "Déverrouiller FleetEnergy" : "Options de déverrouillage"}</Text>
      {locked && <Text style={styles.message}>Choisis comment rouvrir l’application.</Text>}
      {(!locked || localLockMode === "pin") && <PinInput pin={pin} setPin={setPin} />}
      {locked ? (
        <>
          {!!localLockMode && <Button title={localLockMode === "pin" ? "Déverrouiller" : "Utiliser l’empreinte"} disabled={busy} onPress={() => perform(async () => {
            if (localLockMode === "fingerprint" && rememberedAccount?.biometric) await loginWithFingerprint();
            else if (!(await unlock(pin))) setMessage("PIN incorrect. Après cinq essais, reconnecte-toi.");
          })} />}
          {rememberedAccount ? (
            showPassword ? (
              <>
                <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
                  placeholder="Mot de passe mobile" placeholderTextColor="#64748b" accessibilityLabel="Mot de passe mobile"
                  autoCapitalize="none" autoCorrect={false} returnKeyType="go" />
                <Button title="Déverrouiller avec le mot de passe" disabled={busy || !password} onPress={() => perform(async () => {
                  const entered = password;
                  setPassword("");
                  await login(null, entered, "", false);
                })} />
              </>
            ) : <Button title="Utiliser le mot de passe" disabled={busy} onPress={() => { setMessage(""); setShowPassword(true); }} />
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
}

const styles = StyleSheet.create({
  panel: { padding: 14, gap: 8, backgroundColor: "#fff", borderRadius: 10 },
  locked: { flex: 1, justifyContent: "center", padding: 24, borderRadius: 0 },
  title: { color: "#0f172a", fontWeight: "800", fontSize: 16 },
  input: { backgroundColor: "#fff", minHeight: 44, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 9, color: "#0f172a" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#eff6ff" },
  buttonText: { color: "#1d4ed8", fontWeight: "700" },
  message: { color: "#334155" },
});
