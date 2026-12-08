import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAuth } from "../context/AuthContext";
import { useCompany } from "../context/CompanyContext";
import AccountAvatar, { getAccountName, getAccountRoleLabel } from "./AccountAvatar";
import { FleetMark } from "./FleetBackground";
import ServerSettings from "./ServerSettings";
import AlertsButton from "./AlertsButton";

const CompanyHeader = ({ subtitle, showAccount = true, settingsAccess = false }) => {
  const { company } = useCompany();
  const { user, apiUrl, isStationManager } = useAuth();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  return (
    <LinearGradient
      colors={["#1e3a8a", "#2563eb", "#38bdf8"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.header, isTablet && styles.headerTablet]}
    >
      <View style={styles.companyRow}>
        {company.logoUrl ? <Image source={{ uri: company.logoUrl }} style={[styles.logo, isTablet && styles.logoTablet]} resizeMode="contain" /> : null}
        <View style={[styles.left, isTablet && styles.leftTablet]}>
          <Text style={[styles.name, isTablet && styles.nameTablet]}>{company.name || "FLEETENERGY"}</Text>
          <Text style={[styles.tagline, isTablet && styles.taglineTablet]}>{subtitle || company.tagline || "Espace Chauffeur"}</Text>
        </View>
        {settingsAccess ? <ServerSettings><FleetMark style={styles.fleetMark} /></ServerSettings> : <FleetMark style={styles.fleetMark} />}
        {user && <AlertsButton />}
      </View>
      {showAccount && user && (
        <TouchableOpacity style={styles.account} accessibilityRole="button"
          accessibilityLabel={`Profil de ${getAccountName(user)}, ${getAccountRoleLabel(user.role)}`}
          onPress={() => navigation.navigate(isStationManager ? "StationProfil" : "Profil")}>
          <AccountAvatar user={user} apiUrl={apiUrl} />
          <View style={styles.accountText}>
            <Text style={styles.accountName} numberOfLines={1}>{getAccountName(user)}</Text>
            <Text style={styles.accountRole}>{getAccountRoleLabel(user.role)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color="#fff" />
        </TouchableOpacity>
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  header: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: "#1e3a8a",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 4,
  },
  fleetMark: { marginRight: 6, flexShrink: 0 },
  companyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  account: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 10, padding: 8, borderRadius: 10, backgroundColor: "#0f245e66" },
  accountText: { flex: 1 },
  accountName: { color: "#fff", fontSize: 14, fontWeight: "800" },
  accountRole: { color: "#dbeafe", fontSize: 12 },
  headerTablet: {
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  left: {
    flex: 1,
    paddingRight: 10,
  },
  leftTablet: {
    paddingRight: 14,
  },
  name: {
    fontSize: 15,
    fontWeight: "800",
    color: "#ffffff",
  },
  nameTablet: {
    fontSize: 19,
  },
  tagline: {
    marginTop: 2,
    fontSize: 12,
    color: "#dbeafe",
  },
  taglineTablet: {
    fontSize: 14,
  },
  logo: {
    width: 42,
    height: 42,
    marginRight: 8,
    flexShrink: 0,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  logoTablet: {
    width: 56,
    height: 56,
    borderRadius: 10,
  },
});

export default CompanyHeader;
