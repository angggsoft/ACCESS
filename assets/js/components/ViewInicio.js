// Component: ViewInicio (Controlador)
// Mantiene lógica de negocio, estado reactivo, API calls, modal compartido y expose({ openPeriodEmailModal }).
// Renderiza ViewInicioDesktop (>= 1180px) o ViewInicioMobile (< 1180px) según useViewport().

import { ref, computed } from 'vue';
import ModalBase from './ModalBase.js';
import { useViewport } from '../composables/useViewport.js';
import ViewInicioDesktop from './views/inicio/ViewInicioDesktop.js';
import ViewInicioMobile from './views/inicio/ViewInicioMobile.js';

const ACCENT = '#41C464';

export default {
  name: 'ViewInicio',
  components: {
    ModalBase,
    ViewInicioDesktop,
    ViewInicioMobile
  },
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
  setup(props, { emit, expose }) {
    const { isDesktop } = useViewport();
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
      const set = new Set(validRecords.value.map(r => r.codigo_empleado));
      return set.size;
    });
    const totalRelojes = computed(() => props.devices.length);
    const formatMexicoDate = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(d);

    const dailySeries = computed(() => {
      const days = [];
      const count = periodDaysCount.value;
      const nowMs = Date.now();
      for (let i = count - 1; i >= 0; i--) {
        const d = new Date(nowMs - i * 86400000);
        days.push(formatMexicoDate(d));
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

    const series = computed(() => {
      if (props.period !== 'hoy') {
        return dailySeries.value;
      }
      const hours = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
      const backendHourly = props.periodStats?.hourly_counts;
      if (backendHourly && typeof backendHourly === 'object') {
        return hours.map(hh => ({ day: `${hh}:00`, value: Number(backendHourly[hh] || 0) }));
      }
      const todayKey = formatMexicoDate(new Date());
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

    const W = 800;
    const H = 200;
    const PAD_TOP = 18;
    const PAD_BOTTOM = 28;

    const chart = computed(() => {
      const pts = series.value;
      const rawMax = Math.max(1, ...pts.map(p => p.value));
      const max = Math.ceil(rawMax * 1.15);
      const step = W / Math.max(1, pts.length - 1);

      const xy = pts.map((p, i) => {
        const x = i * step;
        const y = (H - PAD_BOTTOM) - (p.value / max) * (H - PAD_BOTTOM - PAD_TOP);
        return [x, y];
      });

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
      const step = W / Math.max(1, series.value.length - 1);
      const idx = Math.round(normalizedX / step);
      if (idx >= 0 && idx < series.value.length) {
        hoveredIndex.value = idx;
      }
    }

    function handleChartMouseLeave() {
      hoveredIndex.value = null;
    }

    function handleChartSelectIndex(idx) {
      if (idx >= 0 && idx < series.value.length) {
        hoveredIndex.value = idx;
      }
    }

    function handleHeatHover(h) {
      hoveredHeat.value = h;
    }

    const MAX_HEAT_CELLS = 30;
    const HEAT_LEVEL_STYLES = [
      { backgroundColor: '#EBEDF0', borderColor: '#EBEDF0' },
      { backgroundColor: '#C4F2CC', borderColor: '#C4F2CC' },
      { backgroundColor: '#9BE9A8', borderColor: '#9BE9A8' },
      { backgroundColor: '#41C464', borderColor: '#41C464' },
      { backgroundColor: '#2EA14E', borderColor: '#2EA14E' }
    ];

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

    expose({ openPeriodEmailModal });

    return {
      isDesktop,
      firstName,
      isAllBranches,
      periodLabel,
      checadasHoy,
      checadasSubtitle,
      empleadosPresentes,
      totalRelojes,
      series,
      totalPeriodo,
      chart,
      heat,
      heatStyle,
      hoveredHeat,
      hoveredIndex,
      handleChartMouseMove,
      handleChartMouseLeave,
      handleChartSelectIndex,
      handleHeatHover,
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
    <div class="w-full flex flex-col flex-1 min-h-0">
      <ViewInicioDesktop
        v-if="isDesktop"
        :recent-records="recentRecords"
        :devices="devices"
        :employees="employees"
        :areas="areas"
        :period="period"
        :is-all-branches="isAllBranches"
        :period-label="periodLabel"
        :checadas-hoy="checadasHoy"
        :checadas-subtitle="checadasSubtitle"
        :empleados-presentes="empleadosPresentes"
        :total-relojes="totalRelojes"
        :series="series"
        :total-periodo="totalPeriodo"
        :chart="chart"
        :heat="heat"
        :heat-style="heatStyle"
        :hovered-heat="hoveredHeat"
        :hovered-index="hoveredIndex"
        :W="W"
        :H="H"
        :PAD_TOP="PAD_TOP"
        :PAD_BOTTOM="PAD_BOTTOM"
        :ACCENT="ACCENT"
        @navigate="$emit('navigate', $event)"
        @chart-move="handleChartMouseMove"
        @chart-leave="handleChartMouseLeave"
        @heat-hover="handleHeatHover"
      />

      <ViewInicioMobile
        v-else
        :recent-records="recentRecords"
        :devices="devices"
        :employees="employees"
        :areas="areas"
        :period="period"
        :is-all-branches="isAllBranches"
        :period-label="periodLabel"
        :checadas-hoy="checadasHoy"
        :checadas-subtitle="checadasSubtitle"
        :empleados-presentes="empleadosPresentes"
        :total-relojes="totalRelojes"
        :series="series"
        :total-periodo="totalPeriodo"
        :chart="chart"
        :heat="heat"
        :heat-style="heatStyle"
        :hovered-heat="hoveredHeat"
        :hovered-index="hoveredIndex"
        :W="W"
        :H="H"
        :PAD_TOP="PAD_TOP"
        :PAD_BOTTOM="PAD_BOTTOM"
        :ACCENT="ACCENT"
        @navigate="$emit('navigate', $event)"
        @chart-move="handleChartMouseMove"
        @chart-leave="handleChartMouseLeave"
        @chart-select-index="handleChartSelectIndex"
        @heat-hover="handleHeatHover"
      />

      <!-- Modal compartido de Envío de Reporte del Periodo -->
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
          class="min-h-[280px] sm:min-h-[340px] flex flex-col items-center justify-center text-center py-10 px-4"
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
