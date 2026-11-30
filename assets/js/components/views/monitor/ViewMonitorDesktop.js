// Component: ViewMonitorDesktop
// Desktop layout (>= 1180px) para Monitor de Cobertura en Vivo

export default {
  name: 'ViewMonitorDesktop',
  props: {
    selectedArea: { type: String, default: 'all' },
    areaDropdownOpen: { type: Boolean, default: false },
    selectedAreaObj: { type: Object, default: null },
    statusFilter: { type: String, default: 'all' },
    searchQuery: { type: String, default: '' },
    roster: { type: Array, default: () => [] },
    totalInside: { type: Number, default: 0 },
    totalDone: { type: Number, default: 0 },
    totalAbsent: { type: Number, default: 0 },
    totalLate: { type: Number, default: 0 },
    totalPresent: { type: Number, default: 0 },
    overallCoveragePct: { type: Number, default: 0 },
    areaCoverage: { type: Array, default: () => [] },
    filteredRoster: { type: Array, default: () => [] },
    sortIconClass: { type: Function, required: true }
  },
  emits: [
    'update:selectedArea',
    'update:areaDropdownOpen',
    'update:statusFilter',
    'update:searchQuery',
    'toggle-area-dropdown',
    'select-area-dropdown',
    'toggle-sort',
    'open-manual',
    'open-rename'
  ],
  template: `
    <div class="w-full flex-1 min-h-0 flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- 3 KPIs DE COBERTURA -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 shrink-0">
        <button
          type="button"
          @click="$emit('update:statusFilter', 'all')"
          class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md active:translate-y-0.5 active:scale-[0.98] active:shadow-inner transition-all duration-150 flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ overallCoveragePct }}%</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Cobertura hoy</p>
            <p class="text-[11px] text-charcoal-400 mono-code">{{ totalPresent }}/{{ roster.length }} presentes</p>
          </div>
          <i class="ph ph-chart-pie-slice text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>

        <button
          type="button"
          @click="$emit('update:statusFilter', statusFilter === 'inside' ? 'all' : 'inside')"
          class="text-left rounded-3xl px-6 py-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center gap-4 cursor-pointer"
          :class="statusFilter === 'inside' ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalInside }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>En turno ahora</span>
            </p>
            <p class="text-[11px] text-charcoal-400">{{ totalDone }} cerraron jornada</p>
          </div>
          <i class="ph ph-users-three text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>

        <button
          type="button"
          @click="$emit('update:statusFilter', statusFilter === 'absent' ? 'all' : 'absent')"
          class="text-left rounded-3xl px-6 py-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center gap-4 cursor-pointer"
          :class="statusFilter === 'absent' ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalAbsent }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Sin checada hoy</p>
            <p class="text-[11px] text-charcoal-400">
              <span v-if="totalLate > 0" class="text-rose-600 font-semibold">{{ totalLate }} {{ totalLate === 1 ? 'retardo' : 'retardos' }}</span>
              <span v-else>sin retardos registrados</span>
            </p>
          </div>
          <i class="ph ph-clock-user text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
      </div>

      <!-- TARJETAS DE COBERTURA POR ÁREA (<= 5: FLEX, > 5: DROPDOWN) -->
      <div v-if="areaCoverage.length && areaCoverage.length <= 5" class="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-3 shrink-0">
        <button
          v-for="ar in areaCoverage"
          :key="ar.name"
          type="button"
          @click="$emit('update:selectedArea', selectedArea === ar.name ? 'all' : ar.name)"
          class="text-left rounded-3xl p-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2.5 lg:flex-1 lg:min-w-[160px]"
          :class="selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-charcoal-900 truncate">{{ ar.name }}</span>
            <span class="text-xs font-bold text-charcoal-900 mono-code shrink-0">
              {{ ar.presentCount }}/{{ ar.total }}
              <span class="text-charcoal-400 font-medium">· {{ ar.coveragePct }}%</span>
            </span>
          </div>

          <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-300"
              style="background-color: #41C464;"
              :style="{ width: ar.coveragePct + '%' }">
            </div>
          </div>

          <div class="text-[11px] text-charcoal-400 truncate">
            <span>{{ ar.insideCount }} en turno · {{ ar.absentCount }} pendientes</span>
            <span v-if="ar.lateCount > 0" class="text-rose-600 font-semibold">
              · {{ ar.lateCount }} {{ ar.lateCount === 1 ? 'retardo' : 'retardos' }}
            </span>
          </div>
        </button>
      </div>

      <!-- MODO COLAPSADO (> 5 ÁREAS) -->
      <div v-else-if="areaCoverage.length > 5" data-area-dropdown class="relative shrink-0">
        <button
          type="button"
          @click="$emit('toggle-area-dropdown', $event)"
          class="w-full bg-white rounded-2xl px-4 py-2.5 border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 cursor-pointer"
          :class="areaDropdownOpen || selectedArea !== 'all' ? 'border-charcoal-900' : 'border-charcoal-200'">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-charcoal-100 text-charcoal-700 flex items-center justify-center shrink-0">
              <i class="ph ph-buildings text-base"></i>
            </span>
            <div class="text-left min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">
                  {{ selectedAreaObj ? selectedAreaObj.name : ('Cobertura por área (' + areaCoverage.length + ')') }}
                </span>
                <span v-if="selectedAreaObj" class="text-[11px] font-bold text-charcoal-700 mono-code">
                  {{ selectedAreaObj.presentCount }}/{{ selectedAreaObj.total }} · {{ selectedAreaObj.coveragePct }}%
                </span>
              </div>
              <p class="text-[11px] text-charcoal-400 truncate">
                <template v-if="selectedAreaObj">
                  {{ selectedAreaObj.insideCount }} en turno · {{ selectedAreaObj.absentCount }} pendientes
                  <span v-if="selectedAreaObj.lateCount > 0" class="text-rose-600 font-semibold">· {{ selectedAreaObj.lateCount }} {{ selectedAreaObj.lateCount === 1 ? 'retardo' : 'retardos' }}</span>
                </template>
                <template v-else>
                  Haz clic para desplegar todas las áreas y filtrar por ocupación
                </template>
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span
              v-if="selectedArea !== 'all'"
              @click.stop="$emit('update:selectedArea', 'all')"
              class="text-[11px] font-semibold text-charcoal-500 hover:text-charcoal-900 px-2 py-1 rounded-full hover:bg-charcoal-100 transition-colors cursor-pointer">
              Ver todas
            </span>
            <i class="ph ph-caret-down text-sm text-charcoal-500 transition-transform duration-150" :class="areaDropdownOpen ? 'rotate-180 text-charcoal-900' : ''"></i>
          </div>
        </button>

        <div
          v-if="areaDropdownOpen"
          class="absolute left-0 right-0 mt-2 z-30 bg-white rounded-3xl border border-charcoal-200 shadow-xl p-3 space-y-2.5 animate-in fade-in duration-150">
          <div class="flex items-center justify-between px-1">
            <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
              Selecciona un área ({{ areaCoverage.length }})
            </span>
            <button
              v-if="selectedArea !== 'all'"
              type="button"
              @click="$emit('update:selectedArea', 'all'); $emit('update:areaDropdownOpen', false)"
              class="text-xs font-semibold text-charcoal-500 hover:text-charcoal-900 cursor-pointer">
              Mostrar todas
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto p-0.5">
            <button
              v-for="ar in areaCoverage"
              :key="ar.name"
              type="button"
              @click="$emit('select-area-dropdown', ar.name)"
              class="text-left rounded-2xl p-3.5 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2"
              :class="selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-300 shadow-inner' : 'bg-white border-charcoal-200 hover:border-charcoal-400 hover:shadow-xs'">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">{{ ar.name }}</span>
                <span class="text-xs font-bold text-charcoal-900 mono-code shrink-0">
                  {{ ar.presentCount }}/{{ ar.total }}
                  <span class="text-charcoal-400 font-medium">· {{ ar.coveragePct }}%</span>
                </span>
              </div>

              <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  style="background-color: #41C464;"
                  :style="{ width: ar.coveragePct + '%' }">
                </div>
              </div>

              <div class="text-[11px] text-charcoal-400 truncate">
                <span>{{ ar.insideCount }} en turno · {{ ar.absentCount }} pendientes</span>
                <span v-if="ar.lateCount > 0" class="text-rose-600 font-semibold">
                  · {{ ar.lateCount }} {{ ar.lateCount === 1 ? 'retardo' : 'retardos' }}
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- TABLA DE DETALLE DE PLANTILLA -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-[220px]">

        <div class="px-6 py-3.5 border-b border-charcoal-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          <div class="flex flex-wrap items-center gap-3">
            <h3 class="text-sm font-semibold text-charcoal-900">
              {{ selectedArea === 'all' ? 'Cobertura de plantilla hoy' : selectedArea }}
            </h3>
            <button
              v-if="selectedArea !== 'all'"
              type="button"
              @click="$emit('update:selectedArea', 'all')"
              class="text-xs font-medium text-charcoal-400 hover:text-charcoal-900 cursor-pointer">
              Ver todas
            </button>
            <span class="text-charcoal-200 hidden sm:inline">|</span>
            <div class="flex flex-wrap items-center gap-3">
              <button
                v-for="st in [
                  { id: 'all', label: 'Todos' },
                  { id: 'inside', label: 'En turno' },
                  { id: 'absent', label: 'Pendientes' },
                  { id: 'late', label: 'Retardos' },
                  { id: 'done', label: 'Salieron' }
                ]"
                :key="st.id"
                type="button"
                @click="$emit('update:statusFilter', st.id)"
                class="text-xs transition-colors cursor-pointer"
                :class="statusFilter === st.id ? 'text-charcoal-900 font-bold' : 'text-charcoal-400 font-medium hover:text-charcoal-700'">
                {{ st.label }}
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex-1 sm:w-52">
              <i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400 text-sm"></i>
              <input
                :value="searchQuery"
                @input="$emit('update:searchQuery', $event.target.value)"
                type="text"
                placeholder="Buscar colaborador o turno..."
                class="w-full pl-8 pr-3 py-1.5 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900 text-charcoal-900">
            </div>

            <button
              type="button"
              @click="$emit('open-manual', '', 'Olvido de checada autorizado')"
              class="px-4 py-1.5 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0">
              <i class="ph ph-plus-circle text-sm"></i>
              <span>Checada Manual</span>
            </button>
          </div>
        </div>

        <div v-if="!filteredRoster.length" class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
          <p class="text-sm font-bold text-charcoal-800">Sin colaboradores que coincidan</p>
          <p class="text-xs text-charcoal-400 mt-1 max-w-sm">
            Ajusta los filtros de área, estatus o búsqueda para ver más registros.
          </p>
        </div>

        <div v-else class="flex-1 overflow-y-auto min-h-0">
          <table class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-100 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-2.5 px-6 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área / Horario <i :class="['ph text-xs', sortIconClass('area')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'estado')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Estado Hoy <i :class="['ph text-xs', sortIconClass('estado')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'entrada')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Entrada / Última <i :class="['ph text-xs', sortIconClass('entrada')]"></i></span>
                </th>
                <th class="py-2.5 px-6 text-right">Acción</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="item in filteredRoster" :key="item.code" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-3 px-6">
                  <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                      {{ item.nombre.slice(0, 2).toUpperCase() }}
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-charcoal-900 truncate">{{ item.nombre }}</div>
                      <div class="text-[10px] text-charcoal-400 mono-code truncate">
                        #{{ item.code }}<span v-if="item.baseBranchName"> · {{ item.baseBranchName }}</span><span v-if="item.isUnnamed"> · Sin nombre</span>
                      </div>
                    </div>
                  </div>
                </td>

                <td class="py-3 px-3">
                  <div class="font-medium text-charcoal-800">{{ item.area }}</div>
                  <div class="text-[10px] text-charcoal-400 truncate max-w-[180px]">{{ item.scheduleText }}</div>
                </td>

                <td class="py-3 px-3">
                  <div v-if="item.liveState === 'inside'" class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-900">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>En turno</span>
                  </div>
                  <div v-else-if="item.liveState === 'done'" class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-600">
                    <i class="ph ph-check-circle text-sm text-charcoal-400"></i>
                    <span>Salió</span>
                  </div>
                  <div v-else class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-400">
                    <i class="ph ph-clock text-sm"></i>
                    <span>Pendiente</span>
                  </div>

                  <div v-if="item.isLate" class="mt-0.5 text-[10px] font-semibold text-rose-600">
                    {{ item.lastStatus.startsWith('RETARDO') ? item.lastStatus : 'RETARDO' }}
                  </div>
                </td>

                <td class="py-3 px-3 mono-code">
                  <div v-if="item.punchCount > 0" class="font-semibold text-charcoal-800">
                    {{ item.firstTime }}<span v-if="item.punchCount > 1"> → {{ item.lastTime }}</span>
                  </div>
                  <span v-else class="text-[11px] text-charcoal-400">—</span>
                  <div v-if="item.lastClock" class="text-[10px] text-charcoal-400 font-sans truncate max-w-[150px]">
                    {{ item.lastClock }}
                  </div>
                </td>

                <td class="py-3 px-6 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <button
                      v-if="item.isUnnamed"
                      type="button"
                      @click="$emit('open-rename', item)"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph ph-user-plus text-xs text-charcoal-500"></i>
                      <span>Nombrar</span>
                    </button>
                    <button
                      v-if="item.isLate"
                      type="button"
                      @click="$emit('open-manual', item.code, 'Retardo justificado')"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph ph-check-circle text-xs text-charcoal-500"></i>
                      <span>Justificar</span>
                    </button>
                    <button
                      v-else-if="item.liveState !== 'done'"
                      type="button"
                      @click="$emit('open-manual', item.code, item.liveState === 'inside' ? 'Salida manual autorizada' : 'Olvido de checada autorizado')"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph text-xs text-charcoal-500" :class="item.liveState === 'inside' ? 'ph-sign-out' : 'ph-plus-circle'"></i>
                      <span>{{ item.liveState === 'inside' ? 'Salida' : 'Checada' }}</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

      </div>

    </div>
  `
};
