// Component: ViewReportesDesktop
// Desktop layout (>= 1180px) para Reportes y Pre-Nómina

import HeaderSelect from '../../HeaderSelect.js';
import HeaderDatePicker from '../../HeaderDatePicker.js';

export default {
  name: 'ViewReportesDesktop',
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
    'open-incidencias'
  ],
  template: `
    <div class="w-full flex-1 min-h-0 flex flex-col space-y-6 animate-in fade-in duration-150">

      <!-- SELECTOR DE TIPOS DE REPORTE (TABS EJECUTIVAS) -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
        <button
          v-for="rt in reportTypes"
          :key="rt.id"
          type="button"
          @click="$emit('update:activeReportType', rt.id)"
          class="px-4 py-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
          :class="activeReportType === rt.id 
            ? 'bg-[#18181B] text-white border-transparent shadow-sm' 
            : 'bg-white hover:bg-charcoal-50/80 text-charcoal-800 border-charcoal-200 shadow-2xs'">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0"><i :class="['ph', rt.icon, 'text-base', activeReportType === rt.id ? 'text-white' : 'text-charcoal-400']"></i></span>
            <h4 class="font-semibold text-xs sm:text-sm tracking-tight leading-snug truncate">{{ rt.label }}</h4>
          </div>
          <span v-if="activeReportType === rt.id" class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/20 text-white uppercase tracking-wider shrink-0">
            Activo
          </span>
        </button>
      </div>

      <!-- BARRA DE FILTROS AVANZADOS -->
      <div class="bg-white rounded-3xl border border-charcoal-200 p-5 shadow-sm space-y-4 shrink-0">
        
        <!-- Fila Superior: Presets de Fecha y Acciones -->
        <div class="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border-b border-charcoal-100 pb-3">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs font-bold text-charcoal-400 uppercase tracking-wider mr-1">Periodo:</span>
            <button
              v-for="p in [
                { id: 'hoy', label: 'Hoy' },
                { id: 'ayer', label: 'Ayer' },
                { id: 'semana', label: 'Esta Semana' },
                { id: 'quincena', label: 'Esta Quincena' },
                { id: 'mes', label: 'Este Mes' },
                { id: 'todos', label: 'Histórico' },
                { id: 'custom', label: 'Personalizado' }
              ]"
              :key="p.id"
              type="button"
              @click="$emit('update-date-preset', p.id)"
              class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
              :class="datePreset === p.id ? 'bg-charcoal-900 text-white' : 'bg-charcoal-50 hover:bg-charcoal-100 text-charcoal-700 border border-charcoal-200'">
              {{ p.label }}
            </button>
          </div>

          <button
            type="button"
            @click="$emit('reset-filters')"
            class="text-xs font-semibold text-charcoal-500 hover:text-black flex items-center gap-1 cursor-pointer">
            <i class="ph ph-arrow-counter-clockwise"></i>
            <span>Limpiar Filtros</span>
          </button>
        </div>

        <!-- Fila Inferior: Selectores de Rango y Catálogos -->
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 pt-1 text-xs">
          
          <!-- Rango Desde -->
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
              compact
              @change="$emit('custom-date-change', 'start')"
            />
          </div>

          <!-- Rango Hasta -->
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
              compact
              @change="$emit('custom-date-change', 'end')"
            />
          </div>

          <!-- Filtro Colaborador -->
          <div>
            <label class="block font-bold text-charcoal-600 mb-1">Colaborador</label>
            <HeaderSelect
              :model-value="filterEmployee"
              @update:model-value="$emit('update:filterEmployee', $event)"
              :options="employeeSelectOptions"
              icon="ph-user"
              ariaLabel="Filtrar por colaborador"
              menuWidth="w-72"
              block
              compact
              searchable
              searchPlaceholder="Buscar por ID o nombre..."
            />
          </div>

          <!-- Filtro Reloj Checador -->
          <div>
            <label class="block font-bold text-charcoal-600 mb-1">Reloj Checador</label>
            <HeaderSelect
              :model-value="filterReloj"
              @update:model-value="$emit('update:filterReloj', $event)"
              :options="relojSelectOptions"
              icon="ph-fingerprint"
              ariaLabel="Filtrar por reloj checador"
              menuWidth="w-64"
              block
              compact
            />
          </div>

          <!-- Filtro Área -->
          <div>
            <label class="block font-bold text-charcoal-600 mb-1">Área / Turno</label>
            <HeaderSelect
              :model-value="filterArea"
              @update:model-value="$emit('update:filterArea', $event)"
              :options="areaSelectOptions"
              icon="ph-stack"
              ariaLabel="Filtrar por área"
              menuWidth="w-64"
              block
              compact
            />
          </div>

          <!-- Filtro Estatus Checada -->
          <div>
            <label class="block font-bold text-charcoal-600 mb-1">Filtro Estatus</label>
            <HeaderSelect
              :model-value="filterStatus"
              @update:model-value="$emit('update:filterStatus', $event)"
              :options="statusSelectOptions"
              icon="ph-funnel"
              ariaLabel="Filtrar por estatus de checada"
              align="right"
              menuWidth="w-64"
              block
              compact
            />
          </div>

        </div>

      </div>

      <!-- TABLA PRINCIPAL DE DATOS DEL REPORTE -->
      <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex-1 flex flex-col min-h-[220px]">
        
        <!-- Barra de título y buscador dentro de la tabla -->
        <div class="p-4 sm:p-5 border-b border-charcoal-100 rounded-t-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-charcoal-50/50 shrink-0">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0">
              <i :class="['ph', reportTypes.find(r => r.id === activeReportType)?.icon || 'ph-chart-bar', 'text-lg text-charcoal-400']"></i>
            </span>
            <p class="text-xs text-charcoal-500 min-w-0">
              <b class="text-charcoal-800">{{ filteredRows.length }}</b> registros encontrados
            </p>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <div class="flex items-center gap-1.5 shrink-0">
              <HeaderSelect
                :model-value="sortKey"
                @update:model-value="$emit('update:sortKey', $event)"
                :options="sortSelectOptions"
                icon="ph-arrows-down-up"
                prefix="Orden:"
                ariaLabel="Ordenar reporte por"
                align="right"
                menuWidth="w-60"
                compact
              />
              <button
                type="button"
                @click="$emit('toggle-sort-dir')"
                :title="sortDir === 'asc' ? 'Orden ascendente (clic para descendente)' : 'Orden descendente (clic para ascendente)'"
                class="h-9 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs">
                <i :class="['ph text-sm text-charcoal-600', sortDir === 'asc' ? 'ph-sort-ascending' : 'ph-sort-descending']"></i>
                <span>{{ sortDir === 'asc' ? 'Asc' : 'Desc' }}</span>
              </button>
            </div>

            <div class="relative w-full sm:w-64">
              <i class="ph ph-magnifying-glass absolute left-3 top-2.5 text-charcoal-400 text-sm"></i>
              <input
                type="text"
                :value="searchQuery"
                @input="$emit('update:searchQuery', $event.target.value)"
                placeholder="Buscar en el reporte..."
                class="w-full h-9 pl-9 pr-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>
          </div>
        </div>

        <!-- TABLA DINÁMICA SEGÚN REPORTE -->
        <div class="flex-1 overflow-auto min-h-0 rounded-b-3xl">
          
          <!-- REPORTE 1: EMPLEADOS / PRE-NÓMINA -->
          <table v-if="activeReportType === 'empleados'" class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'codigo_empleado')" class="py-3 px-5 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">ID <i :class="['ph text-xs', sortIconClass('codigo_empleado')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area_nombre')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área / Turno <i :class="['ph text-xs', sortIconClass('area_nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'dias_asistidos')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Días Asist. <i :class="['ph text-xs', sortIconClass('dias_asistidos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'retardos')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Retardos <i :class="['ph text-xs', sortIconClass('retardos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'dias_incompletos')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Incompletos <i :class="['ph text-xs', sortIconClass('dias_incompletos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'horas_trabajadas')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Horas Trab. <i :class="['ph text-xs', sortIconClass('horas_trabajadas')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_validas')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Válidas <i :class="['ph text-xs', sortIconClass('total_validas')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_rebotes')" class="py-3 px-3 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Rebotes <i :class="['ph text-xs', sortIconClass('total_rebotes')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'estatus')" class="py-3 px-5 text-right cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-end gap-1">Estatus Pre-Nómina <i :class="['ph text-xs', sortIconClass('estatus')]"></i></span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="row.codigo_empleado" class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-3.5 px-5 mono-code font-bold text-charcoal-900">#{{ row.codigo_empleado }}</td>
                <td class="py-3.5 px-4">
                  <div class="font-bold text-charcoal-900">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400">{{ row.puesto }}</div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="font-medium text-charcoal-800">{{ row.area_nombre }}</div>
                  <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span v-if="row.sucursal_base_nombre" class="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-700 text-[9px] font-bold uppercase tracking-wider">Base: {{ row.sucursal_base_nombre }}</span>
                    <span v-if="row.horario_origen === 'PERSONALIZADO'" class="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[9px] font-bold uppercase tracking-wider">Personalizado</span>
                    <span v-else-if="row.es_horario_mixto" class="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-700 text-[9px] font-bold uppercase tracking-wider">Mixto</span>
                    <span v-if="row.horario_origen !== 'PERSONALIZADO'" class="text-[10px] text-charcoal-400 mono-code">{{ row.horario_nombre || row.turno }}</span>
                  </div>
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900 bg-charcoal-50/50">
                  {{ row.dias_asistidos ?? row.dias_activos ?? 0 }}
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold" :class="(row.retardos > 0) ? 'text-rose-600' : 'text-charcoal-400'">
                  {{ row.retardos || 0 }}
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold" :class="(row.dias_incompletos > 0) ? 'text-charcoal-900' : 'text-charcoal-400'">
                  {{ row.dias_incompletos || 0 }}
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900">
                  {{ row.horas_trabajadas || 0 }}h
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-bold text-charcoal-900">
                  {{ row.total_validas || 0 }}
                </td>
                <td class="py-3.5 px-3 text-center mono-code font-semibold text-charcoal-400">
                  {{ row.total_rebotes || 0 }}
                </td>
                <td class="py-3.5 px-5 text-right">
                  <div class="inline-flex items-center justify-end gap-2.5">
                    <span v-if="row.total_validas > 0" class="text-[11px] font-semibold"
                      :class="{
                        'text-charcoal-900': row.estatus === 'ASISTENCIA PUNTUAL',
                        'text-rose-600': row.estatus && row.estatus.includes('RETARDO'),
                        'text-charcoal-600': row.estatus && row.estatus.includes('INCOMPLETO') && !row.estatus.includes('RETARDO'),
                        'text-charcoal-400': !row.estatus || row.estatus === 'SIN REGISTROS'
                      }">
                      {{ row.estatus }}
                    </span>
                    <span v-else class="text-[11px] font-semibold text-charcoal-400">
                      SIN REGISTROS
                    </span>
                    <button
                      type="button"
                      @click="$emit('open-incidencias', row)"
                      title="Ver resumen de retardos e incidencias"
                      aria-label="Ver resumen de retardos e incidencias"
                      class="w-7 h-7 rounded-xl inline-flex items-center justify-center border border-charcoal-200 bg-white text-charcoal-500 hover:bg-[#18181B] hover:text-white hover:border-[#18181B] transition-all cursor-pointer shrink-0 shadow-2xs">
                      <i class="ph ph-eye text-sm"></i>
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="10" class="py-12 text-center text-charcoal-400">
                  No se encontraron colaboradores para los filtros seleccionados.
                </td>
              </tr>
            </tbody>
          </table>

          <!-- REPORTE 2: BITÁCORA DETALLADA -->
          <table v-else-if="activeReportType === 'bitacora'" class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'id')" class="py-3 px-5 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">ID <i :class="['ph text-xs', sortIconClass('id')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'codigo_empleado')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Empleado <i :class="['ph text-xs', sortIconClass('codigo_empleado')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área <i :class="['ph text-xs', sortIconClass('area')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'reloj_nombre')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Reloj Checador <i :class="['ph text-xs', sortIconClass('reloj_nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'metodo')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Método de Acceso <i :class="['ph text-xs', sortIconClass('metodo')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'fecha_hora_evento')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Fecha y Hora <i :class="['ph text-xs', sortIconClass('fecha_hora_evento')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'es_rebote')" class="py-3 px-5 text-right cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-end gap-1">Estatus Anti-Rebote <i :class="['ph text-xs', sortIconClass('es_rebote')]"></i></span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="row.id" class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-3.5 px-5 mono-code font-bold text-charcoal-500">#{{ row.id }}</td>
                <td class="py-3.5 px-4">
                  <div class="font-bold text-charcoal-900">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400 mono-code">Código #{{ row.codigo_empleado }}</div>
                </td>
                <td class="py-3.5 px-4 font-medium text-charcoal-800">{{ row.area }}</td>
                <td class="py-3.5 px-4 text-charcoal-700 font-medium">
                  <div>{{ row.reloj_nombre }}</div>
                  <div v-if="row.sucursal_nombre" class="text-[10px] text-charcoal-400">Suc. {{ row.sucursal_nombre }}</div>
                </td>
                <td class="py-3.5 px-4">
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-700">
                    <i :class="['ph text-charcoal-400', row.metodo === 'ROSTRO' ? 'ph-scan' : (row.metodo === 'HUELLA' ? 'ph-fingerprint' : 'ph-key')]"></i>
                    <span>{{ row.metodo }}</span>
                  </span>
                </td>
                <td class="py-3.5 px-4 mono-code text-[11px] text-charcoal-800 font-semibold">
                  {{ row.fecha_hora_display }}
                </td>
                <td class="py-3.5 px-5 text-right">
                  <span v-if="!row.es_rebote" class="text-[11px] font-semibold text-charcoal-900">
                    VÁLIDO
                  </span>
                  <span v-else class="text-[11px] font-medium text-charcoal-400">
                    REBOTE &lt;180S
                  </span>
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="7" class="py-12 text-center text-charcoal-400">
                  No hay registros de checadas en este periodo con los filtros seleccionados.
                </td>
              </tr>
            </tbody>
          </table>

          <!-- REPORTE 3: RELOJES CHECADORES -->
          <table v-else-if="activeReportType === 'relojes'" class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-5 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Reloj / Terminal <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'ip')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Dirección IP <i :class="['ph text-xs', sortIconClass('ip')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'ubicacion')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Ubicación <i :class="['ph text-xs', sortIconClass('ubicacion')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_eventos_periodo')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Eventos en Periodo <i :class="['ph text-xs', sortIconClass('total_eventos_periodo')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'validas')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Checadas Válidas <i :class="['ph text-xs', sortIconClass('validas')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'rebotes')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Rebotes Depurados <i :class="['ph text-xs', sortIconClass('rebotes')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'usuarios_distintos')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Usuarios Únicos <i :class="['ph text-xs', sortIconClass('usuarios_distintos')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'ultimo_envio')" class="py-3 px-5 text-right cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-end gap-1">Último Envío <i :class="['ph text-xs', sortIconClass('ultimo_envio')]"></i></span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="row.id" class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-4 px-5">
                  <div class="font-bold text-charcoal-900">{{ row.nombre }}</div>
                  <div class="text-[10px] text-charcoal-400">
                    {{ row.modelo }}<span v-if="row.sucursal_nombre"> · Suc. {{ row.sucursal_nombre }}</span>
                  </div>
                </td>
                <td class="py-4 px-4 mono-code text-charcoal-800 font-bold">{{ row.ip }}</td>
                <td class="py-4 px-4 text-charcoal-700">{{ row.ubicacion }}</td>
                <td class="py-4 px-4 text-center mono-code font-bold text-charcoal-900 text-sm">
                  {{ row.total_eventos_periodo }}
                </td>
                <td class="py-4 px-4 text-center mono-code font-bold text-charcoal-900">
                  {{ row.validas }}
                </td>
                <td class="py-4 px-4 text-center mono-code font-semibold text-charcoal-400">
                  {{ row.rebotes }}
                </td>
                <td class="py-4 px-4 text-center mono-code font-bold text-charcoal-900">
                  {{ row.usuarios_distintos }}
                </td>
                <td class="py-4 px-5 text-right mono-code text-[11px]"
                  :class="(row.ultimo_envio && row.ultimo_envio !== 'Sin envíos') ? 'text-charcoal-700 font-medium' : 'text-charcoal-400'">
                  {{ row.ultimo_envio || row.ultima_actividad || 'Sin envíos' }}
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="8" class="py-12 text-center text-charcoal-400">
                  No se encontraron terminales registradas.
                </td>
              </tr>
            </tbody>
          </table>

          <!-- REPORTE 4: ÁREAS Y TURNOS -->
          <table v-else-if="activeReportType === 'areas'" class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'codigo')" class="py-3 px-5 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Código <i :class="['ph text-xs', sortIconClass('codigo')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área / Departamento <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'responsable')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Responsable <i :class="['ph text-xs', sortIconClass('responsable')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'turno')" class="py-3 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Turno y Horario <i :class="['ph text-xs', sortIconClass('turno')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'plantilla')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Plantilla Total <i :class="['ph text-xs', sortIconClass('plantilla')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'colaboradores_presentes')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Colaboradores Presentes <i :class="['ph text-xs', sortIconClass('colaboradores_presentes')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'cobertura_pct')" class="py-3 px-4 text-center cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-center gap-1">Cobertura <i :class="['ph text-xs', sortIconClass('cobertura_pct')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'total_validas')" class="py-3 px-5 text-right cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center justify-end gap-1">Marcajes Válidos <i :class="['ph text-xs', sortIconClass('total_validas')]"></i></span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="row in filteredRows" :key="row.id" class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-4 px-5 mono-code font-bold text-charcoal-600">{{ row.codigo }}</td>
                <td class="py-4 px-4">
                  <div class="font-bold text-charcoal-900">{{ row.nombre }}</div>
                  <div v-if="row.sucursal_nombre" class="text-[10px] text-charcoal-400">Suc. {{ row.sucursal_nombre }}</div>
                </td>
                <td class="py-4 px-4 text-charcoal-700 font-medium">{{ row.responsable }}</td>
                <td class="py-4 px-4">
                  <div class="font-medium text-charcoal-800">{{ row.turno }}</div>
                  <div class="text-[10px] text-charcoal-400 mono-code">{{ row.horario }}</div>
                </td>
                <td class="py-4 px-4 text-center mono-code font-bold text-charcoal-900">
                  {{ row.plantilla }} personas
                </td>
                <td class="py-4 px-4 text-center mono-code font-bold text-charcoal-900">
                  {{ row.colaboradores_presentes }}
                </td>
                <td class="py-4 px-4 text-center">
                  <div class="inline-flex items-center gap-1.5">
                    <span class="mono-code font-bold text-charcoal-900">{{ row.cobertura_pct }}%</span>
                    <div class="w-12 h-2 rounded-full bg-charcoal-100 overflow-hidden">
                      <div class="h-full bg-charcoal-900 rounded-full" :style="{ width: row.cobertura_pct + '%' }"></div>
                    </div>
                  </div>
                </td>
                <td class="py-4 px-5 text-right mono-code font-black text-charcoal-900 text-sm">
                  {{ row.total_validas }}
                </td>
              </tr>
              <tr v-if="!filteredRows.length">
                <td colspan="8" class="py-12 text-center text-charcoal-400">
                  No se encontraron áreas registradas.
                </td>
              </tr>
            </tbody>
          </table>

        </div>

      </div>

    </div>
  `
};
