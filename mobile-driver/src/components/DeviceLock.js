import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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
  const { localLockMode, configureLock, unlock, logout } = useAuth();
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function perform(action) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) { setMessage(error.message || "Impossible de terminer l’opération."); }
    finally { setBusy(false); setPin(""); }
  }
  async function configure(mode) {
    await configureLock(mode, pin);
    setMessage(mode === "off" ? "Verrouillage désactivé." : mode === "fingerprint" ? "Empreinte activée pour déverrouiller et se reconnecter." : "Verrouillage activé sur ce téléphone.");
  }

  return (
    <View style={[styles.panel, locked && styles.locked]}>
      <Text style={styles.title}>{locked ? "Déverrouiller FleetEnergy" : "Verrouillage de l’application"}</Text>
      {(!locked || localLockMode === "pin") && <PinInput pin={pin} setPin={setPin} />}
      {locked ? (
        <>
          <Button title={localLockMode === "pin" ? "Déverrouiller" : "Utiliser l’empreinte"} disabled={busy} onPress={() => perform(async () => {
            if (!(await unlock(pin))) setMessage("PIN incorrect. Après cinq essais, reconnecte-toi.");
          })} />
          <Button title="Se reconnecter" disabled={busy} onPress={() => perform(logout)} />
        </>
      ) : (
        <>
          <Button title="Activer le PIN local" disabled={busy} onPress={() => perform(() => configure("pin"))} />
          <Button title="Activer l’empreinte" disabled={busy} onPress={() => perform(() => configure("fingerprint"))} />
          {!!localLockMode && <Button title="Désactiver le verrouillage" disabled={busy} onPress={() => perform(() => configure("off"))} />}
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
  input: { minHeight: 44, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 9, color: "#0f172a" },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#eff6ff" },
  buttonText: { color: "#1d4ed8", fontWeight: "700" },
  message: { color: "#334155" },
});
