<template>
  <section class="mobile-pairing">
    <h1>Association mobile</h1>
    <p v-if="message" :role="messageIsError ? 'alert' : 'status'" :class="messageIsError ? 'error' : 'notice'">{{ message }}</p>

    <section class="pairing-card" aria-labelledby="pairing-title">
      <h2 id="pairing-title">Rattacher un compte utilisateur</h2>
      <p v-if="usersError" class="error" role="alert">{{ usersError }}</p>
      <p v-else-if="!users.length">{{ loading ? "Chargement des utilisateurs…" : "Aucun utilisateur actif avec un rôle mobile." }}</p>
      <form v-else @submit.prevent="createCode">
        <div class="field">
          <label for="pairing-user">Utilisateur</label>
          <SearchableSelect label="Utilisateur">
            <select id="pairing-user" v-model="userId" required :disabled="busy" @change="clearCode">
              <option disabled value="">Rechercher un utilisateur</option>
              <option v-for="user in users" :key="user.id" :value="user.id">{{ userOptionLabel(user) }}</option>
            </select>
          </SearchableSelect>
        </div>
        <p v-if="selectedUser && !canGenerateForSelectedUser" class="error">
          Ajoutez le téléphone, le permis ou l’affectation manquante dans <RouterLink :to="{ name: 'AdminUsers' }">Utilisateurs</RouterLink>.
        </p>
        <div class="field">
          <label for="pairing-password">Mot de passe de l’association</label>
          <input id="pairing-password" v-model="password" type="password" autocomplete="new-password"
            pattern="[A-Za-z0-9]{4,64}" minlength="4" maxlength="64" :disabled="busy" required />
          <small>De 4 à 64 lettres ou chiffres.</small>
        </div>
        <button type="submit" :disabled="busy || !canGenerateForSelectedUser">
          {{ busy ? "Traitement…" : "Générer le QR code" }}
        </button>
      </form>

      <div v-if="pairing" ref="result" class="pairing-result">
        <h3>QR code pour {{ pairing.name }}</h3>
        <img v-if="qrImage" :src="qrImage" width="180" height="180" alt="QR code d’association FleetEnergy" />
        <p>Scannez le QR ou saisissez le code dans l’application avant {{ pairing.expiry }}. Le code s’utilise une seule fois.</p>
        <div class="field">
          <label for="pairing-code">Code d’association</label>
          <input id="pairing-code" :value="pairing.code" readonly @focus="$event.target.select()" />
        </div>
      </div>
    </section>

    <section class="pairing-card" aria-labelledby="associations-title">
      <h2 id="associations-title">Associations QR</h2>
      <p v-if="listError" class="error" role="alert">{{ listError }}</p>
      <p v-else-if="!accesses.length">{{ loading ? "Chargement des associations…" : "Aucune association QR en cours." }}</p>
      <ul v-else class="access-list">
        <li v-for="access in accesses" :key="access.id">
          <div>
            <strong>{{ access.name }}</strong>
            <div class="access-details">{{ [roles[access.role] || access.role, access.phone, access.licenseNo].filter(Boolean).join(" · ") }}</div>
            <small>{{ access.devices.length ? "Appareil associé" : hasPendingQr(access) ? "QR en attente" : "QR expiré ou inutilisable" }}</small>
          </div>
          <button type="button" class="secondary" :disabled="busy" @click="revoke(access)">Révoquer</button>
        </li>
      </ul>
    </section>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from "vue";
import QRCode from "qrcode";
import api from "../services/api";

const roles = {
  DRIVER: "Chauffeur",
  STATION_MANAGER: "Gestionnaire de station",
  FLEET_MANAGER: "Gestionnaire de flotte",
  SUPER_ADMIN: "Super administrateur",
};

const users = ref([]);
const accesses = ref([]);
const userId = ref("");
const password = ref("");
const pairing = ref(null);
const qrImage = ref("");
const result = ref(null);
const loading = ref(true);
const busy = ref(false);
const message = ref("");
const messageIsError = ref(false);
const listError = ref("");
const usersError = ref("");

const selectedUser = computed(() => users.value.find((user) => user.id === userId.value));
const canGenerateForSelectedUser = computed(() => {
  const user = selectedUser.value;
  if (!user) return false;
  if (user.mobileRole === "DRIVER") return Boolean(user.licenseNo);
  return Boolean(user.phone && (user.mobileRole !== "STATION_MANAGER" ||
    user.assignedStationId || user.assignedStationIds?.length));
});

