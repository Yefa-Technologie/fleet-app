<template>
  <section class="price-settings">
    <h2>Prix des carburants et lubrifiants</h2>
    <p>Prix de référence pour les nouveaux approvisionnements et ravitaillements. Laisse un champ vide pour désactiver le prix par défaut.</p>
    <form v-if="prices" @submit.prevent="save">
      <div class="price-grid">
        <label v-for="(label, key) in products" :key="key">
          {{ label }} (FCFA/L)
          <input v-model.number="prices[key]" type="number" min="0" step="any" :disabled="saving" />
        </label>
      </div>
      <button type="submit" :disabled="saving">{{ saving ? "Enregistrement…" : "Enregistrer les prix" }}</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
  </section>
</template>

<script setup>
import { onMounted, ref } from "vue";
import api from "../services/api";

const products = { DIESEL: "Diesel", SUPER: "Super", LUBRIFIANT: "Lubrifiant", HUILE: "Huile" };
const prices = ref(null);
const saving = ref(false);
const message = ref("");

onMounted(async () => {
  try {
    prices.value = (await api.get("/company-settings/fuel-prices")).data;
  } catch {
    message.value = "Impossible de charger les prix de référence.";
  }
});

async function save() {
  if (saving.value) return;
  saving.value = true;
  message.value = "";
  try {
    const payload = Object.fromEntries(Object.keys(products).map(key =>
      [key, prices.value[key] === "" ? null : prices.value[key]]
    ));
    prices.value = (await api.put("/company-settings/fuel-prices", payload)).data;
    message.value = "Prix de référence enregistrés.";
  } catch (error) {
    message.value = error.response?.data?.message || "Impossible d’enregistrer les prix.";
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.price-settings { margin-top: 24px; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
.price-settings h2 { margin: 0 0 8px; }
.price-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 16px 0; }
.price-grid label { display: grid; gap: 6px; font-weight: 600; }
.price-grid input { width: 100%; box-sizing: border-box; padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; }
button { padding: 8px 14px; border: 0; border-radius: 6px; background: #1d4ed8; color: white; font-weight: 600; }
button:disabled { opacity: 0.6; }
</style>
