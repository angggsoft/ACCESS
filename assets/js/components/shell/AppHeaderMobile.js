// Component: AppHeaderMobile
// Mobile (< 768px) & Tablet (768px..1179px) compact top bar with left ACCESS logo,
// centered module title, right user icon & off-canvas drawer trigger, and operative context bar.

import { ref, computed, onMounted, onUnmounted } from 'vue';
import { MODULES_NAV, ADMIN_MODULES_NAV, PERIOD_OPTIONS } from './navModules.js';
import { confirmDialog } from '../ModalConfirm.js';

export default {
  name: 'AppHeaderMobile',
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
    const activeSheet = ref(null); // null | 'context' | 'menu'

    const isAdminSaas = computed(() => props.user?.role_type === 'ADMIN_SAAS');
    const userInitials = computed(() => {
      const parts = (props.user?.name || 'RH').trim().split(/\s+/);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return (parts[0] || 'RH').slice(0, 2).toUpperCase();
    });

    const activeCompanyObj = computed(() => {
      return props.companies.find(c => Number(c.id) === Number(props.selectedCompanyId)) || props.companies[0] || null;
    });

    const activeCompanyBranches = computed(() => {
      return activeCompanyObj.value?.sucursales || [];
    });

    const activePeriodShort = computed(() => {
      const map = { hoy: 'Hoy', '7d': '7d', '14d': '14d', '30d': '30d', mes: 'Mes', all: 'Todo' };
      return map[props.period] || '14d';
    });

    const currentModule = computed(() => {
      const list = isAdminSaas.value ? ADMIN_MODULES_NAV : MODULES_NAV;
      return list.find(m => m.id === props.activeModule) || list[0];
    });

    function openSheet(name) {
      activeSheet.value = activeSheet.value === name ? null : name;
    }

    function closeSheet() {
      activeSheet.value = null;
    }

    function chooseCompany(comp, suc = null) {
      if (!suc && Number(comp.id) === Number(props.selectedCompanyId)) return;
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

    function selectPeriod(periodId) {
      emit('update:period', periodId);
    }

    function openCreateCompany(tab = 'empresas') {
      closeSheet();
      emit('open-companies', tab);
    }

    function triggerAction(actionType) {
      closeSheet();
      emit('quick-action', actionType);
    }

    function openConfig(section) {
      closeSheet();
      emit('open-config', section);
    }

    function goModule(modId) {
      closeSheet();
      emit('navigate', modId);
    }

    async function confirmLogout() {
      closeSheet();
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

    function handleKeydown(e) {
      if (e.key === 'Escape' && activeSheet.value) {
        closeSheet();
      }
    }

    onMounted(() => {
      window.addEventListener('keydown', handleKeydown);
    });

    onUnmounted(() => {
      window.removeEventListener('keydown', handleKeydown);
    });

    return {
      activeSheet,
      openSheet,
      closeSheet,
      isAdminSaas,
      userInitials,
      activeCompanyBranches,
      PERIOD_OPTIONS,
      activePeriodShort,
      currentModule,
      chooseCompany,
      chooseBranch,
      chooseAllBranches,
      selectPeriod,
      openCreateCompany,
      triggerAction,
      openConfig,
      goModule,
      confirmLogout
    };
  },
  template: `
    <div class="shrink-0 w-full z-40 select-none">
      <!-- TOP BAR MÓVIL: LOGO IZQUIERDA · TÍTULO CENTRADO · USUARIO Y HAMBURGUESA DERECHA -->
      <header class="relative h-14 sm:h-16 bg-white border-b border-charcoal-200 px-3 sm:px-5 flex items-center justify-between gap-2 shadow-[0_1px_3px_rgba(0,0,0,0.02)] w-full">

        <!-- IZQUIERDA: Logo ACCESS -->
        <button
          type="button"
          @click="!isAdminSaas && goModule('inicio')"
          aria-label="ACCESS Inicio"
          class="relative z-10 min-w-[44px] min-h-[44px] flex items-center justify-start gap-0.5 shrink-0 cursor-pointer focus:outline-none active:scale-95 transition-transform">
          <img
            src="/assets/access.svg"
            alt="ACCESS"
            class="h-6 w-6 sm:h-7 sm:w-7 object-contain shrink-0">
          <img
            src="/assets/access_ccess.svg"
            alt="ccess"
            class="hidden sm:block h-[17px] w-auto object-contain shrink-0">
        </button>

        <!-- CENTRO: Título del módulo centrado en la pantalla -->
        <div class="pointer-events-none absolute inset-0 flex items-center justify-center px-28 sm:px-36">
          <h1 class="text-sm sm:text-base font-bold text-charcoal-900 tracking-tight truncate text-center leading-tight">
            {{ currentModule.shortLabel || title }}
          </h1>
        </div>

        <!-- DERECHA: Icono de usuario (Phosphor) + Menú de hamburguesa -->
        <div class="relative z-10 flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            @click="openSheet('menu')"
            aria-label="Acciones y perfil de usuario"
            class="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl bg-offwhite hover:bg-charcoal-100 border border-charcoal-200/80 text-charcoal-900 flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0">
            <i class="ph ph-user text-xl"></i>
          </button>

          <button
            type="button"
            @click="$emit('toggle-sidebar')"
            aria-label="Abrir menú de navegación"
            class="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl bg-offwhite hover:bg-charcoal-100 border border-charcoal-200/80 text-charcoal-900 flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0">
            <i class="ph ph-list text-xl"></i>
          </button>
        </div>

      </header>

      <!-- PILL FLOTANTE DE CONTEXTO OPERATIVO (EMPRESA · SUCURSAL · PERIODO) -->
      <div v-if="!isAdminSaas" class="w-full px-3 sm:px-5 pt-2.5 pb-1 pointer-events-none">
        <button
          type="button"
          @click="openSheet('context')"
          aria-label="Cambiar empresa, sucursal o periodo"
          class="pointer-events-auto mx-auto max-w-md w-full min-h-[42px] px-3.5 py-1.5 rounded-full bg-white hover:bg-charcoal-50 border border-charcoal-200 shadow-[0_8px_24px_rgba(15,23,42,0.08),0_1px_3px_rgba(15,23,42,0.05)] flex items-center justify-between gap-2 text-xs text-charcoal-900 active:scale-[0.98] transition-all cursor-pointer">
          <span class="flex items-center gap-2 min-w-0">
            <i class="ph ph-buildings text-base text-charcoal-700 shrink-0"></i>
            <span class="font-bold truncate">{{ companyName || 'Sin empresa' }}</span>
            <span v-if="branchName" class="text-charcoal-500 truncate font-medium">· {{ branchName }}</span>
          </span>
          <span class="flex items-center gap-1.5 shrink-0">
            <span
              v-if="activeModule !== 'reportes'"
              class="px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 text-[10px] mono-code font-bold">
              {{ activePeriodShort }}
            </span>
            <i class="ph ph-caret-down text-[11px] text-charcoal-400"></i>
          </span>
        </button>
      </div>

      <!-- MODAL 1: CONTEXTO OPERATIVO (EMPRESA, SUCURSAL Y PERIODO) -->
      <Teleport to="body">
        <div
          v-if="activeSheet === 'context'"
          class="fixed inset-0 z-[70] bg-black/30 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 modal-backdrop-anim"
          @click.self="closeSheet">

          <div class="bg-white w-full max-w-lg rounded-3xl border border-charcoal-200 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] modal-card-anim">
            <div class="px-5 py-4 border-b border-charcoal-100 flex items-center justify-between shrink-0">
              <div>
                <h3 class="text-base font-bold text-charcoal-900 tracking-tight">Contexto Operativo</h3>
                <p class="text-[11px] text-charcoal-500">Selecciona empresa, sucursal y periodo</p>
              </div>
              <button
                type="button"
                @click="closeSheet"
                aria-label="Cerrar panel"
                class="w-11 h-11 rounded-full flex items-center justify-center text-charcoal-500 hover:text-charcoal-900 hover:bg-charcoal-100 transition-colors cursor-pointer">
                <i class="ph ph-x text-lg"></i>
              </button>
            </div>

            <div class="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <!-- Periodo -->
              <div v-if="activeModule !== 'reportes'" class="space-y-2">
                <div class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400">Periodo del Dashboard</div>
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    v-for="opt in PERIOD_OPTIONS"
                    :key="opt.id"
                    type="button"
                    @click="selectPeriod(opt.id); closeSheet()"
                    class="min-h-[44px] px-3 py-2 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="period === opt.id ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-offwhite hover:bg-charcoal-100 text-charcoal-800 border-charcoal-200'">
                    <span class="text-xs font-bold truncate">{{ opt.label }}</span>
                    <i v-if="period === opt.id" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                  </button>
                </div>
              </div>

              <!-- Empresas -->
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400">Empresas</span>
                  <button
                    type="button"
                    @click="openCreateCompany('empresas')"
                    class="text-xs font-bold text-charcoal-700 hover:text-black inline-flex items-center gap-1 cursor-pointer py-1 px-2">
                    <i class="ph ph-gear-six"></i>
                    <span>Gestionar</span>
                  </button>
                </div>

                <div v-if="companies.length === 0" class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 text-center space-y-2">
                  <p class="text-xs font-bold text-charcoal-800">Sin empresas configuradas</p>
                  <button
                    type="button"
                    @click="openCreateCompany('nueva_empresa')"
                    class="min-h-[44px] px-4 py-2 rounded-full bg-[#18181B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <i class="ph ph-plus-circle"></i>
                    <span>Crear empresa</span>
                  </button>
                </div>

                <div v-else class="space-y-1.5">
                  <button
                    v-for="comp in companies"
                    :key="comp.id"
                    type="button"
                    @click="chooseCompany(comp)"
                    class="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer"
                    :class="Number(comp.id) === Number(selectedCompanyId) ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                    <i class="ph ph-buildings text-base shrink-0" :class="Number(comp.id) === Number(selectedCompanyId) ? 'text-white' : 'text-charcoal-500'"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold leading-tight truncate">{{ comp.nombre }}</p>
                      <p class="text-[11px] mt-0.5 truncate" :class="Number(comp.id) === Number(selectedCompanyId) ? 'text-charcoal-300' : 'text-charcoal-400'">
                        {{ (comp.sucursales && comp.sucursales.length) ? comp.sucursales.length + ' sucursal(es)' : 'Sin sucursales' }}
                      </p>
                    </div>
                    <i v-if="Number(comp.id) === Number(selectedCompanyId)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                  </button>
                </div>
              </div>

              <!-- Sucursales -->
              <div v-if="companies.length > 0" class="space-y-2">
                <div class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400">Sucursal Activa</div>

                <div v-if="activeCompanyBranches.length === 0" class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 text-center space-y-2">
                  <p class="text-xs font-bold text-charcoal-800">Sin sucursales en esta empresa</p>
                  <button
                    type="button"
                    @click="openCreateCompany('agregar_sucursal')"
                    class="min-h-[44px] px-4 py-2 rounded-full bg-[#18181B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <i class="ph ph-plus-circle"></i>
                    <span>Agregar sucursal</span>
                  </button>
                </div>

                <div v-else class="space-y-1.5">
                  <button
                    v-if="activeCompanyBranches.length > 1"
                    type="button"
                    @click="chooseAllBranches(); closeSheet()"
                    class="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer"
                    :class="Number(selectedBranchId) === 0 ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                    <i class="ph ph-buildings text-base shrink-0" :class="Number(selectedBranchId) === 0 ? 'text-white' : 'text-charcoal-500'"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold leading-tight truncate">Todas las sucursales</p>
                      <p class="text-[11px] mt-0.5 truncate" :class="Number(selectedBranchId) === 0 ? 'text-charcoal-300' : 'text-charcoal-400'">Consolidado de toda la empresa</p>
                    </div>
                    <i v-if="Number(selectedBranchId) === 0" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                  </button>

                  <button
                    v-for="suc in activeCompanyBranches"
                    :key="suc.id"
                    type="button"
                    @click="chooseBranch(suc); closeSheet()"
                    class="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer"
                    :class="Number(suc.id) === Number(selectedBranchId) ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                    <i class="ph ph-map-pin text-base shrink-0" :class="Number(suc.id) === Number(selectedBranchId) ? 'text-white' : 'text-charcoal-500'"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold leading-tight truncate">{{ suc.nombre }}</p>
                      <p class="text-[11px] mt-0.5 truncate" :class="Number(suc.id) === Number(selectedBranchId) ? 'text-charcoal-300' : 'text-charcoal-400'">
                        {{ suc.ubicacion || suc.codigo || 'Sucursal' }}
                      </p>
                    </div>
                    <i v-if="Number(suc.id) === Number(selectedBranchId)" class="ph ph-check text-xs text-emerald-400 shrink-0"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Teleport>

      <!-- SHEET 2: ACCIONES RÁPIDAS DEL MÓDULO Y PERFIL -->
      <Teleport to="body">
        <div
          v-if="activeSheet === 'menu'"
          class="fixed inset-0 z-[70] bg-transparent flex items-end sm:items-center justify-center p-0 sm:p-6 modal-backdrop-anim"
          @click.self="closeSheet">

          <div class="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-charcoal-200 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] modal-card-anim">
            <div class="px-5 py-4 border-b border-charcoal-100 flex items-center justify-between gap-3 shrink-0">
              <div class="flex items-center gap-3 min-w-0">
                <span class="w-10 h-10 rounded-full bg-[#18181B] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {{ userInitials }}
                </span>
                <div class="min-w-0">
                  <p class="text-sm font-bold text-charcoal-900 truncate">{{ user.name }}</p>
                  <p class="text-[11px] text-charcoal-500 truncate">{{ user.role || 'Operador' }}</p>
                </div>
              </div>
              <button
                type="button"
                @click="closeSheet"
                aria-label="Cerrar menú"
                class="w-11 h-11 rounded-full flex items-center justify-center text-charcoal-500 hover:text-charcoal-900 hover:bg-charcoal-100 transition-colors cursor-pointer shrink-0">
                <i class="ph ph-x text-lg"></i>
              </button>
            </div>

            <div class="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <!-- Acciones rápidas del módulo actual -->
              <div v-if="currentModule.actions && currentModule.actions.length" class="space-y-1.5">
                <div class="px-1 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                  Acciones · {{ currentModule.shortLabel }}
                </div>
                <button
                  v-for="act in currentModule.actions"
                  :key="act.id"
                  type="button"
                  @click="triggerAction(act.type)"
                  class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl bg-offwhite hover:bg-charcoal-100 border border-charcoal-200/70 text-left flex items-center gap-3 transition-all cursor-pointer">
                  <i :class="['ph', act.icon, 'text-base text-charcoal-700 shrink-0']"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-charcoal-900 leading-tight truncate">{{ act.label }}</p>
                    <p v-if="act.subtitle" class="text-[11px] text-charcoal-400 truncate mt-0.5">{{ act.subtitle }}</p>
                  </div>
                  <i class="ph ph-arrow-right text-xs text-charcoal-400 shrink-0"></i>
                </button>
              </div>

              <!-- Cuenta y Configuración -->
              <div class="space-y-1.5">
                <div class="px-1 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                  Cuenta y Sistema
                </div>

                <template v-if="!isAdminSaas">
                  <button
                    type="button"
                    @click="openCreateCompany('invitar')"
                    class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl hover:bg-charcoal-50 text-left flex items-center gap-3 transition-all cursor-pointer">
                    <i class="ph ph-key text-base text-charcoal-500 shrink-0"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold text-charcoal-900 leading-tight">Clave Dinámica (5 min)</p>
                      <p class="text-[11px] text-charcoal-400 truncate mt-0.5">Invitar RH o unirse a otra empresa</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    @click="goModule('configuracion')"
                    class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl hover:bg-charcoal-50 text-left flex items-center gap-3 transition-all cursor-pointer">
                    <i class="ph ph-gear text-base text-charcoal-500 shrink-0"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold text-charcoal-900 leading-tight">Configuración del Sistema</p>
                      <p class="text-[11px] text-charcoal-400 truncate mt-0.5">Parámetros anti-rebote y correo</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    @click="openConfig('perfil')"
                    class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl hover:bg-charcoal-50 text-left flex items-center gap-3 transition-all cursor-pointer">
                    <i class="ph ph-user-gear text-base text-charcoal-500 shrink-0"></i>
                    <div class="min-w-0 flex-1">
                      <p class="text-xs font-bold text-charcoal-900 leading-tight">Mi Perfil y Suscripción</p>
                      <p class="text-[11px] text-charcoal-400 truncate mt-0.5">Vigencia y datos del operador</p>
                    </div>
                  </button>
                </template>

                <button
                  v-else
                  type="button"
                  @click="openConfig('perfil')"
                  class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl hover:bg-charcoal-50 text-left flex items-center gap-3 transition-all cursor-pointer">
                  <i class="ph ph-user-gear text-base text-charcoal-500 shrink-0"></i>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-bold text-charcoal-900 leading-tight">Mi Cuenta Admin</p>
                    <p class="text-[11px] text-charcoal-400 truncate mt-0.5">Correo, usuario y contraseña</p>
                  </div>
                </button>
              </div>

              <div class="pt-2 border-t border-charcoal-100">
                <button
                  type="button"
                  @click="confirmLogout"
                  class="w-full min-h-[44px] px-3 py-2.5 rounded-2xl text-left text-rose-600 hover:bg-rose-50 flex items-center gap-3 text-xs font-bold transition-colors cursor-pointer">
                  <i class="ph ph-sign-out text-base text-rose-600 shrink-0"></i>
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </Teleport>
    </div>
  `
};
