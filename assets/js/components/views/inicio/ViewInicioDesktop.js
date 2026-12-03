// Component: ViewInicioDesktop
// Desktop layout (>= 1180px) para Inicio: KPIs, Gráfica SVG + Heatmap y Tabla inferior fija con scroll interno

export default {
  name: 'ViewInicioDesktop',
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
  emits: ['navigate', 'chart-move', 'chart-leave', 'heat-hover'],
  template: `
    <div class="w-full flex-1 min-h-0 flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- 4 KPIs principales -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
        <button type="button" @click="$emit('navigate','monitor')" class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md transition-shadow flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ checadasHoy }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Checadas</p>
            <p class="text-[11px] text-charcoal-400">{{ checadasSubtitle }}</p>
          </div>
          <i class="ph ph-fingerprint text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
        <button type="button" @click="$emit('navigate','empleados')" class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md transition-shadow flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ empleadosPresentes }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Presentes</p>
            <p class="text-[11px] text-charcoal-400">de {{ employees.length }} empleados</p>
          </div>
          <i class="ph ph-users-three text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
        <button type="button" @click="$emit('navigate','relojes')" class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md transition-shadow flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalRelojes }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Relojes</p>
            <p class="text-[11px] text-charcoal-400">registrados</p>
          </div>
          <i class="ph ph-clock text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
        <button type="button" @click="$emit('navigate','areas')" class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md transition-shadow flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ areas.length }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Áreas</p>
            <p class="text-[11px] text-charcoal-400">configuradas</p>
          </div>
          <i class="ph ph-buildings text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
      </div>

      <!-- ROW: GRÁFICA DE ASISTENCIA + ACTIVIDAD (HEATMAP) -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 shrink-0">
        
        <!-- Tarjeta de Gráfica Optimizada (2/3 del row) -->
        <div class="lg:col-span-2 bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col justify-between">
          
          <div class="px-6 pt-4 pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div class="flex items-center gap-2">
                <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-chart-line-up text-lg text-charcoal-400"></i></span>
                <h3 class="text-sm font-semibold text-charcoal-900">Tráfico de asistencia</h3>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 mono-code">
                  {{ periodLabel }}
                </span>
              </div>
              <p class="text-[11px] text-charcoal-400 mt-0.5">
                {{ period === 'hoy' ? 'Checadas válidas por hora confirmadas por terminal biométrica' : 'Checadas válidas confirmadas por terminal biométrica' }}
              </p>
            </div>

            <div>
              <div v-if="hoveredIndex !== null && totalPeriodo > 0 && series[hoveredIndex]" class="flex items-center gap-1.5 px-3 py-0.5 text-charcoal-700 text-xs font-semibold animate-in fade-in">
                <span class="w-1.5 h-1.5 rounded-full bg-charcoal-900"></span>
                <span>{{ series[hoveredIndex].day }}: <b class="mono-code font-bold">{{ series[hoveredIndex].value }} checadas</b></span>
              </div>
              <div v-else class="text-xs text-charcoal-500">
                Total: <b class="mono-code text-charcoal-900 font-bold">{{ totalPeriodo }}</b> checadas
              </div>
            </div>
          </div>

          <!-- Estado Vacío de Gráfica -->
          <div v-if="totalPeriodo === 0" class="flex-1 flex flex-col items-center justify-center p-6 text-center min-h-[190px]">
            <i class="ph ph-chart-line-up text-4xl text-charcoal-300 mb-2.5"></i>
            <p class="text-sm font-bold text-charcoal-800">Sin actividad registrada en el periodo ({{ periodLabel }})</p>
            <p class="text-xs text-charcoal-400 mt-1 max-w-sm">
              {{ devices.length === 0 ? (isAllBranches ? 'Registra un reloj checador Hikvision o ZKTeco en tus sucursales para comenzar a recibir eventos en tiempo real.' : 'Registra un reloj checador Hikvision en esta sucursal para comenzar a recibir eventos en tiempo real.') : 'Cuando los colaboradores chequen en el reloj vinculado, la curva de asistencia se actualizará automáticamente.' }}
            </p>
            <button
              v-if="devices.length === 0"
              type="button"
              @click="$emit('navigate', 'relojes')"
              class="mt-4 px-4 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all">
              <i class="ph ph-plus-circle"></i>
              <span>Registrar Reloj Checador</span>
            </button>
          </div>

          <!-- Canvas SVG maximizado de borde a borde -->
          <div v-else class="w-full relative px-3 sm:px-5 pb-2 select-none cursor-crosshair"
               @mousemove="$emit('chart-move', $event)"
               @mouseleave="$emit('chart-leave')">
            
            <svg :viewBox="'0 0 ' + W + ' ' + H" class="w-full h-44 sm:h-48 overflow-visible" preserveAspectRatio="none">
              <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" :stop-color="ACCENT" stop-opacity="0.25" />
                  <stop offset="75%" :stop-color="ACCENT" stop-opacity="0.04" />
                  <stop offset="100%" :stop-color="ACCENT" stop-opacity="0.0" />
                </linearGradient>
              </defs>

              <line
                v-for="(gy, idx) in chart.gridY"
                :key="'gy' + idx"
                x1="0"
                :y1="gy"
                :x2="W"
                :y2="gy"
                :stroke="idx === chart.gridY.length - 1 ? '#E4E4E7' : '#F4F4F5'"
                :stroke-dasharray="idx === chart.gridY.length - 1 ? 'none' : '4 4'"
                :stroke-width="idx === chart.gridY.length - 1 ? 1.5 : 1"
              />

              <line
                v-for="(p, i) in chart.xy"
                :key="'vl' + i"
                :x1="p[0]"
                :y1="PAD_TOP"
                :x2="p[0]"
                :y2="H - PAD_BOTTOM"
                stroke="#F4F4F5"
                stroke-dasharray="3 3"
                stroke-width="1"
              />

              <path :d="chart.area" fill="url(#areaGrad)" />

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
                :key="'pt' + i"
                :cx="p[0]"
                :cy="p[1]"
                :r="hoveredIndex === i ? 5.5 : 3"
                :fill="hoveredIndex === i ? ACCENT : '#FFFFFF'"
                :stroke="ACCENT"
                :stroke-width="hoveredIndex === i ? 2.5 : 2"
                class="transition-all duration-100"
              />

              <text
                v-for="(p, i) in chart.xy"
                :key="'txt' + i"
                v-show="period === 'hoy' ? (i % 4 === 0 || i === series.length - 1) : (series.length > 14 ? (i % 5 === 0 || i === series.length - 1) : (i % 2 === 0 || i === series.length - 1))"
                :x="p[0]"
                :y="H - 6"
                :text-anchor="i === 0 ? 'start' : (i === series.length - 1 ? 'end' : 'middle')"
                font-size="10.5"
                font-weight="500"
                fill="#94A3B8"
                class="mono-code">
                {{ series[i].day }}
              </text>
            </svg>
          </div>
        </div>

        <!-- Tarjeta de Actividad (1/3 del row) -->
        <div class="bg-white rounded-3xl p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <h3 class="text-sm font-semibold text-charcoal-900 flex items-center gap-3 min-w-0">
                <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-pulse text-lg text-charcoal-400"></i></span>
                <span v-if="hoveredHeat" class="mono-code truncate">{{ hoveredHeat.value }} {{ hoveredHeat.value === 1 ? 'checada' : 'checadas' }} · {{ hoveredHeat.day }}</span>
                <span v-else class="truncate">Actividad reciente</span>
              </h3>
              <div class="flex items-center gap-1.5 text-[10px] text-charcoal-400 shrink-0">
                <span>Menos</span>
                <span
                  v-for="lvl in [0, 1, 2, 3, 4]"
                  :key="'leg-' + lvl"
                  class="w-2.5 h-2.5 rounded-[3px] border inline-block"
                  :style="heatStyle(lvl)">
                </span>
                <span>Más</span>
              </div>
            </div>

            <div
              class="grid gap-1.5 my-3"
              :class="heat.length === 24 ? 'grid-cols-8' : (heat.length > 14 ? 'grid-cols-10' : 'grid-cols-7')">
              <div
                v-for="h in heat"
                :key="h.day"
                :title="h.day + ': ' + h.value + (h.value === 1 ? ' checada' : ' checadas')"
                @mouseenter="$emit('heat-hover', h)"
                @mouseleave="$emit('heat-hover', null)"
                class="aspect-square rounded-md border transition-all duration-150 hover:scale-110 hover:ring-2 hover:ring-charcoal-900/15 cursor-pointer"
                :style="heatStyle(h.level)">
              </div>
            </div>
          </div>

          <button
            type="button"
            @click="$emit('navigate','reportes')"
            class="w-full text-xs font-bold bg-[#18181B] hover:bg-black text-white py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs">
            <i class="ph ph-file-csv text-base"></i>
            <span>Ver pre-nómina</span>
          </button>
        </div>

      </div>

      <!-- TABLA INFERIOR: OCUPA EL ESPACIO RESTANTE CON SCROLL SOBRE LOS REGISTROS -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-[180px]">
        
        <div class="px-6 py-3.5 border-b border-charcoal-100 flex items-center justify-between shrink-0 bg-white">
          <div class="flex items-center gap-2.5">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <h3 class="text-sm font-semibold text-charcoal-900">Últimas checadas en tiempo real</h3>
            <span class="text-[11px] text-charcoal-400 mono-code font-medium">({{ recentRecords.length }} registradas)</span>
          </div>
          <button
            type="button"
            @click="$emit('navigate','monitor')"
            class="text-xs font-semibold text-charcoal-500 hover:text-charcoal-900 flex items-center gap-1 cursor-pointer transition-colors">
            <span>Ver bitácora completa</span>
            <i class="ph ph-arrow-right"></i>
          </button>
        </div>

        <div v-if="!recentRecords.length" class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-fingerprint text-4xl text-charcoal-300 mb-2.5"></i>
          <p class="text-sm font-bold text-charcoal-800">
            {{ devices.length === 0 ? 'Aún no hay relojes checadores registrados' : 'Sin checadas registradas en este periodo' }}
          </p>
          <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
            {{ devices.length === 0 ? 'Da de alta tu primer reloj Hikvision para generar su URL de Webhook Push.' : 'Las checadas enviadas por tu reloj aparecerán aquí en tiempo real.' }}
          </p>
        </div>

        <div v-else class="flex-1 overflow-y-auto min-h-0">
          <table class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-100 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
              <tr>
                <th class="py-2.5 px-6">ID</th>
                <th class="py-2.5 px-4">Colaborador</th>
                <th class="py-2.5 px-4">Área</th>
                <th v-if="isAllBranches" class="py-2.5 px-4">Sucursal / Reloj</th>
                <th class="py-2.5 px-4">Método</th>
                <th class="py-2.5 px-4">Fecha y Hora Reloj</th>
                <th class="py-2.5 px-6 text-right">Estatus Pre-Nómina</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr
                v-for="rec in recentRecords"
                :key="rec.id"
                class="hover:bg-charcoal-50/60 transition-colors">
                
                <td class="py-3 px-6 mono-code font-bold text-charcoal-500">
                  #{{ rec.codigo_empleado }}
                </td>

                <td class="py-3 px-4">
                  <div class="flex items-center gap-2.5">
                    <div class="w-7 h-7 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[10px] font-bold shrink-0">
                      {{ (rec.nombre || 'E').slice(0, 2).toUpperCase() }}
                    </div>
                    <div>
                      <span class="font-bold text-charcoal-900">{{ rec.nombre }}</span>
                    </div>
                  </div>
                </td>

                <td class="py-3 px-4 text-charcoal-600 font-medium">
                  {{ rec.area }}
                </td>

                <td v-if="isAllBranches" class="py-3 px-4">
                  <span class="font-semibold text-charcoal-800 block leading-tight">{{ rec.sucursal_nombre || 'Sucursal' }}</span>
                  <span class="text-[10px] text-charcoal-400 mono-code">{{ rec.reloj_nombre }}</span>
                </td>

                <td class="py-3 px-4">
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-charcoal-700">
                    <i class="ph text-charcoal-400" :class="{
                      'ph-fingerprint': rec.metodo === 'HUELLA',
                      'ph-scan-smiley': rec.metodo === 'ROSTRO',
                      'ph-password': rec.metodo === 'PIN'
                    }"></i>
                    {{ rec.metodo }}
                  </span>
                </td>

                <td class="py-3 px-4 mono-code text-charcoal-600">
                  {{ rec.fecha_hora_display }}
                </td>

                <td class="py-3 px-6 text-right">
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
