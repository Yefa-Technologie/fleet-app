import React, { useCallback, useEffect, useState } from "react";
import { BackHandler, RefreshControl, StyleSheet, Text, TouchableOpacity } from "react-native";
import Screen from "../components/Screen";
import CompanyHeader from "../components/CompanyHeader";
import Card from "../components/Card";
import { useAlerts } from "../context/AlertsContext";
import { mobileApi } from "../services/api";

const number = value => value == null ? "—" : Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const date = value => value ? new Date(value).toLocaleDateString("fr-FR") : "—";
const words = value => value?.replaceAll("_", " ") || "—";
const money = value => value == null ? null : number(value) + " F CFA";

function History({ title, icon, items, render }) {
  return (
    <Card title={title} icon={icon}>
      {!items.length && <Text style={styles.detail}>Aucun enregistrement.</Text>}
      {items.map(item => <Text key={item.id} style={styles.row}>{render(item).filter(Boolean).join(" · ")}</Text>)}
    </Card>
  );
}

export default function FleetVehicleDetails({ vehicle, onClose }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { alerts, error: alertError } = useAlerts();
  const vehicleAlerts = alerts.filter(alert => alert.vehicleId === vehicle.id);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setDetails((await mobileApi.vehicleDetails(vehicle.id)).data); }
    catch { setError("Impossible de charger la fiche. Réessayez."); }
    finally { setLoading(false); }
  }, [vehicle.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <Screen refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <CompanyHeader subtitle={vehicle.plate} />
      <TouchableOpacity onPress={onClose} accessibilityRole="button" style={styles.button}>
        <Text style={styles.buttonText}>Retour au parc</Text>
      </TouchableOpacity>
      {!!error && <Text accessibilityRole="alert" style={styles.warning}>{error}</Text>}
      <Card title="Alertes du véhicule" icon="notifications-outline">
        {!vehicleAlerts.length && <Text style={styles.detail}>{alertError ? "Alertes indisponibles." : "Aucune alerte active."}</Text>}
        {vehicleAlerts.map(alert => (
          <Text key={alert.id} style={alert.urgent ? styles.warning : styles.row}>
            {[alert.title, alert.detail, alert.date && date(alert.date)].filter(Boolean).join(" · ")}
          </Text>
        ))}
      </Card>
      {details && (
        <>
          <Card title="Identification" icon="car-outline">
            <Text style={styles.row}>{[details.plate, details.make, details.model].filter(Boolean).join(" · ")}</Text>
            <Text style={styles.row}>{words(details.category)} · {words(details.fuelType)} · {words(details.status)}</Text>
            <Text style={styles.row}>Compteur {number(details.odometerKm)} km</Text>
            <Text style={styles.row}>Châssis {details.chassisNumber}</Text>
            <Text style={styles.row}>Mise en circulation {date(details.commissioningDate)}</Text>
            <Text style={styles.row}>{vehicle.driver?.name || "Aucun chauffeur affecté"}</Text>
          </Card>
          <Card title="Consommation sur 30 jours" icon="speedometer-outline">
            <Text style={styles.row}>Consommation {details.consumption.rate == null ? "non calculable" : number(details.consumption.rate) + " L/100 km"}</Text>
            <Text style={styles.row}>Norme {number(details.consumption.norm)} L/100 km</Text>
            <Text style={styles.row}>{number(details.consumption.distance)} km parcourus · {number(details.consumption.liters)} L ravitaillés</Text>
          </Card>
          <History title="Ravitaillements récents" icon="water-outline" items={details.fuelDispenses}
            render={item => [date(item.dispensedAt), item.station?.name, number(item.liters) + " L", number(item.odometerKm) + " km", money(item.unitPrice == null ? null : item.unitPrice * item.liters), item.driver?.fullName, item.notes]} />
          <History title="Assurances" icon="shield-checkmark-outline" items={details.insurances}
            render={item => [words(item.insurancesType), item.insurer?.name, item.policyNo, date(item.startAt) + " au " + date(item.endAt), money(item.premium), item.notes]} />
          <History title="Visites techniques" icon="clipboard-outline" items={details.inspections}
            render={item => [words(item.type), "Effectuée le " + date(item.doneAt), "Échéance " + date(item.nextInspect || item.scheduledAt), item.result, item.center, money(item.cost), item.notes]} />
          <History title="Entretiens" icon="construct-outline" items={details.maintenances}
            render={item => [words(item.maintenanceType), words(item.status), "Date " + date(item.doneAt || item.dueAt), money(item.cost), item.description]} />
          <History title="Historique des affectations" icon="people-outline"
            items={[
              ...details.assignments.map(item => ({ id: item.id, name: item.driver.fullName, start: item.startDate, end: item.endDate })),
              ...details.userHistory.map(item => ({ id: item.id, name: item.user?.name || item.userName, start: item.assignedAt, end: item.unassignedAt })),
            ].sort((a, b) => new Date(b.start) - new Date(a.start))}
            render={item => [item.name, date(item.start), item.end ? date(item.end) : "En cours"]} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 10, justifyContent: "center", alignSelf: "flex-start", backgroundColor: "#eff6ff", borderRadius: 8 },
  buttonText: { color: "#1d4ed8", fontWeight: "700" },
  detail: { color: "#475569" },
  row: { color: "#334155", marginBottom: 6 },
  warning: { color: "#b91c1c", marginBottom: 6 },
});
