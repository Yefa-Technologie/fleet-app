<template>
  <div class="page-container">
    <template v-if="isDriverMobile">
      <div class="mobile-driver-header">
        <h2 class="title">🚗 Mon véhicule</h2>
      </div>

      <div v-if="driverVehicle" class="mobile-driver-card">
        <div class="mobile-driver-line">
          <span>Plaque</span>
          <strong>{{ driverVehicle.plate }}</strong>
        </div>
        <div class="mobile-driver-line">
          <span>Type, marque et modèle</span>
          <strong>{{ vehicleDetails(driverVehicle) }}</strong>
        </div>
        <div class="mobile-driver-line">
          <span>Kilométrage</span>
          <strong>{{ Number(driverVehicle.odometerKm || 0).toLocaleString() }} km</strong>
        </div>
        <div class="mobile-driver-line">
          <span>Statut</span>
          <strong>{{ vehicleStatuses[driverVehicle.status]?.label || "—" }}</strong>
        </div>
      </div>

      <div v-if="driverVehicle" class="mobile-driver-card">
        <h3>Dernier ravitaillement</h3>
        <p v-if="driverLastDispense">
          {{ formatDate(driverLastDispense.dispensedAt) }} • {{ Number(driverLastDispense.liters || 0).toLocaleString() }} L
        </p>
        <p v-else class="muted">Aucun ravitaillement trouvé.</p>
      </div>

      <div v-if="driverVehicle" class="mobile-driver-card">
        <h3>Assurance</h3>
        <p v-if="driverLatestInsurance">
          Expire le {{ formatDate(driverLatestInsurance.endAt) }}
        </p>
        <p v-else class="muted">Aucune assurance trouvée.</p>
      </div>

      <div v-if="driverVehicle" class="mobile-driver-card">
        <h3>Visite technique</h3>
        <p v-if="driverLatestInspection">
          Prochaine: {{ formatDate(driverLatestInspection.nextInspect || driverLatestInspection.scheduledAt) }}
        </p>
        <p v-else class="muted">Aucune visite trouvée.</p>
      </div>

      <div v-if="driverVehicle" class="mobile-driver-card">
        <h3>Maintenance</h3>
        <p v-if="driverNextMaintenance">
          {{ driverNextMaintenance.description || "Entretien" }} • {{ formatDate(driverNextMaintenance.dueAt) }}
        </p>
        <p v-else class="muted">Aucune maintenance planifiée.</p>
      </div>

      <div v-if="!driverVehicle" class="empty-state">
        Aucun véhicule assigné à ce compte chauffeur.
      </div>
    </template>

    <template v-else>
    <section v-if="showVehicleForm" class="registration-screen" aria-labelledby="vehicle-form-title">
      <header class="registration-header">
        <button type="button" class="back-link" :disabled="saving" @click="closeForm">← Retour au parc</button>
        <h2 id="vehicle-form-title" ref="formHeading" class="registration-title" tabindex="-1">
          {{ editingId ? "Modifier le véhicule" : "Nouveau véhicule" }}
        </h2>
        <p v-if="editingId" class="registration-description">{{ originalVehicle?.plate }}</p>
        <p v-else class="registration-description">Les champs marqués d’un astérisque sont obligatoires.</p>
      </header>

      <form class="registration-form" @submit.prevent="saveVehicle">
        <fieldset class="form-section">
          <legend>Identification</legend>
          <div class="section-grid">
            <div class="input-group">
              <label for="vehicle-plate">Matricule *</label>
              <input id="vehicle-plate" v-model.trim="form.plate" minlength="3" placeholder="Ex. 1234AB01" required />
            </div>
            <div class="input-group">
              <label for="vehicle-chassis">Numéro de châssis *</label>
              <input id="vehicle-chassis" v-model.trim="form.chassisNumber" minlength="5" placeholder="Numéro inscrit sur le véhicule" required />
            </div>
            <div v-if="plateMatches.length" class="plate-matches">
              <p>Véhicules déjà enregistrés avec un matricule correspondant</p>
              <ul>
                <li v-for="vehicle in plateMatches" :key="vehicle.id">
                  <span><strong>{{ vehicle.plate }}</strong> · {{ vehicleDetails(vehicle) }}</span>
                  <button type="button" class="back-link" :disabled="saving" @click="prepareEdit(vehicle)">Modifier</button>
                </li>
              </ul>
            </div>
          </div>
        </fieldset>

        <fieldset class="form-section">
          <legend>Caractéristiques</legend>
          <div class="section-grid">
            <div class="input-group">
              <label for="vehicle-type">Type de véhicule</label>
              <SearchableSelect label="Type de véhicule" static-options>
                <select id="vehicle-type" v-model="form.category" @change="handleTypeChange">
                  <option :value="null">Non renseigné</option>
                  <option v-for="(type, code) in VEHICLE_TYPES" :key="code" :value="code">{{ type.label }}</option>
                </select>
              </SearchableSelect>
            </div>
            <div class="input-group">
              <label for="vehicle-fuel">Carburant</label>
              <SearchableSelect label="Carburant">
                <select id="vehicle-fuel" v-model="form.fuelType" :disabled="fuelLocked">
                  <option v-if="optionalFuel" :value="null">Sans carburant</option>
                  <option v-else :value="null" disabled>Choisir un carburant</option>
                  <option value="DIESEL">Diesel</option>
                  <option value="SUPER">Super</option>
                  <option value="LUBRIFIANT">Lubrifiant</option>
                  <option value="HUILE">Huile</option>
                </select>
              </SearchableSelect>
            </div>
            <div class="input-group">
              <label for="vehicle-make">Marque</label>
              <input id="vehicle-make" v-model.trim="form.make" placeholder="Ex. Toyota" />
            </div>
            <div class="input-group">
              <label for="vehicle-model">Modèle</label>
              <input id="vehicle-model" v-model.trim="form.model" placeholder="Ex. Hilux" />
            </div>
          </div>
        </fieldset>

        <fieldset class="form-section">
          <legend>Suivi du véhicule</legend>
          <div class="section-grid">
            <div class="input-group">
              <label for="vehicle-commissioning">Mise en circulation</label>
              <input id="vehicle-commissioning" type="date" v-model="form.commissioningDate" />
            </div>
            <div class="input-group">
              <label for="vehicle-mileage">Kilométrage (km)</label>
              <input id="vehicle-mileage" type="number" min="0" step="1" v-model.number="form.odometerKm" />
            </div>
            <div v-if="form.fuelType" class="input-group">
              <label for="vehicle-consumption-norm">Norme propre (L/100 km)</label>
              <input
                id="vehicle-consumption-norm"
                v-model.number="form.consumptionNormL100km"
                type="number"
                min="0"
                step="any"
                :placeholder="standardNorm ? `${standardNorm} L/100 km` : 'Norme standard'"
                aria-describedby="vehicle-consumption-help"
              />
              <small id="vehicle-consumption-help" class="muted">
                {{ standardNorm ? `Norme du type sélectionné · ${standardNorm} L/100 km` : "Laisser vide pour utiliser la norme standard." }}
              </small>
            </div>
          </div>
        </fieldset>

        <p v-if="error" class="error-pill" role="alert">{{ error }}</p>
        <div class="form-actions">
          <button type="button" class="btn-cancel" :disabled="saving" @click="closeForm">Annuler</button>
          <button type="submit" class="btn-save" :disabled="saving">
            {{ saving ? "Enregistrement…" : editingId ? "Enregistrer les modifications" : "Enregistrer le véhicule" }}
          </button>
        </div>
      </form>
    </section>

    <template v-else>
    <div class="header-flex">
      <h2 class="title">Gestion du parc <span class="badge">{{ items.length }}</span></h2>
      <button ref="newVehicleButton" type="button" class="btn-save" @click="openNewForm">+ Nouveau véhicule</button>
    </div>
    <p v-if="notice" class="success-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="error-pill" role="alert">{{ error }}</p>
    <div class="input-group plate-search">
      <label for="vehicle-plate-search">Rechercher par matricule</label>
      <input id="vehicle-plate-search" v-model="plateSearch" type="search" placeholder="Ex. 1234AB01" />
      <small v-if="plateQuery" class="muted" role="status">{{ visibleVehicles.length }} véhicule(s) trouvé(s)</small>
    </div>

    <div class="table-card">
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Véhicule</th>
              <th>Marque / Modèle</th>
              <th>Carburant</th>
              <th>Type de véhicule</th>
              <th>Norme propre</th>
              <th>Mise en circulation</th>
              <th>Kilométrage</th>
              <th>Statut</th>
              <th class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in visibleVehicles" :key="v.id">
              <td>
                <div class="primary-td">{{ v.plate }}</div>
                <div class="secondary-td">{{ v.chassisNumber }}</div>
              </td>
              <td>{{ v.make }} {{ v.model }}</td>
              <td>
                <span v-if="v.fuelType" :class="['pill-fuel', v.fuelType.toLowerCase()]">{{ v.fuelType }}</span>
                <span v-else class="muted">Sans carburant</span>
              </td>
              <td><span v-if="VEHICLE_TYPES[v.category]" class="pill-category">{{ VEHICLE_TYPES[v.category].label }}</span><span v-else class="muted">-</span></td>
              <td v-if="!v.fuelType" class="muted">—</td>
              <td v-else-if="v.consumptionNormL100km != null">{{ v.consumptionNormL100km.toLocaleString("fr-FR") }} L/100 km</td>
              <td v-else class="muted">Standard</td>
              <td>{{ formatDate(v.commissioningDate) }}</td>
              <td class="km-cell">{{ v.odometerKm.toLocaleString() }} km</td>
              <td>
                <div class="status-wrapper">
                  <span :class="['status-dot', v.status.toLowerCase()]"></span>
                  <span class="status-text">{{ vehicleStatuses[v.status]?.label || "—" }}</span>
                </div>
                <div v-if="v.statusReason" class="status-reason">{{ v.statusReason }}</div>
              </td>
              <td class="text-right">
                <button type="button" class="declare-btn" @click="openDeclaration(v)">Déclarer</button>
                <button class="btn-edit" @click="prepareEdit(v)" title="Modifier">
                      <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </button>
                <button class="btn-history" @click="loadDriverHistory(v)" title="Historique chauffeurs">
                      <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><path d="M3 3v5h5"></path><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"></path><path d="M12 7v5l3 3"></path></svg>
                    </button>
                <button class="btn-del" @click="remove(v.id)" title="Supprimer">
                      <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="visibleVehicles.length === 0" class="empty-state">
        {{ plateQuery ? "Aucun véhicule ne correspond à ce matricule." : "Aucun véhicule dans la base." }}
      </div>
    </div>

    <dialog ref="declarationDialog" class="declaration-dialog" aria-labelledby="declaration-title" @cancel.prevent="closeDeclaration">
      <form v-if="declaredVehicle" class="declaration-form" @submit.prevent="saveDeclaration">
        <h3 id="declaration-title">Déclarer un état</h3>
        <p class="muted">{{ declaredVehicle.plate }} · {{ vehicleStatuses[declaredVehicle.status]?.label }}</p>
        <div class="input-group">
          <label for="declared-status">Nouvel état</label>
          <SearchableSelect label="État" static-options>
            <select id="declared-status" v-model="declaration.status" required>
              <option value="" disabled>Choisir un état</option>
              <option v-for="(state, code) in vehicleStatuses" :key="code" :value="code">{{ state.action }}</option>
            </select>
          </SearchableSelect>
        </div>
        <div v-if="declaration.status" class="input-group">
          <label for="declaration-reason">Motif {{ reasonRequired ? '*' : '(facultatif)' }}</label>
          <textarea
            id="declaration-reason"
            v-model.trim="declaration.statusReason"
            :required="reasonRequired"
            maxlength="500"
            rows="3"
          />
        </div>
        <p v-if="declarationError" class="error-pill" role="alert">{{ declarationError }}</p>
        <div class="form-actions">
          <button type="button" class="btn-cancel" :disabled="declaring" @click="closeDeclaration">Annuler</button>
          <button type="submit" class="btn-save" :disabled="declaring || !declaration.status">
            {{ declaring ? "Enregistrement…" : "Confirmer" }}
          </button>
        </div>
      </form>
    </dialog>

    <div v-if="selectedHistoryVehicle" class="table-card history-card">
      <div class="history-head">
        <h3>Historique chauffeurs - {{ selectedHistoryVehicle.plate }}</h3>
        <button class="btn-cancel" @click="clearDriverHistory">Fermer</button>
      </div>

      <div v-if="historyError" class="error-pill">⚠️ {{ historyError }}</div>
      <div v-else-if="loadingHistory" class="empty-state">Chargement de l'historique...</div>
      <div v-else-if="!vehicleDriverHistory.length" class="empty-state">Aucun historique d'affectation.</div>

      <div v-else class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Chauffeur</th>
              <th>Début</th>
              <th>Fin</th>
              <th>Affecté par</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in vehicleDriverHistory" :key="h.id">
              <td>
                <div class="primary-td">{{ h.user?.name || h.userName || "-" }}</div>
                <div class="secondary-td">{{ h.user?.email || h.userEmail || "-" }}</div>
              </td>
              <td>{{ formatDateTime(h.assignedAt) }}</td>
              <td>{{ h.unassignedAt ? formatDateTime(h.unassignedAt) : "En cours" }}</td>
              <td>{{ h.assignedBy?.name || "Système" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    </template>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import api from "../services/api";
import { useAuthStore } from "../stores/auth";
import { normalizePlate } from "../utils/search";
import { VEHICLE_TYPES, vehicleDetails } from "../utils/vehicleDetails";

const items = ref([]);
const plateSearch = ref("");
const plateQuery = computed(() => normalizePlate(plateSearch.value));
const visibleVehicles = computed(() =>
  items.value.filter((vehicle) => normalizePlate(vehicle.plate).includes(plateQuery.value))
);
const error = ref("");
const notice = ref("");
const editingId = ref(null);
const showVehicleForm = ref(false);
const saving = ref(false);
const formHeading = ref(null);
const newVehicleButton = ref(null);
const vehicleStatuses = {
  EN_REPARATION: { label: "En entretien", action: "Mettre en entretien" },
  IMMOBILISE: { label: "Immobilisé", action: "Immobiliser" },
  EN_SERVICE: { label: "En service", action: "Mettre en service" },
  HORS_SERVICE: { label: "Hors service", action: "Mettre hors service" },
};
const declarationDialog = ref(null);
const declaredVehicle = ref(null);
const declaration = ref({ status: "", statusReason: "" });
const declarationError = ref("");
const declaring = ref(false);
const reasonRequired = computed(() => Boolean(declaration.value.status) && declaration.value.status !== "EN_SERVICE");
const authStore = useAuthStore();
const viewportWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1200);
const isMobile = computed(() => viewportWidth.value <= 768);
const isDriver = computed(() => authStore.user?.role === "DRIVER");
const isDriverMobile = computed(() => isDriver.value && isMobile.value);
const assignedVehicleId = computed(() => String(authStore.user?.assignedVehicleId || ""));
const driverDispenses = ref([]);
const driverInsurances = ref([]);
const driverInspections = ref([]);
const driverMaintenances = ref([]);
const selectedHistoryVehicle = ref(null);
const vehicleDriverHistory = ref([]);
const loadingHistory = ref(false);
const historyError = ref("");

const initialForm = {
  plate: "",
  make: "",
  model: "",
  commissioningDate: "",
  fuelType: "DIESEL",
  category: null,
  consumptionNormL100km: null,
  chassisNumber: "",
  odometerKm: 0,
};

const form = ref({ ...initialForm });
const plateMatches = computed(() => {
  const query = normalizePlate(form.value.plate);
  if (editingId.value || query.length < 3) return [];
  return items.value.filter((vehicle) => normalizePlate(vehicle.plate).includes(query));
});
const standardNorm = computed(() => VEHICLE_TYPES[form.value.category]?.norm);
const optionalFuel = computed(() => Boolean(VEHICLE_TYPES[form.value.category]?.optionalFuel));
const originalVehicle = computed(() => items.value.find((vehicle) => vehicle.id === editingId.value));
const fuelLocked = computed(() => Boolean(originalVehicle.value?.fuelType && !optionalFuel.value &&
  !VEHICLE_TYPES[originalVehicle.value.category]?.optionalFuel));

function handleTypeChange() {
  if (optionalFuel.value && !editingId.value) form.value.fuelType = null;
  if (fuelLocked.value) form.value.fuelType = originalVehicle.value.fuelType;
}

const vehiclePayload = () => ({
  plate: form.value.plate,
  chassisNumber: form.value.chassisNumber,
  make: form.value.make,
  model: form.value.model,
  category: form.value.category,
  fuelType: form.value.fuelType,
  odometerKm: form.value.odometerKm,
  commissioningDate: toIsoDateOrNull(form.value.commissioningDate),
  consumptionNormL100km: !form.value.fuelType || form.value.consumptionNormL100km === ""
    ? null
    : form.value.consumptionNormL100km,
});

async function openDeclaration(vehicle) {
  declaredVehicle.value = vehicle;
  declaration.value = { status: "", statusReason: "" };
  declarationError.value = "";
  notice.value = "";
  await nextTick();
  declarationDialog.value?.showModal();
}

function closeDeclaration() {
  if (declaring.value) return;
  declarationDialog.value?.close();
  declaredVehicle.value = null;
}

async function saveDeclaration() {
  if (declaring.value || !declaration.value.status) return;
  declarationError.value = "";
  if (reasonRequired.value && !declaration.value.statusReason) {
    declarationError.value = "Indiquez un motif pour cet état.";
    return;
  }
  declaring.value = true;
  try {
    const { data } = await api.patch(`/vehicles/${declaredVehicle.value.id}/status`, declaration.value);
    items.value = items.value.map((vehicle) => vehicle.id === data.id ? data : vehicle);
    notice.value = `${data.plate} · ${vehicleStatuses[data.status].label}`;
    declarationDialog.value?.close();
    declaredVehicle.value = null;
  } catch (e) {
    declarationError.value = e.response?.data?.issues?.[0]?.message || e.response?.data?.message || "Impossible de déclarer cet état.";
  } finally {
    declaring.value = false;
  }
}

async function load() {
  try {
    const requests = [api.get("/vehicles")];
    if (isDriver.value) {
      requests.push(api.get("/fuel/dispenses"));
      requests.push(api.get("/insurance"));
      requests.push(api.get("/inspections"));
      requests.push(api.get("/maintenance"));
    }

    const [vehiclesRes, dispensesRes, insurancesRes, inspectionsRes, maintenancesRes] = await Promise.all(requests);
    items.value = vehiclesRes.data || [];
    driverDispenses.value = dispensesRes?.data || [];
    driverInsurances.value = insurancesRes?.data || [];
    driverInspections.value = inspectionsRes?.data || [];
    driverMaintenances.value = maintenancesRes?.data || [];
  } catch (e) { console.error("Erreur de chargement", e); }
}

async function openForm(vehicle = null) {
  if (saving.value) return;
  editingId.value = vehicle?.id ?? null;
  form.value = vehicle
    ? { ...vehicle, commissioningDate: toInputDate(vehicle.commissioningDate) }
    : { ...initialForm };
  error.value = "";
  notice.value = "";
  showVehicleForm.value = true;
  await nextTick();
  formHeading.value?.focus();
}

function openNewForm() {
  return openForm();
}

function prepareEdit(vehicle) {
  return openForm(vehicle);
}

async function closeForm() {
  showVehicleForm.value = false;
  editingId.value = null;
  form.value = { ...initialForm };
  error.value = "";
  await nextTick();
  newVehicleButton.value?.focus();
}

async function saveVehicle() {
  if (saving.value) return;
  error.value = "";
  const plate = normalizePlate(form.value.plate);
  if (items.value.some((vehicle) => vehicle.id !== editingId.value && normalizePlate(vehicle.plate) === plate)) {
    error.value = "Ce matricule correspond à un véhicule déjà enregistré.";
    return;
  }
  if (!form.value.fuelType && !optionalFuel.value) {
    error.value = "Choisissez le carburant du véhicule.";
    return;
  }

  saving.value = true;
  const id = editingId.value;
  const payload = vehiclePayload();
  try {
    if (id) await api.put(`/vehicles/${id}`, payload);
    else await api.post("/vehicles", payload);
    await load();
    plateSearch.value = "";
    notice.value = id ? "Modifications enregistrées." : "Véhicule enregistré.";
    await closeForm();
  } catch (e) {
    error.value = e.response?.data?.issues?.[0]?.message || e.response?.data?.message || "Impossible d’enregistrer le véhicule.";
  } finally {
    saving.value = false;
  }
}

async function remove(id) {
  error.value = "";
  notice.value = "";
  if (confirm("Supprimer définitivement ce véhicule ?")) {
    try {
      await api.delete(`/vehicles/${id}`);
      await load();
    } catch (e) {
      // Capturer l'erreur de contrainte d'intégrité (Prisma P2003)
      if (e.response?.status === 400 || e.response?.data?.message?.includes("foreign key")) {
        error.value = "Impossible de supprimer : ce véhicule est lié à des ravitaillements existants.";
      } else {
        error.value = "Erreur lors de la suppression.";
      }
      setTimeout(() => error.value = "", 6000);
    }
  }
}

const formatDateTime = (value) => {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("fr-FR");
};

function clearDriverHistory() {
  selectedHistoryVehicle.value = null;
  vehicleDriverHistory.value = [];
  historyError.value = "";
}

async function loadDriverHistory(vehicle) {
  selectedHistoryVehicle.value = vehicle;
  vehicleDriverHistory.value = [];
  historyError.value = "";
  loadingHistory.value = true;
  try {
    const res = await api.get(`/vehicles/${vehicle.id}/driver-history`);
    vehicleDriverHistory.value = res.data || [];
  } catch (e) {
    historyError.value = e?.response?.data?.message || "Impossible de charger l'historique du véhicule.";
  } finally {
    loadingHistory.value = false;
  }
}

const driverVehicle = computed(() => items.value.find((v) => String(v.id) === assignedVehicleId.value) || null);
const driverLastDispense = computed(() =>
  driverDispenses.value
    .filter((d) => String(d.vehicleId || d.vehicle?.id || "") === assignedVehicleId.value)
    .sort((a, b) => new Date(b.dispensedAt || 0) - new Date(a.dispensedAt || 0))[0] || null
);
const driverLatestInsurance = computed(() =>
  driverInsurances.value
    .filter((i) => String(i.vehicleId || i.vehicle?.id || "") === assignedVehicleId.value)
    .sort((a, b) => new Date(b.endAt || 0) - new Date(a.endAt || 0))[0] || null
);
const driverLatestInspection = computed(() =>
  driverInspections.value
    .filter((i) => String(i.vehicleId || i.vehicle?.id || "") === assignedVehicleId.value)
    .sort((a, b) => new Date((b.nextInspect || b.scheduledAt || 0)) - new Date((a.nextInspect || a.scheduledAt || 0)))[0] || null
);
const driverNextMaintenance = computed(() =>
  driverMaintenances.value
    .filter((m) => String(m.vehicleId || m.vehicle?.id || "") === assignedVehicleId.value)
    .filter((m) => m.status !== "DONE")
    .sort((a, b) => new Date(a.dueAt || 0) - new Date(b.dueAt || 0))[0] || null
);

const toIsoDateOrNull = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
};

