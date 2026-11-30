// Component: AppSidebarDesktop
// Collapsible navigation sidebar for desktop (>= 1180px)

import GooeyTooltip from '../GooeyTooltip.js';
import { MODULES_NAV, ADMIN_MODULES_NAV } from './navModules.js';

export default {
  name: 'AppSidebarDesktop',
  components: {
    GooeyTooltip
  },
  props: {
    activeModule: { type: String, default: 'inicio' },
    isCollapsed: { type: Boolean, default: false },
    isAdminSaas: { type: Boolean, default: false },
    companyName: { type: String, default: 'Mi Empresa' },
    branchName: { type: String, default: 'Sucursal Principal' },
    branchSubtitle: { type: String, default: 'One-Way Push' }
  },
  emits: ['select-module', 'quick-action'],
  setup(props, { emit }) {
    function select(id) {
      emit('select-module', id);
    }

    function executeSubAction(act) {
      emit('quick-action', act.type);
    }

    return {
      rhModules: MODULES_NAV,
      adminModules: ADMIN_MODULES_NAV,
      select,
      executeSubAction
    };
  },
  template: `
    <aside 
      class="h-full bg-white border-r border-charcoal-200 flex flex-col justify-between shrink-0 select-none sidebar-transition"
      :class="isCollapsed ? 'w-16' : 'w-64'">
      
      <div class="p-2 space-y-1 overflow-y-auto overflow-x-hidden flex-1">
        
        <div v-show="!isCollapsed" class="px-3.5 py-2 text-[10px] font-bold text-charcoal-400 uppercase tracking-wider">
          {{ isAdminSaas ? 'Consola SaaS' : 'Módulos ACCESS' }}
        </div>

        <div v-for="m in (isAdminSaas ? adminModules : rhModules)" :key="m.id" class="space-y-0.5">
          
          <GooeyTooltip
            block
            group="sidebar"
            placement="right"
            :title="m.title"
            :description="m.description"
            :icon="m.icon"
            :active="activeModule === m.id"
            :disabled="!isCollapsed">
            <button 
              type="button" 
              @click="select(m.id)"
              class="w-full h-11 flex items-center px-3.5 rounded-xl text-sm transition-all group cursor-pointer relative"
              :class="activeModule === m.id 
                ? 'bg-[#18181B] text-white font-semibold shadow-xs' 
                : 'text-charcoal-600 hover:text-charcoal-900 hover:bg-charcoal-100 font-medium'"
              :aria-label="m.title"
              :title="isCollapsed ? undefined : m.title">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i :class="['ph', m.icon, 'text-lg', activeModule === m.id ? 'text-white' : 'text-charcoal-400 group-hover:text-charcoal-700']"></i>
              </span>
              <span v-show="!isCollapsed" class="ml-3 text-sm truncate flex-1 text-left" :class="{ 'font-semibold': activeModule === m.id }">
                {{ m.shortLabel }}
              </span>
            </button>
          </GooeyTooltip>

        </div>

      </div>

      <!-- MARCA DE AGUA INFERIOR: by quodo -->
      <div v-show="!isCollapsed" class="px-4 py-3.5 border-t border-charcoal-100 flex items-center justify-center gap-1.5 select-none" title="by quodo">
        <span class="text-[10px] font-medium tracking-wide text-charcoal-900">by</span>
        <img src="/assets/quodo_label.png" alt="quodo" class="h-[15px] w-auto object-contain pointer-events-none" />
      </div>

    </aside>
  `
};
