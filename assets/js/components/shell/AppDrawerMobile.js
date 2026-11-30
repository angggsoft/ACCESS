// Component: AppDrawerMobile
// Off-canvas navigation drawer for mobile (< 768px) and tablet (768px..1179px)

import { computed, onMounted, onUnmounted } from 'vue';
import { MODULES_NAV, ADMIN_MODULES_NAV } from './navModules.js';
import { confirmDialog } from '../ModalConfirm.js';

export default {
  name: 'AppDrawerMobile',
  props: {
    isOpen: { type: Boolean, default: false },
    activeModule: { type: String, default: 'inicio' },
    isAdminSaas: { type: Boolean, default: false },
    companyName: { type: String, default: 'Mi Empresa' },
    branchName: { type: String, default: 'Sucursal Principal' }
  },
  emits: ['close', 'select-module', 'quick-action'],
  setup(props, { emit }) {
    const modules = computed(() => (props.isAdminSaas ? ADMIN_MODULES_NAV : MODULES_NAV));

    function select(id) {
      emit('select-module', id);
      emit('close');
    }

    async function confirmLogout() {
      emit('close');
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
      if (e.key === 'Escape' && props.isOpen) {
        emit('close');
      }
    }

    onMounted(() => window.addEventListener('keydown', handleKeydown));
    onUnmounted(() => window.removeEventListener('keydown', handleKeydown));

    return {
      modules,
      select,
      confirmLogout
    };
  },
  template: `
    <Teleport to="body">
      <div
        v-if="isOpen"
        class="fixed inset-0 z-[60] flex select-none">
        <!-- Backdrop transparente alineado al estilo desktop -->
        <div
          class="fixed inset-0 bg-transparent modal-backdrop-anim"
          @click="$emit('close')">
        </div>

        <!-- Drawer lateral (ancho completo en teléfonos como Apple, lateral en tablet) -->
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          class="fixed inset-y-0 right-0 z-[61] w-full max-w-full md:w-72 md:max-w-[85vw] bg-white md:border-l md:border-charcoal-200 md:shadow-2xl flex flex-col justify-between pb-[env(safe-area-inset-bottom)] drawer-slide-in">

          <!-- Cabecera Drawer -->
          <div class="px-4 sm:px-5 h-14 sm:h-16 border-b border-charcoal-100 flex items-center justify-between gap-2 shrink-0">
            <div class="flex items-center gap-0.5 min-w-0">
              <img src="/assets/access.svg" alt="A" class="h-6 w-6 object-contain shrink-0">
              <img src="/assets/access_ccess.svg" alt="ccess" class="h-[20px] w-auto object-contain shrink-0">
            </div>
            <button
              type="button"
              @click="$emit('close')"
              aria-label="Cerrar menú"
              class="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center text-charcoal-500 hover:text-charcoal-900 hover:bg-charcoal-100 transition-colors cursor-pointer shrink-0">
              <i class="ph ph-x text-lg"></i>
            </button>
          </div>

          <!-- Contexto activo -->
          <div v-if="!isAdminSaas" class="px-4 py-3 border-b border-charcoal-100 bg-offwhite/80 shrink-0">
            <div class="flex items-center gap-2 text-xs font-bold text-charcoal-900 truncate">
              <i class="ph ph-buildings text-sm text-charcoal-500 shrink-0"></i>
              <span class="truncate">{{ companyName || 'Sin empresa' }}</span>
            </div>
            <div class="flex items-center gap-2 text-[11px] text-charcoal-500 mt-0.5 truncate">
              <i class="ph ph-map-pin text-xs text-charcoal-400 shrink-0"></i>
              <span class="truncate">{{ branchName || 'Sin sucursal' }}</span>
            </div>
          </div>

          <!-- Lista de Módulos (targets >= 44px) -->
          <nav class="p-3 sm:p-4 space-y-1.5 overflow-y-auto flex-1">
            <div class="px-4 py-1.5 text-[11px] font-bold text-charcoal-400 uppercase tracking-wider">
              {{ isAdminSaas ? 'Consola SaaS' : 'Módulos ACCESS' }}
            </div>

            <button
              v-for="m in modules"
              :key="m.id"
              type="button"
              @click="select(m.id)"
              class="w-full min-h-[48px] py-3 px-4 rounded-2xl text-base md:text-[15px] transition-all flex items-center gap-3.5 cursor-pointer"
              :class="activeModule === m.id
                ? 'bg-[#18181B] text-white font-semibold shadow-xs'
                : 'text-charcoal-700 hover:text-charcoal-900 hover:bg-charcoal-100 font-medium'">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i :class="['ph', m.icon, 'text-xl', activeModule === m.id ? 'text-white' : 'text-charcoal-400']"></i>
              </span>
              <span class="truncate flex-1 text-left">{{ m.shortLabel }}</span>
              <i v-if="activeModule === m.id" class="ph ph-check text-sm text-emerald-400 shrink-0"></i>
            </button>
          </nav>

          <!-- Cerrar sesión -->
          <div class="px-3 sm:px-4 py-2.5 border-t border-charcoal-100 shrink-0">
            <button
              type="button"
              @click="confirmLogout"
              class="w-full min-h-[48px] py-3 px-4 rounded-2xl text-left text-rose-600 hover:bg-rose-50 active:scale-[0.99] flex items-center gap-3.5 text-base md:text-[15px] font-bold transition-all cursor-pointer">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i class="ph ph-sign-out text-xl text-rose-600"></i>
              </span>
              <span>Cerrar Sesión</span>
            </button>
          </div>

          <!-- Marca de agua inferior -->
          <div class="px-4 py-3.5 border-t border-charcoal-100 flex items-center justify-center gap-1.5 shrink-0" title="by quodo">
            <span class="text-[10px] font-medium tracking-wide text-charcoal-900">by</span>
            <img src="/assets/quodo_label.png" alt="quodo" class="h-[15px] w-auto object-contain pointer-events-none" />
          </div>
        </aside>
      </div>
    </Teleport>
  `
};
