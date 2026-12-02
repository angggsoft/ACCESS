// Component: ViewAreasDesktop
// Desktop layout (>= 1180px) para Empresas, Sucursales, Áreas/Turnos, Horarios y Equipo RH

export default {
  name: 'ViewAreasDesktop',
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
  template: `
    <div class="w-full flex-1 flex flex-col space-y-6 animate-in fade-in duration-150 pb-8">

      <!-- PESTAÑAS DEL MÓDULO DE EMPRESA -->
      <div class="bg-white rounded-3xl p-3 px-4 border border-charcoal-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          <button
            type="button"
            @click="$emit('set-section', 'empresas')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'empresas' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-buildings text-base" :class="activeSection === 'empresas' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Empresas y Sucursales</span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'areas')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'areas' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-clock-user text-base" :class="activeSection === 'areas' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Áreas</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'areas' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ areas.length }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'horarios')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'horarios' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-calendar-check text-base" :class="activeSection === 'horarios' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Horarios y Turnos</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'horarios' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ schedules.length }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'invitar')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'invitar' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-users-three text-base" :class="activeSection === 'invitar' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Equipo y Acceso (Código)</span>
            <span v-if="activeCompany" class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'invitar' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ activeCompany?.usuarios_miembros?.length || 0 }}
            </span>
          </button>

          <button
            type="button"
            @click="$emit('set-section', 'nueva_empresa')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'nueva_empresa' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-plus-circle text-base" :class="activeSection === 'nueva_empresa' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Nueva Empresa</span>
          </button>
        </div>

        <div v-if="activeCompany" class="text-[11px] text-charcoal-500 flex items-center gap-2 px-2">
          <span class="font-bold text-charcoal-900">{{ activeCompany.nombre }}</span>
          <span v-if="activeBranch" class="mono-code px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700">
            {{ activeBranch.nombre }}
          </span>
        </div>
      </div>

      <!-- ALERTA DE FEEDBACK -->
      <div v-if="feedback.message" class="p-4 rounded-2xl text-xs flex items-center justify-between"
        :class="feedback.type === 'error' ? 'bg-rose-50 text-rose-800 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'">
        <div class="flex items-center gap-2">
          <i :class="['ph', feedback.type === 'error' ? 'ph-warning-circle text-rose-600' : 'ph-check-circle text-emerald-600', 'text-base']"></i>
          <span class="font-medium">{{ feedback.message }}</span>
        </div>
        <button type="button" @click="$emit('clear-feedback')" class="cursor-pointer"><i class="ph ph-x"></i></button>
      </div>

      <!-- ================= TAB 1: EMPRESAS Y SUCURSALES ================= -->
      <div v-if="activeSection === 'empresas'" class="space-y-6 text-xs">
        <div v-if="!companies.length" class="bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[300px]">
          <i class="ph ph-buildings text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no tienes empresas registradas</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea tu primera empresa y sucursal matriz, o únete a una empresa existente usando su código de invitación y clave dinámica.
          </p>
          <div class="mt-5 flex items-center gap-3 flex-wrap justify-center">
            <button
              type="button"
              @click="$emit('set-section', 'nueva_empresa')"
              class="px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer">
              <i class="ph ph-plus-circle text-base"></i>
              <span>Crear Primera Empresa</span>
            </button>
            <button
              type="button"
              @click="$emit('set-section', 'unirse')"
              class="px-5 py-2.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-bold flex items-center gap-2 cursor-pointer">
              <i class="ph ph-sign-in text-base"></i>
              <span>Unirme con Código</span>
            </button>
          </div>
        </div>

        <div v-else class="space-y-5">
          <div v-for="comp in companies" :key="comp.id"
            class="p-6 rounded-3xl border transition-all"
            :class="comp.id === empresaId ? 'bg-white border-charcoal-300 shadow-sm' : 'bg-white/90 border-charcoal-200'">

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-charcoal-200/70">
              <div>
                <div class="flex items-center gap-3 flex-wrap">
                  <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-buildings text-lg text-charcoal-400"></i></span>
                  <h4 class="text-sm font-semibold text-charcoal-900">{{ comp.nombre }}</h4>
                  <span class="text-[10px] mono-code font-semibold tracking-wider"
                    :class="comp.is_owner ? 'text-charcoal-900' : 'text-charcoal-400'">
                    {{ comp.is_owner ? 'ADMINISTRADOR (CREADOR)' : 'MIEMBRO RH' }}
                  </span>
                </div>
                <p class="text-[11px] text-charcoal-500 mt-1">
                  {{ comp.industria }}
                  <span v-if="comp.rfc"> • RFC: <b class="mono-code text-charcoal-700">{{ comp.rfc }}</b></span>
                  • Código Empresa: <b class="mono-code text-charcoal-800">{{ comp.codigo_invitacion }}</b>
                </p>
              </div>

              <div class="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  @click="$emit('open-org-chart', comp)"
                  class="px-3.5 py-1.5 rounded-full bg-white hover:bg-charcoal-100 text-charcoal-900 border border-charcoal-200 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors">
                  <i class="ph ph-tree-structure text-sm"></i> Organigrama
                </button>
                <button
                  v-if="comp.is_owner"
                  type="button"
                  @click="$emit('select-company-branch', comp.id, (comp.sucursales || []).length > 1 ? 0 : comp.sucursales[0]?.id); $emit('set-section', 'invitar')"
                  class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                  <i class="ph ph-key"></i> Clave Invitación
                </button>
                <button
                  type="button"
                  @click="$emit('open-new-branch', comp)"
                  class="px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                  <i class="ph ph-plus"></i> Nueva Sucursal
                </button>
              </div>
            </div>

            <!-- Lista de Sucursales de esta Empresa -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-5">
              <div
                v-for="suc in comp.sucursales"
                :key="suc.id"
                @click="$emit('select-company-branch', comp.id, suc.id)"
                class="p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 cursor-pointer"
                :class="(comp.id === empresaId && suc.id === sucursalId)
                  ? 'bg-white text-charcoal-900 border-charcoal-900 ring-1 ring-charcoal-900/10'
                  : 'bg-offwhite hover:bg-charcoal-50 text-charcoal-900 border-charcoal-200'">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-bold text-xs flex items-center gap-2">
                      <span class="w-4 flex items-center justify-center shrink-0"><i class="ph ph-map-pin text-sm text-charcoal-400"></i></span>
                      <span>{{ suc.nombre }}</span>
                    </div>
                    <p class="text-[10px] mt-1 text-charcoal-500">
                      {{ suc.relojes_count || 0 }} reloj(es) • {{ suc.empleados_count || 0 }} empleados
                    </p>
                  </div>
                  <i v-if="comp.id === empresaId && suc.id === sucursalId" class="ph-fill ph-check-circle text-charcoal-900 text-base shrink-0"></i>
                </div>

                <div class="flex items-center justify-between pt-2 border-t border-charcoal-200/70 gap-2">
                  <span class="text-[10px] mono-code text-charcoal-400">
                    {{ suc.codigo || 'SUC' }}
                  </span>
                  <div class="flex items-center gap-2.5">
                    <button
                      type="button"
                      @click.stop="$emit('configure-branch-areas', comp.id, suc.id)"
                      class="text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer text-charcoal-600 hover:text-charcoal-900">
                      <i class="ph ph-clock-user text-sm text-charcoal-400"></i>
                      <span>Áreas y Turnos</span>
                    </button>
                    <button
                      v-if="comp.is_owner && (comp.sucursales || []).length > 1"
                      type="button"
                      @click.stop="$emit('delete-branch', comp, suc)"
                      title="Eliminar sucursal"
                      class="text-charcoal-400 hover:text-rose-600 cursor-pointer transition-colors p-1 rounded-lg hover:bg-rose-50">
                      <i class="ph ph-trash text-sm"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Formulario Inline para Agregar Nueva Sucursal a la Empresa Activa -->
          <div v-if="isAddingBranch && activeCompany" class="p-6 rounded-3xl bg-white border border-charcoal-300 shadow-sm space-y-5">
            <div class="flex items-center justify-between">
              <h5 class="text-sm font-semibold text-charcoal-900 flex items-center gap-3"><span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-map-pin-plus text-lg text-charcoal-400"></i></span><span>Agregar Nueva Sucursal en {{ activeCompany.nombre }}</span></h5>
              <button type="button" @click="$emit('close-new-branch')" class="text-charcoal-400 hover:text-black cursor-pointer"><i class="ph ph-x"></i></button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Nombre de la Sucursal</label>
                <input v-model="newBranchForm.nombre" type="text" placeholder="Ej: Sucursal Querétaro Sur"
                  class="w-full px-4 py-2.5 rounded-xl border border-charcoal-200 bg-white">
              </div>
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Ubicación / Dirección</label>
                <input v-model="newBranchForm.ubicacion" type="text" placeholder="Ej: Parque Industrial Bernardo Quintana"
                  class="w-full px-4 py-2.5 rounded-xl border border-charcoal-200 bg-white">
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" @click="$emit('close-new-branch')"
                class="px-4 py-2 rounded-full bg-charcoal-100 text-charcoal-700 font-bold text-xs cursor-pointer">
                Cancelar
              </button>
              <button type="button" @click="$emit('submit-create-branch')"
                class="px-5 py-2 rounded-full bg-[#18181B] text-white font-bold text-xs cursor-pointer">
                Guardar Sucursal
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= TAB 2: ÁREAS, TURNOS Y HORARIOS ================= -->
      <div v-else-if="activeSection === 'areas'" class="space-y-5">
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0">
              <i class="ph ph-clock-user text-lg text-charcoal-400"></i>
            </span>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Áreas, Turnos y Horarios</h3>
              <p class="text-[11px] text-charcoal-400">
                Entrada, salida, tolerancia y días laborales en <b class="text-charcoal-700">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              :disabled="isReapplyingRules || !areas.length"
              @click="$emit('reapply-rules')"
              class="px-4 py-2 rounded-full bg-charcoal-100 hover:bg-charcoal-200 disabled:opacity-50 text-charcoal-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors">
              <i :class="['ph text-sm', isReapplyingRules ? 'ph-spinner animate-spin' : 'ph-arrows-clockwise']"></i>
              <span>{{ isReapplyingRules ? 'Aplicando...' : 'Re-aplicar reglas a empleados' }}</span>
            </button>
            <button
              type="button"
              @click="$emit('open-new-area')"
              class="px-4 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-plus-circle text-sm"></i>
              <span>Nueva Área / Turno</span>
            </button>
          </div>
        </div>

        <!-- ESTADO VACÍO: SIN ÁREAS -->
        <div v-if="!areas.length" class="flex-1 bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[280px]">
          <i class="ph ph-clock-user text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay áreas o turnos configurados</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea las áreas operativas con su horario de entrada y tolerancia en minutos para calcular los retardos de pre-nómina.
          </p>
          <button
            type="button"
            @click="$emit('open-new-area')"
            class="mt-5 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-xs">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primera Área</span>
          </button>
        </div>

        <!-- AREAS CARDS GRID -->
        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div
            v-for="a in areas"
            :key="a.id"
            class="bg-white rounded-3xl p-6 border border-charcoal-200 shadow-sm flex flex-col justify-between">

            <div>
              <div class="flex items-start justify-between gap-3 mb-4">
                <div class="flex items-center gap-3">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-buildings text-lg text-charcoal-400"></i>
                  </span>
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <h3 class="text-sm font-semibold text-charcoal-900">{{ a.nombre }}</h3>
                      <span v-if="isAllBranches && a.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ a.sucursal_nombre }}</span>
                    </div>
                    <span class="text-[10px] mono-code text-charcoal-400">{{ a.codigo }}</span>
                  </div>
                </div>

                <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mono-code">
                  {{ a.empleados_count || 0 }} colaboradores
                </span>
              </div>

              <div class="grid grid-cols-2 gap-3 p-4 rounded-3xl bg-offwhite border border-charcoal-200/70 text-xs">
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Jefe / Responsable</span>
                  <span class="font-bold text-charcoal-900 block">{{ a.responsable_empleado?.nombre || a.responsable || 'Por asignar' }}</span>
                  <span v-if="a.responsable_empleado?.puesto" class="text-[11px] text-charcoal-500 font-medium block">{{ a.responsable_empleado.puesto }}</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Ubicación / Sede</span>
                  <span class="font-semibold text-charcoal-700">{{ a.ubicacion }}</span>
                </div>
                <div v-if="a.area_padre_nombre" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Reporta a</span>
                  <span class="inline-flex items-center gap-1.5 font-semibold text-charcoal-800">
                    <i class="ph ph-git-branch text-xs text-charcoal-400"></i>
                    <span>{{ a.area_padre_nombre }}</span>
                  </span>
                </div>
                <div class="col-span-2 sm:col-span-1">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Horario Base</span>
                  <span class="font-bold text-charcoal-900 block">{{ a.horario_nombre || a.turno }}</span>
                  <span class="font-semibold text-charcoal-700 mono-code text-[11px]">{{ a.horario_resumen || a.horario }}</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Tolerancia Entrada</span>
                  <span class="font-bold text-emerald-700 mono-code">{{ a.tolerancia_min }} minutos</span>
                </div>
                <div v-if="a.horario_es_mixto && a.horario_detalle" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Desglose Semanal</span>
                  <span class="font-medium text-charcoal-700 mono-code text-[11px]">{{ a.horario_detalle }}</span>
                </div>
                <div class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Días Laborales (Pre-Nómina)</span>
                  <span class="font-semibold text-charcoal-800">{{ formatWorkDays(a.dias_laborales) }}</span>
                </div>
                <div v-if="a.prefijo_id" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Prefijos de Auto-Asignación</span>
                  <span class="font-bold text-charcoal-900 mono-code">{{ a.prefijo_id }}</span>
                </div>
              </div>
            </div>

            <div class="pt-4 mt-4 border-t border-charcoal-100 flex items-center justify-end gap-2">
              <button
                type="button"
                @click="$emit('edit-area', a)"
                class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-semibold cursor-pointer">
                <i class="ph ph-pencil-simple"></i> Editar
              </button>
              <button
                type="button"
                @click="$emit('delete-area', a)"
                class="px-3 py-1.5 rounded-full text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer">
                <i class="ph ph-trash"></i>
              </button>
            </div>

          </div>
        </div>
      </div>

      <!-- ================= TAB 2B: CATÁLOGO DE HORARIOS FLEXIBLES ================= -->
      <div v-else-if="activeSection === 'horarios'" class="space-y-5">
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0">
              <i class="ph ph-calendar-check text-lg text-charcoal-400"></i>
            </span>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Configuración de Horarios</h3>
              <p class="text-[11px] text-charcoal-400">
                Administra las jornadas, tolerancias y bloques de entrada o salida disponibles para áreas y colaboradores en <b class="text-charcoal-700">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <button
            type="button"
            @click="$emit('open-new-schedule')"
            class="px-4 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
            <i class="ph ph-plus-circle text-sm"></i>
            <span>Nuevo Horario</span>
          </button>
        </div>

        <div v-if="!schedules.length" class="flex-1 bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[280px]">
          <i class="ph ph-calendar-check text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay plantillas de horario registradas</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea horarios fijos, partidos o mixtos por día de la semana para asignarlos a áreas o a colaboradores específicos.
          </p>
          <button
            type="button"
            @click="$emit('open-new-schedule')"
            class="mt-5 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-xs">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primer Horario</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          <div
            v-for="s in schedules"
            :key="s.id"
            class="bg-white rounded-3xl p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-4">

            <div class="space-y-3.5">
              <!-- Encabezado compacto alineado al diseño general -->
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-calendar-check text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <h3 class="text-sm font-semibold text-charcoal-900 truncate">{{ s.nombre }}</h3>
                      <span v-if="isAllBranches && s.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ s.sucursal_nombre }}</span>
                      <span
                        v-if="Number(s.id) === Number(defaultBranchScheduleId)"
                        class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Por defecto
                      </span>
                    </div>
                    <p v-if="s.descripcion" class="text-[11px] text-charcoal-500 mt-0.5 truncate">{{ s.descripcion }}</p>
                  </div>
                </div>

                <span
                  class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mono-code shrink-0"
                  :class="s.es_mixto ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                  {{ s.es_mixto ? 'Mixto' : 'Fijo' }}
                </span>
              </div>

              <!-- Resumen limpio de la jornada -->
              <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70 space-y-2.5">
                <div class="text-xs mono-code font-bold text-charcoal-900 leading-relaxed">
                  {{ s.resumen_detalle || s.resumen_corto }}
                </div>

                <div class="flex items-center justify-between gap-2 pt-2 border-t border-charcoal-200/60 text-[11px]">
                  <!-- Indicador compacto Lun-Dom -->
                  <div class="flex items-center gap-1">
                    <span
                      v-for="d in WEEK_DAYS"
                      :key="d.num"
                      :title="d.label + ': ' + formatDayBlocksSummary(s, d.num)"
                      class="w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center"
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

            <!-- Pie con switch predeterminado, asignación y acciones -->
            <div class="pt-3 border-t border-charcoal-100 space-y-2.5">
              <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-offwhite border border-charcoal-200/70">
                <div class="min-w-0">
                  <span class="text-[11px] font-bold text-charcoal-800 block leading-tight">Predeterminado</span>
                  <span class="text-[10px] text-charcoal-500 block truncate">
                    {{ Number(s.id) === Number(defaultBranchScheduleId) ? 'Horario base para nuevas áreas' : 'Activar como base de sucursal' }}
                  </span>
                </div>
                <button
                  type="button"
                  :disabled="settingDefaultScheduleId === s.id"
                  @click="$emit('request-set-default-schedule', s)"
                  class="w-10 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center disabled:opacity-50"
                  :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'bg-emerald-600' : 'bg-charcoal-200 hover:bg-charcoal-300'">
                  <span
                    class="block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'translate-x-[22px]' : 'translate-x-[3px]'"></span>
                </button>
              </div>

              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] text-charcoal-500 mono-code">
                  {{ s.areas_count || 0 }} área(s) · {{ s.empleados_count || 0 }} colab.
                </span>

                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    @click="$emit('edit-schedule', s)"
                    class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-semibold cursor-pointer">
                    <i class="ph ph-pencil-simple"></i> Editar
                  </button>
                  <button
                    type="button"
                    :disabled="schedules.length <= 1"
                    :title="schedules.length <= 1 ? 'Siempre debe existir al menos un horario en la sucursal' : 'Eliminar horario'"
                    @click="$emit('delete-schedule', s)"
                    class="px-2.5 py-1.5 rounded-full text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold cursor-pointer">
                    <i class="ph ph-trash"></i>
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      <!-- ================= TAB 3: EQUIPO RH Y UNIRSE CON CÓDIGO ================= -->
      <div v-else-if="activeSection === 'invitar'" class="space-y-5 text-xs">

        <!-- FILA SUPERIOR: INVITAR AL EQUIPO / NIVEL DE ACCESO + UNIRSE A EMPRESA -->
        <div :class="activeCompany ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch' : ''">

          <!-- 1. INVITAR AL EQUIPO / CLAVE DINÁMICA (OWNER) O NIVEL DE ACCESO (MIEMBRO RH) -->
          <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">

            <template v-if="activeCompany.is_owner">
              <div class="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-key text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Invitar a {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 mt-0.5">Comparte acceso temporal de 5 min con personal de RH</p>
                  </div>
                </div>
                <span
                  v-if="!isTotpVisible"
                  class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-600 shrink-0">
                  TOTP · 5 min
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1.5 text-[11px] mono-code font-bold text-charcoal-900 shrink-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{{ formattedCountdown }}</span>
                </span>
              </div>

              <div v-if="!isTotpVisible" class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-charcoal-100">
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all">
                        {{ activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <span class="text-[11px] text-charcoal-400 shrink-0">Código fijo</span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    Por seguridad, la clave dinámica de 6 dígitos solo se genera bajo demanda y expira automáticamente cada 5 minutos.
                  </p>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center justify-between gap-3 flex-wrap">
                  <span class="text-[11px] text-charcoal-400 flex items-center gap-1.5">
                    <i class="ph ph-shield-check text-sm"></i>
                    <span>Solo visible para administradores</span>
                  </span>
                  <button
                    type="button"
                    :disabled="isLoadingTotp"
                    @click="$emit('request-invite-totp')"
                    class="h-10 px-5 rounded-full bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-2xs">
                    <i :class="['ph text-sm', isLoadingTotp ? 'ph-spinner animate-spin' : 'ph-key']"></i>
                    <span>{{ isLoadingTotp ? 'Generando...' : 'Generar clave dinámica' }}</span>
                  </button>
                </div>
              </div>

              <div v-else class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-charcoal-100">
                    <div class="pb-4 sm:pb-0 sm:pr-5">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">1. Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-1 block select-all">
                        {{ totpData.codigo_invitacion || activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <div class="pt-4 sm:pt-0 sm:pl-5">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">2. Clave dinámica (6 dígitos)</span>
                      <span class="text-2xl mono-code font-black tracking-[0.18em] text-charcoal-900 mt-0.5 block leading-tight select-all">
                        {{ isLoadingTotp ? '--- ---' : totpData.clave_formateada }}
                      </span>
                    </div>
                  </div>

                  <div class="space-y-2">
                    <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                      <div
                        class="h-full bg-[#18181B] rounded-full transition-all duration-1000"
                        :style="{ width: countdownProgressPct + '%' }"></div>
                    </div>
                    <p class="text-[11px] text-charcoal-400 leading-relaxed">
                      Se renueva automáticamente cada 5 minutos mientras permanezca visible. Compártela solo con personal RH autorizado.
                    </p>
                  </div>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center justify-end gap-2 flex-wrap">
                  <button
                    type="button"
                    @click="$emit('hide-invite-totp')"
                    class="h-9 px-4 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i class="ph ph-eye-slash text-sm"></i>
                    <span>Ocultar</span>
                  </button>
                  <button
                    type="button"
                    @click="$emit('copy-invite-credentials')"
                    class="h-9 px-4 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs">
                    <i class="ph ph-copy text-sm"></i>
                    <span>Copiar datos</span>
                  </button>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-shield-check text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Acceso en {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 mt-0.5">Nivel de permisos de tu cuenta en esta empresa</p>
                  </div>
                </div>
                <span class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-700 shrink-0">
                  Miembro RH
                </span>
              </div>

              <div class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-charcoal-100">
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all">
                        {{ activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <span class="text-[11px] text-charcoal-400 shrink-0">Solo lectura</span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    Solo el creador o administrador de esta empresa puede generar claves dinámicas de invitación o revocar miembros. Puedes usar el formulario contiguo para unirte a otra empresa.
                  </p>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center gap-2 text-[11px] text-charcoal-400">
                  <i class="ph ph-lock-simple text-sm shrink-0"></i>
                  <span>Gestión de invitaciones restringida al administrador</span>
                </div>
              </div>
            </template>

          </div>

          <!-- 2. UNIRSE A UNA EMPRESA CON CÓDIGO -->
          <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">
            <div class="px-6 py-4 border-b border-charcoal-100 flex items-center gap-3">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i class="ph ph-sign-in text-lg text-charcoal-400"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900">Unirse a una empresa</h3>
                <p class="text-[11px] text-charcoal-400 mt-0.5">Vincula tu cuenta usando el código y clave dinámica de 6 dígitos</p>
              </div>
            </div>

            <form @submit.prevent="$emit('submit-join-company')" class="p-6 flex-1 flex flex-col justify-between gap-5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Código de invitación</label>
                  <input
                    v-model="joinForm.codigo_invitacion"
                    type="text"
                    placeholder="Ej: EMP-QUODO-01"
                    class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold uppercase focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10 transition-colors">
                </div>
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Clave dinámica (6 dígitos)</label>
                  <input
                    v-model="joinForm.clave_dinamica"
                    type="text"
                    maxlength="7"
                    placeholder="Ej: 482910"
                    class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold tracking-[0.2em] focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10 transition-colors">
                </div>
              </div>

              <div class="pt-4 border-t border-charcoal-100 flex items-center justify-between gap-3 flex-wrap">
                <span class="text-[11px] text-charcoal-400">Solicita ambos datos al creador de la empresa</span>
                <button
                  type="submit"
                  :disabled="isJoining"
                  class="h-10 px-5 rounded-full bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-2xs">
                  <i :class="['ph text-sm', isJoining ? 'ph-spinner animate-spin' : 'ph-sign-in']"></i>
                  <span>{{ isJoining ? 'Verificando...' : 'Unirme' }}</span>
                </button>
              </div>
            </form>
          </div>

        </div>

        <!-- 3. GESTIÓN DE PERSONAS UNIDAS (TARJETA TABLA ESTILO APP) -->
        <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">
          <div class="px-6 py-4 border-b border-charcoal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i class="ph ph-users-three text-lg text-charcoal-400"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900 truncate">Personas con acceso a {{ activeCompany.nombre }}</h3>
                <p class="text-[11px] text-charcoal-400 mt-0.5">
                  {{ activeCompany.is_owner ? 'Administra quién forma parte del equipo RH de esta empresa.' : 'Listado de colaboradores RH vinculados a esta empresa.' }}
                </p>
              </div>
            </div>
            <span class="text-[11px] mono-code font-semibold px-3 py-1 rounded-full bg-charcoal-100 text-charcoal-700 self-start sm:self-auto shrink-0">
              {{ activeCompany.usuarios_miembros?.length || 0 }} integrante(s)
            </span>
          </div>

          <div v-if="activeCompany.usuarios_miembros && activeCompany.usuarios_miembros.length" class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-charcoal-100 bg-charcoal-50/80 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                  <th class="py-3 px-6">Integrante</th>
                  <th class="py-3 px-4">Correo</th>
                  <th class="py-3 px-4">Rol</th>
                  <th class="py-3 px-4">Fecha de ingreso</th>
                  <th v-if="activeCompany.is_owner" class="py-3 px-6 text-right">Acceso</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-charcoal-100 text-xs">
                <tr
                  v-for="m in activeCompany.usuarios_miembros"
                  :key="m.id"
                  class="hover:bg-charcoal-50/70 transition-colors">
                  <td class="py-3.5 px-6">
                    <div class="flex items-center gap-3 min-w-0">
                      <div
                        class="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                        :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                        {{ getMemberInitials(m.nombre) }}
                      </div>
                      <span class="font-bold text-charcoal-900 truncate">{{ m.nombre }}</span>
                    </div>
                  </td>
                  <td class="py-3.5 px-4 mono-code text-charcoal-600">
                    {{ m.email }}
                  </td>
                  <td class="py-3.5 px-4">
                    <span
                      class="px-2.5 py-0.5 rounded-full text-[10px] mono-code font-bold uppercase tracking-wider"
                      :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                      {{ m.rol_empresa === 'OWNER' ? 'Administrador' : 'Miembro RH' }}
                    </span>
                  </td>
                  <td class="py-3.5 px-4 mono-code text-charcoal-500">
                    {{ m.joined_at ? String(m.joined_at).slice(0, 10) : '—' }}
                  </td>
                  <td v-if="activeCompany.is_owner" class="py-3.5 px-6 text-right">
                    <button
                      v-if="m.rol_empresa !== 'OWNER'"
                      type="button"
                      :disabled="isRemovingMember === m.id"
                      @click="$emit('remove-member', m)"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 hover:border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 text-charcoal-600 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                      <i :class="['ph text-sm', isRemovingMember === m.id ? 'ph-spinner animate-spin' : 'ph-user-minus']"></i>
                      <span>{{ isRemovingMember === m.id ? 'Revocando...' : 'Revocar' }}</span>
                    </button>
                    <span v-else class="text-[11px] text-charcoal-400 font-medium">Creador</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="p-10 text-center flex flex-col items-center justify-center">
            <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
            <p class="text-sm font-bold text-charcoal-800">Sin integrantes vinculados</p>
          </div>

          <div
            v-if="activeCompany.is_owner && !activeCompany.usuarios_miembros?.some(m => m.rol_empresa !== 'OWNER')"
            class="px-6 py-3.5 border-t border-charcoal-100 bg-charcoal-50/40 text-[11px] text-charcoal-500 flex items-center gap-2.5">
            <i class="ph ph-info text-base text-charcoal-400 shrink-0"></i>
            <span>Aún no hay otros miembros de RH unidos a esta empresa. Cuando necesites invitar a alguien, genera una clave dinámica arriba y sus accesos aparecerán aquí para gestionarlos.</span>
          </div>
        </div>
      </div>

      <!-- ================= TAB 5: CREAR NUEVA EMPRESA ================= -->
      <div v-else-if="activeSection === 'nueva_empresa'" class="bg-white rounded-3xl p-6 border border-charcoal-200 shadow-sm space-y-6 text-xs">
        <div>
          <h3 class="text-sm font-semibold text-charcoal-900 flex items-center gap-3"><span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-plus-circle text-lg text-charcoal-400"></i></span><span>Registrar Nueva Empresa</span></h3>
          <p class="text-xs text-charcoal-500 mt-0.5">Crea una nueva razón social con su sucursal matriz y área operativa inicial.</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Razón Social / Nombre de la Empresa</label>
            <input v-model="newCompForm.nombre" type="text" placeholder="Ej: Grupo Textil del Centro S.A."
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">RFC / Identificador Fiscal (Opcional)</label>
            <input v-model="newCompForm.rfc" type="text" placeholder="GTC260101AAA"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200 mono-code uppercase">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Giro / Industria</label>
            <input v-model="newCompForm.industria" type="text" placeholder="Ej: Manufactura, Retail, Corporativo"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Nombre de la Primera Sucursal</label>
            <input v-model="newCompForm.sucursal_inicial" type="text" placeholder="Ej: Planta Matriz"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="button"
            :disabled="isCreatingComp"
            @click="$emit('submit-create-company')"
            class="px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-xs flex items-center gap-2 cursor-pointer">
            <i class="ph ph-buildings"></i>
            <span>{{ isCreatingComp ? 'Creando...' : 'Crear Empresa y Sucursal' }}</span>
          </button>
        </div>
      </div>

    </div>
  `
};
