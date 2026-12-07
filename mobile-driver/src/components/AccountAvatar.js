import React, { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

const roleLabels = {
  DRIVER: "Chauffeur",
  STATION_MANAGER: "Gestionnaire de station",
  SUPER_ADMIN: "Super administrateur",
  FLEET_MANAGER: "Gestionnaire de flotte",
  FUEL_MANAGER: "Gestionnaire carburant",
  VEHICLE_MANAGER: "Gestionnaire de véhicule",
  VIEWER: "Lecteur",
};

export function getAccountRoleLabel(role) {
  return roleLabels[role] || role || "Utilisateur";
}

export function getAccountName(user) {
  return user?.name?.trim() || user?.email?.trim() || user?.licenseNo?.trim() || "Utilisateur";
}

export default function AccountAvatar({ user, apiUrl, size = 36 }) {
  const [failedUrl, setFailedUrl] = useState("");
  const url = user?.avatarUrl?.startsWith("/api/auth/avatar/")
    ? `${apiUrl.replace(/\/api$/, "")}${user.avatarUrl}`
    : "";
  const initials = getAccountName(user).split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();

  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]} importantForAccessibility="no-hide-descendants">
      {!!url && url !== failedUrl ? (
        <Image source={{ uri: url }} style={styles.image} onError={() => setFailedUrl(url)} />
      ) : (
        <Text style={[styles.initials, { fontSize: Math.round(size / 2.6) }]}>{initials}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { flexShrink: 0, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  image: { width: "100%", height: "100%" },
  initials: { color: "#1e3a8a", fontWeight: "800" },
});
