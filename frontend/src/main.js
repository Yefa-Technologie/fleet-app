// main.js
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import SearchableSelect from './components/SearchableSelect.vue';
import router from './router';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.component('SearchableSelect', SearchableSelect);

// Initialiser après le montage
app.mount('#app');

console.log("🚀 App started");