function mobileRole(user) {
  const assigned = [user.role, ...(user.roles || [])];
  return assigned.find((role) => role !== "DRIVER" && Object.hasOwn(roles, role)) ||
    (assigned.includes("DRIVER") ? "DRIVER" : null);
}

function userOptionLabel(user) {
  return [user.name, roles[user.mobileRole], user.phone, user.licenseNo, user.email].filter(Boolean).join(" · ");
}

async function loadUsers() {
  try {
    const { data } = await api.get("/users");
    users.value = data
      .map((user) => ({ ...user, mobileRole: mobileRole(user) }))
      .filter((user) => user.isActive && user.mobileRole)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    usersError.value = "";
  } catch (error) {
    usersError.value = error.response?.data?.message || "Impossible de charger les utilisateurs.";
  }
}

async function loadAccesses() {
  try {
    const { data } = await api.get("/mobile/access/devices");
    accesses.value = data.filter((access) => !access.userId || access.devices.length || hasPendingQr(access));
    listError.value = "";
  } catch {
    listError.value = "Impossible de charger les associations mobiles.";
  }
}

function hasPendingQr(access) {
  return access.pairingExpiresAt && new Date(access.pairingExpiresAt) > new Date();
}

onMounted(async () => {
  await Promise.all([loadUsers(), loadAccesses()]);
  loading.value = false;
});

function clearCode() {
  pairing.value = null;
  qrImage.value = "";
  password.value = "";
  message.value = "";
}

async function createCode() {
  if (busy.value || !canGenerateForSelectedUser.value) return;
  const user = selectedUser.value;
  const mobilePassword = password.value;
  clearCode();
  busy.value = true;
  messageIsError.value = false;
  try {
    const { data } = await api.put("/users/" + user.id, { pairMobile: true, mobilePassword });
    const issued = data.mobilePairing;
    if (!/^[a-f0-9]{64}$/.test(issued?.code || "")) throw new Error("Code d’association manquant");
    pairing.value = { ...issued, userId: user.id, name: user.name, expiry: new Date(issued.expiresAt).toLocaleTimeString("fr-FR") };
    try {
      qrImage.value = await QRCode.toDataURL("FLEET_PAIR:" + issued.code, { width: 180 });
    } catch {
      message.value = "Utilisez le code ci-dessous pour terminer l’association.";
    }
    await nextTick();
    result.value?.scrollIntoView({ block: "nearest" });
    await loadAccesses();
  } catch (error) {
    messageIsError.value = true;
    message.value = error.response?.data?.message || "Impossible de générer le code d’association.";
  } finally {
    busy.value = false;
  }
}

async function revoke(access) {
  if (busy.value || !window.confirm(`Révoquer l’association QR de ${access.name} ?`)) return;
  busy.value = true;
  messageIsError.value = false;
  try {
    await api.delete("/mobile/access/devices/" + access.id);
    if (pairing.value?.userId === access.userId) clearCode();
    await loadAccesses();
    message.value = "Association QR révoquée.";
  } catch (error) {
    messageIsError.value = true;
    message.value = error.response?.data?.message || "Impossible de révoquer cette association.";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.mobile-pairing { max-width: 760px; margin: 16px auto; display: grid; gap: 16px; color: #1e293b; }
h1, h2, h3, p { margin: 0; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.1rem; }
h3 { font-size: 1rem; }
.pairing-card { display: grid; gap: 14px; padding: 20px; background: white; border: 1px solid #dbeafe; border-radius: 12px; }
form, .pairing-result { display: grid; gap: 14px; }
form > button { justify-self: start; }
.pairing-result { padding: 14px; border-radius: 8px; background: #eff6ff; }
.field { display: grid; gap: 5px; }
.field label { font-weight: 700; }
.field input, .field select { width: 100%; min-height: 42px; box-sizing: border-box; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; }
.field small, .access-details, .access-list small { color: #475569; }
button { padding: 8px 12px; border: 1px solid #1d4ed8; border-radius: 6px; background: #1d4ed8; color: white; cursor: pointer; }
button:disabled { opacity: .55; cursor: default; }
.secondary { color: #b91c1c; border-color: #fecaca; background: white; }
.error, .notice { padding: 8px 10px; border-radius: 6px; }
.error { color: #991b1b; background: #fef2f2; }
.notice { color: #065f46; background: #ecfdf5; }
.access-list { list-style: none; margin: 0; padding: 0; }
.access-list li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid #dbeafe; }
</style>
