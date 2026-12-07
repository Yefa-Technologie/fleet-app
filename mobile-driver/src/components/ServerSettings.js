import React, { useState } from "react";
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PRODUCTION_API_URL } from "../config";
import { useAuth } from "../context/AuthContext";

const options = [
  { mode: "production", label: "Production" },
  { mode: "local", label: "Local" },
];

export default function ServerSettings({ compact = false, disabled, onChanged }) {
  const { apiUrl, server, isAuthenticated, changeServer } = useAuth();
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState(server.mode);
  const [address, setAddress] = useState(server.localApiUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverLabel = server.mode === "local" ? "Local" : "Production";

  const open = () => {
    setMode(server.mode);
    setAddress(server.localApiUrl);
    setError("");
    setVisible(true);
  };

  const save = async () => {
    if (saving) return;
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
    if (!saving) setVisible(false);
  };

  return (
    <>
      <TouchableOpacity style={[styles.trigger, compact && styles.triggerCompact]} onPress={open} disabled={disabled}
        accessibilityRole="button" accessibilityLabel={`Paramètres, serveur ${serverLabel}`}>
        <Ionicons name="settings-outline" size={18} color="#1e40af" />
        {compact ? <Text style={styles.triggerTitle}>Paramètres</Text> : (
          <>
            <View style={styles.info}>
              <Text style={styles.triggerTitle}>Paramètres</Text>
              <Text style={styles.detail} numberOfLines={1}>{serverLabel} · {apiUrl}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#1e40af" />
          </>
        )}
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.overlay}>
          <View style={styles.panel}>
            <Text style={styles.title}>Serveur de connexion</Text>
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
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, marginTop: 12, borderWidth: 1, borderColor: "#dbeafe", borderRadius: 12, backgroundColor: "#eff6ff" },
  triggerCompact: { marginTop: 0, padding: 8, gap: 6, minHeight: 44 },
  info: { flex: 1 },
  triggerTitle: { fontWeight: "700", color: "#1e3a8a" },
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
