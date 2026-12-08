import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { verifyMobileSettingsCode } from "../services/api";
import { PRODUCTION_API_URL } from "../config";
import { useAuth } from "../context/AuthContext";

const options = [
  { mode: "production", label: "Production" },
  { mode: "local", label: "Local" },
];

export default function ServerSettings({ children, disabled, onChanged }) {
  const { server, isAuthenticated, changeServer } = useAuth();
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState("");
  const [authorizedUntil, setAuthorizedUntil] = useState(0);
  const [mode, setMode] = useState(server.mode);
  const [address, setAddress] = useState(server.localApiUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const opening = useRef(0);
  useEffect(() => {
    if (!visible) return undefined;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "background") {
        opening.current += 1;
        setVisible(false);
        setCode("");
        setAuthorizedUntil(0);
      }
    });
    return () => subscription.remove();
  }, [visible]);

  const open = () => {
    opening.current += 1;
    setCode("");
    setAuthorizedUntil(0);
    setMode(server.mode);
    setAddress(server.localApiUrl);
    setError("");
    setVisible(true);
  };

  const verify = async () => {
    if (saving || !code) return;
    const attempt = opening.current;
    setSaving(true);
    setError("");
    try {
      await verifyMobileSettingsCode(code);
      if (attempt === opening.current) setAuthorizedUntil(Date.now() + 2 * 60_000);
    } catch (error) {
      if (attempt === opening.current) setError(error.response?.data?.message || "Connexion à FleetEnergy Production indisponible.");
    } finally {
      if (attempt === opening.current) setCode("");
      setSaving(false);
    }
  };

  const save = async () => {
    if (saving) return;
    if (Date.now() >= authorizedUntil) {
      setAuthorizedUntil(0);
      setError("Saisis de nouveau le mot de passe administrateur.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const changed = await changeServer(mode, address);
      if (changed) onChanged?.();
      setVisible(false);
    } catch (e) {
      setError(e.message || "Impossible d’enregistrer le serveur.");
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (!saving) {
      opening.current += 1;
      setCode("");
      setAuthorizedUntil(0);
      setVisible(false);
    }
  };

  return (
    <>
      <TouchableOpacity onLongPress={open} disabled={disabled} accessibilityRole="button"
        accessibilityLabel="FleetEnergy" accessibilityHint="Appui long pour ouvrir les paramètres protégés"
        accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={open}>
        {children}
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.overlay}>
          <View style={styles.panel}>
            <Text style={styles.title}>{authorizedUntil ? "Serveur de connexion" : "Paramètres protégés"}</Text>
            {!authorizedUntil ? <>
              <Text style={styles.detail}>Saisis le mot de passe défini par l’administrateur.</Text>
              <TextInput autoFocus secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.input}
                value={code} onChangeText={setCode} placeholder="Mot de passe administrateur" accessibilityLabel="Mot de passe administrateur"
                returnKeyType="go" onSubmitEditing={verify} editable={!saving} />
              {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
              <View style={styles.actions}>
                <TouchableOpacity style={styles.option} onPress={close} disabled={saving}><Text style={styles.optionLabel}>Annuler</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.option, styles.save]} onPress={verify} disabled={saving || !code}>
                  {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveLabel}>Ouvrir</Text>}
                </TouchableOpacity>
              </View>
            </> : <>
            <View style={styles.options}>
              {options.map((option) => (
                <TouchableOpacity key={option.mode} style={[styles.option, mode === option.mode && styles.selected]}
                  onPress={() => { setMode(option.mode); setError(""); }} disabled={saving}
                  accessibilityRole="radio" accessibilityState={{ checked: mode === option.mode }}>
                  <Text style={styles.optionLabel}>{option.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {mode === "local" ? (
              <>
                <Text style={styles.label}>Adresse du serveur local</Text>
                <TextInput style={styles.input} value={address} onChangeText={setAddress}
                  placeholder="http://192.168.1.20:3000" keyboardType="url" autoCapitalize="none" autoCorrect={false}
                  accessibilityLabel="Adresse du serveur local" editable={!saving} />
                <Text style={styles.detail}>Sur un téléphone, utilise l’adresse IP du PC sur le même réseau Wi-Fi.</Text>
              </>
            ) : <Text style={styles.detail}>{PRODUCTION_API_URL}</Text>}
            {isAuthenticated && <Text style={styles.detail}>Changer de serveur ferme la session en cours.</Text>}
            {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
            <View style={styles.actions}>
              <TouchableOpacity style={styles.option} onPress={close} disabled={saving} accessibilityRole="button">
                <Text style={styles.optionLabel}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.option, styles.save]} onPress={save} disabled={saving} accessibilityRole="button">
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveLabel}>Enregistrer</Text>}
              </TouchableOpacity>
            </View>
            </>}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  detail: { fontSize: 13, color: "#475569", marginTop: 4 },
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: "#0f172a99" },
  panel: { width: "100%", maxWidth: 440, gap: 10, padding: 18, borderRadius: 16, backgroundColor: "#fff" },
  title: { fontSize: 19, fontWeight: "800", color: "#0f172a" },
  options: { flexDirection: "row", gap: 8 },
  option: { minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 14, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10 },
  selected: { borderColor: "#1d4ed8", backgroundColor: "#dbeafe" },
  optionLabel: { fontWeight: "700", color: "#1e3a8a" },
  label: { fontWeight: "600", color: "#1f2937" },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, padding: 10, color: "#0f172a" },
  error: { color: "#b91c1c" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 8 },
  save: { backgroundColor: "#1d4ed8", borderColor: "#1d4ed8" },
  saveLabel: { fontWeight: "700", color: "#fff" },
});
