<template>
  <div ref="root" class="searchable-select" @focusout="handleFocusOut" @keydown.esc="handleEscape">
    <div class="searchable-select__control" @change="syncControl">
      <slot />
      <button
        ref="trigger"
        class="searchable-select__trigger"
        type="button"
        :aria-label="`${label} · ${selectedLabel}${required ? ' · obligatoire' : ''}`"
        :aria-invalid="validationMessage ? 'true' : undefined"
        :aria-expanded="open"
        :aria-controls="open ? panelId : undefined"
        :disabled="disabled"
        @click="toggle"
        @keydown="handleTriggerKey"
      >
        <span class="searchable-select__value">{{ selectedLabel }}</span>
        <span class="searchable-select__arrow" aria-hidden="true"></span>
      </button>
    </div>
    <div v-if="open" :id="panelId" ref="panel" class="searchable-select__panel" popover="manual">
      <input
        ref="searchInput"
        v-model="query"
        type="search"
        :aria-label="searchLabel"
        placeholder="Rechercher…"
        autocomplete="off"
        @keydown.enter.prevent="chooseFirst"
        @keydown.down.prevent="focusResult(false)"
        @keydown.up.prevent="focusResult(true)"
      />
      <ul v-if="results.length" ref="resultList">
        <li v-for="{ option, label, index, unavailable } in results" :key="index">
          <button
            type="button"
            :disabled="unavailable"
            @click="choose(option)"
          >{{ label }}</button>
        </li>
      </ul>
      <p v-else role="status">Aucun résultat</p>
    </div>
    <p v-if="validationMessage" class="searchable-select__error" role="alert">{{ validationMessage }}</p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef, useId, watch } from "vue";
import { normalizeSearch } from "../utils/search";

const props = defineProps({
  label: { type: String, default: "une option" },
  staticOptions: Boolean,
});
const searchLabel = computed(() => `Rechercher · ${props.label}`);
const panelId = useId();
const root = ref(null);
const trigger = ref(null);
const panel = ref(null);
const searchInput = ref(null);
const resultList = ref(null);
const open = ref(false);
const disabled = ref(false);
const required = ref(false);
const query = ref("");
const selectedLabel = ref("Sélectionner…");
const validationMessage = ref("");
const options = shallowRef([]);
let select;
let observer;

const results = computed(() => {
  const terms = normalizeSearch(query.value).trim().split(/\s+/).filter(Boolean);
  return options.value.filter(({ text, compact }) =>
    terms.every((term) => {
      const compactTerm = term.replace(/[-–]/g, "");
      return text.includes(term) || (compactTerm && compact.includes(compactTerm));
    })
  );
});

function readOptions() {
  if (!select) return;
  disabled.value = select.matches(":disabled");
  required.value = select.required;
  const firstOption = select.options[0];
  const placeholder = firstOption?.disabled ? firstOption.label : "Sélectionner…";
  selectedLabel.value = select.options[select.selectedIndex]?.label || placeholder;
  if (validationMessage.value && select.validity.valid) validationMessage.value = "";
  if (disabled.value) open.value = false;
  if (!open.value) return;

  const nextOptions = Array.from(select.options)
    .filter((option) => !option.hidden && !option.closest("optgroup[hidden]"))
    .map((option) => {
      const group = option.closest("optgroup");
      const label = group ? `${group.label} · ${option.label}` : option.label;
      const text = normalizeSearch(label);
      return {
        option,
        index: option.index,
        label,
        unavailable: option.disabled || Boolean(group?.disabled),
        text,
        compact: text.replace(/[-–\s]/g, ""),
      };
    });

  const previous = options.value;
  if (nextOptions.length !== previous.length || nextOptions.some((entry, i) => {
    const old = previous[i];
    return entry.option !== old.option || entry.index !== old.index ||
      entry.label !== old.label || entry.unavailable !== old.unavailable;
  })) {
    options.value = nextOptions;
  }
}

onMounted(() => {
  select = root.value.querySelector("select");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  select.addEventListener("focus", focusTrigger);
  select.addEventListener("invalid", handleInvalid);
  readOptions();
  observer = new MutationObserver(readOptions);
  observer.observe(select, props.staticOptions
    ? { attributeFilter: ["disabled", "required"] }
    : { attributeFilter: ["disabled", "hidden", "label", "required"], childList: true, characterData: true, subtree: true }
  );
});

watch(open, (isOpen, _, onCleanup) => {
  if (!isOpen) return;
  document.addEventListener("pointerdown", handleOutsidePointer);
  window.addEventListener("resize", positionPanel);
  window.addEventListener("scroll", positionPanel, true);
  onCleanup(() => {
    document.removeEventListener("pointerdown", handleOutsidePointer);
    window.removeEventListener("resize", positionPanel);
    window.removeEventListener("scroll", positionPanel, true);
  });
});

onUpdated(() => nextTick(readOptions));

onBeforeUnmount(() => {
  observer?.disconnect();
  select?.removeEventListener("focus", focusTrigger);
  select?.removeEventListener("invalid", handleInvalid);
  select = null;
});

