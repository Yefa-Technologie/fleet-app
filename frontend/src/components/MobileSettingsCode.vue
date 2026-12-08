<template>
  <section class="mobile-code">
    <h2>Accès aux paramètres mobiles</h2>
    <p>Ce mot de passe protège le choix du serveur sur les appareils FleetEnergy. Pour ouvrir les paramètres, fais un appui long sur l’icône FleetEnergy dans l’application mobile.</p>
    <p v-if="configured !== null">{{ configured ? "Un mot de passe est configuré." : "Aucun mot de passe défini." }}</p>
    <form @submit.prevent="save">
      <label for="mobile-settings-code">{{ configured ? "Nouveau mot de passe" : "Mot de passe" }}</label>
      <input id="mobile-settings-code" v-model="code" type="password" minlength="8" maxlength="72" autocomplete="new-password" required />
      <label for="mobile-settings-confirmation">Confirmer le mot de passe</label>
      <input id="mobile-settings-confirmation" v-model="confirmation" type="password" maxlength="72" autocomplete="new-password" required />
      <button type="submit" :disabled="saving">{{ saving ? "Enregistrement…" : "Enregistrer le mot de passe" }}</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import { onMounted, ref } from "vue";
import api from "../services/api";

const endpoint = "/company-settings/mobile-settings-code";
const configured = ref(null);
const code = ref("");
const confirmation = ref("");
const saving = ref(false);
const message = ref("");

onMounted(async () => {
  try { configured.value = (await api.get(endpoint)).data.configured; }
  catch { message.value = "Impossible de vérifier si un mot de passe est déjà configuré."; }
});

async function save() {
  if (saving.value) return;
  if (code.value !== confirmation.value) {
    message.value = "Les mots de passe ne correspondent pas.";
    return;
  }
  saving.value = true;
  message.value = "";
  try {
    const { data } = await api.put(endpoint, { code: code.value });
    configured.value = data.configured;
    code.value = "";
    confirmation.value = "";
    message.value = "Mot de passe des paramètres mobiles enregistré.";
  } catch (error) {
    message.value = error.response?.data?.message || "Impossible d’enregistrer le mot de passe.";
  } finally { saving.value = false; }
}
</script>

<style scoped>
.mobile-code { padding: 18px; margin-block: 16px; border: 1px solid #dbeafe; border-radius: 12px; background: white; }
h2 { margin: 0 0 8px; font-size: 1.15rem; }
form { display: grid; gap: 6px; max-width: 360px; }
input { border: 1px solid #cbd5e1; border-radius: 7px; padding: 9px; font: inherit; }
button { justify-self: start; margin-top: 6px; border: 0; border-radius: 7px; padding: 9px 12px; background: #1d4ed8; color: white; font: inherit; }
</style>
