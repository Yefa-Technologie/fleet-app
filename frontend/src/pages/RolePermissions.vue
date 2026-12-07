<template>
  <main class="permissions-page">
    <RouterLink :to="{ name: 'Settings' }" class="back-link">← Paramètres</RouterLink>
    <header class="page-header">
      <div>
        <h1>Rôles et permissions</h1>
        <p>Définissez les actions autorisées pour chaque rôle. Les restrictions liées aux affectations restent applicables.</p>
      </div>
      <button type="button" class="save-button" :disabled="!changed || saving || loading" @click="save">
        {{ saving ? "Enregistrement…" : "Enregistrer les permissions" }}
      </button>
    </header>

    <p v-if="loading" role="status">Chargement des permissions…</p>
    <p v-if="message" role="status" :class="{ error: failed }">{{ message }}</p>
    <div v-if="permissions.length" class="matrix-scroll" tabindex="0" aria-label="Matrice des rôles et permissions">
      <table class="matrix">
        <thead>
          <tr>
            <th scope="col">Permission</th>
            <th v-for="(label, role) in roles" :key="role" scope="col" :class="{ developer: role === 'DEVELOPER' }">
              {{ label }}
            </th>
          </tr>
        </thead>
        <tbody v-for="(rows, group) in groups" :key="group">
          <tr class="group-row">
            <th scope="rowgroup" :colspan="Object.keys(roles).length + 1">{{ group }}</th>
          </tr>
          <tr v-for="permission in rows" :key="permission.key">
            <th scope="row">{{ permission.label }}</th>
            <td v-for="(label, role) in roles" :key="role" :class="{ developer: role === 'DEVELOPER' }">
              <input
                v-if="canEdit(permission, role)"
                type="checkbox"
                :aria-label="`${permission.label} — ${label}`"
                :checked="role === 'SUPER_ADMIN' ? superAdminDraft.includes(permission.key) : draft[permission.key].includes(role)"
                :disabled="saving"
                @change="toggle(permission.key, role, $event.target.checked)"
              />
              <span v-else class="fixed-access" :class="{ granted: permission.allowed.includes(role) }">
                <span aria-hidden="true">{{ permission.allowed.includes(role) ? "✓" : "—" }}</span>
                <span class="sr-only">{{ permission.allowed.includes(role) ? "Autorisé" : "Non autorisé" }}, droit fixe</span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import api from "../services/api";

const roles = ref({});
const permissions = ref([]);
const draft = ref({});
const superAdminDraft = ref([]);
const canManageSuperAdmin = ref(false);
const saved = ref("");
const loading = ref(true);
const saving = ref(false);
const failed = ref(false);
const message = ref("");

const fixedRole = (role) => role === "DEVELOPER" || role === "SUPER_ADMIN";
const canEdit = (permission, role) => role === "SUPER_ADMIN"
  ? canManageSuperAdmin.value && permission.superAdminEditable
  : permission.editable && !fixedRole(role);
const groups = computed(() => permissions.value.reduce((result, permission) => {
  (result[permission.group] ??= []).push(permission);
  return result;
}, {}));
const payload = computed(() => ({
  permissions: draft.value,
  ...(canManageSuperAdmin.value ? { superAdminPermissions: superAdminDraft.value } : {}),
}));
const changed = computed(() => JSON.stringify(payload.value) !== saved.value);

function toggle(key, role, checked) {
  if (role === "SUPER_ADMIN") {
    superAdminDraft.value = checked
      ? [...superAdminDraft.value, key].sort()
      : superAdminDraft.value.filter(permission => permission !== key);
    return;
  }
  const values = new Set(draft.value[key]);
  if (checked) values.add(role);
  else values.delete(role);
  draft.value[key] = [...values].sort();
}

onMounted(async () => {
  try {
    const { data } = await api.get("/company-settings/role-permissions");
    roles.value = data.roles;
    permissions.value = data.permissions;
    canManageSuperAdmin.value = data.canManageSuperAdmin === true;
    superAdminDraft.value = data.permissions
      .filter(permission => permission.superAdminEditable && permission.allowed.includes("SUPER_ADMIN"))
      .map(permission => permission.key).sort();
    draft.value = Object.fromEntries(data.permissions.filter(({ editable }) => editable).map(({ key, allowed }) =>
      [key, allowed.filter(role => !fixedRole(role)).sort()]
    ));
    saved.value = JSON.stringify(payload.value);
  } catch (error) {
    failed.value = true;
    message.value = error.response?.data?.message || "Impossible de charger les permissions.";
  } finally {
    loading.value = false;
  }
});

async function save() {
  if (!changed.value || saving.value) return;
  saving.value = true;
  message.value = "";
  try {
    await api.put("/company-settings/role-permissions", payload.value);
    saved.value = JSON.stringify(payload.value);
    failed.value = false;
    message.value = "Permissions enregistrées.";
  } catch (error) {
    failed.value = true;
    message.value = error.response?.data?.message || "Impossible d’enregistrer les permissions.";
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.permissions-page {
  max-width: 1440px;
  margin: auto;
  padding: clamp(16px, 3vw, 40px);
  color: #172434;
}

.back-link { color: #31567b; }
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin: 16px 0 24px;
}

.page-header h1 { margin: 0 0 6px; }
.page-header p { margin: 0; color: #47586c; }
.save-button {
  border: 0;
  border-radius: 8px;
  padding: 10px 16px;
  background: #164e63;
  color: white;
  font-weight: 600;
}

.save-button:disabled { opacity: 0.6; }
.matrix-scroll {
  overflow: auto;
  border: 1px solid #d7e1ea;
  border-radius: 12px;
  background: white;
}

.matrix { width: 100%; min-width: 960px; border-collapse: separate; border-spacing: 0; }
.matrix th, .matrix td { padding: 12px 10px; border-bottom: 1px solid #e4edf4; }
.matrix th:first-child { width: 27%; text-align: left; padding-inline: 18px; }
.matrix td { text-align: center; }
.matrix thead { background: #f5f8fc; }
.matrix .developer { background: #e9f5f4; color: #155955; }
.group-row th { background: #edf2f8; color: #304d68; font-size: 0.875rem; }
.matrix th[scope="row"] { font-weight: 500; }
.matrix input { width: 20px; height: 20px; accent-color: #176d63; cursor: pointer; }
.fixed-access { color: #56667a; }
.fixed-access.granted { color: #176d63; font-weight: 700; }
.error { color: #a72626; }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
