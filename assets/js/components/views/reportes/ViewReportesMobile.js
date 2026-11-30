// Component: ViewReportesMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Reportes y Pre-Nómina:
// Selector 2x2/4x1, presets deslizables, filtros colapsables, acciones rápidas táctiles,
// tarjetas en móvil (botón detalle >=44x44px) y tabla con primera columna sticky en tablet.

import { ref, computed } from 'vue';
import HeaderSelect from '../../HeaderSelect.js';
import HeaderDatePicker from '../../HeaderDatePicker.js';
import { useViewport } from '../../../composables/useViewport.js';

const DATE_PRESETS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'semana', label: 'Esta Semana' },
  { id: 'quincena', label: 'Quincena' },
  { id: 'mes', label: 'Este Mes' },
  { id: 'todos', label: 'Histórico' },
  { id: 'custom', label: 'Personalizado' }
];

export default {
  name: 'ViewReportesMobile',
  components: { HeaderSelect, HeaderDatePicker },
  props: {
    activeReportType: { type: String, default: 'empleados' },
    reportTypes: { type: Array, default: () => [] },
    datePreset: { type: String, default: 'mes' },
    customStartDate: { type: String, default: '' },
    customEndDate: { type: String, default: '' },
    filterEmployee: { type: String, default: 'TODOS' },
    filterReloj: { type: String, default: 'TODOS' },
    filterArea: { type: String, default: 'TODAS' },
    filterStatus: { type: String, default: 'todos' },
    employeeSelectOptions: { type: Array, default: () => [] },
    relojSelectOptions: { type: Array, default: () => [] },
    areaSelectOptions: { type: Array, default: () => [] },
    statusSelectOptions: { type: Array, default: () => [] },
    sortSelectOptions: { type: Array, default: () => [] },
    searchQuery: { type: String, default: '' },
    sortKey: { type: String, default: 'codigo_empleado' },
    sortDir: { type: String, default: 'asc' },
    filteredRows: { type: Array, default: () => [] },
    isLoading: { type: Boolean, default: false },
    sortIconClass: { type: Function, required: true }
  },
  emits: [
    'update:activeReportType',
    'update:customStartDate',
    'update:customEndDate',
    'update:filterEmployee',
    'update:filterReloj',
    'update:filterArea',
    'update:filterStatus',
    'update:sortKey',
    'update:searchQuery',
    'update-date-preset',
    'custom-date-change',
    'reset-filters',
    'toggle-sort',
    'toggle-sort-dir',
    'fetch-report',
    'export-csv',
    'open-contpaqi',
    'open-email',
    'open-smtp',
    'open-incidencias'
  ],
  setup(props) {
    const { isMobile } = useViewport();
    const showFilters = ref(!isMobile.value);

    const activeFilterCount = computed(() => {
      let c = 0;
      if (props.filterEmployee !== 'TODOS') c++;
      if (props.filterReloj !== 'TODOS') c++;
      if (props.filterArea !== 'TODAS') c++;
      if (props.filterStatus !== 'todos') c++;
      if (props.datePreset === 'custom') c++;
      return c;
    });

    return {
      isMobile,
      DATE_PRESETS,
      showFilters,
      activeFilterCount
    };
  },
  template: `
    <div class="w-full space-y-4 animate-in fade-in duration-150 pb-6">

      <!-- SELECTOR DE 4 TIPOS DE REPORTE (2x2 móvil, 4x1 tablet) -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <button
          v-for="rt in reportTypes"
          :key="'mrt-' + rt.id"
          type="button"
          @click="$emit('update:activeReportType', rt.id)"
          class="min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5"
          :class="activeReportType === rt.id
            ? 'bg-[#18181B] text-white border-transparent shadow-sm'
            : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200 shadow-2xs'">
          <i :class="['ph', rt.icon, 'text-base shrink-0', activeReportType === rt.id ? 'text-white' : 'text-charcoal-400']"></i>
          <span class="font-bold text-xs leading-tight line-clamp-2">{{ rt.label }}</span>
        </button>
      </div>

      <!-- PRESETS DESLIZABLES + FILTROS COLAPSABLES + ACCIONES -->
      <div class="bg-white rounded-3xl border border-charcoal-200 p-3.5 sm:p-4 shadow-sm space-y-3">

        <!-- 7 presets de fecha en fila horizontal deslizable -->
        <div class="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            v-for="p in DATE_PRESETS"
            :key="'mp-' + p.id"
            type="button"
            @click="$emit('update-date-preset', p.id)"
            class="min-h-[40px] px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 border"
            :class="datePreset === p.id
              ? 'bg-[#18181B] text-white border-[#18181B]'
              : 'bg-offwhite hover:bg-charcoal-100 text-charcoal-700 border-charcoal-200'">
            {{ p.label }}
          </button>
        </div>

        <!-- Botón toggle de filtros + Botones de acción rápidos -->
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-charcoal-100">
          <button
            type="button"
            @click="showFilters = !showFilters"
            class="min-h-[44px] px-3.5 py-2 rounded-2xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all"
            :class="showFilters || activeFilterCount > 0
              ? 'bg-charcoal-900 text-white border-charcoal-900'
              : 'bg-offwhite hover:bg-charcoal-100 text-charcoal-800 border-charcoal-200'">
            <i class="ph ph-funnel text-sm"></i>
            <span>Filtros de reporte{{ activeFilterCount > 0 ? ' (' + activeFilterCount + ')' : '' }}</span>
            <i class="ph ph-caret-down text-[10px] transition-transform duration-200" :class="{ 'rotate-180': showFilters }"></i>
          </button>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              @click="$emit('export-csv')"
              class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs">
              <i class="ph ph-file-csv text-base"></i>
              <span>CSV</span>
            </button>

            <button
              v-if="activeReportType === 'empleados'"
              type="button"
              @click="$emit('open-contpaqi')"
              class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-offwhite hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-file-txt text-base"></i>
              <span>CONTPAQi</span>
            </button>

            <button
              type="button"
              @click="$emit('open-email')"
              class="min-h-[44px] px-3.5 py-2 rounded-2xl bg-offwhite hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-paper-plane-tilt text-base"></i>
              <span>Enviar</span>
            </button>

            <button
              type="button"
              @click="$emit('open-smtp')"
              aria-label="Configurar SMTP"
              class="min-w-[44px] min-h-[44px] px-3 py-2 rounded-2xl bg-white hover:bg-charcoal-50 border border-charcoal-200 text-charcoal-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <i class="ph ph-gear text-base"></i>
              <span class="hidden sm:inline">SMTP</span>
            </button>

            <button
              type="button"
              :disabled="isLoading"
              @click="$emit('fetch-report')"
              aria-label="Actualizar reporte"
              class="min-w-[44px] min-h-[44px] px-3 py-2 rounded-2xl bg-white hover:bg-charcoal-50 border border-charcoal-200 text-charcoal-700 text-xs font-bold inline-flex items-center justify-center cursor-pointer disabled:opacity-50">
              <i :class="['ph ph-arrows-clockwise text-base', isLoading ? 'animate-spin' : '']"></i>
            </button>
          </div>
        </div>

        <!-- PANEL PLEGABLE CON LOS 6 SELECTORES -->
        <div v-if="showFilters" class="pt-3 border-t border-charcoal-100 space-y-3 animate-in fade-in duration-150">
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Fecha Inicial</label>
              <HeaderDatePicker
                :model-value="customStartDate"
                @update:model-value="$emit('update:customStartDate', $event)"
                placeholder="Desde..."
                ariaLabel="Fecha Inicial"
                :rangeStart="customStartDate"
                :rangeEnd="customEndDate"
                block
                @change="$emit('custom-date-change', 'start')"
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Fecha Final</label>
              <HeaderDatePicker
                :model-value="customEndDate"
                @update:model-value="$emit('update:customEndDate', $event)"
                placeholder="Hasta..."
                ariaLabel="Fecha Final"
                :rangeStart="customStartDate"
                :rangeEnd="customEndDate"
                block
                @change="$emit('custom-date-change', 'end')"
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Colaborador</label>
              <HeaderSelect
                :model-value="filterEmployee"
                @update:model-value="$emit('update:filterEmployee', $event)"
                :options="employeeSelectOptions"
                icon="ph-user"
                ariaLabel="Filtrar por colaborador"
                menuWidth="w-full"
                block
                searchable
                searchPlaceholder="Buscar por ID o nombre..."
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Reloj Checador</label>
              <HeaderSelect
                :model-value="filterReloj"
                @update:model-value="$emit('update:filterReloj', $event)"
                :options="relojSelectOptions"
                icon="ph-fingerprint"
                ariaLabel="Filtrar por reloj checador"
                menuWidth="w-full"
                block
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Área / Turno</label>
              <HeaderSelect
                :model-value="filterArea"
                @update:model-value="$emit('update:filterArea', $event)"
                :options="areaSelectOptions"
                icon="ph-stack"
                ariaLabel="Filtrar por área"
                menuWidth="w-full"
                block
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-600 mb-1">Filtro Estatus</label>
              <HeaderSelect
                :model-value="filterStatus"
                @update:model-value="$emit('update:filterStatus', $event)"
                :options="statusSelectOptions"
                icon="ph-funnel"
                ariaLabel="Filtrar por estatus de checada"
                menuWidth="w-full"
                block
              />
            </div>
          </div>

          <div class="flex justify-end">
            <button
              type="button"
              @click="$emit('reset-filters')"
              class="min-h-[44px] px-4 py-2 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-xs font-bold text-charcoal-700 inline-flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-arrow-counter-clockwise text-sm"></i>
              <span>Limpiar filtros</span>
            </button>
          </div>
        </div>
      </div>

      <!-- CONTENEDOR DE RESULTADOS -->
      <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">

        <!-- Buscador + Ordenamiento -->
        <div class="p-3.5 sm:p-4 border-b border-charcoal-100 space-y-2.5 bg-charcoal-50/50">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p class="text-xs text-charcoal-500 flex items-center gap-2">
              <i :class="['ph', reportTypes.find(r => r.id === activeReportType)?.icon || 'ph-chart-bar', 'text-base text-charcoal-400']"></i>
              <span><b class="text-charcoal-900 mono-code">{{ filteredRows.length }}</b> registros encontrados</span>
            </p>

            <div class="flex items-center gap-2">
              <div class="flex-1 sm:w-48">
                <HeaderSelect
                  :model-value="sortKey"
                  @update:model-value="$emit('update:sortKey', $event)"
                  :options="sortSelectOptions"
                  icon="ph-arrows-down-up"
                  prefix="Orden:"
                  ariaLabel="Ordenar reporte por"
                  align="right"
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

          <div class="relative w-full">
            <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400 text-base"></i>
            <input
              type="text"
              :value="searchQuery"
              @input="$emit('update:searchQuery', $event.target.value)"
              placeholder="Buscar en el reporte..."
              class="w-full min-h-[44px] pl-10 pr-4 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none"
            />
          </div>
        </div>

        <!-- MÓVIL (< 768px): TARJETAS ESTRUCTURADAS POR TIPO DE REPORTE -->
        <div v-if="isMobile" class="p-3 space-y-2.5 bg-offwhite/50">
          <div v-if="!filteredRows.length" class="py-10 px-4 text-center text-xs text-charcoal-400 bg-white rounded-2xl border border-charcoal-200">
            No se encontraron registros para los filtros seleccionados.
          </div>

          <!-- MÓVIL 1: PRE-NÓMINA -->
          <template v-else-if="activeReportType === 'empleados'">
            <div
              v-for="row in filteredRows"
              :key="'mrep-emp-' + row.codigo_empleado"
              class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs space-y-3">
              <div class="flex items-start justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="mono-code text-xs font-black text-charcoal-900">#{{ row.codigo_empleado }}</span>
                    <span class="font-bold text-sm text-charcoal-900 break-words">{{ row.nombre }}</span>
                  </div>
                  <p class="text-[11px] text-charcoal-500 mt-0.5 truncate">{{ row.area_nombre }} · {{ row.horario_nombre || row.turno }}</p>
                  <span
                    class="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border"
                    :class="row.total_validas > 0
                      ? (row.estatus && row.estatus.includes('RETARDO')
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : (row.estatus === 'ASISTENCIA PUNTUAL' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-charcoal-100 border-charcoal-200 text-charcoal-700'))
                      : 'bg-offwhite border-charcoal-200 text-charcoal-400'">
                    {{ row.total_validas > 0 ? row.estatus : 'SIN REGISTROS' }}
                  </span>
                </div>

                <button
                  type="button"
                  @click="$emit('open-incidencias', row)"
                  aria-label="Ver resumen de retardos e incidencias"
                  class="min-w-[44px] min-h-[44px] w-11 h-11 rounded-2xl inline-flex items-center justify-center border border-charcoal-200 bg-offwhite hover:bg-[#18181B] text-charcoal-700 hover:text-white transition-all cursor-pointer shrink-0 shadow-2xs">
                  <i class="ph ph-eye text-lg"></i>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-2 pt-2.5 border-t border-charcoal-100 text-xs mono-code">
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Días Asist.</span>
                  <span class="font-black text-charcoal-900">{{ row.dias_asistidos ?? row.dias_activos ?? 0 }}</span>
                </div>
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Horas Trab.</span>
                  <span class="font-black text-charcoal-900">{{ row.horas_trabajadas || 0 }}h</span>
                </div>
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Retardos / Incomp.</span>
                  <span class="font-bold" :class="row.retardos > 0 ? 'text-rose-600' : 'text-charcoal-800'">
                    {{ row.retardos || 0 }} ret. · {{ row.dias_incompletos || 0 }} inc.
                  </span>
                </div>
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Válidas / Rebotes</span>
                  <span class="font-bold text-charcoal-800">{{ row.total_validas || 0 }} / {{ row.total_rebotes || 0 }}</span>
                </div>
              </div>
            </div>
          </template>

          <!-- MÓVIL 2: BITÁCORA -->
          <template v-else-if="activeReportType === 'bitacora'">
            <div
              v-for="row in filteredRows"
              :key="'mrep-bit-' + row.id"
              class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-sm font-bold text-charcoal-900 truncate">{{ row.nombre }}</p>
                  <p class="text-[11px] mono-code text-charcoal-400">#{{ row.id }} · Cód. #{{ row.codigo_empleado }}</p>
                </div>
                <span
                  class="px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 border"
                  :class="!row.es_rebote ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-charcoal-100 border-charcoal-200 text-charcoal-500'">
                  {{ !row.es_rebote ? 'VÁLIDO' : 'REBOTE' }}
                </span>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-2 border-t border-charcoal-100 text-[11px]">
                <div>
                  <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Fecha y Hora</span>
                  <span class="mono-code font-bold text-charcoal-900">{{ row.fecha_hora_display }}</span>
                </div>
                <div>
                  <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Método</span>
                  <span class="font-semibold text-charcoal-800">{{ row.metodo }}</span>
                </div>
                <div>
                  <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Área</span>
                  <span class="font-semibold text-charcoal-700 truncate block">{{ row.area }}</span>
                </div>
                <div>
                  <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Reloj</span>
                  <span class="font-semibold text-charcoal-700 truncate block">{{ row.reloj_nombre }}</span>
                </div>
              </div>
            </div>
          </template>

          <!-- MÓVIL 3: RELOJES -->
          <template v-else-if="activeReportType === 'relojes'">
            <div
              v-for="row in filteredRows"
              :key="'mrep-dev-' + row.id"
              class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-sm font-bold text-charcoal-900 truncate">{{ row.nombre }}</p>
                  <p class="text-[11px] text-charcoal-400 truncate">{{ row.modelo }} · {{ row.ubicacion }}</p>
                </div>
                <span class="mono-code text-[11px] font-bold text-charcoal-700 px-2 py-0.5 rounded-lg bg-offwhite border border-charcoal-200 shrink-0">{{ row.ip }}</span>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-2 border-t border-charcoal-100 text-xs mono-code">
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Eventos / Válidas</span>
                  <span class="font-black text-charcoal-900">{{ row.total_eventos_periodo }} / {{ row.validas }}</span>
                </div>
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Rebotes / Usuarios</span>
                  <span class="font-bold text-charcoal-800">{{ row.rebotes }} / {{ row.usuarios_distintos }}</span>
                </div>
              </div>
              <p class="text-[11px] mono-code text-charcoal-500">Último envío: {{ row.ultimo_envio || row.ultima_actividad || 'Sin envíos' }}</p>
            </div>
          </template>

          <!-- MÓVIL 4: ÁREAS -->
          <template v-else-if="activeReportType === 'areas'">
            <div
              v-for="row in filteredRows"
              :key="'mrep-ar-' + row.id"
              class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-sm font-bold text-charcoal-900 truncate">{{ row.nombre }}</p>
                  <p class="text-[11px] mono-code text-charcoal-400">{{ row.codigo }} · {{ row.responsable }}</p>
                </div>
                <span class="mono-code text-xs font-black text-charcoal-900 shrink-0">{{ row.cobertura_pct }}%</span>
              </div>
              <div class="grid grid-cols-2 gap-2 pt-2 border-t border-charcoal-100 text-xs mono-code">
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Plantilla / Pres.</span>
                  <span class="font-black text-charcoal-900">{{ row.colaboradores_presentes }} / {{ row.plantilla }}</span>
                </div>
                <div class="p-2 rounded-xl bg-offwhite">
                  <span class="text-[10px] font-sans font-bold uppercase text-charcoal-400 block">Marcajes Válidos</span>
                  <span class="font-black text-charcoal-900">{{ row.total_validas }}</span>
                </div>
              </div>
              <p class="text-[11px] text-charcoal-500">{{ row.turno }} · <span class="mono-code">{{ row.horario }}</span></p>
            </div>
          </template>
        </div>

        <!-- TABLET (768px..1179px): TABLA COMPLETA CON OVERFLOW-X-AUTO Y PRIMERA COLUMNA STICKY -->
        <div v-else class="overflow-x-auto">

          <!-- TABLET 1: PRE-NÓMINA (10 cols, Colaborador sticky) -->
          <table v-if="activeReportType === 'empleados'" class="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50 select-none">
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-200 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area_nombre')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700">
                  <span class="inline-flex items-center gap-1">Área / Turno <i :class="['ph text-xs', sortIconClass('area_nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'dias_asistidos')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Días <i :class="['ph text-xs', sortIconClass('dias_asistidos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'retardos')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Retardos <i :class="['ph text-xs', sortIconClass('retardos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'dias_incompletos')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Incomp. <i :class="['ph text-xs', sortIconClass('dias_incompletos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'horas_trabajadas')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Horas <i :class="['ph text-xs', sortIconClass('horas_trabajadas')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_validas')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Válidas <i :class="['ph text-xs', sortIconClass('total_validas')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_rebotes')" class="py-3 px-3 text-center cursor-pointer">
                  <span class="inline-flex items-center justify-center gap-1">Rebotes <i :class="['ph text-xs', sortIconClass('total_rebotes')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'estatus')" class="py-3 px-4 text-right cursor-pointer">
                  <span class="inline-flex items-center justify-end gap-1">Estatus <i :class="['ph text-xs', sortIconClass('estatus')]"></i></span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="'trep-emp-' + row.codigo_empleado" class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100">
                  <div class="font-bold text-charcoal-900 truncate max-w-[170px]">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400 mono-code">#{{ row.codigo_empleado }} · {{ row.puesto }}</div>
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap">
                  <div class="font-medium text-charcoal-800">{{ row.area_nombre }}</div>
                  <div class="text-[10px] text-charcoal-400 mono-code">{{ row.horario_nombre || row.turno }}</div>
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900 bg-charcoal-50/50">{{ row.dias_asistidos ?? row.dias_activos ?? 0 }}</td>
                <td class="py-3.5 px-3 text-center mono-code font-bold" :class="(row.retardos > 0) ? 'text-rose-600' : 'text-charcoal-400'">{{ row.retardos || 0 }}</td>
                <td class="py-3.5 px-3 text-center mono-code font-bold">{{ row.dias_incompletos || 0 }}</td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900">{{ row.horas_trabajadas || 0 }}h</td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900">{{ row.total_validas || 0 }}</td>
                <td class="py-3.5 px-3 text-center mono-code text-charcoal-400">{{ row.total_rebotes || 0 }}</td>
                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                  <div class="inline-flex items-center justify-end gap-2">
                    <span class="text-[11px] font-semibold" :class="row.estatus && row.estatus.includes('RETARDO') ? 'text-rose-600' : 'text-charcoal-800'">
                      {{ row.total_validas > 0 ? row.estatus : 'SIN REGISTROS' }}
                    </span>
                    <button
                      type="button"
                      @click="$emit('open-incidencias', row)"
                      aria-label="Ver resumen de retardos e incidencias"
                      class="min-w-[40px] min-h-[40px] w-10 h-10 rounded-xl inline-flex items-center justify-center border border-charcoal-200 bg-white text-charcoal-600 hover:bg-[#18181B] hover:text-white cursor-pointer shrink-0">
                      <i class="ph ph-eye text-base"></i>
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="9" class="py-12 text-center text-charcoal-400">No se encontraron colaboradores para los filtros seleccionados.</td>
              </tr>
            </tbody>
          </table>

          <!-- TABLET 2: BITÁCORA -->
          <table v-else-if="activeReportType === 'bitacora'" class="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50 select-none">
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-200 cursor-pointer">Empleado</th>
                <th @click="$emit('toggle-sort', 'area')" class="py-3 px-4 cursor-pointer">Área</th>
                <th @click="$emit('toggle-sort', 'reloj_nombre')" class="py-3 px-4 cursor-pointer">Reloj Checador</th>
                <th @click="$emit('toggle-sort', 'metodo')" class="py-3 px-4 cursor-pointer">Método</th>
                <th @click="$emit('toggle-sort', 'fecha_hora_evento')" class="py-3 px-4 cursor-pointer">Fecha y Hora</th>
                <th @click="$emit('toggle-sort', 'es_rebote')" class="py-3 px-4 text-right cursor-pointer">Estatus</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="'trep-bit-' + row.id" class="hover:bg-charcoal-50/60">
                <td class="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100">
                  <div class="font-bold text-charcoal-900 truncate max-w-[170px]">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400 mono-code">#{{ row.id }} · Cód. #{{ row.codigo_empleado }}</div>
                </td>
                <td class="py-3.5 px-4 whitespace-nowrap">{{ row.area }}</td>
                <td class="py-3.5 px-4 whitespace-nowrap">{{ row.reloj_nombre }}</td>
                <td class="py-3.5 px-4 whitespace-nowrap">{{ row.metodo }}</td>
                <td class="py-3.5 px-4 mono-code text-[11px] font-semibold whitespace-nowrap">{{ row.fecha_hora_display }}</td>
                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                  <span v-if="!row.es_rebote" class="font-semibold text-charcoal-900">VÁLIDO</span>
                  <span v-else class="text-charcoal-400">REBOTE &lt;180S</span>
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="6" class="py-12 text-center text-charcoal-400">No hay registros de checadas en este periodo.</td>
              </tr>
            </tbody>
          </table>

          <!-- TABLET 3: RELOJES -->
          <table v-else-if="activeReportType === 'relojes'" class="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50 select-none">
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-200 cursor-pointer">Reloj / Terminal</th>
                <th class="py-3 px-4">Dirección IP</th>
                <th class="py-3 px-4">Ubicación</th>
                <th class="py-3 px-4 text-center">Eventos</th>
                <th class="py-3 px-4 text-center">Válidas</th>
                <th class="py-3 px-4 text-center">Rebotes</th>
                <th class="py-3 px-4 text-center">Usuarios</th>
                <th class="py-3 px-4 text-right">Último Envío</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="'trep-dev-' + row.id" class="hover:bg-charcoal-50/60">
                <td class="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100">
                  <div class="font-bold text-charcoal-900">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400">{{ row.modelo }}</div>
                </td>
                <td class="py-3.5 px-4 mono-code font-bold whitespace-nowrap">{{ row.ip }}</td>
                <td class="py-3.5 px-4 whitespace-nowrap">{{ row.ubicacion }}</td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.total_eventos_periodo }}</td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.validas }}</td>
                <td class="py-3.5 px-4 text-center mono-code text-charcoal-400">{{ row.rebotes }}</td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.usuarios_distintos }}</td>
                <td class="py-3.5 px-4 text-right mono-code text-[11px] whitespace-nowrap">{{ row.ultimo_envio || row.ultima_actividad || 'Sin envíos' }}</td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="8" class="py-12 text-center text-charcoal-400">No se encontraron terminales registradas.</td>
              </tr>
            </tbody>
          </table>

          <!-- TABLET 4: ÁREAS -->
          <table v-else-if="activeReportType === 'areas'" class="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50 select-none">
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-200 cursor-pointer">Área</th>
                <th class="py-3 px-4">Código</th>
                <th class="py-3 px-4">Responsable</th>
                <th class="py-3 px-4">Turno y Horario</th>
                <th class="py-3 px-4 text-center">Plantilla</th>
                <th class="py-3 px-4 text-center">Presentes</th>
                <th class="py-3 px-4 text-center">Cobertura</th>
                <th class="py-3 px-4 text-right">Válidos</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="'trep-ar-' + row.id" class="hover:bg-charcoal-50/60">
                <td class="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100 font-bold text-charcoal-900">{{ row.nombre }}</td>
                <td class="py-3.5 px-4 mono-code font-bold text-charcoal-600">{{ row.codigo }}</td>
                <td class="py-3.5 px-4">{{ row.responsable }}</td>
                <td class="py-3.5 px-4 whitespace-nowrap">{{ row.turno }} · <span class="mono-code text-[10px] text-charcoal-400">{{ row.horario }}</span></td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.plantilla }}</td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.colaboradores_presentes }}</td>
                <td class="py-3.5 px-4 text-center mono-code font-bold">{{ row.cobertura_pct }}%</td>
                <td class="py-3.5 px-4 text-right mono-code font-black">{{ row.total_validas }}</td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="8" class="py-12 text-center text-charcoal-400">No se encontraron áreas registradas.</td>
              </tr>
            </tbody>
          </table>

        </div>
      </div>

    </div>
  `
};
