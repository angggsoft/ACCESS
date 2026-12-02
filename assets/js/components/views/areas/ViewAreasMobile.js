// Component: ViewAreasMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Empresas, Sucursales, Áreas, Horarios y Equipo RH

import { useViewport } from '../../../composables/useViewport.js';

export default {
  name: 'ViewAreasMobile',
  props: {
    activeSection: { type: String, default: 'empresas' },
    feedback: { type: Object, default: () => ({ type: '', message: '' }) },
    companies: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    schedules: { type: Array, default: () => [] },
    empresaId: { type: [Number, String, null], default: 1 },
    sucursalId: { type: [Number, String, null], default: 1 },
    activeCompany: { type: Object, default: null },
    activeBranch: { type: Object, default: null },
    isAllBranches: { type: Boolean, default: false },
    isAddingBranch: { type: Boolean, default: false },
    newBranchForm: { type: Object, required: true },
    isReapplyingRules: { type: Boolean, default: false },
    defaultBranchScheduleId: { type: [Number, null], default: null },
    settingDefaultScheduleId: { type: [Number, String, null], default: null },
    WEEK_DAYS: { type: Array, default: () => [] },
    isTotpVisible: { type: Boolean, default: false },
    isLoadingTotp: { type: Boolean, default: false },
    totpData: { type: Object, required: true },
    formattedCountdown: { type: String, default: '05:00' },
    countdownProgressPct: { type: Number, default: 100 },
    joinForm: { type: Object, required: true },
    isJoining: { type: Boolean, default: false },
    isRemovingMember: { type: [Number, String, null], default: null },
    newCompForm: { type: Object, required: true },
    isCreatingComp: { type: Boolean, default: false },
    formatDayBlocksSummary: { type: Function, required: true },
    formatWorkDays: { type: Function, required: true },
    getMemberInitials: { type: Function, required: true }
  },
  emits: [
    'set-section',
    'clear-feedback',
    'select-company-branch',
    'configure-branch-areas',
    'open-new-branch',
    'close-new-branch',
    'submit-create-branch',
    'delete-branch',
    'reapply-rules',
    'open-new-area',
    'edit-area',
    'delete-area',
    'open-new-schedule',
    'edit-schedule',
    'delete-schedule',
    'request-set-default-schedule',
    'request-invite-totp',
    'hide-invite-totp',
    'copy-invite-credentials',
    'submit-join-company',
    'remove-member',
    'submit-create-company',
    'open-org-chart'
  ],
  setup() {
    const { isMobile } = useViewport();
    return { isMobile };
  },
  template: `
    <div class="w-full space-y-4 animate-in fade-in duration-150 pb-6">

      <!-- SUB-NAVEGACIÓN DE 5 PESTAÑAS (BARRA HORIZONTAL DESLIZABLE) -->
      <div class="bg-white rounded-3xl p-3 border border-charcoal-200 shadow-sm space-y-2.5">
        <div class="overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden flex items-center gap-2 pb-1">
          <button
            type="button"
            @click="$emit('set-section', 'empresas')"
            class="min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            :class="activeSection === 'empresas' ? 'bg-[#18181B] text-white shadow-2xs' : 'bg-charcoal-50 text-charcoal-700 border border-charcoal-200/70 hover:bg-charcoal-100'">
            <i class="ph ph-buildings text-base shrink-0" :class="activeSection === 'empresas' ? 'text-white' : 'text-charcoal-500'"></i>
            <span>Empresas y Sucursales</span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'areas')"
            class="min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            :class="activeSection === 'areas' ? 'bg-[#18181B] text-white shadow-2xs' : 'bg-charcoal-50 text-charcoal-700 border border-charcoal-200/70 hover:bg-charcoal-100'">
            <i class="ph ph-clock-user text-base shrink-0" :class="activeSection === 'areas' ? 'text-white' : 'text-charcoal-500'"></i>
            <span>Áreas</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'areas' ? 'bg-white/20 text-white' : 'bg-white text-charcoal-700 border border-charcoal-200'">
              {{ areas.length }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'horarios')"
            class="min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            :class="activeSection === 'horarios' ? 'bg-[#18181B] text-white shadow-2xs' : 'bg-charcoal-50 text-charcoal-700 border border-charcoal-200/70 hover:bg-charcoal-100'">
            <i class="ph ph-calendar-check text-base shrink-0" :class="activeSection === 'horarios' ? 'text-white' : 'text-charcoal-500'"></i>
            <span>Horarios y Turnos</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'horarios' ? 'bg-white/20 text-white' : 'bg-white text-charcoal-700 border border-charcoal-200'">
              {{ schedules.length }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'invitar')"
            class="min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            :class="activeSection === 'invitar' ? 'bg-[#18181B] text-white shadow-2xs' : 'bg-charcoal-50 text-charcoal-700 border border-charcoal-200/70 hover:bg-charcoal-100'">
            <i class="ph ph-users-three text-base shrink-0" :class="activeSection === 'invitar' ? 'text-white' : 'text-charcoal-500'"></i>
            <span>Equipo y Acceso TOTP</span>
            <span v-if="activeCompany" class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'invitar' ? 'bg-white/20 text-white' : 'bg-white text-charcoal-700 border border-charcoal-200'">
              {{ activeCompany?.usuarios_miembros?.length || 0 }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'nueva_empresa')"
            class="min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
            :class="activeSection === 'nueva_empresa' ? 'bg-[#18181B] text-white shadow-2xs' : 'bg-charcoal-50 text-charcoal-700 border border-charcoal-200/70 hover:bg-charcoal-100'">
            <i class="ph ph-plus-circle text-base shrink-0" :class="activeSection === 'nueva_empresa' ? 'text-white' : 'text-charcoal-500'"></i>
            <span>Nueva Empresa</span>
          </button>
        </div>

        <div v-if="activeCompany" class="flex items-center justify-between gap-2 px-1 pt-1.5 border-t border-charcoal-100 text-[11px] text-charcoal-500 flex-wrap">
          <span class="font-bold text-charcoal-900 truncate">{{ activeCompany.nombre }}</span>
          <span v-if="activeBranch" class="mono-code px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 truncate max-w-full">
            {{ activeBranch.nombre }}
          </span>
        </div>
      </div>

      <!-- ALERTA DE FEEDBACK -->
      <div v-if="feedback.message" class="p-3.5 rounded-2xl text-xs flex items-center justify-between gap-2"
        :class="feedback.type === 'error' ? 'bg-rose-50 text-rose-800 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'">
        <div class="flex items-center gap-2 min-w-0">
          <i :class="['ph shrink-0', feedback.type === 'error' ? 'ph-warning-circle text-rose-600' : 'ph-check-circle text-emerald-600', 'text-base']"></i>
          <span class="font-medium break-words">{{ feedback.message }}</span>
        </div>
        <button type="button" @click="$emit('clear-feedback')" aria-label="Cerrar aviso" class="min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer shrink-0">
          <i class="ph ph-x text-base"></i>
        </button>
      </div>

      <!-- ================= TAB 1: EMPRESAS Y SUCURSALES ================= -->
      <div v-if="activeSection === 'empresas'" class="space-y-4 text-xs">
        <div v-if="!companies.length" class="bg-white rounded-3xl p-6 sm:p-8 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[240px]">
          <i class="ph ph-buildings text-4xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no tienes empresas registradas</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea tu primera empresa y sucursal matriz, o únete a una empresa existente usando su código de invitación y clave dinámica.
          </p>
          <div class="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-md">
            <button
              type="button"
              @click="$emit('set-section', 'nueva_empresa')"
              class="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <i class="ph ph-plus-circle text-base"></i>
              <span>Crear Primera Empresa</span>
            </button>
            <button
              type="button"
              @click="$emit('set-section', 'unirse')"
              class="min-h-[44px] px-4 py-2.5 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <i class="ph ph-sign-in text-base"></i>
              <span>Unirme con Código</span>
            </button>
          </div>
        </div>

        <div v-else class="space-y-4">
          <div v-for="comp in companies" :key="comp.id"
            class="p-4 sm:p-5 rounded-3xl border transition-all"
            :class="comp.id === empresaId ? 'bg-white border-charcoal-300 shadow-sm' : 'bg-white/95 border-charcoal-200'">

            <div class="flex flex-col gap-3 pb-4 border-b border-charcoal-200/70">
              <div class="min-w-0">
                <div class="flex items-center gap-2.5 flex-wrap">
                  <i class="ph ph-buildings text-lg text-charcoal-400 shrink-0"></i>
                  <h4 class="text-sm font-bold text-charcoal-900">{{ comp.nombre }}</h4>
                  <span class="text-[10px] mono-code font-bold tracking-wider px-2 py-0.5 rounded-full"
                    :class="comp.is_owner ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-600'">
                    {{ comp.is_owner ? 'ADMIN' : 'MIEMBRO RH' }}
                  </span>
                </div>
                <p class="text-[11px] text-charcoal-500 mt-1.5 leading-relaxed">
                  {{ comp.industria }}
                  <span v-if="comp.rfc"> • RFC: <b class="mono-code text-charcoal-700">{{ comp.rfc }}</b></span>
                  • Código: <b class="mono-code text-charcoal-800 select-all">{{ comp.codigo_invitacion }}</b>
                </p>
              </div>

              <div class="grid grid-cols-1 gap-2" :class="comp.is_owner ? 'sm:grid-cols-3' : 'sm:grid-cols-2'">
                <button
                  type="button"
                  @click="$emit('open-org-chart', comp)"
                  class="min-h-[44px] px-4 py-2 rounded-2xl bg-white hover:bg-charcoal-50 text-charcoal-900 border border-charcoal-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <i class="ph ph-tree-structure text-base"></i>
                  <span>Organigrama</span>
                </button>
                <button
                  v-if="comp.is_owner"
                  type="button"
                  @click="$emit('select-company-branch', comp.id, (comp.sucursales || []).length > 1 ? 0 : comp.sucursales[0]?.id); $emit('set-section', 'invitar')"
                  class="min-h-[44px] px-4 py-2 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <i class="ph ph-key text-base"></i>
                  <span>Clave Invitación</span>
                </button>
                <button
                  type="button"
                  @click="$emit('open-new-branch', comp)"
                  class="min-h-[44px] px-4 py-2 rounded-2xl bg-[#18181B] hover:bg-black text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                  <i class="ph ph-plus text-base"></i>
                  <span>Nueva Sucursal</span>
                </button>
              </div>
            </div>

            <!-- Lista de Sucursales (1 col móvil, 2 cols tablet) -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4">
              <div
                v-for="suc in comp.sucursales"
                :key="suc.id"
                @click="$emit('select-company-branch', comp.id, suc.id)"
                class="p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 cursor-pointer"
                :class="(comp.id === empresaId && suc.id === sucursalId)
                  ? 'bg-white text-charcoal-900 border-charcoal-900 ring-1 ring-charcoal-900/10'
                  : 'bg-offwhite hover:bg-charcoal-50 text-charcoal-900 border-charcoal-200'">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold text-xs flex items-center gap-2">
                      <i class="ph ph-map-pin text-sm text-charcoal-400 shrink-0"></i>
                      <span class="truncate">{{ suc.nombre }}</span>
                    </div>
                    <p class="text-[11px] mt-1 text-charcoal-500">
                      {{ suc.relojes_count || 0 }} reloj(es) • {{ suc.empleados_count || 0 }} empleados
                    </p>
                  </div>
                  <i v-if="comp.id === empresaId && suc.id === sucursalId" class="ph-fill ph-check-circle text-charcoal-900 text-lg shrink-0"></i>
                </div>

                <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-charcoal-200/70">
                  <span class="text-[10px] mono-code text-charcoal-400 truncate">
                    {{ suc.codigo || 'SUC' }}
                  </span>
                  <div class="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      @click.stop="$emit('configure-branch-areas', comp.id, suc.id)"
                      class="min-h-[44px] px-3.5 rounded-xl bg-white border border-charcoal-200 hover:bg-charcoal-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer text-charcoal-800 shrink-0">
                      <i class="ph ph-clock-user text-sm text-charcoal-500"></i>
                      <span>Áreas y Turnos</span>
                    </button>
                    <button
                      v-if="comp.is_owner && (comp.sucursales || []).length > 1"
                      type="button"
                      @click.stop="$emit('delete-branch', comp, suc)"
                      aria-label="Eliminar sucursal"
                      class="min-h-[44px] min-w-[44px] rounded-xl bg-white border border-charcoal-200 hover:border-rose-200 hover:bg-rose-50 text-charcoal-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer transition-colors">
                      <i class="ph ph-trash text-base"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Formulario Inline Nueva Sucursal -->
          <div v-if="isAddingBranch && activeCompany" class="p-4 sm:p-5 rounded-3xl bg-white border border-charcoal-300 shadow-sm space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h5 class="text-sm font-semibold text-charcoal-900 flex items-center gap-2 min-w-0">
                <i class="ph ph-map-pin-plus text-lg text-charcoal-400 shrink-0"></i>
                <span class="truncate">Nueva Sucursal en {{ activeCompany.nombre }}</span>
              </h5>
              <button type="button" @click="$emit('close-new-branch')" aria-label="Cerrar" class="min-w-[44px] min-h-[44px] flex items-center justify-center text-charcoal-400 hover:text-black cursor-pointer shrink-0">
                <i class="ph ph-x text-base"></i>
              </button>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Nombre de la Sucursal</label>
                <input v-model="newBranchForm.nombre" type="text" placeholder="Ej: Sucursal Querétaro Sur"
                  class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Ubicación / Dirección</label>
                <input v-model="newBranchForm.ubicacion" type="text" placeholder="Ej: Parque Industrial Bernardo Quintana"
                  class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>
            </div>
            <div class="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-1">
              <button type="button" @click="$emit('close-new-branch')"
                class="min-h-[44px] px-4 rounded-2xl bg-charcoal-100 text-charcoal-700 font-bold text-xs cursor-pointer">
                Cancelar
              </button>
              <button type="button" @click="$emit('submit-create-branch')"
                class="min-h-[44px] px-5 rounded-2xl bg-[#18181B] text-white font-bold text-xs cursor-pointer">
                Guardar Sucursal
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= TAB 2: ÁREAS, TURNOS Y HORARIOS ================= -->
      <div v-else-if="activeSection === 'areas'" class="space-y-4">
        <div class="bg-white rounded-3xl p-4 border border-charcoal-200 shadow-sm space-y-3">
          <div class="flex items-start gap-2.5 min-w-0">
            <i class="ph ph-clock-user text-lg text-charcoal-400 shrink-0 mt-0.5"></i>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Áreas, Turnos y Horarios</h3>
              <p class="text-[11px] text-charcoal-500 mt-0.5">
                Sucursal activa: <b class="text-charcoal-800">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              :disabled="isReapplyingRules || !areas.length"
              @click="$emit('reapply-rules')"
              class="min-h-[44px] px-4 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 disabled:opacity-50 text-charcoal-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
              <i :class="['ph text-sm', isReapplyingRules ? 'ph-spinner animate-spin' : 'ph-arrows-clockwise']"></i>
              <span>{{ isReapplyingRules ? 'Aplicando...' : 'Re-aplicar reglas' }}</span>
            </button>
            <button
              type="button"
              @click="$emit('open-new-area')"
              class="min-h-[44px] px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
              <i class="ph ph-plus-circle text-sm"></i>
              <span>Nueva Área / Turno</span>
            </button>
          </div>
        </div>

        <div v-if="!areas.length" class="bg-white rounded-3xl p-8 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[220px]">
          <i class="ph ph-clock-user text-4xl text-charcoal-300 mb-2.5"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay áreas configuradas</h3>
          <p class="text-xs text-charcoal-500 mt-1 max-w-md">
            Crea las áreas operativas con su horario de entrada y tolerancia en minutos.
          </p>
          <button
            type="button"
            @click="$emit('open-new-area')"
            class="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primera Área</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
          <div
            v-for="a in areas"
            :key="a.id"
            class="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-3">
            <div>
              <div class="flex items-start justify-between gap-2.5 mb-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="text-sm font-bold text-charcoal-900">{{ a.nombre }}</h3>
                    <span v-if="isAllBranches && a.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ a.sucursal_nombre }}</span>
                  </div>
                  <span class="text-[10px] mono-code text-charcoal-400">{{ a.codigo }}</span>
                </div>

                <span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mono-code shrink-0">
                  {{ a.empleados_count || 0 }} colab.
                </span>
              </div>

              <div class="grid grid-cols-2 gap-2.5 p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70 text-xs">
                <div class="min-w-0">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Jefe / Responsable</span>
                  <span class="font-bold text-charcoal-900 truncate block">{{ a.responsable_empleado?.nombre || a.responsable || '—' }}</span>
                  <span v-if="a.responsable_empleado?.puesto" class="text-[10px] text-charcoal-500 font-medium truncate block">{{ a.responsable_empleado.puesto }}</span>
                </div>
                <div class="min-w-0">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Ubicación</span>
                  <span class="font-semibold text-charcoal-700 truncate block">{{ a.ubicacion || '—' }}</span>
                </div>
                <div v-if="a.area_padre_nombre" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Reporta a</span>
                  <span class="inline-flex items-center gap-1.5 font-semibold text-charcoal-800">
                    <i class="ph ph-git-branch text-xs text-charcoal-400"></i>
                    <span>{{ a.area_padre_nombre }}</span>
                  </span>
                </div>
                <div class="col-span-2 sm:col-span-1 min-w-0">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Horario Base</span>
                  <span class="font-bold text-charcoal-900 block truncate">{{ a.horario_nombre || a.turno }}</span>
                  <span class="font-semibold text-charcoal-700 mono-code text-[11px]">{{ a.horario_resumen || a.horario }}</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Tolerancia</span>
                  <span class="font-bold text-emerald-700 mono-code">{{ a.tolerancia_min }} min</span>
                </div>
                <div v-if="a.horario_es_mixto && a.horario_detalle" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Desglose Semanal</span>
                  <span class="font-medium text-charcoal-700 mono-code text-[11px] break-words">{{ a.horario_detalle }}</span>
                </div>
                <div class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Días Laborales</span>
                  <span class="font-semibold text-charcoal-800">{{ formatWorkDays(a.dias_laborales) }}</span>
                </div>
                <div v-if="a.prefijo_id" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Prefijos Auto-Asignación</span>
                  <span class="font-bold text-charcoal-900 mono-code">{{ a.prefijo_id }}</span>
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-charcoal-100 flex items-center justify-end gap-2">
              <button
                type="button"
                @click="$emit('edit-area', a)"
                class="min-h-[44px] flex-1 sm:flex-initial px-4 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-pencil-simple text-sm"></i>
                <span>Editar</span>
              </button>
              <button
                type="button"
                @click="$emit('delete-area', a)"
                aria-label="Eliminar área"
                class="min-w-[44px] min-h-[44px] px-3 rounded-2xl border border-rose-200/80 bg-rose-50/50 text-rose-600 hover:bg-rose-100 text-xs font-semibold inline-flex items-center justify-center cursor-pointer shrink-0">
                <i class="ph ph-trash text-base"></i>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= TAB 2B: CATÁLOGO DE HORARIOS FLEXIBLES ================= -->
      <div v-else-if="activeSection === 'horarios'" class="space-y-4">
        <div class="bg-white rounded-3xl p-4 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-start gap-2.5 min-w-0">
            <i class="ph ph-calendar-check text-lg text-charcoal-400 shrink-0 mt-0.5"></i>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Configuración de Horarios</h3>
              <p class="text-[11px] text-charcoal-500 mt-0.5">
                Sucursal activa: <b class="text-charcoal-800">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <button
            type="button"
            @click="$emit('open-new-schedule')"
            class="min-h-[44px] px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 w-full sm:w-auto">
            <i class="ph ph-plus-circle text-sm"></i>
            <span>Nuevo Horario</span>
          </button>
        </div>

        <div v-if="!schedules.length" class="bg-white rounded-3xl p-8 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[220px]">
          <i class="ph ph-calendar-check text-4xl text-charcoal-300 mb-2.5"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay plantillas de horario</h3>
          <p class="text-xs text-charcoal-500 mt-1 max-w-md">
            Crea horarios fijos, partidos o mixtos por día de la semana.
          </p>
          <button
            type="button"
            @click="$emit('open-new-schedule')"
            class="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primer Horario</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
          <div
            v-for="s in schedules"
            :key="s.id"
            class="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-3.5">

            <div class="space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <h3 class="text-sm font-bold text-charcoal-900">{{ s.nombre }}</h3>
                    <span v-if="isAllBranches && s.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ s.sucursal_nombre }}</span>
                    <span
                      v-if="Number(s.id) === Number(defaultBranchScheduleId)"
                      class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Por defecto
                    </span>
                  </div>
                  <p v-if="s.descripcion" class="text-[11px] text-charcoal-500 mt-0.5">{{ s.descripcion }}</p>
                </div>

                <span
                  class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mono-code shrink-0"
                  :class="s.es_mixto ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                  {{ s.es_mixto ? 'Mixto' : 'Fijo' }}
                </span>
              </div>

              <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70 space-y-2.5">
                <div class="text-xs mono-code font-bold text-charcoal-900 leading-relaxed break-words">
                  {{ s.resumen_detalle || s.resumen_corto }}
                </div>

                <div class="flex items-center justify-between gap-2 pt-2 border-t border-charcoal-200/60 text-[11px] flex-wrap">
                  <div class="flex items-center gap-1">
                    <span
                      v-for="d in WEEK_DAYS"
                      :key="d.num"
                      :title="d.label + ': ' + formatDayBlocksSummary(s, d.num)"
                      class="w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center"
                      :class="formatDayBlocksSummary(s, d.num) === 'Descanso'
                        ? 'bg-charcoal-100/80 text-charcoal-400'
                        : 'bg-[#18181B] text-white'">
                      {{ d.label.slice(0, 1) }}
                    </span>
                  </div>

                  <div class="flex items-center gap-2 mono-code text-[11px]">
                    <span class="font-bold text-charcoal-900">{{ s.horas_semanales }}h/sem</span>
                    <span class="text-charcoal-300">·</span>
                    <span class="font-bold text-emerald-700">{{ s.tolerancia_min }}m tol.</span>
                  </div>
                </div>

                <div v-if="s.comida_activa" class="pt-2 border-t border-charcoal-200/60 flex items-center justify-between gap-2 text-[11px]">
                  <span class="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                    <i class="ph ph-fork-knife text-xs"></i>
                    <span>Comida ({{ s.comida_modo === 'bloque' ? 'Bloque' : 'Duración' }})</span>
                  </span>
                  <span class="mono-code font-bold text-charcoal-800">{{ s.comida_resumen }}</span>
                </div>
              </div>
            </div>

            <div class="pt-3 border-t border-charcoal-100 space-y-3">
              <button
                type="button"
                :disabled="settingDefaultScheduleId === s.id"
                @click="$emit('request-set-default-schedule', s)"
                class="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-offwhite border border-charcoal-200/70 text-left cursor-pointer disabled:opacity-50">
                <div class="min-w-0">
                  <span class="text-[11px] font-bold text-charcoal-800 block leading-tight">Predeterminado</span>
                  <span class="text-[10px] text-charcoal-500 block truncate">
                    {{ Number(s.id) === Number(defaultBranchScheduleId) ? 'Horario base para nuevas áreas' : 'Tocar para activar como base' }}
                  </span>
                </div>
                <span
                  class="w-11 h-6 rounded-full transition-colors relative shrink-0 flex items-center"
                  :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'bg-emerald-600' : 'bg-charcoal-200'">
                  <span
                    class="block w-4 h-4 rounded-full bg-white shadow-xs transition-transform"
                    :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'translate-x-[24px]' : 'translate-x-[4px]'"></span>
                </span>
              </button>

              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-[11px] text-charcoal-500 mono-code">
                  {{ s.areas_count || 0 }} área(s) · {{ s.empleados_count || 0 }} colab.
                </span>

                <div class="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    @click="$emit('edit-schedule', s)"
                    class="min-h-[44px] px-4 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                    <i class="ph ph-pencil-simple text-sm"></i>
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    :disabled="schedules.length <= 1"
                    :title="schedules.length <= 1 ? 'Siempre debe existir al menos un horario en la sucursal' : 'Eliminar horario'"
                    aria-label="Eliminar horario"
                    @click="$emit('delete-schedule', s)"
                    class="min-w-[44px] min-h-[44px] px-3 rounded-2xl border border-rose-200/80 bg-rose-50/50 text-rose-600 hover:bg-rose-100 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center justify-center cursor-pointer">
                    <i class="ph ph-trash text-base"></i>
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      <!-- ================= TAB 3: EQUIPO RH Y UNIRSE CON CÓDIGO ================= -->
      <div v-else-if="activeSection === 'invitar'" class="space-y-4 text-xs">

        <!-- TOTP + UNIRSE (1 col móvil, 2 cols tablet) -->
        <div :class="activeCompany ? 'grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch' : ''">

          <!-- 1. CLAVE DINÁMICA TOTP O NIVEL DE ACCESO -->
          <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">

            <template v-if="activeCompany.is_owner">
              <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <i class="ph ph-key text-lg text-charcoal-400 shrink-0"></i>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Invitar a {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 truncate">Acceso temporal de 5 min para RH</p>
                  </div>
                </div>
                <span
                  v-if="!isTotpVisible"
                  class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-600 shrink-0">
                  TOTP · 5m
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1.5 text-[11px] mono-code font-bold text-charcoal-900 shrink-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{{ formattedCountdown }}</span>
                </span>
              </div>

              <div v-if="!isTotpVisible" class="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div class="space-y-3">
                  <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código fijo de empresa</span>
                    <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all break-all">
                      {{ activeCompany.codigo_invitacion }}
                    </span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    La clave dinámica de 6 dígitos solo se genera bajo demanda y expira automáticamente cada 5 minutos.
                  </p>
                </div>

                <div class="pt-3 border-t border-charcoal-100 flex flex-col gap-2.5">
                  <button
                    type="button"
                    :disabled="isLoadingTotp"
                    @click="$emit('request-invite-totp')"
                    class="w-full min-h-[44px] px-5 rounded-2xl bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-2xs">
                    <i :class="['ph text-base', isLoadingTotp ? 'ph-spinner animate-spin' : 'ph-key']"></i>
                    <span>{{ isLoadingTotp ? 'Generando...' : 'Generar clave dinámica' }}</span>
                  </button>
                </div>
              </div>

              <div v-else class="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div class="space-y-3.5">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/80">
                    <div class="min-w-0">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">1. Código de empresa</span>
                      <span class="text-base mono-code font-black tracking-tight text-charcoal-900 mt-1 block select-all break-all">
                        {{ totpData.codigo_invitacion || activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <div class="min-w-0 sm:border-l sm:border-charcoal-200 sm:pl-3.5">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">2. Clave dinámica (6 dígitos)</span>
                      <span class="text-2xl mono-code font-black tracking-[0.18em] text-charcoal-900 mt-0.5 block leading-tight select-all">
                        {{ isLoadingTotp ? '--- ---' : totpData.clave_formateada }}
                      </span>
                    </div>
                  </div>

                  <div class="space-y-1.5">
                    <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                      <div
                        class="h-full bg-[#18181B] rounded-full transition-all duration-1000"
                        :style="{ width: countdownProgressPct + '%' }"></div>
                    </div>
                    <p class="text-[11px] text-charcoal-400 leading-relaxed">
                      Se renueva automáticamente cada 5 minutos mientras permanezca visible.
                    </p>
                  </div>
                </div>

                <div class="pt-3 border-t border-charcoal-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    @click="$emit('hide-invite-totp')"
                    class="min-h-[44px] px-4 rounded-2xl bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                    <i class="ph ph-eye-slash text-base"></i>
                    <span>Ocultar</span>
                  </button>
                  <button
                    type="button"
                    @click="$emit('copy-invite-credentials')"
                    class="min-h-[44px] px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs">
                    <i class="ph ph-copy text-base"></i>
                    <span>Copiar datos</span>
                  </button>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <i class="ph ph-shield-check text-lg text-charcoal-400 shrink-0"></i>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Acceso en {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 truncate">Permisos de tu cuenta</p>
                  </div>
                </div>
                <span class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-700 shrink-0">
                  Miembro RH
                </span>
              </div>

              <div class="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div class="space-y-3">
                  <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código de empresa</span>
                    <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all break-all">
                      {{ activeCompany.codigo_invitacion }}
                    </span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    Solo el administrador de esta empresa puede generar claves dinámicas o revocar miembros.
                  </p>
                </div>
              </div>
            </template>

          </div>

          <!-- 2. UNIRSE A UNA EMPRESA CON CÓDIGO -->
          <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">
            <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 flex items-center gap-2.5">
              <i class="ph ph-sign-in text-lg text-charcoal-400 shrink-0"></i>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900">Unirse a una empresa</h3>
                <p class="text-[11px] text-charcoal-400 truncate">Usa el código y clave dinámica de 6 dígitos</p>
              </div>
            </div>

            <form @submit.prevent="$emit('submit-join-company')" class="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
              <div class="grid grid-cols-1 gap-3.5">
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Código de invitación</label>
                  <input
                    v-model="joinForm.codigo_invitacion"
                    type="text"
                    placeholder="Ej: EMP-QUODO-01"
                    class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold uppercase focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10">
                </div>
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Clave dinámica (6 dígitos)</label>
                  <input
                    v-model="joinForm.clave_dinamica"
                    type="text"
                    maxlength="7"
                    placeholder="Ej: 482910"
                    class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold tracking-[0.2em] focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10">
                </div>
              </div>

              <div class="pt-3 border-t border-charcoal-100">
                <button
                  type="submit"
                  :disabled="isJoining"
                  class="w-full min-h-[44px] px-5 rounded-2xl bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-2xs">
                  <i :class="['ph text-base', isJoining ? 'ph-spinner animate-spin' : 'ph-sign-in']"></i>
                  <span>{{ isJoining ? 'Verificando...' : 'Unirme a empresa' }}</span>
                </button>
              </div>
            </form>
          </div>

        </div>

        <!-- 3. MIEMBROS RH: TARJETAS EN MÓVIL (< 768px) / TABLA STICKY EN TABLET (768px–1179px) -->
        <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">
          <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 flex items-center justify-between gap-2 bg-white">
            <div class="flex items-center gap-2.5 min-w-0">
              <i class="ph ph-users-three text-lg text-charcoal-400 shrink-0"></i>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900 truncate">Personas con acceso</h3>
                <p class="text-[11px] text-charcoal-400 truncate">{{ activeCompany.nombre }}</p>
              </div>
            </div>
            <span class="text-[11px] mono-code font-semibold px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-700 shrink-0">
              {{ activeCompany.usuarios_miembros?.length || 0 }}
            </span>
          </div>

          <template v-if="activeCompany.usuarios_miembros && activeCompany.usuarios_miembros.length">
            <!-- MÓVIL: Tarjetas apiladas -->
            <div v-if="isMobile" class="p-3.5 space-y-2.5">
              <div
                v-for="m in activeCompany.usuarios_miembros"
                :key="'mob-mem-' + m.id"
                class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 space-y-2.5">
                <div class="flex items-start justify-between gap-2.5">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div
                      class="w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                      :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-200 text-charcoal-700'">
                      {{ getMemberInitials(m.nombre) }}
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-charcoal-900 truncate">{{ m.nombre }}</div>
                      <div class="text-[11px] mono-code text-charcoal-500 truncate">{{ m.email }}</div>
                    </div>
                  </div>
                  <span
                    class="px-2 py-0.5 rounded-full text-[10px] mono-code font-bold uppercase tracking-wider shrink-0"
                    :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-white border border-charcoal-200 text-charcoal-700'">
                    {{ m.rol_empresa === 'OWNER' ? 'Admin' : 'Miembro' }}
                  </span>
                </div>

                <div class="flex items-center justify-between gap-2 pt-2 border-t border-charcoal-200/70">
                  <span class="text-[11px] mono-code text-charcoal-500">
                    Ingreso: {{ m.joined_at ? String(m.joined_at).slice(0, 10) : '—' }}
                  </span>
                  <button
                    v-if="activeCompany.is_owner && m.rol_empresa !== 'OWNER'"
                    type="button"
                    :disabled="isRemovingMember === m.id"
                    @click="$emit('remove-member', m)"
                    class="min-h-[44px] px-4 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <i :class="['ph text-sm', isRemovingMember === m.id ? 'ph-spinner animate-spin' : 'ph-user-minus']"></i>
                    <span>{{ isRemovingMember === m.id ? 'Revocando...' : 'Revocar' }}</span>
                  </button>
                  <span v-else-if="activeCompany.is_owner" class="text-[11px] text-charcoal-400 font-semibold">Creador</span>
                </div>
              </div>
            </div>

            <!-- TABLET: Tabla con primera columna fija y overflow-x-auto -->
            <div v-else class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-charcoal-100 bg-charcoal-50/80 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                    <th class="py-3 px-4 sticky left-0 z-10 bg-charcoal-50 border-r border-charcoal-100">Integrante</th>
                    <th class="py-3 px-4">Correo</th>
                    <th class="py-3 px-4">Rol</th>
                    <th class="py-3 px-4">Ingreso</th>
                    <th v-if="activeCompany.is_owner" class="py-3 px-4 text-right">Acceso</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-charcoal-100 text-xs">
                  <tr
                    v-for="m in activeCompany.usuarios_miembros"
                    :key="'tab-mem-' + m.id"
                    class="hover:bg-charcoal-50/70 transition-colors">
                    <td class="py-3 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100 whitespace-nowrap">
                      <div class="flex items-center gap-2.5">
                        <div
                          class="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                          :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                          {{ getMemberInitials(m.nombre) }}
                        </div>
                        <span class="font-bold text-charcoal-900">{{ m.nombre }}</span>
                      </div>
                    </td>
                    <td class="py-3 px-4 mono-code text-charcoal-600 whitespace-nowrap">{{ m.email }}</td>
                    <td class="py-3 px-4 whitespace-nowrap">
                      <span
                        class="px-2.5 py-0.5 rounded-full text-[10px] mono-code font-bold uppercase tracking-wider"
                        :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                        {{ m.rol_empresa === 'OWNER' ? 'Administrador' : 'Miembro RH' }}
                      </span>
                    </td>
                    <td class="py-3 px-4 mono-code text-charcoal-500 whitespace-nowrap">
                      {{ m.joined_at ? String(m.joined_at).slice(0, 10) : '—' }}
                    </td>
                    <td v-if="activeCompany.is_owner" class="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        v-if="m.rol_empresa !== 'OWNER'"
                        type="button"
                        :disabled="isRemovingMember === m.id"
                        @click="$emit('remove-member', m)"
                        class="min-h-[38px] px-3.5 rounded-xl border border-charcoal-200 hover:border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 text-charcoal-700 hover:text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                        <i :class="['ph text-sm', isRemovingMember === m.id ? 'ph-spinner animate-spin' : 'ph-user-minus']"></i>
                        <span>{{ isRemovingMember === m.id ? 'Revocando...' : 'Revocar' }}</span>
                      </button>
                      <span v-else class="text-[11px] text-charcoal-400 font-medium">Creador</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <div v-else class="p-8 text-center flex flex-col items-center justify-center">
            <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
            <p class="text-sm font-bold text-charcoal-800">Sin integrantes vinculados</p>
          </div>
        </div>
      </div>

      <!-- ================= TAB 5: CREAR NUEVA EMPRESA ================= -->
      <div v-else-if="activeSection === 'nueva_empresa'" class="bg-white rounded-3xl p-4 sm:p-5 border border-charcoal-200 shadow-sm space-y-5 text-xs">
        <div>
          <h3 class="text-sm font-semibold text-charcoal-900 flex items-center gap-2.5">
            <i class="ph ph-plus-circle text-lg text-charcoal-400"></i>
            <span>Registrar Nueva Empresa</span>
          </h3>
          <p class="text-xs text-charcoal-500 mt-0.5">Crea una nueva razón social con su sucursal matriz y área operativa inicial.</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Razón Social / Nombre de la Empresa</label>
            <input v-model="newCompForm.nombre" type="text" placeholder="Ej: Grupo Textil del Centro S.A."
              class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">RFC / Identificador Fiscal (Opcional)</label>
            <input v-model="newCompForm.rfc" type="text" placeholder="GTC260101AAA"
              class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs mono-code uppercase">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Giro / Industria</label>
            <input v-model="newCompForm.industria" type="text" placeholder="Ej: Manufactura, Retail, Corporativo"
              class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Nombre de la Primera Sucursal</label>
            <input v-model="newCompForm.sucursal_inicial" type="text" placeholder="Ej: Planta Matriz"
              class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs">
          </div>
        </div>

        <div class="pt-1 flex justify-end">
          <button
            type="button"
            :disabled="isCreatingComp"
            @click="$emit('submit-create-company')"
            class="w-full sm:w-auto min-h-[44px] px-5 rounded-2xl bg-[#18181B] hover:bg-black text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer">
            <i class="ph ph-buildings text-base"></i>
            <span>{{ isCreatingComp ? 'Creando...' : 'Crear Empresa y Sucursal' }}</span>
          </button>
        </div>
      </div>

    </div>
  `
};