const toInputDate = (value) => {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString("fr-FR") : "-");
const handleResize = () => { viewportWidth.value = window.innerWidth; };

onMounted(() => {
  load();
  window.addEventListener("resize", handleResize);
});

onUnmounted(() => {
  window.removeEventListener("resize", handleResize);
});
</script>

<style scoped>
.page-container { padding: 16px; font-family: 'Inter', sans-serif; max-width: 1400px; margin: 0 auto; }

/* HEADER */
.header-flex { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; min-height: 45px; }
.title { margin: 0; font-size: 1.25rem; color: #1e293b; font-weight: 800; }
.badge { background: #4338ca; color: white; padding: 2px 10px; border-radius: 12px; font-size: 0.8rem; margin-left: 8px; }

.error-pill { background: #fee2e2; color: #b91c1c; padding: 8px 16px; border-radius: 8px; font-size: 0.85rem; font-weight: 700; border: 1px solid #fecaca; }
.success-notice { background: #ecfdf5; color: #065f46; padding: 10px 14px; border: 1px solid #a7f3d0; border-radius: 8px; }
.registration-screen { max-width: 860px; margin: 0 auto; color: #1e293b; }
.registration-header { margin: 4px 0 26px; }
.registration-title { margin: 12px 0 5px; font-size: clamp(1.6rem, 3vw, 2.15rem); line-height: 1.15; }
.registration-description { margin: 0; color: #475569; font-size: .875rem; }
.back-link { padding: 4px 0; border: 0; background: transparent; color: #4338ca; font: inherit; font-weight: 700; cursor: pointer; }
.back-link:hover { text-decoration: underline; }
.registration-form { display: grid; gap: 20px; }
.form-section { min-width: 0; margin: 0; padding: 14px 22px 22px; border: 1px solid #dbe3ef; border-radius: 12px; background: #fff; }
.form-section legend { padding: 0 8px; color: #283652; font-size: 1rem; font-weight: 750; }
.section-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 20px; align-items: start; }
.plate-search { max-width: 360px; margin-bottom: 16px; }
.input-group { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.input-group label { font-size: .83rem; font-weight: 700; color: #334155; }
.input-group input, .input-group select, .input-group textarea { min-width: 0; min-height: 44px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 12px; font-size: .92rem; background: white; color: #1e293b; }
.input-group textarea { padding: 10px 12px; resize: vertical; }
.input-group select:disabled { background: #f1f5f9; color: #475569; }
.input-group input:focus-visible, .input-group select:focus-visible, button:focus-visible { outline: 2px solid #6366f1; outline-offset: 2px; }
.plate-matches { grid-column: 1 / -1; padding: 10px 12px; border-radius: 8px; background: #f1f5ff; font-size: .83rem; }
.plate-matches p { margin: 0 0 6px; font-weight: 700; }
.plate-matches ul { max-height: 155px; overflow: auto; list-style: none; margin: 0; padding: 0; }
.plate-matches li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 4px 0; }
.form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; padding-top: 12px; border-top: 1px solid #dbe3ef; }
.btn-save, .btn-cancel {
  min-height: 42px; padding: 8px 16px; border-radius: 8px; font-weight: 700; font-size: .875rem; cursor: pointer;
  border: 1px solid transparent;
}
.btn-save { background: #4338ca; color: white; }
.btn-save:hover:not(:disabled) { background: #3730a3; }
.btn-cancel { background: #fff; color: #334155; border-color: #cbd5e1; }
.btn-cancel:hover:not(:disabled) { background: #f1f5f9; }
.declare-btn { padding: 6px 9px; border: 1px solid #c7d2fe; border-radius: 6px; background: #eef2ff; color: #3730a3; font-weight: 700; cursor: pointer; }
.declare-btn:hover { background: #e0e7ff; }
.declaration-dialog { width: min(440px, calc(100% - 28px)); max-height: calc(100% - 28px); padding: 22px; border: 1px solid #dbe3ef; border-radius: 12px; color: #1e293b; }
.declaration-dialog::backdrop { background: rgb(15 23 42 / 45%); }
.declaration-form { display: grid; gap: 14px; }
.declaration-form h3, .declaration-form p { margin: 0; }
button:disabled { cursor: default; opacity: .65; }

/* TABLEAU */
.table-card { background: white; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
.table-scroll { overflow-x: auto; }
.data-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.data-table th { background: #f8fafc; padding: 14px; text-align: left; color: #64748b; font-weight: 700; border-bottom: 1px solid #e2e8f0; }
.data-table td { padding: 14px; border-bottom: 1px solid #f1f5f9; }

.primary-td { font-weight: 700; color: #1e293b; }
.secondary-td { font-size: 11px; color: #94a3b8; margin-top: 2px; }
.pill-fuel { padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 800; }
.pill-fuel.diesel { background: #e0f2fe; color: #0369a1; }
.pill-fuel.super { background: #fee2e2; color: #991b1b; }
.pill-category { padding: 2px 8px; border-radius: 5px; font-size: 10px; font-weight: 700; background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }

.status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 8px; }
.status-dot.en_service { background: #10b981; box-shadow: 0 0 5px #10b981; }
.status-dot.en_reparation { background: #f59e0b; }
.status-dot.immobilise { background: #7c3aed; }
.status-dot.hors_service { background: #ef4444; }
.status-reason { margin-top: 4px; max-width: 210px; color: #475569; font-size: .75rem; overflow-wrap: anywhere; }

.text-right { text-align: right; }
.btn-icon { background: none; border: none; cursor: pointer; padding: 6px; border-radius: 6px; transition: 0.2s; font-size: 1rem; }
.btn-edit { color: #007bff; background: none; border: none; cursor: pointer; }
.btn-history { color: #1d4ed8; background: none; border: none; cursor: pointer; margin: 0 8px; }
.btn-del { color: #dc3545; background: none; border: none; cursor: pointer; }
.history-card { margin-top: 16px; padding: 12px; }
.history-head { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 10px; }
.history-head h3 { margin: 0; font-size: 1rem; color: #1e293b; font-weight: 800; }
.btn-icon.edit:hover { background: #e0e7ff; }
.btn-icon.trash:hover { background: #fee2e2; }

.empty-state { padding: 40px; text-align: center; color: #94a3b8; font-style: italic; }

.mobile-driver-header {
  margin-bottom: 12px;
}

.mobile-driver-card {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px;
  margin-bottom: 12px;
}

.mobile-driver-card h3 {
  margin: 0 0 8px;
  font-size: 14px;
  color: #1e293b;
}

.mobile-driver-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid #f1f5f9;
}

.mobile-driver-line:last-child {
  border-bottom: none;
}

.mobile-driver-line span {
  color: #64748b;
  font-size: 12px;
}

.mobile-driver-line strong {
  color: #0f172a;
  font-size: 13px;
}

.muted {
  color: #64748b;
  font-size: 12px;
}

@media (max-width: 560px) {
  .section-grid { grid-template-columns: minmax(0, 1fr); }
  .form-section { padding: 12px 14px 16px; }
  .form-actions > button { flex: 1 1 auto; }
}
</style>
