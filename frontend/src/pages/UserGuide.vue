<template>
  <main class="guide">
    <header class="guide-header">
      <div class="guide-header-inner">
        <RouterLink to="/" class="return-link">← Retour à FleetEnergy</RouterLink>
        <p class="guide-label">Guide utilisateur · {{ isMobile ? "Version mobile" : "Version web" }}</p>
        <h1>Bien démarrer avec FleetEnergy</h1>
        <p class="intro">Suis les étapes module par module. Les captures proviennent de l’application et utilisent des données de démonstration.</p>
        <nav aria-label="Versions du guide" class="versions">
          <RouterLink :to="{ name: 'UserGuide', query: { version: 'web' } }" :aria-current="!isMobile ? 'page' : undefined">Version web</RouterLink>
          <RouterLink :to="{ name: 'UserGuide', query: { version: 'mobile' } }" :aria-current="isMobile ? 'page' : undefined">Version mobile</RouterLink>
        </nav>
        <div class="guide-actions">
          <button type="button" @click="printGuide">Imprimer / enregistrer en PDF</button>
          <a :href="pdfPath" download>Télécharger le guide PDF</a>
        </div>
      </div>
    </header>

    <div class="guide-body">
      <aside class="contents">
        <nav aria-label="Sommaire">
          <h2>Sommaire</h2>
          <section v-for="group in groups" :key="group.title" class="contents-group">
            <h3>{{ group.title }}</h3>
            <a v-for="chapter in group.chapters" :key="chapter.id" :href="'#guide-' + chapter.id"
              :aria-current="activeChapter === chapter.id ? 'location' : undefined" @click.prevent="openChapter(chapter.id)">
              {{ chapter.number }}. {{ chapter.title }}
            </a>
          </section>
        </nav>
      </aside>

      <article class="guide-content">
        <section v-for="chapter in chapters" :id="'guide-' + chapter.id" :key="chapter.id" class="chapter" tabindex="-1">
          <h2>{{ chapter.number }}. {{ chapter.title }}</h2>
          <ol>
            <li v-for="step in chapter.steps" :key="step">{{ step }}</li>
          </ol>
          <figure v-if="chapter.screenshot">
            <a :href="screenshot(chapter.screenshot)" target="_blank" rel="noopener" :aria-label="'Agrandir la capture. ' + chapter.caption">
              <img :src="screenshot(chapter.screenshot)" :alt="chapter.caption" :class="{ portrait: isMobile }" />
            </a>
            <figcaption>{{ chapter.caption }}</figcaption>
          </figure>
        </section>
      </article>
    </div>
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import webChapters from "../assets/guide/chapters.json";
import mobileChapters from "../../../mobile-driver/assets/guide/chapters.json";

const route = useRoute();
const isMobile = computed(() => route.query.version === "mobile");
const chapters = computed(() => (isMobile.value ? mobileChapters : webChapters).map((chapter, index) => ({ ...chapter, number: index + 1 })));
const groups = computed(() => {
  const titles = isMobile.value ? ["Installation et connexion", "Chauffeur et gestionnaire", "Gestion de station", "Mode hors ligne"]
    : ["Premiers pas", "Parc et carburant", "Administration et rapports"];
  const breaks = isMobile.value ? [0, 2, 4, 6, chapters.value.length] : [0, 1, 3, chapters.value.length];
  return titles.map((title, index) => ({ title, chapters: chapters.value.slice(breaks[index], breaks[index + 1]) }));
});
const activeChapter = ref(chapters.value[0].id);
const pdfPath = computed(() => isMobile.value ? "/guides/fleetenergy-mobile.pdf" : "/guides/fleetenergy-web.pdf");
const webImages = import.meta.glob("../assets/guide/*.png", { eager: true, query: "?url", import: "default" });
const mobileImages = import.meta.glob("../../../mobile-driver/assets/guide/*.png", { eager: true, query: "?url", import: "default" });

const screenshot = file => isMobile.value
  ? mobileImages["../../../mobile-driver/assets/guide/" + file]
  : webImages["../assets/guide/" + file];

