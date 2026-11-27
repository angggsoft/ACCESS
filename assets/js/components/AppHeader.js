// Component: AppHeader
// Desktop top bar with sidebar toggle, single-line Dynamic Island status pill, Multi-Company/Branch switcher, dynamic module Actions dropdown, and user profile popover

import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { MODULES_NAV, ADMIN_MODULES_NAV } from './AppSidebar.js';
import GooeyTooltip from './GooeyTooltip.js';
import MorphDropdown from './MorphDropdown.js';
import { confirmDialog } from './ModalConfirm.js';

export default {
  name: 'AppHeader',
  components: {
    GooeyTooltip,
    MorphDropdown
  },
  props: {
    title: { type: String, default: 'Inicio' },
    activeModule: { type: String, default: 'inicio' },
    moduleIcon: { type: String, default: 'ph-house' },
    user: {
      type: Object,
      default: () => ({
        name: 'Operador RH',
        role: 'Director de RH y Operaciones',
        role_type: 'CLIENTE_RH',
        avatar: 'RH'
      })
    },
    companyName: { type: String, default: '' },
    branchName: { type: String, default: '' },
    companies: { type: Array, default: () => [] },
    selectedCompanyId: { type: [Number, String, null], default: null },
    period: { type: String, default: '14d' },
    liveCount: { type: Number, default: 0 },
    branches: { type: Array, default: () => [] },
    selectedBranchId: { type: [Number, String, null], default: null },
    activity: { type: Object, default: null },
    isSyncing: { type: Boolean, default: false },
    branchIp: { type: String, default: '' },
    isSidebarCollapsed: { type: Boolean, default: false }
  },
  emits: ['toggle-sidebar', 'open-config', 'open-companies', 'select-company', 'navigate', 'select-branch', 'quick-action', 'update:period'],
  setup(props, { emit }) {
    const openStates = ref({
      company: false,
      branch: false,
      period: false,
      actions: false,
      menu: false
    });

    const activeCompanyObj = computed(() => {
      return props.companies.find(c => Number(c.id) === Number(props.selectedCompanyId)) || props.companies[0] || null;
    });

    const activeCompanyBranches = computed(() => {
      return activeCompanyObj.value?.sucursales || [];
    });

    const PERIOD_OPTIONS = [
      { id: 'hoy', label: 'Hoy', subtitle: 'Solo registros de hoy' },
      { id: '7d', label: 'Últimos 7 días', subtitle: 'Semana reciente' },
      { id: '14d', label: 'Últimos 14 días', subtitle: 'Quincena operativa' },
      { id: '30d', label: 'Últimos 30 días', subtitle: 'Último mes' },
      { id: 'mes', label: 'Este mes', subtitle: 'Mes calendario actual' },
      { id: 'all', label: 'Todo el historial', subtitle: 'Sin límite de fecha' }
    ];

    const activePeriodLabel = computed(() => {
      return (PERIOD_OPTIONS.find(p => p.id === props.period) || PERIOD_OPTIONS[2]).label;
    });

    const measureRef = ref(null);
    const pillWidth = ref(180);
    let resizeObserver = null;

    const isAdminSaas = computed(() => props.user?.role_type === 'ADMIN_SAAS');
    const userFirstName = computed(() => ((props.user?.name || '').trim().split(/\s+/)[0]) || 'Usuario');

    const currentModule = computed(() => {
      const list = isAdminSaas.value ? ADMIN_MODULES_NAV : MODULES_NAV;
      return list.find(m => m.id === props.activeModule) || list[0];
    });

    const liveActivity = computed(() => {
      if (props.activity) return props.activity;
      if (props.isSyncing) {
        return {
          id: 'sync',
          type: 'sync',
          title: 'Actualizando datos…',
          method: '',
          badge: ''
        };
      }
      return null;
    });

    const isMorphing = ref(false);
    let morphTimer = null;

    function triggerMorph() {
      isMorphing.value = true;
      if (morphTimer) clearTimeout(morphTimer);
      morphTimer = setTimeout(() => {
        isMorphing.value = false;
      }, 540);
    }

    function onIslandClick() {
      triggerMorph();
      if (liveActivity.value && liveActivity.value.type === 'unnamed' && liveActivity.value.empNo) {
        emit('quick-action', 'edit-unnamed:' + liveActivity.value.empNo);
        return;
      }
      if (!isAdminSaas.value) {
        emit('quick-action', 'refresh');
      }
    }

    function measurePillWidth() {
      const el = measureRef.value;
      if (!el) return;
      const contentW = Math.ceil(el.getBoundingClientRect().width);
      pillWidth.value = Math.min(Math.max(contentW + 48, 140), 760);
    }

    function chooseCompany(comp, suc = null) {
      if (!suc && Number(comp.id) === Number(props.selectedCompanyId)) {
        return;
      }
      const hasMulti = (comp.sucursales || []).length > 1;
      const defaultBranchId = hasMulti ? 0 : (comp.sucursales?.[0]?.id ?? null);
      emit('select-company', {
        empresaId: comp.id,
        sucursalId: suc ? suc.id : defaultBranchId
      });
    }

    function chooseBranch(suc) {
      if (!activeCompanyObj.value) return;
      emit('select-company', {
        empresaId: activeCompanyObj.value.id,
        sucursalId: suc.id
      });
    }

    function chooseAllBranches() {
      if (!activeCompanyObj.value) return;
      emit('select-company', {
        empresaId: activeCompanyObj.value.id,
        sucursalId: 0
      });
    }

    function openCreateCompany(tab = 'crear') {
      emit('open-companies', tab);
    }

    function selectPeriod(periodId) {
      emit('update:period', periodId);
    }

    function triggerAction(actionType) {
      emit('quick-action', actionType);
    }

    function openConfig(section) {
      emit('open-config', section);
    }

    async function confirmLogout() {
      const ok = await confirmDialog({
        title: '¿Cerrar sesión?',
        message: 'Se cerrará tu sesión actual en ACCESS.',
        detail: 'Deberás volver a iniciar sesión para continuar administrando el sistema.',
        variant: 'danger',
        confirmLabel: 'Cerrar sesión',
        cancelLabel: 'Cancelar'
      });
      if (ok) {
        window.location.href = '/logout';
      }
    }

    onMounted(() => {
      measurePillWidth();
      if (typeof ResizeObserver !== 'undefined' && measureRef.value) {
        resizeObserver = new ResizeObserver(measurePillWidth);
        resizeObserver.observe(measureRef.value);
      }
    });

    watch([() => props.activeModule, () => props.title, liveActivity], () => {
      if (props.activeModule === 'reportes') {
        openStates.value.period = false;
      }
      triggerMorph();
      nextTick(measurePillWidth);
    });

    const isLogoBouncing = ref(false);
    let logoBounceTimer = null;

    watch(() => props.isSidebarCollapsed, (collapsed, prevCollapsed) => {
      if (logoBounceTimer) {
        clearTimeout(logoBounceTimer);
        logoBounceTimer = null;
      }
      if (collapsed && !prevCollapsed) {
        isLogoBouncing.value = false;
        nextTick(() => {
          isLogoBouncing.value = true;
          logoBounceTimer = setTimeout(() => {
            isLogoBouncing.value = false;
            logoBounceTimer = null;
          }, 520);
        });
      } else {
        isLogoBouncing.value = false;
      }
    });

    const isLeftDropdownOpen = computed(() => openStates.value.company || openStates.value.branch);
    const isRightDropdownOpen = computed(() => openStates.value.period || openStates.value.actions || openStates.value.menu);
    const isAnyDropdownOpen = computed(() => isLeftDropdownOpen.value || isRightDropdownOpen.value);

    onUnmounted(() => {
      if (resizeObserver) resizeObserver.disconnect();
      if (morphTimer) clearTimeout(morphTimer);
      if (logoBounceTimer) clearTimeout(logoBounceTimer);
    });

    return {
      props,
      isAdminSaas,
      userFirstName,
      openStates,
      isLeftDropdownOpen,
      isRightDropdownOpen,
      activeCompanyBranches,
      chooseCompany,
      chooseBranch,
      chooseAllBranches,
      openCreateCompany,
      PERIOD_OPTIONS,
      activePeriodLabel,
      selectPeriod,
      triggerAction,
      currentModule,
      measureRef,
      pillWidth,
      liveActivity,
      isMorphing,
      isLogoBouncing,
      isAnyDropdownOpen,
      onIslandClick,
      openConfig,
      confirmLogout
    };
  },
  template: `
    <header class="h-16 shrink-0 bg-white border-b border-charcoal-200 pr-6 flex items-center justify-between relative z-50 shadow-[0_1px_3px_rgba(0,0,0,0.02)] w-full">
      
      <!-- LEFT: Logo (Sidebar toggle) + Selector de Empresas en Inicio -->
      <div class="flex items-center gap-3 relative" :class="isLeftDropdownOpen ? 'z-50' : 'z-10'">
        <GooeyTooltip
          placement="bottom"
          group="header"
          :title="isSidebarCollapsed ? 'Desplegar menú lateral' : 'Ocultar menú lateral'"
          :description="isSidebarCollapsed ? 'Muestra los nombres completos de cada módulo.' : 'Contrae el menú para ganar espacio de trabajo.'"
          :icon="isSidebarCollapsed ? 'ph-sidebar-simple' : 'ph-caret-left'"
          :disabled="isAnyDropdownOpen">
          <button
            type="button"
            @click="$emit('toggle-sidebar')"
            :aria-label="isSidebarCollapsed ? 'Desplegar menú lateral' : 'Ocultar menú lateral'"
            class="h-16 flex items-center justify-center cursor-pointer group focus:outline-none sidebar-transition shrink-0 overflow-hidden"
            :class="isSidebarCollapsed ? 'w-16' : 'w-64'">
            <span class="flex items-center justify-center transition-transform duration-300 group-hover:scale-110" style="transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);">
              <img
                src="/assets/access.svg"
                alt="A"
                class="h-6 w-6 object-contain shrink-0"
                :class="{ 'sidebar-logo-bounce': isLogoBouncing }">
              <img
                v-if="!isSidebarCollapsed"
                src="/assets/access_ccess.svg"
                alt="ccess"
                class="h-[21px] w-auto object-contain shrink-0 ml-[2px]">
            </span>
          </button>
        </GooeyTooltip>

        <!-- DROPDOWN SELECTOR DE EMPRESA Y SUCURSAL (Todos los módulos para CLIENTE_RH) -->
        <div v-if="!isAdminSaas" class="flex items-center gap-2">
          <MorphDropdown
            align="left"
            :expandedWidth="288"
            ariaLabel="Seleccionar empresa"
            @open-change="v => openStates.company = v">
            <template #trigger="{ isOpen }">
              <span class="flex items-center gap-2.5 min-w-0">
                <i class="ph ph-buildings text-sm shrink-0" :class="companies.length === 0 ? 'text-charcoal-400' : 'text-charcoal-700'"></i>
                <span
                  v-if="companies.length === 0"
                  class="font-medium text-charcoal-400 whitespace-nowrap">
                  Sin empresas configuradas
                </span>
                <span
                  v-else
                  class="font-bold text-charcoal-900 tracking-tight whitespace-nowrap truncate"
                  :class="isOpen ? '' : 'max-w-[180px]'">
                  {{ companyName }}
                </span>
              </span>
              <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-300 shrink-0" :class="{ 'rotate-180': isOpen }"></i>
            </template>

            <template #default="{ close }">
              <!-- Estado Vacío -->
              <div v-if="companies.length === 0" class="py-6 px-3 flex flex-col items-center justify-center text-center">
                <i class="ph ph-buildings text-3xl text-charcoal-300 mb-2"></i>
                <p class="text-xs font-bold text-charcoal-800">Sin empresas configuradas</p>
                <p class="text-[11px] text-charcoal-400 mt-1">
                  Crea una empresa para gestionar sus sucursales y relojes.
                </p>
                <button
                  type="button"
                  @click="close(); openCreateCompany('nueva_empresa')"
                  class="mt-3 px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer">
                  <i class="ph ph-plus-circle"></i>
                  <span>Crear empresa</span>
                </button>
              </div>

              <!-- Lista de Empresas -->
              <div v-else class="space-y-1 max-h-72 overflow-y-auto">
                <button
                  v-for="comp in companies"
                  :key="comp.id"
                  type="button"
                  @click="close(); chooseCompany(comp)"
                  class="w-full px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-all cursor-pointer group"
                  :class="Number(comp.id) === Number(selectedCompanyId) ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                  <i class="ph ph-buildings text-base shrink-0 transition-colors"
                     :class="Number(comp.id) === Number(selectedCompanyId) ? 'text-white' : 'text-charcoal-500 group-hover:text-charcoal-900'"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold leading-tight truncate">{{ comp.nombre }}</p>
                    <p class="text-[11px] mt-0.5 truncate font-medium"
                       :class="Number(comp.id) === Number(selectedCompanyId) ? 'text-charcoal-300' : 'text-charcoal-400'">
                      {{ (comp.sucursales && comp.sucursales.length) ? comp.sucursales.length + ' sucursal(es)' : 'Sin sucursales' }}
                    </p>
                  </div>
                  <i v-if="Number(comp.id) === Number(selectedCompanyId)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                </button>

                <div class="border-t border-charcoal-100 my-1"></div>

                <button
                  type="button"
                  @click="close(); openCreateCompany('empresas')"
                  class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group text-charcoal-700">
                  <i class="ph ph-gear-six text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors"></i>
                  <span class="text-xs font-bold leading-tight">Gestionar o crear empresa</span>
                </button>
              </div>
            </template>
          </MorphDropdown>

          <!-- SELECTOR DE SUCURSAL (Oculto si no hay empresas configuradas) -->
          <MorphDropdown
            v-if="companies.length > 0"
            align="left"
            :expandedWidth="288"
            ariaLabel="Seleccionar sucursal"
            @open-change="v => openStates.branch = v">
            <template #trigger="{ isOpen }">
              <span class="flex items-center gap-2 min-w-0">
                <i class="ph ph-map-pin text-sm shrink-0" :class="activeCompanyBranches.length === 0 ? 'text-charcoal-400' : 'text-charcoal-600'"></i>
                <span
                  v-if="activeCompanyBranches.length === 0"
                  class="font-medium text-charcoal-400 whitespace-nowrap">
                  Sin sucursales
                </span>
                <span
                  v-else
                  class="font-semibold text-charcoal-800 tracking-tight whitespace-nowrap truncate"
                  :class="isOpen ? '' : 'max-w-[170px]'">
                  {{ branchName }}
                </span>
              </span>
              <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-300 shrink-0" :class="{ 'rotate-180': isOpen }"></i>
            </template>

            <template #default="{ close }">
              <!-- Estado Vacío de Sucursales -->
              <div v-if="activeCompanyBranches.length === 0" class="py-6 px-3 flex flex-col items-center justify-center text-center">
                <i class="ph ph-map-pin text-3xl text-charcoal-300 mb-2"></i>
                <p class="text-xs font-bold text-charcoal-800">Sin sucursales configuradas</p>
                <p class="text-[11px] text-charcoal-400 mt-1">
                  Crea una sucursal para asociar tus relojes.
                </p>
                <button
                  type="button"
                  @click="close(); openCreateCompany('agregar_sucursal')"
                  class="mt-3 px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer">
                  <i class="ph ph-plus-circle"></i>
                  <span>Agregar sucursal</span>
                </button>
              </div>

              <!-- Lista de Sucursales -->
              <div v-else class="space-y-1 max-h-64 overflow-y-auto">
                <button
                  v-if="activeCompanyBranches.length > 1"
                  type="button"
                  @click="close(); chooseAllBranches()"
                  class="w-full px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-all cursor-pointer group"
                  :class="Number(selectedBranchId) === 0 ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                  <i class="ph ph-buildings text-base shrink-0 transition-colors"
                     :class="Number(selectedBranchId) === 0 ? 'text-white' : 'text-charcoal-500 group-hover:text-charcoal-900'"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold leading-tight truncate">Todas las sucursales</p>
                    <p class="text-[11px] mt-0.5 truncate font-medium"
                       :class="Number(selectedBranchId) === 0 ? 'text-charcoal-300' : 'text-charcoal-400'">
                      Consolidado de toda la empresa
                    </p>
                  </div>
                  <i v-if="Number(selectedBranchId) === 0" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                </button>

                <button
                  v-for="suc in activeCompanyBranches"
                  :key="suc.id"
                  type="button"
                  @click="close(); chooseBranch(suc)"
                  class="w-full px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-all cursor-pointer group"
                  :class="Number(suc.id) === Number(selectedBranchId) ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                  <i class="ph ph-map-pin text-base shrink-0 transition-colors"
                     :class="Number(suc.id) === Number(selectedBranchId) ? 'text-white' : 'text-charcoal-500 group-hover:text-charcoal-900'"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold leading-tight truncate">{{ suc.nombre }}</p>
                    <p class="text-[11px] mt-0.5 truncate font-medium"
                       :class="Number(suc.id) === Number(selectedBranchId) ? 'text-charcoal-300' : 'text-charcoal-400'">
                      {{ suc.ubicacion || suc.codigo || 'Sucursal' }}
                    </p>
                  </div>
                  <i v-if="Number(suc.id) === Number(selectedBranchId)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                </button>
              </div>
            </template>
          </MorphDropdown>
        </div>
      </div>

      <!-- CENTER: DYNAMIC ISLAND (iOS Authentic Spring Status Capsule) -->
      <div class="absolute inset-0 flex items-center justify-center pointer-events-none z-40">
        <span
          ref="measureRef"
          aria-hidden="true"
          class="fixed invisible pointer-events-none inline-flex items-center gap-2.5 whitespace-nowrap"
          style="left:-9999px; top:0;">
          <template v-if="liveActivity && liveActivity.type === 'sync'">
            <span class="w-3.5 h-3.5 shrink-0"></span>
            <span class="text-xs font-semibold tracking-tight">{{ liveActivity.title }}</span>
          </template>
          <template v-else-if="liveActivity">
            <span v-if="liveActivity.clock" class="text-[10px] mono-code px-2.5 py-0.5">{{ liveActivity.clock }}</span>
            <span v-else class="w-2 h-2 shrink-0"></span>
            <span class="text-xs font-bold tracking-tight">{{ liveActivity.title }}</span>
            <span v-if="liveActivity.method" class="text-[10px] mono-code">{{ liveActivity.method }}</span>
            <span v-if="liveActivity.badge" class="text-[9px] mono-code font-bold px-2 py-0.5">{{ liveActivity.badge }}</span>
          </template>
          <template v-else>
            <span class="w-1.5 h-1.5 shrink-0"></span>
            <span class="text-xs font-semibold tracking-tight">{{ title }}</span>
          </template>
        </span>

        <div
          class="dynamic-island relative flex items-center justify-center select-none text-white pointer-events-auto"
          :class="{ 'is-activity': !!liveActivity, 'is-morphing': isMorphing }"
          :style="{ width: pillWidth + 'px' }"
          @click="onIslandClick">

          <Transition name="island-swap">
            <div
              v-if="liveActivity && liveActivity.type === 'sync'"
              key="state-sync"
              class="flex items-center justify-center gap-2.5 px-4 whitespace-nowrap">
              <span class="w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-white animate-spin shrink-0"></span>
              <span class="text-xs font-medium text-white tracking-tight">{{ liveActivity.title }}</span>
            </div>

            <div
              v-else-if="liveActivity"
              :key="'state-evt-' + liveActivity.id"
              class="flex items-center justify-center gap-2.5 px-4 whitespace-nowrap">
              <span
                v-if="liveActivity.clock"
                class="text-[10px] mono-code text-white/90 bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-full shrink-0 flex items-center gap-1.5 shadow-2xs">
                <span
                  class="w-1.5 h-1.5 rounded-full shrink-0"
                  :class="(liveActivity.type === 'rebote' || liveActivity.type === 'unnamed') ? 'bg-amber-400' : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]'"></span>
                <span>{{ liveActivity.clock }}</span>
              </span>
              <span
                v-else
                class="w-2 h-2 rounded-full shrink-0"
                :class="(liveActivity.type === 'rebote' || liveActivity.type === 'unnamed') ? 'bg-amber-400' : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.7)]'"></span>

              <span class="text-xs font-bold text-white tracking-tight shrink-0">{{ liveActivity.title }}</span>
              <span v-if="liveActivity.method" class="text-[10px] mono-code text-white/50 shrink-0">· {{ liveActivity.method }}</span>

              <span
                v-if="liveActivity.badge"
                class="text-[9px] mono-code font-bold px-2 py-0.5 rounded-full shrink-0"
                :class="(liveActivity.type === 'rebote' || liveActivity.type === 'unnamed') ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30' : 'bg-white text-charcoal-950'">
                {{ liveActivity.badge }}
              </span>
            </div>

            <div
              v-else
              :key="'state-idle-' + title"
              class="flex items-center justify-center gap-2 px-4 whitespace-nowrap">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)] shrink-0 animate-pulse"></span>
              <h1 class="text-xs font-semibold text-white tracking-tight">{{ title }}</h1>
            </div>
          </Transition>
        </div>
      </div>

      <!-- RIGHT: Selector de Periodo + Dynamic Actions Dropdown + User Avatar -->
      <div class="flex items-center gap-2.5 relative" :class="isRightDropdownOpen ? 'z-50' : 'z-10'">

        <!-- SELECTOR DE PERIODO (Solo para CLIENTE_RH y fuera de Reportes) -->
        <MorphDropdown
          v-if="!isAdminSaas && activeModule !== 'reportes'"
          align="right"
          :expandedWidth="256"
          ariaLabel="Filtrar periodo del dashboard"
          @open-change="v => openStates.period = v">
          <template #trigger="{ isOpen }">
            <span class="flex items-center gap-2 min-w-0">
              <i class="ph ph-calendar-blank text-sm text-charcoal-600 shrink-0"></i>
              <span class="font-bold text-charcoal-900 tracking-tight whitespace-nowrap">{{ activePeriodLabel }}</span>
            </span>
            <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-300 shrink-0" :class="{ 'rotate-180': isOpen }"></i>
          </template>

          <template #default="{ close }">
            <div class="space-y-1">
              <button
                v-for="opt in PERIOD_OPTIONS"
                :key="opt.id"
                type="button"
                @click="close(); selectPeriod(opt.id)"
                class="w-full px-3 py-2.5 rounded-xl text-left flex items-center gap-3 transition-all cursor-pointer group"
                :class="period === opt.id ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                <i class="ph ph-calendar-blank text-base shrink-0 transition-colors"
                   :class="period === opt.id ? 'text-white' : 'text-charcoal-500 group-hover:text-charcoal-900'"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold leading-tight">{{ opt.label }}</p>
                  <p class="text-[11px] mt-0.5 font-medium" :class="period === opt.id ? 'text-charcoal-300' : 'text-charcoal-400'">{{ opt.subtitle }}</p>
                </div>
                <i v-if="period === opt.id" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
              </button>
            </div>
          </template>
        </MorphDropdown>

        <!-- DYNAMIC MODULE ACTIONS DROPDOWN -->
        <GooeyTooltip
          v-if="currentModule.actions && currentModule.actions.length"
          placement="bottom"
          group="header"
          title="Acciones rápidas"
          :description="'Atajos disponibles para ' + currentModule.shortLabel + '.'"
          icon="ph-sliders-horizontal"
          :disabled="isAnyDropdownOpen">
          <MorphDropdown
            align="right"
            :expandedWidth="288"
            triggerClass="h-10 px-4"
            ariaLabel="Acciones del módulo"
            @open-change="v => openStates.actions = v">
            <template #trigger="{ isOpen }">
              <span class="flex items-center gap-2 min-w-0">
                <i class="ph ph-sliders-horizontal text-sm text-charcoal-600 shrink-0"></i>
                <span class="font-bold text-charcoal-900 tracking-tight">Acciones</span>
              </span>
              <i class="ph ph-caret-down text-[10px] text-charcoal-400 transition-transform duration-300 shrink-0" :class="{ 'rotate-180': isOpen }"></i>
            </template>

            <template #default="{ close }">
              <div class="space-y-1">
                <button
                  v-for="act in currentModule.actions"
                  :key="act.id"
                  type="button"
                  @click="close(); triggerAction(act.type)"
                  class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group">
                  <i :class="['ph', act.icon, 'text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors']"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-charcoal-900 group-hover:text-black leading-tight truncate tracking-tight">{{ act.label }}</p>
                    <p v-if="act.subtitle" class="text-[11px] text-charcoal-400 truncate mt-0.5 font-medium">{{ act.subtitle }}</p>
                  </div>
                  <i class="ph ph-arrow-right text-xs text-charcoal-300 group-hover:text-charcoal-900 group-hover:translate-x-0.5 transition-all shrink-0"></i>
                </button>
              </div>
            </template>
          </MorphDropdown>
        </GooeyTooltip>

        <MorphDropdown
          align="right"
          :expandedWidth="288"
          closedClass="rounded-[20px] bg-charcoal-50/75 hover:bg-charcoal-100 border border-charcoal-200/80 hover:border-charcoal-300 shadow-2xs"
          openClass="rounded-2xl bg-white border border-charcoal-200 shadow-2xl"
          triggerClass="h-10 pl-4 pr-3"
          bodyClass="p-2 pb-2.5"
          ariaLabel="Perfil y configuración de usuario"
          @open-change="v => openStates.menu = v">
          <template #trigger="{ isOpen }">
            <Transition name="morph-label-swap" mode="out-in">
              <span v-if="!isOpen" key="u-short" class="text-sm font-medium text-charcoal-700 truncate max-w-[10rem]">
                Hola, <i class="font-semibold text-charcoal-900">{{ userFirstName }}</i>
              </span>
              <span v-else key="u-full" class="text-sm font-medium text-charcoal-700 truncate">
                Hola, <i class="font-semibold text-charcoal-900">{{ user.name }}</i>
              </span>
            </Transition>
            <i class="ph ph-caret-down text-xs text-charcoal-400 transition-transform duration-300 shrink-0" :class="{ 'rotate-180': isOpen }"></i>
          </template>

          <template #default="{ close }">
            <div v-if="!isAdminSaas" class="space-y-1">
              <button 
                type="button" 
                @click="close(); $emit('open-companies', 'invitar')"
                class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group">
                <i class="ph ph-key text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold text-charcoal-900 group-hover:text-black leading-tight truncate tracking-tight">Clave Dinámica (5 min)</p>
                  <p class="text-[11px] text-charcoal-400 truncate mt-0.5 font-medium">Invitar RH o unirse a otra empresa</p>
                </div>
              </button>

              <button 
                type="button" 
                @click="close(); $emit('navigate', 'configuracion')"
                class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group">
                <i class="ph ph-gear text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold text-charcoal-900 group-hover:text-black leading-tight truncate tracking-tight">Configuración del Sistema</p>
                  <p class="text-[11px] text-charcoal-400 truncate mt-0.5 font-medium">Parámetros anti-rebote y correo</p>
                </div>
              </button>

              <button 
                type="button" 
                @click="close(); openConfig('perfil')"
                class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group">
                <i class="ph ph-user-gear text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold text-charcoal-900 group-hover:text-black leading-tight truncate tracking-tight">Mi Perfil y Suscripción</p>
                  <p class="text-[11px] text-charcoal-400 truncate mt-0.5 font-medium">Vigencia y datos del operador</p>
                </div>
              </button>
            </div>

            <div v-else class="space-y-1">
              <button 
                type="button" 
                @click="close(); openConfig('perfil')"
                class="w-full px-3 py-2.5 rounded-xl text-left hover:bg-charcoal-50 flex items-center gap-3 transition-all cursor-pointer group">
                <i class="ph ph-user-gear text-base text-charcoal-500 group-hover:text-charcoal-900 shrink-0 transition-colors"></i>
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-bold text-charcoal-900 group-hover:text-black leading-tight truncate tracking-tight">Mi Cuenta Admin</p>
                  <p class="text-[11px] text-charcoal-400 truncate mt-0.5 font-medium">Correo, usuario y contraseña</p>
                </div>
              </button>
            </div>

            <div class="pt-1.5 mt-1.5 border-t border-charcoal-100">
              <button 
                type="button"
                @click="close(); confirmLogout()"
                class="w-full px-3 py-2.5 rounded-xl text-left text-rose-600 hover:bg-rose-50 flex items-center gap-3 text-xs font-bold transition-colors cursor-pointer">
                <i class="ph ph-sign-out text-base text-rose-600 shrink-0"></i>
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </template>
        </MorphDropdown>
      </div>

    </header>
  `
};
