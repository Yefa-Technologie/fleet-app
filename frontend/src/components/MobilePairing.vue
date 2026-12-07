<template>
  <section class="mobile-pairing">
    <h2>Associer un téléphone</h2>
    <form @submit.prevent="createCode">
      <label>Numéro international <input v-model.trim="phone" type="tel" placeholder="+2250700000000" autocomplete="tel" required /></label>
      <label>Mot de passe mobile <input v-model="password" type="password" autocomplete="new-password" pattern="[A-Za-z0-9]{4,64}" required /></label>
      <label>Mot de passe web actuel <input v-model="webPassword" type="password" autocomplete="current-password" required /></label>
      <p>Le mot de passe mobile contient au moins quatre lettres ou chiffres. Si tu changes le numéro ou ce mot de passe, les téléphones déjà associés seront déconnectés.</p>
      <button type="submit" :disabled="busy">Générer le QR code</button>
      <button type="button" :disabled="busy" class="secondary" @click="revoke">Révoquer mes appareils</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <div v-if="qr">
      <img :src="qr" alt="QR code d’association FleetEnergy" width="180" height="180" />
      <p>Scanne ce code dans FleetEnergy mobile avant {{ expiry }}. Il ne fonctionne qu’une fois.</p>
      <label>Code d’association à copier <input :value="code" readonly @focus="$event.target.select()" /></label>
    </div>
  </section>
</template>

<script setup>
import { ref } from "vue";
import QRCode from "qrcode";
import api from "../services/api";

const phone = ref("");
const password = ref("");
const webPassword = ref("");
const qr = ref("");
const code = ref("");
const expiry = ref("");
const busy = ref(false);
const message = ref("");

async function createCode() {
  busy.value = true;
  qr.value = "";
  message.value = "";
  try {
    const { data } = await api.post("/mobile/access/pairing", {
      phone: phone.value, password: password.value, webPassword: webPassword.value,
    });
    code.value = data.code;
    qr.value = await QRCode.toDataURL("FLEET_PAIR:" + data.code);
    expiry.value = new Date(data.expiresAt).toLocaleTimeString("fr-FR");
  } catch (error) {
    message.value = error.response?.data?.message || "Impossible de créer le code d’association.";
  } finally {
    password.value = "";
    webPassword.value = "";
    busy.value = false;
  }
}

async function revoke() {
  if (!window.confirm("Déconnecter tous les téléphones associés à ce compte ?")) return;
  busy.value = true;
  try {
    await api.delete("/mobile/access/devices");
    qr.value = "";
    message.value = "Les téléphones associés ont été révoqués.";
  } catch {
    message.value = "Impossible de révoquer les appareils.";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.mobile-pairing { margin: 16px 0; padding: 16px; background: white; border: 1px solid #dbeafe; border-radius: 12px; }
h2 { margin: 0 0 12px; font-size: 1.25rem; }
label { display: grid; max-width: 360px; gap: 4px; margin-bottom: 10px; }
input { box-sizing: border-box; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; }
button { margin: 0 8px 8px 0; padding: 8px 12px; border: 1px solid #1d4ed8; border-radius: 6px; background: #1d4ed8; color: white; }
.secondary { color: #1d4ed8; background: white; }
</style>