function openChapter(id) {
  const target = document.getElementById("guide-" + id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
  activeChapter.value = id;
}

function updateChapter() {
  const visible = [...chapters.value].reverse().find(chapter => document.getElementById("guide-" + chapter.id)?.getBoundingClientRect().top <= 96);
  activeChapter.value = (visible || chapters.value[0]).id;
}

watch(isMobile, () => {
  activeChapter.value = chapters.value[0].id;
  window.scrollTo(0, 0);
});
onMounted(() => window.addEventListener("scroll", updateChapter, { passive: true }));
onUnmounted(() => window.removeEventListener("scroll", updateChapter));
const printGuide = () => window.print();
</script>

<style scoped>
.guide { min-height: 100vh; background: #eef3fb; color: #172840; }
.guide-header { background: linear-gradient(115deg, #12284e, #1c4387); color: white; }
.guide-header-inner, .guide-body { max-width: 1480px; margin: 0 auto; padding-inline: clamp(16px, 4vw, 56px); }
.guide-header-inner { padding-block: 22px 34px; }
.return-link { color: #e4efff; font-weight: 600; }
.guide-label { margin: 24px 0 6px; color: #bcd8ff; font-size: .85rem; font-weight: 700; }
h1 { margin: 0; font-size: clamp(2rem, 4vw, 3.4rem); line-height: 1.1; }
.intro { color: #e4efff; font-size: 1.04rem; max-width: 72ch; margin: 14px 0; }
.versions, .guide-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.versions a, .guide-actions button, .guide-actions a { border-radius: 8px; padding: 8px 14px; font: inherit; }
.versions a { border: 1px solid #839ece; text-decoration: none; color: #f2f7ff; }
.versions a[aria-current="page"] { background: #dfeeff; color: #14336e; border-color: #dfeeff; font-weight: 700; }
.guide-actions { margin-top: 12px; }
.guide-actions button { background: #fff; border: 1px solid #fff; color: #163873; cursor: pointer; font-weight: 700; }
.guide-actions a { color: white; }
.guide-body { display: grid; grid-template-columns: minmax(200px, 260px) minmax(0, 1fr); gap: clamp(12px, 3vw, 36px); align-items: start; padding-block: 24px 48px; }
.contents { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow-y: auto; padding: 14px; border: 1px solid #d7e4f6; border-radius: 12px; background: #f8fbff; }
.contents h2 { margin: 0 0 12px; font-size: 1.1rem; }
.contents h3 { margin: 12px 0 4px; font-size: .88rem; color: #475569; }
.contents a { display: block; padding: 7px 8px; border-left: 3px solid transparent; border-radius: 5px; text-decoration: none; color: #17478a; }
.contents a:hover, .contents a[aria-current="location"] { background: #dceaff; }
.contents a[aria-current="location"] { border-color: #2563eb; font-weight: 700; }
.chapter { padding: clamp(14px, 3vw, 28px); margin-bottom: 16px; border: 1px solid #d7e4f6; border-radius: 14px; background: white; scroll-margin-top: 16px; }
.chapter h2 { margin: 0 0 10px; font-size: clamp(1.2rem, 2vw, 1.55rem); color: #183c78; }
ol { padding-left: 24px; margin-block: 10px 14px; }
li + li { margin-top: 6px; }
figure { margin: 0; }
img { display: block; max-width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 8px; }
img.portrait { max-height: 620px; width: auto; }
figcaption { margin-top: 6px; font-size: .9rem; color: #475569; }
@media (max-width: 760px) {
  .guide-body { grid-template-columns: minmax(0, 1fr); }
  .contents { position: static; max-height: none; }
}
@media print {
  .guide, .guide-header, .chapter { background: white; color: #172840; }
  .guide-header-inner, .guide-body { padding: 0; }
  .guide-header { margin-bottom: 12px; }
  .return-link, .versions, .guide-actions, .contents { display: none; }
  .guide-label, .intro { color: #475569; margin-top: 8px; }
  h1 { color: #172840; font-size: 25pt; }
  .guide-body { display: block; }
  .chapter { border: 0; padding: 8px 0 0; margin: 0; break-inside: avoid; }
  .chapter + .chapter { break-before: page; }
  figure { break-inside: avoid; }
  img { max-height: 145mm; object-fit: contain; }
  img.portrait { max-height: 145mm; }
}
</style>