function syncControl() {
  readOptions();
  nextTick(readOptions);
}

function focusTrigger() {
  trigger.value?.focus();
}

function handleInvalid(event) {
  event.preventDefault();
  validationMessage.value = "Sélectionnez une option.";
  const firstInvalid = select.form?.querySelector("input:invalid, select:invalid, textarea:invalid");
  if (!firstInvalid || firstInvalid === select) focusTrigger();
}

function toggle() {
  if (open.value) {
    open.value = false;
    return;
  }
  openSearch();
}

async function openSearch(initialQuery = "") {
  if (select.matches(":disabled")) return;
  query.value = initialQuery;
  open.value = true;
  readOptions();
  await nextTick();
  if (!open.value) return;
  if (panel.value?.showPopover) {
    if (!panel.value.matches(":popover-open")) panel.value.showPopover();
    positionPanel();
  }
  searchInput.value?.focus();
}

function positionPanel(event) {
  const popup = panel.value;
  if (!popup?.showPopover || !trigger.value || (event?.target instanceof Node && popup.contains(event.target))) return;
  const anchor = trigger.value.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const width = Math.min(Math.max(anchor.width, 230), viewportWidth - 16);
  const below = viewportHeight - anchor.bottom - 8;
  const above = anchor.top - 8;
  const openAbove = below < 240 && above > below;
  popup.style.width = `${width}px`;
  popup.style.left = `${Math.max(8, Math.min(anchor.left, viewportWidth - width - 8))}px`;
  popup.style.maxHeight = `${Math.max(0, openAbove ? above : below)}px`;
  popup.style.top = openAbove ? "auto" : `${anchor.bottom + 4}px`;
  popup.style.bottom = openAbove ? `${viewportHeight - anchor.top + 4}px` : "auto";
}

function handleTriggerKey(event) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    openSearch();
  } else if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing) {
    event.preventDefault();
    openSearch(event.key);
  }
}

function choose(option) {
  if (select.matches(":disabled") || !select.contains(option) || option.disabled || option.parentElement?.disabled) return;
  const changed = select.selectedIndex !== option.index;
  select.selectedIndex = option.index;
  closeAndFocus();
  if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
  else readOptions();
}

function chooseFirst() {
  const match = results.value.find(({ unavailable }) => !unavailable);
  if (match) choose(match.option);
}

function focusResult(last) {
  const buttons = resultList.value?.querySelectorAll("button:not(:disabled)");
  if (buttons?.length) buttons[last ? buttons.length - 1 : 0].focus();
}

function closeAndFocus() {
  open.value = false;
  focusTrigger();
}

function handleFocusOut(event) {
  if (event.relatedTarget instanceof Node && !root.value?.contains(event.relatedTarget)) open.value = false;
}

function handleOutsidePointer(event) {
  if (!root.value?.contains(event.target)) open.value = false;
}

function handleEscape(event) {
  if (!open.value) return;
  event.preventDefault();
  event.stopPropagation();
  closeAndFocus();
}
</script>

<style scoped>
.searchable-select { min-width: 0; }
.searchable-select__control { display: grid; grid-template-columns: minmax(0, 1fr); }
.searchable-select__control :slotted(select) {
  grid-area: 1 / 1;
  min-width: 0;
  width: 100%;
  opacity: 0;
  pointer-events: none;
}
.searchable-select__trigger {
  grid-area: 1 / 1;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  min-height: 36px;
  padding: 5px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #1e293b;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.searchable-select__trigger:focus-visible, .searchable-select__panel input:focus-visible {
  outline: 2px solid #4f46e5;
  outline-offset: 2px;
}
.searchable-select__trigger:disabled { background: #f1f5f9; color: #64748b; cursor: default; }
.searchable-select__control:has(> select.error) .searchable-select__trigger,
.searchable-select__trigger[aria-invalid="true"] { border-color: #dc2626; background: #fef2f2; }
.searchable-select__value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.searchable-select__arrow { flex: 0 0 7px; height: 7px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: translateY(-2px) rotate(45deg); }
.searchable-select__error { margin: 4px 0 0; color: #b91c1c; font-size: .83rem; }
.searchable-select__panel {
  margin-top: 4px;
  padding: 6px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  color: #334155;
}
.searchable-select__panel:popover-open {
  position: fixed;
  inset: auto;
  box-sizing: border-box;
  margin: 0;
  overflow: auto;
  box-shadow: 0 8px 24px rgb(15 23 42 / 18%);
}
.searchable-select__panel input {
  box-sizing: border-box;
  width: 100%;
  padding: 6px;
  border: 1px solid #94a3b8;
  border-radius: 4px;
}
.searchable-select__panel ul { max-height: 12rem; overflow: auto; margin: 4px 0 0; padding: 0; list-style: none; }
.searchable-select__panel li button {
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  text-align: start;
  cursor: pointer;
}
.searchable-select__panel li button:hover:not(:disabled),
.searchable-select__panel li button:focus-visible { background: #e2e8f0; }
.searchable-select__panel li button:disabled { opacity: .5; cursor: default; }
.searchable-select__panel p { margin: 6px 0 0; }
</style>
