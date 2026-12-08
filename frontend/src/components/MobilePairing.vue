<template>
  <section class="mobile-pairing">
    <h1>Association mobile</h1>
    <p>Associe ce téléphone à ton compte FleetEnergy sans SMS.</p>
    <form @submit.prevent="createCode">
      <label>Numéro de téléphone <input v-model.trim="phone" type="tel" placeholder="0700000000 ou +2250700000000" autocomplete="tel" required /></label>
      <p>Pour un numéro ivoirien, tu peux saisir les dix chiffres. Pour un autre pays, indique le préfixe international.</p>
      <label>Mot de passe mobile <input v-model="password" type="password" autocomplete="new-password" pattern="[A-Za-z0-9]{4,64}" required /></label>
      <label>Mot de passe web actuel <input v-model="webPassword" type="password" autocomplete="current-password" required /></label>
      <p>Le mot de passe mobile contient au moins quatre lettres ou chiffres. Si tu changes le numéro ou ce mot de passe, les téléphones déjà associés seront déconnectés.</p>
      <button type="submit" :disabled="busy">Générer le QR code</button>
      <button type="button" :disabled="busy" class="secondary" @click="revoke">Révoquer mes appareils</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <div v-if="code" ref="result">
      <canvas v-show="qrReady" ref="qrCanvas" role="img" aria-label="QR code d’association FleetEnergy"></canvas>
      <p>Dans FleetEnergy mobile, utilise <strong>{{ pairedPhone }}</strong> et scanne le QR code ou saisis le code ci-dessous avant {{ expiry }}. Le code ne fonctionne qu’une fois.</p>
      <label>Code d’association à copier <input :value="code" readonly @focus="$event.target.select()" /></label>
    </div>
  </section>
</template>

<script setup>
import { nextTick, ref } from "vue";
import QRCode from "qrcode";
import api from "../services/api";

const phone = ref("");
const password = ref("");
const webPassword = ref("");
const qrCanvas = ref(null);
const qrReady = ref(false);
const result = ref(null);
const code = ref("");
const pairedPhone = ref("");
const expiry = ref("");
const busy = ref(false);
const message = ref("");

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
      phone: number, password: password.value, webPassword: webPassword.value,
    });
    if (!/^[a-f0-9]{64}$/.test(data?.code || "")) throw new Error("Missing pairing code");
    code.value = data.code;
    pairedPhone.value = number;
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
  } catch (error) {
    message.value = error.response?.status === 401
      ? "Ta session web a expiré. Reconnecte-toi à FleetEnergy web et réessaie."
      : error.response?.data?.message || "Impossible de créer le code d’association.";
  } finally {
    webPassword.value = "";
    busy.value = false;
  }
}

async function revoke() {
  if (!window.confirm("Déconnecter tous les téléphones associés à ce compte ?")) return;
  busy.value = true;
  try {
    await api.delete("/mobile/access/devices");
    qrReady.value = false;
    code.value = "";
    message.value = "Les téléphones associés ont été révoqués.";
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
input { box-sizing: border-box; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; font: inherit; }
button { margin: 0 8px 8px 0; padding: 8px 12px; border: 1px solid #1d4ed8; border-radius: 6px; background: #1d4ed8; color: white; }
.secondary { color: #1d4ed8; background: white; }
</style>
