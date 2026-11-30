// Component: ViewEmpleadosMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Plantilla de Empleados:
// Buscador + Filtros colapsables + Tarjetas táctiles (1 col móvil, 2 cols tablet)

import { ref, computed } from 'vue';
import HeaderSelect from '../../HeaderSelect.js';

export default {
  name: 'ViewEmpleadosMobile',
  components: { HeaderSelect },
  props: {
    employees: { type: Array, default: () => [] },
    filteredEmployees: { type: Array, default: () => [] },
    searchQuery: { type: String, default: '' },
    selectedBranchFilter: { type: [String, Number], default: 'all' },
    selectedArea: { type: String, default: 'all' },
    selectedStatusFilter: { type: String, default: 'all' },
    sortKey: { type: String, default: 'codigo_empleado' },
    sortDir: { type: String, default: 'asc' },
    hasActiveFilters: { type: Boolean, default: false },
    branchFilterOptions: { type: Array, default: () => [] },
    areaFilterOptions: { type: Array, default: () => [] },
    statusFilterOptions: { type: Array, default: () => [] },
    sortSelectOptions: { type: Array, default: () => [] }
  },
  emits: [
    'update:searchQuery',
    'update:selectedBranchFilter',
    'update:selectedArea',
    'update:selectedStatusFilter',
    'update:sortKey',
    'toggle-sort-dir',
    'reset-filters',
    'open-csv',
    'open-edit'
  ],
  setup(props) {
    const showFilters = ref(false);

    const activeFilterCount = computed(() => {
      let count = 0;
      if (props.selectedBranchFilter !== 'all') count++;
      if (props.selectedArea !== 'all') count++;
      if (props.selectedStatusFilter !== 'all') count++;
      if (props.sortKey !== 'codigo_empleado' || props.sortDir !== 'asc') count++;
      return count;
    });

    return {
      showFilters,
      activeFilterCount
    };
  },
  template: `
    <div class="w-full flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- BARRA COMPACTA: BUSCADOR + BOTÓN FILTROS (N) + BOTÓN CSV -->
      <div class="bg-white rounded-3xl p-3.5 sm:p-4 border border-charcoal-200 shadow-sm space-y-3">
        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div class="relative flex-1">
            <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400 text-base"></i>
            <input
              :value="searchQuery"
              @input="$emit('update:searchQuery', $event.target.value)"
              type="text"
              placeholder="Buscar por nombre, ID, CONTPAQi, área..."
              class="w-full min-h-[44px] pl-10 pr-4 py-2 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              @click="showFilters = !showFilters"
              class="min-h-[44px] flex-1 sm:flex-none px-4 py-2 rounded-2xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              :class="showFilters || activeFilterCount > 0
                ? 'bg-[#18181B] text-white border-[#18181B]'
                : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
              <i class="ph ph-sliders-horizontal text-base"></i>
              <span>Filtros{{ activeFilterCount > 0 ? ' (' + activeFilterCount + ')' : '' }}</span>
              <i class="ph ph-caret-down text-[10px] transition-transform duration-200" :class="{ 'rotate-180': showFilters }"></i>
            </button>

            <button
              type="button"
              @click="$emit('open-csv')"
              class="min-h-[44px] flex-1 sm:flex-none px-4 py-2 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
              <i class="ph ph-file-csv text-base"></i>
              <span>CSV</span>
            </button>
          </div>
        </div>

        <!-- PANEL COLAPSABLE DE FILTROS -->
        <div v-if="showFilters" class="pt-3 border-t border-charcoal-100 space-y-3 animate-in fade-in duration-150">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <HeaderSelect
              :model-value="selectedBranchFilter"
              @update:model-value="$emit('update:selectedBranchFilter', $event)"
              :options="branchFilterOptions"
              icon="ph-map-pin"
              ariaLabel="Filtrar por sucursal base"
              menuWidth="w-full"
              block
            />
            <HeaderSelect
              :model-value="selectedArea"
              @update:model-value="$emit('update:selectedArea', $event)"
              :options="areaFilterOptions"
              icon="ph-stack"
              ariaLabel="Filtrar por área"
              menuWidth="w-full"
              block
            />
            <HeaderSelect
              :model-value="selectedStatusFilter"
              @update:model-value="$emit('update:selectedStatusFilter', $event)"
              :options="statusFilterOptions"
              icon="ph-funnel"
              ariaLabel="Filtrar por estado de registro"
              menuWidth="w-full"
              block
            />
            <div class="flex items-center gap-2">
              <div class="flex-1 min-w-0">
                <HeaderSelect
                  :model-value="sortKey"
                  @update:model-value="$emit('update:sortKey', $event)"
                  :options="sortSelectOptions"
                  icon="ph-arrows-down-up"
                  prefix="Orden:"
                  ariaLabel="Ordenar catálogo por"
                  menuWidth="w-60"
                  block
                />
              </div>
              <button
                type="button"
                @click="$emit('toggle-sort-dir')"
                aria-label="Cambiar dirección de ordenamiento"
                class="min-h-[44px] min-w-[44px] px-3 rounded-2xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center justify-center gap-1 cursor-pointer shrink-0">
                <i :class="['ph text-sm text-charcoal-700', sortDir === 'asc' ? 'ph-sort-ascending' : 'ph-sort-descending']"></i>
                <span>{{ sortDir === 'asc' ? 'Asc' : 'Desc' }}</span>
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pt-1">
            <span class="text-[11px] text-charcoal-500">
              <b class="text-charcoal-900 mono-code">{{ filteredEmployees.length }}</b> colaborador(es)
            </span>
            <button
              v-if="hasActiveFilters"
              type="button"
              @click="$emit('reset-filters')"
              class="min-h-[44px] px-3.5 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-charcoal-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-arrow-counter-clockwise text-sm"></i>
              <span>Limpiar filtros</span>
            </button>
          </div>
        </div>
      </div>

      <!-- ESTADO VACÍO -->
      <div v-if="!filteredEmployees.length" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm p-10 text-center flex flex-col items-center justify-center min-h-[240px]">
        <i class="ph ph-users-three text-5xl text-charcoal-300 mb-3"></i>
        <p class="text-sm font-bold text-charcoal-800">
          {{ employees.length === 0 ? 'Sin colaboradores registrados en esta empresa' : 'No hay colaboradores que coincidan con el filtro' }}
        </p>
        <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
          {{ employees.length === 0 ? 'Los colaboradores se registrarán automáticamente como "Empleado #ID" al realizar su primera checada en cualquier reloj de la empresa.' : 'Prueba ajustando el texto de búsqueda, sucursal base, área o estado seleccionado.' }}
        </p>
      </div>

      <!-- TARJETAS DE COLABORADORES (1 col móvil, 2 cols tablet) -->
      <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div
          v-for="emp in filteredEmployees"
          :key="'memp-' + emp.codigo_empleado"
          class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs flex flex-col justify-between gap-3">

          <!-- Encabezado: Avatar + Nombre + IDs + Botón Editar (>=44x44px) -->
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-start gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                {{ (emp.nombre || 'E').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-charcoal-900 text-sm leading-snug break-words">{{ emp.nombre }}</span>
                  <span v-if="emp.sin_nombre" class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                    Sin nombre
                  </span>
                </div>
                <div class="text-[11px] text-charcoal-500 truncate">{{ emp.puesto || 'Colaborador' }}</div>
                <div class="flex items-center gap-2 flex-wrap mt-1 mono-code text-[11px]">
                  <span class="font-black text-charcoal-900">#{{ emp.codigo_empleado }}</span>
                  <span v-if="emp.codigo_contpaqi" class="text-charcoal-500">· CONTPAQi: {{ emp.codigo_contpaqi }}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              @click="$emit('open-edit', emp)"
              aria-label="Editar colaborador"
              class="min-w-[44px] min-h-[44px] px-3.5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors">
              <i class="ph ph-pencil-simple text-sm"></i>
              <span>Editar</span>
            </button>
          </div>

          <!-- Sub-fila: Área, Horario y Sucursal Base -->
          <div class="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-charcoal-100 text-xs">
            <div class="min-w-0">
              <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Área y Horario</span>
              <span class="font-semibold text-charcoal-900 block truncate">{{ emp.area_nombre }}</span>
              <span class="text-[10px] mono-code text-charcoal-500 block truncate">
                {{ emp.horario_origen === 'PERSONALIZADO' ? 'Personalizado' : (emp.horario_nombre || emp.turno || 'Turno') }}
                <template v-if="!emp.horario_es_mixto && emp.horario_resumen"> · {{ emp.horario_resumen }}</template>
              </span>
            </div>

            <div class="min-w-0">
              <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Sucursal Base</span>
              <span class="inline-flex items-center gap-1 font-bold text-charcoal-800 truncate max-w-full">
                <i class="ph ph-map-pin text-xs text-charcoal-500 shrink-0"></i>
                <span class="truncate">{{ emp.sucursal_base_nombre || 'Sin asignar' }}</span>
              </span>
              <span class="text-[10px] mono-code text-charcoal-400 block truncate">
                Alta: {{ emp.reloj_asignado || 'Terminal' }}
              </span>
            </div>
          </div>

          <!-- Indicadores de Huella y Rostro -->
          <div class="pt-2.5 border-t border-charcoal-100 flex items-center gap-2 flex-wrap">
            <span
              class="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border"
              :class="emp.tiene_huella
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-offwhite border-charcoal-200 text-charcoal-400'">
              <i class="ph ph-fingerprint text-sm"></i>
              <span>Huella: {{ emp.tiene_huella ? 'Activa' : 'Sin registro' }}</span>
            </span>

            <span
              class="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border"
              :class="emp.tiene_rostro
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-offwhite border-charcoal-200 text-charcoal-400'">
              <i class="ph ph-scan-smiley text-sm"></i>
              <span>Rostro: {{ emp.tiene_rostro ? 'Activo' : 'Sin registro' }}</span>
            </span>
          </div>

        </div>
      </div>

    </div>
  `
};
