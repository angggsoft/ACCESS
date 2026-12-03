// Component: ViewInicioMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Inicio: flujo vertical natural, gráfica/heatmap táctiles y cards/tabla sticky

import { useViewport } from '../../../composables/useViewport.js';

export default {
  name: 'ViewInicioMobile',
  props: {
    recentRecords: { type: Array, default: () => [] },
    devices: { type: Array, default: () => [] },
    employees: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    period: { type: String, default: '14d' },
    isAllBranches: { type: Boolean, default: false },
    periodLabel: { type: String, default: '14 días' },
    checadasHoy: { type: Number, default: 0 },
    checadasSubtitle: { type: String, default: '' },
    empleadosPresentes: { type: Number, default: 0 },
    totalRelojes: { type: Number, default: 0 },
    series: { type: Array, default: () => [] },
    totalPeriodo: { type: Number, default: 0 },
    chart: { type: Object, required: true },
    heat: { type: Array, default: () => [] },
    heatStyle: { type: Function, required: true },
    hoveredHeat: { type: Object, default: null },
    hoveredIndex: { type: Number, default: null },
    W: { type: Number, default: 800 },
    H: { type: Number, default: 200 },
    PAD_TOP: { type: Number, default: 18 },
    PAD_BOTTOM: { type: Number, default: 28 },
    ACCENT: { type: String, default: '#41C464' }
  },
  emits: ['navigate', 'chart-move', 'chart-leave', 'chart-select-index', 'heat-hover'],
  setup(props, { emit }) {
    const { isMobile } = useViewport();

    function onChartTouchOrClick(e) {
      if (!props.series.length) return;
      const target = e.currentTarget;
      if (!target) return;
      const clientX = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      if (typeof clientX !== 'number') return;
      const rect = target.getBoundingClientRect();
      if (!rect.width) return;
      const normalizedX = ((clientX - rect.left) / rect.width) * props.W;
      const step = props.W / Math.max(1, props.series.length - 1);
      const idx = Math.round(normalizedX / step);
      if (idx >= 0 && idx < props.series.length) {
        emit('chart-select-index', idx);
      }
    }

    function onHeatTap(h) {
      if (props.hoveredHeat && props.hoveredHeat.day === h.day) {
        emit('heat-hover', null);
      } else {
        emit('heat-hover', h);
      }
    }

    return {
      isMobile,
      onChartTouchOrClick,
      onHeatTap
    };
  },
  template: `
    <div class="w-full flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- 4 KPIs principales (2 cols móvil, 4 cols tablet) -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <button type="button" @click="$emit('navigate','monitor')" class="min-h-[44px] text-left bg-white rounded-3xl p-3.5 sm:px-5 sm:py-4 border border-charcoal-200 shadow-sm active:scale-[0.98] transition-all flex items-center gap-3 cursor-pointer">
          <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ checadasHoy }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs sm:text-sm font-bold text-charcoal-900 truncate">Checadas</p>
            <p class="text-[10px] sm:text-[11px] text-charcoal-400 truncate">{{ checadasSubtitle }}</p>
          </div>
          <i class="ph ph-fingerprint text-xl text-charcoal-300 shrink-0"></i>
        </button>

        <button type="button" @click="$emit('navigate','empleados')" class="min-h-[44px] text-left bg-white rounded-3xl p-3.5 sm:px-5 sm:py-4 border border-charcoal-200 shadow-sm active:scale-[0.98] transition-all flex items-center gap-3 cursor-pointer">
          <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ empleadosPresentes }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs sm:text-sm font-bold text-charcoal-900 truncate">Presentes</p>
            <p class="text-[10px] sm:text-[11px] text-charcoal-400 truncate">de {{ employees.length }} emp.</p>
          </div>
          <i class="ph ph-users-three text-xl text-charcoal-300 shrink-0"></i>
        </button>

        <button type="button" @click="$emit('navigate','relojes')" class="min-h-[44px] text-left bg-white rounded-3xl p-3.5 sm:px-5 sm:py-4 border border-charcoal-200 shadow-sm active:scale-[0.98] transition-all flex items-center gap-3 cursor-pointer">
          <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalRelojes }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs sm:text-sm font-bold text-charcoal-900 truncate">Relojes</p>
            <p class="text-[10px] sm:text-[11px] text-charcoal-400 truncate">registrados</p>
          </div>
          <i class="ph ph-clock text-xl text-charcoal-300 shrink-0"></i>
        </button>

        <button type="button" @click="$emit('navigate','areas')" class="min-h-[44px] text-left bg-white rounded-3xl p-3.5 sm:px-5 sm:py-4 border border-charcoal-200 shadow-sm active:scale-[0.98] transition-all flex items-center gap-3 cursor-pointer">
          <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none">{{ areas.length }}</span>
          <div class="min-w-0 flex-1">
            <p class="text-xs sm:text-sm font-bold text-charcoal-900 truncate">Áreas</p>
            <p class="text-[10px] sm:text-[11px] text-charcoal-400 truncate">configuradas</p>
          </div>
          <i class="ph ph-buildings text-xl text-charcoal-300 shrink-0"></i>
        </button>
      </div>

      <!-- GRÁFICA SVG + HEATMAP (1 col móvil, 2 cols tablet) -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">

        <!-- Tarjeta de Gráfica Táctil -->
        <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col justify-between">
          <div class="px-4 sm:px-5 pt-4 pb-1 flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <i class="ph ph-chart-line-up text-lg text-charcoal-400 shrink-0"></i>
                <h3 class="text-sm font-semibold text-charcoal-900 truncate">Tráfico de asistencia</h3>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 mono-code shrink-0">
                  {{ periodLabel }}
                </span>
              </div>
              <div v-if="hoveredIndex !== null && totalPeriodo > 0 && series[hoveredIndex]" class="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-900 text-[11px] font-semibold shrink-0">
                <span class="w-1.5 h-1.5 rounded-full bg-[#41C464]"></span>
                <span class="mono-code">{{ series[hoveredIndex].day }}: <b>{{ series[hoveredIndex].value }}</b></span>
              </div>
              <div v-else class="text-xs text-charcoal-500 shrink-0">
                Total: <b class="mono-code text-charcoal-900 font-bold">{{ totalPeriodo }}</b>
              </div>
            </div>
            <p class="text-[11px] text-charcoal-400">
              {{ period === 'hoy' ? 'Checadas por hora · toca la gráfica para inspeccionar' : 'Checadas válidas · toca la gráfica para inspeccionar' }}
            </p>
          </div>

          <div v-if="totalPeriodo === 0" class="flex-1 flex flex-col items-center justify-center p-6 text-center min-h-[170px]">
            <i class="ph ph-chart-line-up text-4xl text-charcoal-300 mb-2"></i>
            <p class="text-xs font-bold text-charcoal-800">Sin actividad en {{ periodLabel }}</p>
            <button
              v-if="devices.length === 0"
              type="button"
              @click="$emit('navigate', 'relojes')"
              class="mt-3 min-h-[44px] px-4 py-2 rounded-full bg-[#18181B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-plus-circle"></i>
              <span>Registrar Reloj</span>
            </button>
          </div>

          <div
            v-else
            class="w-full relative px-3 sm:px-4 pb-2 cursor-pointer"
            @mousemove="$emit('chart-move', $event)"
            @mouseleave="$emit('chart-leave')"
            @click="onChartTouchOrClick"
            @touchstart.passive="onChartTouchOrClick">
            <svg :viewBox="'0 0 ' + W + ' ' + H" class="w-full h-40 sm:h-44 overflow-visible" preserveAspectRatio="none">
              <defs>
                <linearGradient id="areaGradMobile" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" :stop-color="ACCENT" stop-opacity="0.25" />
                  <stop offset="75%" :stop-color="ACCENT" stop-opacity="0.04" />
                  <stop offset="100%" :stop-color="ACCENT" stop-opacity="0.0" />
                </linearGradient>
              </defs>

              <line
                v-for="(gy, idx) in chart.gridY"
                :key="'mgy-' + idx"
                x1="0"
                :y1="gy"
                :x2="W"
                :y2="gy"
                :stroke="idx === chart.gridY.length - 1 ? '#E4E4E7' : '#F4F4F5'"
                :stroke-dasharray="idx === chart.gridY.length - 1 ? 'none' : '4 4'"
                :stroke-width="idx === chart.gridY.length - 1 ? 1.5 : 1"
              />

              <path :d="chart.area" fill="url(#areaGradMobile)" />
              <path
                :d="chart.d"
                fill="none"
                :stroke="ACCENT"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              />

              <line
                v-if="hoveredIndex !== null && chart.xy[hoveredIndex]"
                :x1="chart.xy[hoveredIndex][0]"
                :y1="PAD_TOP"
                :x2="chart.xy[hoveredIndex][0]"
                :y2="H - PAD_BOTTOM"
                :stroke="ACCENT"
                stroke-width="1.5"
                stroke-dasharray="3 3"
              />

              <circle
                v-for="(p, i) in chart.xy"
                :key="'mpt-' + i"
                :cx="p[0]"
                :cy="p[1]"
                :r="hoveredIndex === i ? 6 : 3.5"
                :fill="hoveredIndex === i ? ACCENT : '#FFFFFF'"
                :stroke="ACCENT"
                :stroke-width="hoveredIndex === i ? 2.5 : 2"
                @click.stop="$emit('chart-select-index', i)"
                @touchstart.passive.stop="$emit('chart-select-index', i)"
              />

              <text
                v-for="(p, i) in chart.xy"
                :key="'mtxt-' + i"
                v-show="period === 'hoy'
                  ? ((i % 6 === 0 && i <= series.length - 4) || i === series.length - 1)
                  : (series.length > 14
                    ? ((i % 7 === 0 && i <= series.length - 4) || i === series.length - 1)
                    : ((i % 4 === 0 && i <= series.length - 3) || i === series.length - 1))"
                :x="p[0]"
                :y="H - 6"
                :text-anchor="i === 0 ? 'start' : (i === series.length - 1 ? 'end' : 'middle')"
                font-size="11"
                font-weight="500"
                fill="#94A3B8"
                class="mono-code">
                {{ period === 'hoy' ? series[i].day : series[i].day.slice(5) }}
              </text>
            </svg>
          </div>
        </div>

        <!-- Tarjeta de Heatmap Táctil -->
        <div class="bg-white rounded-3xl p-4 sm:p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-3">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <h3 class="text-sm font-semibold text-charcoal-900 flex items-center gap-2 min-w-0">
                <i class="ph ph-pulse text-lg text-charcoal-400 shrink-0"></i>
                <span v-if="hoveredHeat" class="mono-code text-xs truncate">{{ hoveredHeat.value }} {{ hoveredHeat.value === 1 ? 'checada' : 'checadas' }} · {{ hoveredHeat.day }}</span>
                <span v-else class="truncate">Actividad reciente</span>
              </h3>
              <div class="flex items-center gap-1 text-[10px] text-charcoal-400 shrink-0">
                <span>-</span>
                <span
                  v-for="lvl in [0, 1, 2, 3, 4]"
                  :key="'mleg-' + lvl"
                  class="w-2.5 h-2.5 rounded-[3px] border inline-block"
                  :style="heatStyle(lvl)">
                </span>
                <span>+</span>
              </div>
            </div>

            <div
              class="grid gap-1.5 my-3"
              :class="heat.length === 24 ? 'grid-cols-8' : (heat.length > 14 ? 'grid-cols-10' : 'grid-cols-7')">
              <button
                v-for="h in heat"
                :key="'mh-' + h.day"
                type="button"
                :aria-label="h.day + ': ' + h.value + ' checadas'"
                @mouseenter="$emit('heat-hover', h)"
                @mouseleave="$emit('heat-hover', null)"
                @click="onHeatTap(h)"
                class="aspect-square rounded-md border transition-all duration-150 cursor-pointer"
                :class="hoveredHeat && hoveredHeat.day === h.day ? 'ring-2 ring-charcoal-900 scale-110' : ''"
                :style="heatStyle(h.level)">
              </button>
            </div>
          </div>

          <button
            type="button"
            @click="$emit('navigate','reportes')"
            class="w-full min-h-[44px] text-xs font-bold bg-[#18181B] hover:bg-black text-white py-2.5 rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs">
            <i class="ph ph-file-csv text-base"></i>
            <span>Ver pre-nómina</span>
          </button>
        </div>

      </div>

      <!-- ÚLTIMAS CHECADAS EN TIEMPO REAL -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">
        <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 flex items-center justify-between gap-2 bg-white">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
            <h3 class="text-sm font-semibold text-charcoal-900 truncate">Últimas checadas</h3>
            <span class="text-[11px] text-charcoal-400 mono-code font-medium shrink-0">({{ recentRecords.length }})</span>
          </div>
          <button
            type="button"
            @click="$emit('navigate','monitor')"
            class="min-h-[44px] px-2 text-xs font-semibold text-charcoal-600 hover:text-charcoal-900 flex items-center gap-1 cursor-pointer shrink-0">
            <span>Bitácora</span>
            <i class="ph ph-arrow-right"></i>
          </button>
        </div>

        <div v-if="!recentRecords.length" class="flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-fingerprint text-4xl text-charcoal-300 mb-2"></i>
          <p class="text-sm font-bold text-charcoal-800">
            {{ devices.length === 0 ? 'Aún no hay relojes checadores registrados' : 'Sin checadas registradas en este periodo' }}
          </p>
          <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
            {{ devices.length === 0 ? 'Da de alta tu primer reloj Hikvision para generar su URL de Webhook Push.' : 'Las checadas enviadas por tu reloj aparecerán aquí en tiempo real.' }}
          </p>
        </div>

        <!-- MÓVIL (< 768px): LISTA DE TARJETAS APILADAS -->
        <div v-else-if="isMobile" class="p-3 space-y-2.5 bg-offwhite/50">
          <div
            v-for="rec in recentRecords"
            :key="'mrec-' + rec.id"
            class="bg-white rounded-2xl border border-charcoal-200 p-3.5 shadow-2xs space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-8 h-8 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                  {{ (rec.nombre || 'E').slice(0, 2).toUpperCase() }}
                </div>
                <div class="min-w-0">
                  <p class="text-xs font-bold text-charcoal-900 truncate">{{ rec.nombre }}</p>
                  <p class="text-[10px] mono-code text-charcoal-400 truncate">#{{ rec.codigo_empleado }}</p>
                </div>
              </div>

              <span
                v-if="rec.es_rebote"
                class="px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-500 text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                <i class="ph ph-warning-circle"></i> REBOTE
              </span>
              <span
                v-else
                class="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                <i class="ph ph-check-circle"></i> VÁLIDO
              </span>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-2 border-t border-charcoal-100 text-[11px]">
              <div class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Fecha y Hora</span>
                <span class="mono-code font-semibold text-charcoal-800 truncate block">{{ rec.fecha_hora_display }}</span>
              </div>
              <div class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Área</span>
                <span class="font-semibold text-charcoal-700 truncate block">{{ rec.area }}</span>
              </div>
              <div class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Método</span>
                <span class="inline-flex items-center gap-1 font-semibold text-charcoal-700">
                  <i class="ph text-charcoal-400" :class="{
                    'ph-fingerprint': rec.metodo === 'HUELLA',
                    'ph-scan-smiley': rec.metodo === 'ROSTRO',
                    'ph-password': rec.metodo === 'PIN'
                  }"></i>
                  {{ rec.metodo }}
                </span>
              </div>
              <div v-if="isAllBranches" class="min-w-0">
                <span class="text-[10px] uppercase font-bold text-charcoal-400 block">Sucursal / Reloj</span>
                <span class="font-semibold text-charcoal-700 truncate block">{{ rec.sucursal_nombre || rec.reloj_nombre || 'Sucursal' }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- TABLET (768px..1179px): TABLA CON SCROLL HORIZONTAL Y COLABORADOR STICKY -->
        <div v-else class="overflow-x-auto">
          <table class="w-full min-w-[700px] text-left border-collapse">
            <thead class="bg-charcoal-50 border-b border-charcoal-100 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
              <tr>
                <th class="py-2.5 px-4 sticky left-0 z-20 bg-charcoal-50 border-r border-charcoal-100">Colaborador</th>
                <th class="py-2.5 px-4">Área</th>
                <th v-if="isAllBranches" class="py-2.5 px-4">Sucursal / Reloj</th>
                <th class="py-2.5 px-4">Método</th>
                <th class="py-2.5 px-4">Fecha y Hora Reloj</th>
                <th class="py-2.5 px-5 text-right">Estatus Pre-Nómina</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr
                v-for="rec in recentRecords"
                :key="'trec-' + rec.id"
                class="hover:bg-charcoal-50/60 transition-colors">
                <td class="py-3 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100">
                  <div class="flex items-center gap-2.5">
                    <div class="w-7 h-7 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[10px] font-bold shrink-0">
                      {{ (rec.nombre || 'E').slice(0, 2).toUpperCase() }}
                    </div>
                    <div class="min-w-0">
                      <span class="font-bold text-charcoal-900 block truncate max-w-[160px]">{{ rec.nombre }}</span>
                      <span class="text-[10px] mono-code text-charcoal-400">#{{ rec.codigo_empleado }}</span>
                    </div>
                  </div>
                </td>
                <td class="py-3 px-4 text-charcoal-600 font-medium whitespace-nowrap">
                  {{ rec.area }}
                </td>
                <td v-if="isAllBranches" class="py-3 px-4 whitespace-nowrap">
                  <span class="font-semibold text-charcoal-800 block leading-tight">{{ rec.sucursal_nombre || 'Sucursal' }}</span>
                  <span class="text-[10px] text-charcoal-400 mono-code">{{ rec.reloj_nombre }}</span>
                </td>
                <td class="py-3 px-4 whitespace-nowrap">
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-charcoal-700">
                    <i class="ph text-charcoal-400" :class="{
                      'ph-fingerprint': rec.metodo === 'HUELLA',
                      'ph-scan-smiley': rec.metodo === 'ROSTRO',
                      'ph-password': rec.metodo === 'PIN'
                    }"></i>
                    {{ rec.metodo }}
                  </span>
                </td>
                <td class="py-3 px-4 mono-code text-charcoal-600 whitespace-nowrap">
                  {{ rec.fecha_hora_display }}
                </td>
                <td class="py-3 px-5 text-right whitespace-nowrap">
                  <span
                    v-if="rec.es_rebote"
                    class="inline-flex items-center gap-1 text-[11px] font-medium text-charcoal-400">
                    <i class="ph ph-warning-circle"></i> REBOTE &lt;180s
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-charcoal-900">
                    <i class="ph ph-check-circle"></i> VÁLIDO
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `
};
