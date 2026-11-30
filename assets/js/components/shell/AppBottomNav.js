// Component: AppBottomNav
// Floating pill bottom navigation for phones (< 768px) and CLIENTE_RH role.
// Sliding active indicator with spring easing; labels sit under each icon.

import { computed } from 'vue';

const PRIMARY_TABS = [
  { id: 'inicio', label: 'Inicio', icon: 'ph-house' },
  { id: 'monitor', label: 'Monitor', icon: 'ph-broadcast' },
  { id: 'empleados', label: 'Empleados', icon: 'ph-users-three' },
  { id: 'reportes', label: 'Reportes', icon: 'ph-chart-bar' }
];

const SECONDARY_MODULE_IDS = new Set(['relojes', 'areas', 'configuracion']);
const TOTAL_SLOTS = PRIMARY_TABS.length + 1;

export default {
  name: 'AppBottomNav',
  props: {
    activeModule: { type: String, default: 'inicio' }
  },
  emits: ['select-module', 'open-drawer'],
  setup(props) {
    const isMoreActive = computed(() => SECONDARY_MODULE_IDS.has(props.activeModule));

    const activeIndex = computed(() => {
      const idx = PRIMARY_TABS.findIndex(t => t.id === props.activeModule);
      if (idx >= 0) return idx;
      return isMoreActive.value ? PRIMARY_TABS.length : 0;
    });

    const indicatorStyle = computed(() => ({
      width: `calc((100% - 0.75rem) / ${TOTAL_SLOTS})`,
      transform: `translateX(${activeIndex.value * 100}%)`
    }));

    return {
      tabs: PRIMARY_TABS,
      isMoreActive,
      activeIndex,
      indicatorStyle
    };
  },
  template: `
    <div
      class="fixed inset-x-0 bottom-0 z-40 pointer-events-none px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] select-none">
      <nav
        aria-label="Navegación inferior"
        class="pointer-events-auto relative mx-auto max-w-md h-[62px] p-1.5 rounded-full bg-white border border-charcoal-200 shadow-[0_8px_30px_rgba(15,23,42,0.10),0_1px_3px_rgba(15,23,42,0.06)] grid grid-cols-5">

        <!-- Indicador deslizante (pill) -->
        <span
          aria-hidden="true"
          class="bottom-nav-indicator absolute top-1.5 bottom-1.5 left-1.5 rounded-full bg-[#18181B] shadow-xs pointer-events-none"
          :style="indicatorStyle"></span>

        <button
          v-for="(tab, i) in tabs"
          :key="tab.id"
          type="button"
          @click="$emit('select-module', tab.id)"
          :aria-label="tab.label"
          :aria-current="activeIndex === i && !isMoreActive ? 'page' : undefined"
          class="bottom-nav-item relative z-10 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90"
          :class="activeIndex === i && !isMoreActive ? 'text-white' : 'text-charcoal-500 hover:text-charcoal-900'">
          <i :class="['ph', tab.icon, 'text-[21px] bottom-nav-icon', activeIndex === i && !isMoreActive ? 'is-active' : '']"></i>
          <span v-if="activeIndex === i && !isMoreActive" class="text-[10px] leading-none tracking-tight font-bold">
            {{ tab.label }}
          </span>
        </button>

        <button
          type="button"
          @click="$emit('open-drawer')"
          aria-label="Más módulos"
          :aria-current="isMoreActive ? 'page' : undefined"
          class="bottom-nav-item relative z-10 min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-90"
          :class="isMoreActive ? 'text-white' : 'text-charcoal-500 hover:text-charcoal-900'">
          <i class="ph ph-squares-four text-[21px] bottom-nav-icon" :class="{ 'is-active': isMoreActive }"></i>
          <span v-if="isMoreActive" class="text-[10px] leading-none tracking-tight font-bold">
            Más
          </span>
        </button>
      </nav>
    </div>
  `
};
