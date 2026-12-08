import React, { useCallback, useState } from "react";
import { Alert, Linking, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import Screen from "../components/Screen";
import CompanyHeader from "../components/CompanyHeader";
import Card from "../components/Card";
import FleetVehicleDetails from "./FleetVehicleDetails";
import { useAlerts } from "../context/AlertsContext";
import { mobileApi } from "../services/api";

export default function FleetScreen() {
  const { alerts } = useAlerts();
  const [selected, setSelected] = useState(null);
  const closeDetails = useCallback(() => setSelected(null), []);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setItems((await mobileApi.fleet()).data); }
    catch { setError("Impossible de charger le parc."); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const query = search.trim().toLowerCase();
  const rows = items.filter(vehicle => [vehicle.plate, vehicle.make, vehicle.model, vehicle.driver?.name]
    .some(value => value?.toLowerCase().includes(query)));

  function callDriver(phone) {
    const number = phone?.replace(/[\s().-]/g, "");
    if (!number || !/^\+?\d{7,15}$/.test(number)) {
      Alert.alert("Téléphone indisponible", "Aucun numéro exploitable n’est enregistré pour ce chauffeur.");
      return;
    }
    Linking.openURL("tel:" + number).catch(() => Alert.alert("Impossible d’ouvrir le composeur."));
  }

  if (selected) return <FleetVehicleDetails vehicle={selected} onClose={closeDetails} />;

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <CompanyHeader subtitle={`Supervision du parc · ${items.length} véhicules`} />
      <TextInput style={styles.search} placeholder="Plaque, modèle ou chauffeur" placeholderTextColor="#64748b"
        autoCorrect={false} value={search} onChangeText={setSearch} accessibilityLabel="Rechercher un véhicule" />
      {!!error && <Text style={styles.error}>{error}</Text>}
      {!error && !loading && !rows.length && <Text>Aucun véhicule trouvé.</Text>}
      {rows.map(vehicle => (
        <Card key={vehicle.id} title={vehicle.plate} icon="car-outline">
          <Text style={styles.detail}>{[vehicle.make, vehicle.model, vehicle.fuelType].filter(Boolean).join(" · ")}</Text>
          <Text style={styles.detail}>{vehicle.odometerKm.toLocaleString("fr-FR")} km · {vehicle.status.replaceAll("_", " ").toLowerCase()}</Text>
          <View style={styles.actions}>
            <Text style={styles.detail}>{vehicle.driver?.name || "Aucun chauffeur affecté"}</Text>
            <TouchableOpacity style={styles.button} onPress={() => setSelected(vehicle)} accessibilityRole="button">
              <Text style={styles.buttonText}>
                Fiche véhicule{alerts.some(alert => alert.vehicleId === vehicle.id) ? " · Alertes" : ""}
              </Text>
            </TouchableOpacity>
            {vehicle.driver?.phone && <TouchableOpacity style={styles.button} onPress={() => callDriver(vehicle.driver.phone)} accessibilityRole="button">
              <Text style={styles.buttonText}>Appeler le chauffeur</Text>
            </TouchableOpacity>}
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, minHeight: 44, paddingHorizontal: 10, color: "#0f172a" },
  detail: { color: "#334155" },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 },
  button: { minHeight: 44, justifyContent: "center", borderRadius: 8, paddingHorizontal: 10, backgroundColor: "#eff6ff" },
  buttonText: { color: "#1d4ed8", fontWeight: "700" },
  error: { color: "#b91c1c" },
});
