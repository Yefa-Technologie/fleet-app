import React, { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAlerts } from "../context/AlertsContext";

export default function AlertsButton() {
  const { alerts, unseen, markRead, error } = useAlerts();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity style={styles.bell} accessibilityRole="button" accessibilityLabel={`Alertes, ${unseen} non lues`} onPress={() => setOpen(true)}>
        <Ionicons name="notifications-outline" size={22} color="#fff" />
        {!!unseen && <Text style={styles.badge}>{unseen > 99 ? "99+" : unseen}</Text>}
      </TouchableOpacity>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.page}>
          <View style={styles.header}>
            <Text style={styles.title}>Alertes</Text>
            <TouchableOpacity onPress={() => setOpen(false)} accessibilityRole="button"><Text style={styles.link}>Fermer</Text></TouchableOpacity>
          </View>
          {!!unseen && <TouchableOpacity onPress={() => markRead().catch(() => {})} accessibilityRole="button"><Text style={styles.link}>Tout marquer comme lu</Text></TouchableOpacity>}
          <ScrollView>
            {!alerts.length && <Text style={styles.empty}>{error ? "Impossible de charger les alertes." : "Aucune alerte en cours."}</Text>}
            {alerts.map(alert => (
              <View key={alert.id} style={styles.row}>
                <Text style={[styles.label, alert.urgent && styles.urgent]}>{alert.title}</Text>
                <Text style={styles.detail}>{alert.detail}</Text>
                {alert.date && <Text style={styles.detail}>{new Date(alert.date).toLocaleDateString("fr-FR")}</Text>}
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bell: { alignItems: "center", justifyContent: "center", width: 44, height: 44, marginLeft: 4 },
  badge: { position: "absolute", right: 1, top: 1, backgroundColor: "#be123c", color: "#fff", borderRadius: 8, fontSize: 10, paddingHorizontal: 4 },
  page: { flex: 1, padding: 16, backgroundColor: "#f8fafc" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#0f172a", fontSize: 22, fontWeight: "800" },
  link: { color: "#1d4ed8", fontWeight: "700", paddingVertical: 12 },
  row: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 8, padding: 12, marginBottom: 8 },
  label: { color: "#1e293b", fontWeight: "700" },
  urgent: { color: "#b91c1c" },
  detail: { color: "#475569", marginTop: 4 },
  empty: { color: "#475569", marginTop: 12 },
});
