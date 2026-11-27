// Component: ViewInicio
// Dashboard simplificado: KPIs, row de gráfica optimizada + actividad, y tabla inferior con altura restante y scroll interno

import { ref, computed } from 'vue';
import ModalBase from './ModalBase.js';

const ACCENT = '#41C464';

export default {
  name: 'ViewInicio',
  components: { ModalBase },
  props: {
    summary: { type: Object, default: () => ({}) },
    periodStats: { type: Object, default: null },
    recentRecords: { type: Array, default: () => [] },
    devices: { type: Array, default: () => [] },
    employees: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    branches: { type: Array, default: () => [] },
    empresaId: { type: [Number, String, null], default: null },
    companyName: { type: String, default: '' },
    sucursalId: { type: [Number, String, null], default: null },
    branchName: { type: String, default: '' },
    period: { type: String, default: '14d' },
    isSyncing: { type: Boolean, default: false },
    user: { type: Object, default: () => ({ name: 'Operador' }) }
  },
  emits: ['navigate', 'sync-clock', 'toast'],
  setup(props, { emit }) {
    const firstName = computed(() => (props.user?.name || 'Operador').split(' ')[0]);
    const hoveredIndex = ref(null);
    const hoveredHeat = ref(null);
    const isAllBranches = computed(() => Number(props.sucursalId) === 0 && props.branches.length > 1);

    const isEmailModalOpen = ref(false);
    const emailSending = ref(false);
    const emailConfig = ref({
      is_configured: false,
      smtp_user: '',
      destinatario_default: ''
    });
    const emailForm = ref({
      to_email: '',
      subject: '',
      notes: '',
      attach_csv: true
    });

    const periodLabel = computed(() => {
      const map = { hoy: 'Hoy', '7d': '7 días', '14d': '14 días', '30d': '30 días', mes: 'Este mes', all: 'Historial' };
      return map[props.period] || '14 días';
    });

    const periodDaysCount = computed(() => {
      if (props.period === '7d') return 7;
      if (props.period === '30d' || props.period === 'mes' || props.period === 'all') return 30;
      return 14;
    });

    const validRecords = computed(() => props.recentRecords.filter(r => !r.es_rebote));

    const checadasHoy = computed(() => {
      if (props.periodStats && typeof props.periodStats.valid_checkins === 'number') {
        return props.periodStats.valid_checkins;
      }
      return validRecords.value.length;
    });
    const checadasSubtitle = computed(() => {
      return props.period === 'hoy' ? 'válidas hoy' : `válidas · ${periodLabel.value}`;
    });
    const empleadosPresentes = computed(() => {
      if (props.periodStats && typeof props.periodStats.present_employees === 'number') {
        return props.periodStats.present_employees;
      }
      const set = new Set(
        validRecords.value.map(r => r.codigo_empleado)
      );
      return set.size;
    });
    const relojesOnline = computed(() => props.devices.filter(d => d.estado === 'ONLINE').length);
    const primaryDeviceName = computed(() => {
      if (!props.devices.length) return 'Sin reloj vinculado';
      return props.devices[0].nombre;
    });

    // Serie diaria: checadas válidas por día (usada por la matriz y periodos > 1 día)
    const dailySeries = computed(() => {
      const days = [];
      const count = periodDaysCount.value;
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        days.push(d.toLocaleDateString('sv-SE'));
      }
      const backendDaily = props.periodStats?.daily_counts;
      if (backendDaily && typeof backendDaily === 'object') {
        return days.map(d => ({ day: d, value: Number(backendDaily[d] || 0) }));
      }
      const counts = Object.fromEntries(days.map(d => [d, 0]));
      validRecords.value.forEach(r => {
        const k = (r.fecha_hora_display || '').slice(0, 10);
        if (k in counts) counts[k]++;
      });
      return days.map(d => ({ day: d, value: counts[d] }));
    });

    // Serie de la gráfica: por hora cuando el periodo es 'hoy', por día en los demás periodos
    const series = computed(() => {
      if (props.period !== 'hoy') {
        return dailySeries.value;
      }
      const hours = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
      const backendHourly = props.periodStats?.hourly_counts;
      if (backendHourly && typeof backendHourly === 'object') {
        return hours.map(hh => ({ day: `${hh}:00`, value: Number(backendHourly[hh] || 0) }));
      }
      const todayKey = new Date().toLocaleDateString('sv-SE');
      const counts = Object.fromEntries(hours.map(hh => [hh, 0]));
      validRecords.value.forEach(r => {
        const raw = r.fecha_hora_display || '';
        if (raw.slice(0, 10) === todayKey) {
          const hh = raw.slice(11, 13);
          if (hh in counts) counts[hh]++;
        }
      });
      return hours.map(hh => ({ day: `${hh}:00`, value: counts[hh] }));
    });

    const totalPeriodo = computed(() => series.value.reduce((acc, s) => acc + s.value, 0));

    // Geometría del SVG maximizada de borde a borde dentro de su tarjeta
    const W = 800;
    const H = 200;
    const PAD_TOP = 18;
    const PAD_BOTTOM = 28;

    const chart = computed(() => {
      const pts = series.value;
      const rawMax = Math.max(1, ...pts.map(p => p.value));
      const max = Math.ceil(rawMax * 1.15); // Margen superior para onda fluida
      const step = W / (pts.length - 1);

      // Coordenadas [x, y] de extremo a extremo sin espacios muertos laterales
      const xy = pts.map((p, i) => {
        const x = i * step;
        const y = (H - PAD_BOTTOM) - (p.value / max) * (H - PAD_BOTTOM - PAD_TOP);
        return [x, y];
      });

      // Curva Catmull-Rom a Bézier cúbica
      let d = `M ${xy[0][0]} ${xy[0][1]}`;
      for (let i = 0; i < xy.length - 1; i++) {
        const p0 = xy[i - 1] || xy[i];
        const p1 = xy[i];
        const p2 = xy[i + 1];
        const p3 = xy[i + 2] || p2;

        let c1x = p1[0] + (p2[0] - p0[0]) / 6;
        let c1y = p1[1] + (p2[1] - p0[1]) / 6;
        let c2x = p2[0] - (p3[0] - p1[0]) / 6;
        let c2y = p2[1] - (p3[1] - p1[1]) / 6;

        c1y = Math.min(H - PAD_BOTTOM, Math.max(PAD_TOP, c1y));
        c2y = Math.min(H - PAD_BOTTOM, Math.max(PAD_TOP, c2y));

        d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
      }

      const area = `${d} L ${W} ${H - PAD_BOTTOM} L 0 ${H - PAD_BOTTOM} Z`;

      const gridY = [
        PAD_TOP,
        PAD_TOP + (H - PAD_BOTTOM - PAD_TOP) * 0.33,
        PAD_TOP + (H - PAD_BOTTOM - PAD_TOP) * 0.66,
        H - PAD_BOTTOM
      ];

      return { d, area, xy, max, gridY };
    });

    function handleChartMouseMove(e) {
      const rect = e.currentTarget.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const normalizedX = (mouseX / rect.width) * W;
      const step = W / (series.value.length - 1);
      const idx = Math.round(normalizedX / step);
      if (idx >= 0 && idx < series.value.length) {
        hoveredIndex.value = idx;
      }
    }

    function handleChartMouseLeave() {
      hoveredIndex.value = null;
    }

    const MAX_HEAT_CELLS = 30;
    const HEAT_LEVEL_STYLES = [
      { backgroundColor: '#EBEDF0', borderColor: '#EBEDF0' },
      { backgroundColor: '#C4F2CC', borderColor: '#C4F2CC' },
      { backgroundColor: '#9BE9A8', borderColor: '#9BE9A8' },
      { backgroundColor: '#41C464', borderColor: '#41C464' },
      { backgroundColor: '#2EA14E', borderColor: '#2EA14E' }
    ];

    // Heatmap de actividad estilo GitHub (máximo 30 cuadros; 24 horas si el periodo es 'hoy')
    const heat = computed(() => {
      const slice = series.value.slice(-MAX_HEAT_CELLS);
      const max = Math.max(1, ...slice.map(s => s.value));
      return slice.map(s => {
        const ratio = s.value / max;
        let level = 0;
        if (s.value > 0) {
          if (ratio <= 0.25) level = 1;
          else if (ratio <= 0.5) level = 2;
          else if (ratio <= 0.75) level = 3;
          else level = 4;
        }
        return {
          day: s.day,
          value: s.value,
          level,
          ratio
        };
      });
    });

    function heatStyle(level) {
      return HEAT_LEVEL_STYLES[level] || HEAT_LEVEL_STYLES[0];
    }

    async function loadEmailConfig() {
      try {
        const res = await fetch('/api/email/config');
        const data = await res.json();
        if (res.ok && data.config) {
          emailConfig.value = data.config;
        }
      } catch (e) {
        console.error('Error cargando config SMTP:', e);
      }
    }

    async function openPeriodEmailModal() {
      await loadEmailConfig();
      const companyText = props.companyName || 'Empresa';
      emailForm.value = {
        to_email: emailConfig.value.destinatario_default || '',
        subject: `ACCESS — Reporte de Asistencia (${periodLabel.value}) · ${companyText}`,
        notes: '',
        attach_csv: true
      };
      isEmailModalOpen.value = true;
    }

    async function sendPeriodReportEmail() {
      if (!emailForm.value.to_email || !emailForm.value.to_email.trim()) {
        emit('toast', 'Ingresa al menos un correo destinatario.', 'error');
        return;
      }
      emailSending.value = true;
      try {
        const res = await fetch('/api/dashboard/send-period-report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empresa_id: props.empresaId ?? null,
            sucursal_id: props.sucursalId,
            period: props.period || '14d',
            to_email: emailForm.value.to_email.trim(),
            subject: (emailForm.value.subject || '').trim() || `ACCESS — Reporte de Asistencia (${periodLabel.value})`,
            notes: (emailForm.value.notes || '').trim(),
            attach_csv: !!emailForm.value.attach_csv
          })
        });
        const data = await res.json();
        if (!res.ok) {
          emit('toast', data.detail || 'No se pudo enviar el reporte automático.', 'error');
          return;
        }
        emit('toast', data.message || `Reporte enviado a ${emailForm.value.to_email}`, 'info');
        isEmailModalOpen.value = false;
      } catch (e) {
        console.error('Error enviando reporte del periodo:', e);
        emit('toast', 'Error de red enviando el reporte por correo.', 'error');
      } finally {
        emailSending.value = false;
      }
    }

    return {
      firstName,
      isAllBranches,
      periodLabel,
      checadasHoy,
      checadasSubtitle,
      empleadosPresentes,
      relojesOnline,
      primaryDeviceName,
      series,
      totalPeriodo,
      chart,
      heat,
      heatStyle,
      hoveredHeat,
      hoveredIndex,
      handleChartMouseMove,
      handleChartMouseLeave,
      isEmailModalOpen,
      emailSending,
      emailConfig,
      emailForm,
      openPeriodEmailModal,
      sendPeriodReportEmail,
      W,
      H,
      PAD_TOP,
      PAD_BOTTOM,
      ACCENT
    };
  },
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
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ relojesOnline }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Relojes</p>
            <p class="text-[11px] text-charcoal-400">en línea</p>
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
              <div v-if="hoveredIndex !== null && totalPeriodo > 0" class="flex items-center gap-1.5 px-3 py-0.5 text-charcoal-700 text-xs font-semibold animate-in fade-in">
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
               @mousemove="handleChartMouseMove"
               @mouseleave="handleChartMouseLeave">
            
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
                v-if="hoveredIndex !== null"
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
                @mouseenter="hoveredHeat = h"
                @mouseleave="hoveredHeat = null"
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

      <!-- TABLA INFERIOR: OCUPA EL ESPACIO RESTANTE CON SCROLL SOBRE LOS REGISTROS Y PADDING CONSISTENTE AL FINAL -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-[180px]">
        
        <!-- Header fijo superior de la tabla -->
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

        <!-- Estado Vacío centrado vertical y horizontalmente en la tarjeta -->
        <div v-if="!recentRecords.length" class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-fingerprint text-4xl text-charcoal-300 mb-2.5"></i>
          <p class="text-sm font-bold text-charcoal-800">
            {{ devices.length === 0 ? 'Aún no hay relojes checadores registrados' : 'Sin checadas registradas en este periodo' }}
          </p>
          <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
            {{ devices.length === 0 ? 'Da de alta tu primer reloj Hikvision para generar su URL de Webhook Push.' : 'Las checadas enviadas por tu reloj aparecerán aquí en tiempo real.' }}
          </p>
        </div>

        <!-- Área de la tabla con scroll interno -->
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

      <ModalBase
        v-if="isEmailModalOpen"
        title="Enviar Reporte del Periodo"
        :subtitle="'Periodo activo · ' + periodLabel"
        size="md"
        confirm-label="Enviar"
        cancel-label="Cancelar"
        :confirm-disabled="emailSending || !emailForm.to_email.trim()"
        :hide-header="emailSending"
        :hide-footer="emailSending"
        @close="!emailSending && (isEmailModalOpen = false)"
        @confirm="sendPeriodReportEmail"
      >
        <div
          v-if="emailSending"
          class="min-h-[340px] flex flex-col items-center justify-center text-center py-10 px-4"
        >
          <i class="ph ph-spinner-gap animate-spin text-3xl text-zinc-900 mb-4"></i>
          <h4 class="text-lg font-bold text-zinc-900 tracking-tight">Enviando reporte...</h4>
          <p class="text-xs text-zinc-500 mt-2 max-w-sm leading-relaxed">
            Generando el resumen automático (<span class="font-semibold text-zinc-700">{{ periodLabel }}</span>) y enviándolo a
            <span class="font-semibold text-zinc-700">{{ emailForm.to_email }}</span>.
          </p>
        </div>

        <div v-else class="flex flex-col gap-4">
          <div>
            <label class="block text-xs font-semibold text-zinc-700 mb-1.5">Asunto</label>
            <input
              v-model="emailForm.subject"
              type="text"
              placeholder="ACCESS — Reporte de Asistencia"
              class="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
          </div>

          <div>
            <label class="block text-xs font-semibold text-zinc-700 mb-1.5">
              Destinatario <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="emailForm.to_email"
              type="text"
              placeholder="direccion@empresa.com, rh@empresa.com"
              class="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
            >
          </div>

          <div>
            <label class="block text-xs font-semibold text-zinc-700 mb-1.5">Mensaje adjunto</label>
            <textarea
              v-model="emailForm.notes"
              rows="4"
              placeholder="Escribe un mensaje o nota opcional para incluir en el correo..."
              class="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 resize-none"
            ></textarea>
          </div>

          <div class="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-zinc-900">Adjuntar archivo CSV</div>
              <div class="text-[11px] text-zinc-500 mt-0.5">Incluye el detalle de colaboradores del periodo</div>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="emailForm.attach_csv"
              @click="emailForm.attach_csv = !emailForm.attach_csv"
              class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-zinc-900/15"
              :class="emailForm.attach_csv ? 'bg-zinc-900' : 'bg-zinc-300'"
            >
              <span
                class="inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200"
                :class="emailForm.attach_csv ? 'translate-x-6' : 'translate-x-1'"
              ></span>
            </button>
          </div>
        </div>
      </ModalBase>

    </div>
  `
};
