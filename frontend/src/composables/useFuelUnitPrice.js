import { computed, onMounted, ref } from "vue";
import api from "../services/api";

export function useFuelUnitPrice(form, fuelType, isEditing) {
  const prices = ref({});
  onMounted(async () => {
    try {
      prices.value = (await api.get("/company-settings/fuel-prices")).data;
    } catch {
      // Manual prices still work if the reference prices cannot be loaded.
    }
  });
  const referencePrice = computed(() => isEditing.value ? null : prices.value[fuelType.value] ?? null);
  const effectiveUnitPrice = computed(() => form.value.unitPrice === "" || form.value.unitPrice == null
    ? referencePrice.value
    : form.value.unitPrice);
  return { referencePrice, effectiveUnitPrice };
}
