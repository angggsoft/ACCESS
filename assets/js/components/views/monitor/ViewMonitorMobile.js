// Component: ViewMonitorMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Monitor en Vivo:
// KPIs compactos, carrusel de áreas deslizable, filtros táctiles y tarjetas/tabla sticky

import { useViewport } from '../../../composables/useViewport.js';

export default {
  name: 'ViewMonitorMobile',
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
  setup() {
    const { isMobile } = useViewport();
    const STATUS_TABS = [
      { id: 'all', label: 'Todos' },
      { id: 'inside', label: 'En turno' },
      { id: 'absent', label: 'Pendientes' },
      { id: 'late', label: 'Retardos' },
      { id: 'done', label: 'Salieron' }
    ];
    return { isMobile, STATUS_TABS };
  },
  template: `
    <div class="w-full flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- 3 KPIs DE COBERTURA (Móvil: 3 cols compactas; Tablet: 3 cols amplias) -->
      <div class="grid grid-cols-3 gap-2 md:gap-4">
        <button
          type="button"
          @click="$emit('update:statusFilter', 'all')"
          class="min-h-[44px] text-left bg-white rounded-2xl md:rounded-3xl p-3 md:px-5 md:py-4 border border-charcoal-200 shadow-sm active:scale-[0.98] transition-all flex flex-col md:flex-row md:items-center gap-1 md:gap-3.5 cursor-pointer">
          <span class="text-xl sm:text-2xl md:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ overallCoveragePct }}%</span>
          <div class="min-w-0 flex-1">
            <p class="text-[11px] md:text-sm font-bold text-charcoal-900 truncate">Cobertura</p>
            <p class="text-[10px] md:text-[11px] text-charcoal-400 mono-code truncate">{{ totalPresent }}/{{ roster.length }}</p>
          </div>
          <i class="ph ph-chart-pie-slice hidden md:inline text-2xl text-charcoal-300 shrink-0"></i>
        </button>

        <button
          type="button"
          @click="$emit('update:statusFilter', statusFilter === 'inside' ? 'all' : 'inside')"
          class="min-h-[44px] text-left rounded-2xl md:rounded-3xl p-3 md:px-5 md:py-4 border active:scale-[0.98] transition-all flex flex-col md:flex-row md:items-center gap-1 md:gap-3.5 cursor-pointer"
          :class="statusFilter === 'inside' ? 'bg-charcoal-50 border-charcoal-400 shadow-inner' : 'bg-white border-charcoal-200 shadow-sm'">
          <span class="text-xl sm:text-2xl md:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalInside }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-[11px] md:text-sm font-bold text-charcoal-900 flex items-center gap-1 truncate">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              <span class="truncate">En turno</span>
            </p>
            <p class="text-[10px] md:text-[11px] text-charcoal-400 truncate">{{ totalDone }} salieron</p>
          </div>
          <i class="ph ph-users-three hidden md:inline text-2xl text-charcoal-300 shrink-0"></i>
        </button>

        <button
          type="button"
          @click="$emit('update:statusFilter', statusFilter === 'absent' ? 'all' : 'absent')"
          class="min-h-[44px] text-left rounded-2xl md:rounded-3xl p-3 md:px-5 md:py-4 border active:scale-[0.98] transition-all flex flex-col md:flex-row md:items-center gap-1 md:gap-3.5 cursor-pointer"
          :class="statusFilter === 'absent' ? 'bg-charcoal-50 border-charcoal-400 shadow-inner' : 'bg-white border-charcoal-200 shadow-sm'">
          <span class="text-xl sm:text-2xl md:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalAbsent }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-[11px] md:text-sm font-bold text-charcoal-900 truncate">Pendientes</p>
            <p class="text-[10px] md:text-[11px] truncate" :class="totalLate > 0 ? 'text-rose-600 font-semibold' : 'text-charcoal-400'">
              {{ totalLate > 0 ? (totalLate + (totalLate === 1 ? ' retardo' : ' retardos')) : 'sin retardos' }}
            </p>
          </div>
          <i class="ph ph-clock-user hidden md:inline text-2xl text-charcoal-300 shrink-0"></i>
        </button>
      </div>

      <!-- TARJETAS DE COBERTURA POR ÁREA (Móvil: carrusel horizontal <= 5 o selector > 5; Tablet: grid 2/3 cols o selector) -->
      <div
        v-if="areaCoverage.length && areaCoverage.length <= 5"
        :class="isMobile
          ? 'flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 -mx-1 px-1'
          : 'grid grid-cols-2 lg:grid-cols-3 gap-3'">
        <button
          v-for="ar in areaCoverage"
          :key="ar.name"
          type="button"
          @click="$emit('update:selectedArea', selectedArea === ar.name ? 'all' : ar.name)"
          class="text-left rounded-2xl md:rounded-3xl p-3.5 md:p-4 border active:scale-[0.98] transition-all cursor-pointer flex flex-col justify-between gap-2"
          :class="[
            isMobile ? 'min-w-[210px] w-[72vw] max-w-[250px] snap-start shrink-0' : '',
            selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-400 shadow-inner' : 'bg-white border-charcoal-200 shadow-sm'
          ]">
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
            <span>{{ ar.insideCount }} en turno · {{ ar.absentCount }} pend.</span>
            <span v-if="ar.lateCount > 0" class="text-rose-600 font-semibold">
              · {{ ar.lateCount }} ret.
            </span>
          </div>
        </button>
      </div>

      <!-- MODO COLAPSADO (> 5 ÁREAS) -->
      <div v-else-if="areaCoverage.length > 5" data-area-dropdown class="relative">
        <button
          type="button"
          @click="$emit('toggle-area-dropdown', $event)"
          class="w-full min-h-[44px] bg-white rounded-2xl px-3.5 py-2.5 border shadow-sm transition-all flex items-center justify-between gap-3 cursor-pointer"
          :class="areaDropdownOpen || selectedArea !== 'all' ? 'border-charcoal-900' : 'border-charcoal-200'">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-charcoal-100 text-charcoal-700 flex items-center justify-center shrink-0">
              <i class="ph ph-buildings text-base"></i>
            </span>
            <div class="text-left min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">
                  {{ selectedAreaObj ? selectedAreaObj.name : ('Áreas (' + areaCoverage.length + ')') }}
                </span>
                <span v-if="selectedAreaObj" class="text-[11px] font-bold text-charcoal-700 mono-code shrink-0">
                  {{ selectedAreaObj.presentCount }}/{{ selectedAreaObj.total }} · {{ selectedAreaObj.coveragePct }}%
                </span>
              </div>
              <p class="text-[11px] text-charcoal-400 truncate">
                <template v-if="selectedAreaObj">
                  {{ selectedAreaObj.insideCount }} en turno · {{ selectedAreaObj.absentCount }} pendientes
                </template>
                <template v-else>
                  Toca para filtrar por área
                </template>
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span
              v-if="selectedArea !== 'all'"
              @click.stop="$emit('update:selectedArea', 'all')"
              class="text-[11px] font-semibold text-charcoal-500 hover:text-charcoal-900 px-2 py-1 rounded-full hover:bg-charcoal-100 cursor-pointer">
              Todas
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

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto p-0.5">
            <button
              v-for="ar in areaCoverage"
              :key="'m-ar-' + ar.name"
              type="button"
              @click="$emit('select-area-dropdown', ar.name)"
              class="min-h-[44px] text-left rounded-2xl p-3 border transition-all cursor-pointer flex flex-col justify-between gap-2"
              :class="selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-400 shadow-inner' : 'bg-white border-charcoal-200 hover:border-charcoal-400'">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">{{ ar.name }}</span>
                <span class="text-xs font-bold text-charcoal-900 mono-code shrink-0">
                  {{ ar.presentCount }}/{{ ar.total }} · {{ ar.coveragePct }}%
                </span>
              </div>
              <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                <div class="h-full rounded-full" style="background-color: #41C464;" :style="{ width: ar.coveragePct + '%' }"></div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- CONTENEDOR PRINCIPAL DE PLANTILLA -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">

        <!-- BARRA SUPERIOR: BUSCADOR + CHECADA MANUAL + FILTROS DESLIZABLES -->
        <div class="p-3.5 sm:p-5 border-b border-charcoal-100 space-y-3 bg-white">
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div class="relative flex-1">
              <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400 text-base"></i>
              <input
                :value="searchQuery"
                @input="$emit('update:searchQuery', $event.target.value)"
                type="text"
                placeholder="Buscar colaborador, área o turno..."
                class="w-full min-h-[44px] pl-10 pr-4 py-2 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900 text-charcoal-900">
            </div>

            <button
              type="button"
              @click="$emit('open-manual', '', 'Olvido de checada autorizado')"
              class="min-h-[44px] px-4 py-2 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-xs flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0">
              <i class="ph ph-plus-circle text-base"></i>
              <span>Checada Manual</span>
            </button>
          </div>

          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
              <button
                v-for="st in STATUS_TABS"
                :key="'mst-' + st.id"
                type="button"
                @click="$emit('update:statusFilter', st.id)"
                class="min-h-[40px] px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 border"
                :class="statusFilter === st.id
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'bg-offwhite text-charcoal-600 border-charcoal-200 hover:bg-charcoal-100'">
                {{ st.label }}
              </button>
            </div>

            <button
              v-if="selectedArea !== 'all'"
              type="button"
              @click="$emit('update:selectedArea', 'all')"
              class="text-xs font-semibold text-charcoal-500 hover:text-charcoal-900 cursor-pointer py-1">
              Limpiar área ({{ selectedArea }})
            </button>
          </div>
        </div>

        <!-- ESTADO VACÍO -->
        <div v-if="!filteredRoster.length" class="flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
          <p class="text-sm font-bold text-charcoal-800">Sin colaboradores que coincidan</p>
          <p class="text-xs text-charcoal-400 mt-1 max-w-sm">
            Ajusta los filtros de área, estatus o búsqueda para ver más registros.
          </p>
        </div>

        <!-- MÓVIL (< 768px): TARJETAS TÁCTILES -->
        <div v-else-if="isMobile" class="p-3 space-y-2.5 bg-offwhite/50">
          <div
            v-for="item in filteredRoster"
            :key="'mrost-' + item.code"
            class="bg-white rounded-2xl border border-charcoal-200 p-3.5 shadow-2xs space-y-3">

            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-9 h-9 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                  {{ item.nombre.slice(0, 2).toUpperCase() }}
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-charcoal-900 truncate">{{ item.nombre }}</div>
                  <div class="text-[11px] text-charcoal-400 mono-code truncate">
                    #{{ item.code }}<span v-if="item.baseBranchName"> · {{ item.baseBranchName }}</span>
                  </div>
                </div>
              </div>

              <div class="flex flex-col items-end gap-1 shrink-0">
                <span v-if="item.liveState === 'inside'" class="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  En turno
                </span>
                <span v-else-if="item.liveState === 'done'" class="px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 text-[10px] font-semibold inline-flex items-center gap-1">
                  <i class="ph ph-check-circle text-xs"></i>
                  Salió
                </span>
                <span v-else class="px-2.5 py-0.5 rounded-full bg-offwhite border border-charcoal-200 text-charcoal-500 text-[10px] font-semibold inline-flex items-center gap-1">
                  <i class="ph ph-clock text-xs"></i>
                  Pendiente
                </span>

                <span v-if="item.isLate" class="text-[10px] font-bold text-rose-600">
                  {{ item.lastStatus.startsWith('RETARDO') ? item.lastStatus : 'RETARDO' }}
                </span>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-2 border-t border-charcoal-100 text-[11px]">
              <div class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Área / Horario</span>
                <span class="font-semibold text-charcoal-800 block truncate">{{ item.area }}</span>
                <span class="text-[10px] text-charcoal-400 block truncate">{{ item.scheduleText }}</span>
              </div>
              <div class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Entrada / Última</span>
                <span v-if="item.punchCount > 0" class="mono-code font-bold text-charcoal-900 block">
                  {{ item.firstTime }}<span v-if="item.punchCount > 1"> → {{ item.lastTime }}</span>
                </span>
                <span v-else class="text-charcoal-400 block">—</span>
                <span v-if="item.lastClock" class="text-[10px] text-charcoal-400 block truncate">{{ item.lastClock }}</span>
              </div>
            </div>

            <div
              v-if="item.isUnnamed || item.isLate || item.liveState !== 'done'"
              class="pt-2 border-t border-charcoal-100 flex items-center gap-2">
              <button
                v-if="item.isUnnamed"
                type="button"
                @click="$emit('open-rename', item)"
                class="flex-1 min-h-[44px] px-3 py-2 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-xs font-bold text-charcoal-800 inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-user-plus text-sm"></i>
                <span>Nombrar</span>
              </button>
              <button
                v-if="item.isLate"
                type="button"
                @click="$emit('open-manual', item.code, 'Retardo justificado')"
                class="flex-1 min-h-[44px] px-3 py-2 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-xs font-bold text-charcoal-800 inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-check-circle text-sm"></i>
                <span>Justificar</span>
              </button>
              <button
                v-else-if="item.liveState !== 'done'"
                type="button"
                @click="$emit('open-manual', item.code, item.liveState === 'inside' ? 'Salida manual autorizada' : 'Olvido de checada autorizado')"
                class="flex-1 min-h-[44px] px-3 py-2 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph text-sm" :class="item.liveState === 'inside' ? 'ph-sign-out' : 'ph-plus-circle'"></i>
                <span>{{ item.liveState === 'inside' ? 'Salida' : 'Checada' }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- TABLET (768px..1179px): TABLA CON SCROLL HORIZONTAL Y COLABORADOR STICKY -->
        <div v-else class="overflow-x-auto">
          <table class="w-full min-w-[700px] text-left border-collapse">
            <thead class="bg-charcoal-50 border-b border-charcoal-100 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-2.5 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-100 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Área / Horario <i :class="['ph text-xs', sortIconClass('area')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'estado')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Estado Hoy <i :class="['ph text-xs', sortIconClass('estado')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'entrada')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Entrada / Última <i :class="['ph text-xs', sortIconClass('entrada')]"></i></span>
                </th>
                <th class="py-2.5 px-5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="item in filteredRoster" :key="'trost-' + item.code" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-3 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100">
                  <div class="flex items-center gap-2.5">
                    <div class="w-8 h-8 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                      {{ item.nombre.slice(0, 2).toUpperCase() }}
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-charcoal-900 truncate max-w-[160px]">{{ item.nombre }}</div>
                      <div class="text-[10px] text-charcoal-400 mono-code truncate">
                        #{{ item.code }}<span v-if="item.baseBranchName"> · {{ item.baseBranchName }}</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td class="py-3 px-3">
                  <div class="font-medium text-charcoal-800">{{ item.area }}</div>
                  <div class="text-[10px] text-charcoal-400 truncate max-w-[160px]">{{ item.scheduleText }}</div>
                </td>
                <td class="py-3 px-3 whitespace-nowrap">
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
                <td class="py-3 px-3 mono-code whitespace-nowrap">
                  <div v-if="item.punchCount > 0" class="font-semibold text-charcoal-800">
                    {{ item.firstTime }}<span v-if="item.punchCount > 1"> → {{ item.lastTime }}</span>
                  </div>
                  <span v-else class="text-[11px] text-charcoal-400">—</span>
                  <div v-if="item.lastClock" class="text-[10px] text-charcoal-400 font-sans truncate max-w-[140px]">
                    {{ item.lastClock }}
                  </div>
                </td>
                <td class="py-3 px-5 text-right whitespace-nowrap">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <button
                      v-if="item.isUnnamed"
                      type="button"
                      @click="$emit('open-rename', item)"
                      class="min-h-[40px] px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 text-[11px] font-semibold text-charcoal-700 inline-flex items-center gap-1.5 cursor-pointer">
                      <i class="ph ph-user-plus text-xs"></i>
                      <span>Nombrar</span>
                    </button>
                    <button
                      v-if="item.isLate"
                      type="button"
                      @click="$emit('open-manual', item.code, 'Retardo justificado')"
                      class="min-h-[40px] px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 text-[11px] font-semibold text-charcoal-700 inline-flex items-center gap-1.5 cursor-pointer">
                      <i class="ph ph-check-circle text-xs"></i>
                      <span>Justificar</span>
                    </button>
                    <button
                      v-else-if="item.liveState !== 'done'"
                      type="button"
                      @click="$emit('open-manual', item.code, item.liveState === 'inside' ? 'Salida manual autorizada' : 'Olvido de checada autorizado')"
                      class="min-h-[40px] px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 text-[11px] font-semibold text-charcoal-700 inline-flex items-center gap-1.5 cursor-pointer">
                      <i class="ph text-xs" :class="item.liveState === 'inside' ? 'ph-sign-out' : 'ph-plus-circle'"></i>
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
