<template>
  <section class="mobile-pairing">
    <h1>Association mobile</h1>
    <button type="button" :aria-expanded="showForm" aria-controls="mobile-pairing-form" :disabled="busy" @click="toggleForm">
      {{ showForm ? "Masquer le formulaire" : "Associer un appareil" }}
    </button>
    <p v-if="message" role="status">{{ message }}</p>
    <div id="mobile-pairing-form" v-show="showForm">
      <p>Crée un accès FleetEnergy mobile pour un appareil. À la première connexion, son utilisateur saisit son numéro de téléphone ou de permis et le mot de passe ci-dessous, puis scanne le QR code.</p>
      <form @submit.prevent="createCode">
        <label>Nom affiché <input v-model.trim="name" maxlength="120" required /></label>
        <label>Rôle mobile
          <select v-model="role" required>
            <option v-for="(label, key) in roles" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label v-if="role === 'DRIVER'">Véhicule
          <select v-model="vehicleId" required>
            <option disabled value="">Sélectionner un véhicule</option>
            <option v-for="vehicle in vehicles" :key="vehicle.id" :value="vehicle.id">{{ vehicle.plate }}</option>
          </select>
        </label>
        <label v-if="role === 'STATION_MANAGER'">Station
          <select v-model="stationId" required>
            <option disabled value="">Sélectionner une station</option>
            <option v-for="station in stations" :key="station.id" :value="station.id">{{ station.name }}</option>
          </select>
        </label>
        <label>Numéro de téléphone <input v-model.trim="phone" type="tel" placeholder="0700000000 ou +2250700000000" autocomplete="tel" /></label>
        <label>Numéro de permis
          <input v-model.trim="licenseNo" placeholder="AB123456" maxlength="64" :required="role === 'DRIVER'" />
        </label>
        <p>Indique au moins un numéro. Le permis est obligatoire pour un chauffeur.</p>
        <p>Pour un numéro ivoirien, tu peux saisir les dix chiffres. Pour un autre pays, indique le préfixe international.</p>
        <label>Mot de passe mobile <input v-model="password" type="password" autocomplete="new-password" pattern="[A-Za-z0-9]{4,64}" required /></label>
        <p>Le mot de passe mobile contient au moins quatre lettres ou chiffres.</p>
        <button type="submit" :disabled="busy">Générer le QR code</button>
      </form>
      <div v-if="code" ref="result">
        <canvas v-show="qrReady" ref="qrCanvas" role="img" aria-label="QR code d’association FleetEnergy"></canvas>
        <p>Dans FleetEnergy mobile, utilise <strong>{{ pairedIdentifier }}</strong> et scanne le QR code ou saisis le code ci-dessous avant {{ expiry }}. Le code ne fonctionne qu’une fois.</p>
        <label>Code d’association à copier <input :value="code" readonly @focus="$event.target.select()" /></label>
      </div>
    </div>
    <h2>Accès mobiles</h2>
    <p v-if="listError" role="alert">{{ listError }}</p>
    <p v-else-if="!accesses.length">Aucun accès mobile enregistré.</p>
    <ul v-else class="access-list">
      <li v-for="access in accesses" :key="access.id">
        <div><strong>{{ access.name }}</strong> · {{ [access.phone, access.licenseNo].filter(Boolean).join(" · ") }} · {{ roles[access.role] || access.role }}
          <div>{{ access.devices.length ? 'Appareil associé' : 'En attente d’association' }}</div>
        </div>
        <button type="button" class="secondary" :disabled="busy" @click="revoke(access)">Révoquer</button>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { nextTick, onMounted, ref } from "vue";
import QRCode from "qrcode";
import api from "../services/api";

const phone = ref("");
const licenseNo = ref("");
const password = ref("");
const roles = {
  DRIVER: "Chauffeur",
  STATION_MANAGER: "Gestionnaire de station",
  FLEET_MANAGER: "Superviseur de flotte",
  SUPER_ADMIN: "Super-administrateur",
};
const name = ref("");
const role = ref("FLEET_MANAGER");
const vehicleId = ref("");
const stationId = ref("");
const vehicles = ref([]);
const stations = ref([]);
const accesses = ref([]);
const listError = ref("");

