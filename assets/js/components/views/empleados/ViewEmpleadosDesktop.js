// Component: ViewEmpleadosDesktop
// Desktop layout (>= 1180px) para Plantilla de Empleados

import HeaderSelect from '../../HeaderSelect.js';

export default {
  name: 'ViewEmpleadosDesktop',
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
    sortSelectOptions: { type: Array, default: () => [] },
    sortIconClass: { type: Function, required: true }
  },
  emits: [
    'update:searchQuery',
    'update:selectedBranchFilter',
    'update:selectedArea',
    'update:selectedStatusFilter',
    'update:sortKey',
    'toggle-sort',
    'toggle-sort-dir',
    'reset-filters',
    'open-csv',
    'open-edit'
  ],
  template: `
    <div class="w-full flex-1 min-h-0 flex flex-col space-y-5 animate-in fade-in duration-150">

      <!-- FILTERS & INFO -->
      <div class="bg-white rounded-3xl p-4 border border-charcoal-200 shadow-sm flex flex-col gap-3 shrink-0">
        <div class="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div class="relative flex-1 max-w-md">
            <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400"></i>
            <input
              :value="searchQuery"
              @input="$emit('update:searchQuery', $event.target.value)"
              type="text"
              placeholder="Buscar por nombre, ID, CONTPAQi, área o puesto..."
              class="w-full pl-10 pr-4 py-2 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <HeaderSelect
              :model-value="selectedBranchFilter"
              @update:model-value="$emit('update:selectedBranchFilter', $event)"
              :options="branchFilterOptions"
              icon="ph-map-pin"
              ariaLabel="Filtrar por sucursal base"
              menuWidth="w-64"
              compact
            />
            <HeaderSelect
              :model-value="selectedArea"
              @update:model-value="$emit('update:selectedArea', $event)"
              :options="areaFilterOptions"
              icon="ph-stack"
              ariaLabel="Filtrar por área"
              menuWidth="w-60"
              compact
            />
            <HeaderSelect
              :model-value="selectedStatusFilter"
              @update:model-value="$emit('update:selectedStatusFilter', $event)"
              :options="statusFilterOptions"
              icon="ph-funnel"
              ariaLabel="Filtrar por estado de registro"
              menuWidth="w-64"
              compact
            />

            <div class="flex items-center gap-1.5">
              <HeaderSelect
                :model-value="sortKey"
                @update:model-value="$emit('update:sortKey', $event)"
                :options="sortSelectOptions"
                icon="ph-arrows-down-up"
                prefix="Orden:"
                ariaLabel="Ordenar catálogo por"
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

            <button
              v-if="hasActiveFilters"
              type="button"
              @click="$emit('reset-filters')"
              class="h-9 px-3 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-charcoal-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors">
              <i class="ph ph-arrow-counter-clockwise text-sm"></i>
              <span>Limpiar</span>
            </button>

            <button
              type="button"
              @click="$emit('open-csv')"
              class="h-9 px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
              <i class="ph ph-file-csv text-sm"></i>
              <span>Importar / Plantilla CSV</span>
            </button>
          </div>
        </div>
      </div>

      <!-- EMPLOYEES TABLE / EMPTY STATE -->
      <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex-1 flex flex-col min-h-[220px]">
        <div v-if="!filteredEmployees.length" class="flex-1 flex flex-col items-center justify-center p-10 text-center min-h-[280px]">
          <i class="ph ph-users-three text-5xl text-charcoal-300 mb-3"></i>
          <p class="text-sm font-bold text-charcoal-800">
            {{ employees.length === 0 ? 'Sin colaboradores registrados en esta empresa' : 'No hay colaboradores que coincidan con el filtro' }}
          </p>
          <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
            {{ employees.length === 0 ? 'Los colaboradores se registrarán automáticamente como "Empleado #ID" al realizar su primera checada en cualquier reloj de la empresa.' : 'Prueba ajustando el texto de búsqueda, sucursal base, área o estado seleccionado.' }}
          </p>
        </div>

        <div v-else class="flex-1 overflow-auto min-h-0">
          <table class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="$emit('toggle-sort', 'codigo_empleado')" class="py-3.5 px-6 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">ID Reloj <i :class="['ph text-xs', sortIconClass('codigo_empleado')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'nombre')" class="py-3.5 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'area_nombre')" class="py-3.5 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área y Horario <i :class="['ph text-xs', sortIconClass('area_nombre')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'tiene_huella')" class="py-3.5 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Huella (Reloj Local) <i :class="['ph text-xs', sortIconClass('tiene_huella')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'tiene_rostro')" class="py-3.5 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Rostro (Reloj Local) <i :class="['ph text-xs', sortIconClass('tiene_rostro')]"></i></span>
                </th>
                <th @click="$emit('toggle-sort', 'sucursal_base_nombre')" class="py-3.5 px-4 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Sucursal Base <i :class="['ph text-xs', sortIconClass('sucursal_base_nombre')]"></i></span>
                </th>
                <th class="py-3.5 px-6 text-right">Gestión RH</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="emp in filteredEmployees" :key="emp.codigo_empleado" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-4 px-6 mono-code font-black text-sm text-charcoal-900">
                  <div>#{{ emp.codigo_empleado }}</div>
                  <div v-if="emp.codigo_contpaqi" class="text-[10px] font-medium text-charcoal-400 mt-0.5">
                    CONTPAQi: {{ emp.codigo_contpaqi }}
                  </div>
                </td>
                <td class="py-4 px-4">
                  <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                      {{ (emp.nombre || 'E').slice(0, 2).toUpperCase() }}
                    </div>
                    <div>
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-bold text-charcoal-900 text-sm">{{ emp.nombre }}</span>
                        <span
                          v-if="emp.sin_nombre"
                          class="text-[11px] font-medium text-charcoal-400">
                          Sin nombre asignado
                        </span>
                      </div>
                      <div class="text-[11px] text-charcoal-500">{{ emp.puesto }}</div>
                    </div>
                  </div>
                </td>
                <td class="py-4 px-4">
                  <div class="font-semibold text-charcoal-900">{{ emp.area_nombre }}</div>
                  <div v-if="emp.horario_origen === 'PERSONALIZADO'" class="mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span class="px-1.5 py-0.5 rounded bg-[#18181B] text-white text-[9px] font-bold uppercase tracking-wider">Personalizado</span>
                    <span class="text-[11px] text-charcoal-600 mono-code">{{ emp.horario_es_mixto ? 'Mixto' : (emp.horario_resumen || emp.turno) }}</span>
                  </div>
                  <div v-else-if="emp.horario_origen === 'ASIGNADO'" class="mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span class="px-1.5 py-0.5 rounded bg-charcoal-100 text-charcoal-800 text-[9px] font-bold uppercase tracking-wider">{{ emp.horario_nombre }}</span>
                    <span class="text-[11px] text-charcoal-500 mono-code">{{ emp.horario_es_mixto ? 'Mixto' : emp.horario_resumen }}</span>
                  </div>
                  <div v-else-if="emp.horario_origen === 'DEFAULT'" class="text-[11px] text-charcoal-400 mt-0.5">
                    Por defecto · <span class="mono-code">{{ emp.horario_es_mixto ? 'Mixto' : (emp.horario_resumen || emp.turno) }}</span>
                  </div>
                  <div v-else class="text-[11px] text-charcoal-400 mt-0.5">
                    Heredado · <span class="mono-code">{{ emp.horario_es_mixto ? 'Mixto' : (emp.horario_resumen || emp.turno) }}</span>
                  </div>
                </td>
                <td class="py-4 px-4">
                  <span v-if="emp.tiene_huella" class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-900">
                    <i class="ph ph-fingerprint text-sm"></i> ACTIVA EN RELOJ
                  </span>
                  <span v-else class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-400">
                    SIN REGISTRO
                  </span>
                </td>
                <td class="py-4 px-4">
                  <span v-if="emp.tiene_rostro" class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-900">
                    <i class="ph ph-scan-smiley text-sm"></i> ACTIVO EN RELOJ
                  </span>
                  <span v-else class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-400">
                    SIN REGISTRO
                  </span>
                </td>
                <td class="py-4 px-4">
                  <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-800 text-[11px] font-bold">
                    <i class="ph ph-map-pin text-xs text-charcoal-500"></i>
                    <span>{{ emp.sucursal_base_nombre || 'Sin asignar' }}</span>
                  </div>
                  <div class="mono-code text-[10px] text-charcoal-400 mt-1">
                    Alta: {{ emp.reloj_asignado || 'Terminal' }}
                  </div>
                </td>
                <td class="py-4 px-6 text-right">
                  <button
                    type="button"
                    @click="$emit('open-edit', emp)"
                    class="px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-black text-white text-[11px] font-semibold transition-colors cursor-pointer">
                    <i class="ph ph-pencil-simple"></i> Editar Datos / Nombre
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `
};
