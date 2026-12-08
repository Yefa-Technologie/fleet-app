import React, { useSyncExternalStore } from "react";
import { StyleSheet, Text } from "react-native";
import { isOffline, subscribeOffline } from "../services/offlineData";

export default function OfflineNotice() {
  const offline = useSyncExternalStore(subscribeOffline, isOffline);
  if (!offline) return null;
  return <Text style={styles.notice} accessibilityLiveRegion="polite">Hors ligne · données mémorisées</Text>;
}

const styles = StyleSheet.create({
  notice: { padding: 8, backgroundColor: "#fff4cf", color: "#713f12", borderRadius: 7, textAlign: "center", fontWeight: "600" },
});