async function loadAccesses() {
  try {
    accesses.value = (await api.get("/mobile/access/devices")).data;
    listError.value = "";
  } catch {
    listError.value = "Impossible de charger les accès mobiles.";
  }
}

onMounted(async () => {
  const [vehicleResponse, stationResponse] = await Promise.allSettled([
    api.get("/vehicles"), api.get("/stations"), loadAccesses(),
  ]);
  if (vehicleResponse.status === "fulfilled") vehicles.value = vehicleResponse.value.data;
  if (stationResponse.status === "fulfilled") stations.value = stationResponse.value.data;
  if (vehicleResponse.status === "rejected" || stationResponse.status === "rejected") {
    message.value = "Impossible de charger tous les véhicules et stations.";
  }
});
const qrCanvas = ref(null);
const qrReady = ref(false);
const result = ref(null);
const code = ref("");
const pairedIdentifier = ref("");
const expiry = ref("");
const busy = ref(false);
const showForm = ref(false);
const message = ref("");

function toggleForm() {
  showForm.value = !showForm.value;
  if (!showForm.value) password.value = "";
}

async function createCode() {
  if (busy.value) return;
  const digits = phone.value.replace(/[\s().-]/g, "").replace(/^00/, "+");
  const number = /^0\d{9}$/.test(digits) ? "+225" + digits : digits;
  busy.value = true;
  qrReady.value = false;
  code.value = "";
  message.value = "";
  try {
    const { data } = await api.post("/mobile/access/pairing", {
      phone: number || undefined, licenseNo: licenseNo.value || undefined, password: password.value, name: name.value, role: role.value,
      assignedVehicleId: role.value === "DRIVER" ? vehicleId.value : undefined,
      assignedStationId: role.value === "STATION_MANAGER" ? stationId.value : undefined,
    });
    if (!/^[a-f0-9]{64}$/.test(data?.code || "")) throw new Error("Missing pairing code");
    code.value = data.code;
    pairedIdentifier.value = [data.phone || number, data.licenseNo || licenseNo.value].filter(Boolean).join(" ou ");
    expiry.value = new Date(data.expiresAt).toLocaleTimeString("fr-FR");
    password.value = "";
    await nextTick();
    try {
      await QRCode.toCanvas(qrCanvas.value, "FLEET_PAIR:" + data.code, { width: 180 });
      qrReady.value = true;
    } catch {
      message.value = "L’image du QR code n’a pas pu s’afficher. Le code à copier reste utilisable.";
    }
    result.value?.scrollIntoView({ block: "nearest" });
    await loadAccesses();
  } catch (error) {
    message.value = error.response?.status === 401
      ? "Ta session web a expiré. Reconnecte-toi à FleetEnergy web et réessaie."
      : error.response?.data?.message || "Impossible de créer le code d’association.";
  } finally {
    busy.value = false;
  }
}

async function revoke(access) {
  if (!window.confirm(`Révoquer l’accès mobile de ${access.name} ?`)) return;
  busy.value = true;
  try {
    await api.delete("/mobile/access/devices/" + access.id);
    await loadAccesses();
    qrReady.value = false;
    code.value = "";
    message.value = "L’accès mobile a été révoqué.";
  } catch {
    message.value = "Impossible de révoquer les appareils.";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.mobile-pairing { max-width: 42rem; margin: 16px auto; padding: 16px; background: white; border: 1px solid #dbeafe; border-radius: 12px; }
h1 { margin: 0 0 12px; font-size: 1.35rem; }
label { display: grid; max-width: 360px; gap: 4px; margin-bottom: 10px; }
input, select { box-sizing: border-box; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; }
button { margin: 0 8px 8px 0; padding: 8px 12px; border: 1px solid #1d4ed8; border-radius: 6px; background: #1d4ed8; color: white; }
.secondary { color: #1d4ed8; background: white; }
.access-list { list-style: none; padding: 0; }
.access-list li { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid #dbeafe; }
.access-list button { margin: 0; }
</style>
