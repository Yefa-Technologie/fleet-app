<template>
  <main class="guide">
    <h1>Guide utilisateur</h1>
    <nav aria-label="Versions du guide" class="versions">
      <RouterLink :to="{ name: 'UserGuide', query: { version: 'web' } }" :aria-current="!isMobile ? 'page' : undefined">Version web</RouterLink>
      <RouterLink :to="{ name: 'UserGuide', query: { version: 'mobile' } }" :aria-current="isMobile ? 'page' : undefined">Version mobile</RouterLink>
    </nav>
    <p class="intro">Les captures utilisent des données de démonstration. Les écrans disponibles dépendent de ton rôle.</p>
    <nav aria-label="Sommaire" class="contents">
      <button v-for="chapter in chapters" :key="chapter.id" type="button" @click="openChapter(chapter.id)">{{ chapter.title }}</button>
    </nav>
    <section v-for="chapter in chapters" :id="'guide-' + chapter.id" :key="chapter.id" class="chapter" tabindex="-1">
      <h2>{{ chapter.title }}</h2>
      <ol>
        <li v-for="step in chapter.steps" :key="step">{{ step }}</li>
      </ol>
      <figure v-if="chapter.screenshot">
        <a :href="screenshot(chapter.screenshot)" target="_blank" rel="noopener" :aria-label="'Agrandir la capture. ' + chapter.caption">
          <img :src="screenshot(chapter.screenshot)" :alt="chapter.caption" loading="lazy" :class="{ portrait: isMobile }" />
        </a>
        <figcaption>{{ chapter.caption }}</figcaption>
      </figure>
    </section>
  </main>
</template>

<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import webChapters from "../assets/guide/chapters.json";
import mobileChapters from "../../../mobile-driver/assets/guide/chapters.json";

const route = useRoute();
const isMobile = computed(() => route.query.version === "mobile");
const chapters = computed(() => isMobile.value ? mobileChapters : webChapters);
const webImages = import.meta.glob("../assets/guide/*.png", { eager: true, query: "?url", import: "default" });
const mobileImages = import.meta.glob("../../../mobile-driver/assets/guide/*.png", { eager: true, query: "?url", import: "default" });

const screenshot = file => isMobile.value
  ? mobileImages["../../../mobile-driver/assets/guide/" + file]
  : webImages["../assets/guide/" + file];

function openChapter(id) {
  const target = document.getElementById("guide-" + id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start" });
}
</script>

<style scoped>
.guide { max-width: 960px; margin: 0 auto; padding: 16px; color: #0f172a; }
h1 { margin: 0 0 12px; }
.versions, .contents { display: flex; flex-wrap: wrap; gap: 8px; }
.versions a, .contents button { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; background: white; color: #1e3a8a; font: inherit; text-decoration: none; }
.versions a[aria-current="page"] { background: #1d4ed8; border-color: #1d4ed8; color: white; }
.contents button { cursor: pointer; }
.intro, figcaption { color: #475569; }
.chapter { margin-top: 16px; padding: 16px; border: 1px solid #dbeafe; border-radius: 12px; background: white; scroll-margin-top: 72px; }
h2 { margin: 0 0 8px; font-size: 1.15rem; }
ol { padding-left: 24px; }
li + li { margin-top: 6px; }
figure { margin: 14px 0 0; }
img { display: block; max-width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 8px; }
img.portrait { max-height: 600px; width: auto; }
figcaption { margin-top: 6px; font-size: .9rem; }
</style>
