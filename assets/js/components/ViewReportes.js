// Component: ViewReportes (Controlador)
// Mantiene lógica de negocio, filtros, exportaciones CSV/CONTPAQi, API calls, 5 modales compartidos
// y expose({ exportCurrentReportCsv, openSendEmailModal, openContpaqiModal, isConfigModalOpen }).
// Renderiza ViewReportesDesktop (>= 1180px) o ViewReportesMobile (< 1180px) según useViewport().

import { ref, computed, watch, onMounted } from 'vue';
import ModalBase from './ModalBase.js';
import { useViewport } from '../composables/useViewport.js';
import ViewReportesDesktop from './views/reportes/ViewReportesDesktop.js';
import ViewReportesMobile from './views/reportes/ViewReportesMobile.js';

export default {
  name: 'ViewReportes',
  components: {
    ModalBase,
    ViewReportesDesktop,
    ViewReportesMobile
  },
  props: {
    records: { type: Array, default: () => [] },
    employees: { type: Array, default: () => [] },
    devices: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    branches: { type: Array, default: () => [] },
    companyAreas: { type: Array, default: () => [] },
    companyDevices: { type: Array, default: () => [] },
    summary: { type: Object, default: () => ({}) },
    empresaId: { type: [Number, String, null], default: null },
    sucursalId: { type: [Number, String, null], default: null }
  },
  emits: ['toast'],
  setup(props, { emit, expose }) {
    const { isDesktop } = useViewport();
    const activeReportType = ref('empleados'); // 'empleados' | 'bitacora' | 'relojes' | 'areas'

    const reportTypes = [
      { id: 'empleados', label: 'Pre-Nómina y Colaboradores', icon: 'ph-users-three', desc: 'Resumen de asistencia, horas, primera y última checada por persona.' },
      { id: 'bitacora', label: 'Bitácora Detallada', icon: 'ph-list-dashes', desc: 'Registro pormenorizado de cada marcaje con método, hora y estatus.' },
      { id: 'relojes', label: 'Auditoría por Reloj', icon: 'ph-fingerprint', desc: 'Eventos procesados, IP, métodos usados y estado de cada terminal.' },
      { id: 'areas', label: 'Consolidado por Áreas', icon: 'ph-buildings', desc: 'Cobertura de plantilla, asistencia y turnos por departamento.' }
    ];

    const datePreset = ref('mes'); // 'hoy' | 'ayer' | 'semana' | 'quincena' | 'mes' | 'todos' | 'custom'
    const customStartDate = ref('');
    const customEndDate = ref('');
    const filterBranch = computed(() => (Number(props.sucursalId) > 0 ? String(props.sucursalId) : 'TODAS'));
    const filterEmployee = ref('TODOS');
    const filterReloj = ref('TODOS');
    const filterArea = ref('TODAS');
    const filterStatus = ref('todos'); // 'todos' | 'validas' | 'rebotes'
    const searchQuery = ref('');

    const DEFAULT_SORT_BY_TYPE = {
      empleados: { key: 'codigo_empleado', dir: 'asc' },
      bitacora: { key: 'fecha_hora_evento', dir: 'desc' },
      relojes: { key: 'id', dir: 'asc' },
      areas: { key: 'codigo', dir: 'asc' }
    };

    const SORT_OPTIONS_BY_TYPE = {
      empleados: [
        { key: 'codigo_empleado', label: 'ID', type: 'code' },
        { key: 'nombre', label: 'Colaborador', type: 'text' },
        { key: 'area_nombre', label: 'Área / Turno', type: 'text' },
        { key: 'dias_asistidos', label: 'Días Asist.', type: 'number' },
        { key: 'retardos', label: 'Retardos', type: 'number' },
        { key: 'dias_incompletos', label: 'Incompletos', type: 'number' },
        { key: 'horas_trabajadas', label: 'Horas Trab.', type: 'number' },
        { key: 'total_validas', label: 'Válidas', type: 'number' },
        { key: 'total_rebotes', label: 'Rebotes', type: 'number' },
        { key: 'estatus', label: 'Estatus Pre-Nómina', type: 'text' }
      ],
      bitacora: [
        { key: 'fecha_hora_evento', label: 'Fecha y Hora', type: 'text' },
        { key: 'id', label: 'ID', type: 'number' },
        { key: 'nombre', label: 'Empleado', type: 'text' },
        { key: 'codigo_empleado', label: 'Código Empleado', type: 'code' },
        { key: 'area', label: 'Área', type: 'text' },
        { key: 'reloj_nombre', label: 'Reloj Checador', type: 'text' },
        { key: 'metodo', label: 'Método', type: 'text' },
        { key: 'es_rebote', label: 'Estatus', type: 'number' }
      ],
      relojes: [
        { key: 'id', label: 'ID', type: 'number' },
        { key: 'nombre', label: 'Reloj / Terminal', type: 'text' },
        { key: 'ip', label: 'Dirección IP', type: 'code' },
        { key: 'ubicacion', label: 'Ubicación', type: 'text' },
        { key: 'total_eventos_periodo', label: 'Eventos', type: 'number' },
        { key: 'validas', label: 'Válidas', type: 'number' },
        { key: 'rebotes', label: 'Rebotes', type: 'number' },
        { key: 'usuarios_distintos', label: 'Usuarios Únicos', type: 'number' },
        { key: 'ultimo_envio', label: 'Último Envío', type: 'text' }
      ],
      areas: [
        { key: 'codigo', label: 'Código', type: 'code' },
        { key: 'nombre', label: 'Área / Departamento', type: 'text' },
        { key: 'responsable', label: 'Responsable', type: 'text' },
        { key: 'turno', label: 'Turno y Horario', type: 'text' },
        { key: 'plantilla', label: 'Plantilla Total', type: 'number' },
        { key: 'colaboradores_presentes', label: 'Colaboradores Presentes', type: 'number' },
        { key: 'cobertura_pct', label: 'Cobertura', type: 'number' },
        { key: 'total_validas', label: 'Marcajes Válidos', type: 'number' }
      ]
    };

    const sortKey = ref(DEFAULT_SORT_BY_TYPE.empleados.key);
    const sortDir = ref(DEFAULT_SORT_BY_TYPE.empleados.dir);
    const currentSortOptions = computed(() => SORT_OPTIONS_BY_TYPE[activeReportType.value] || []);

    const effectiveSucursalParam = computed(() => {
      return filterBranch.value === 'TODAS' ? '0' : String(filterBranch.value);
    });

    const activeBranchLabel = computed(() => {
      if (filterBranch.value === 'TODAS') return 'Todas las sucursales';
      const found = (props.branches || []).find(b => String(b.id) === String(filterBranch.value));
      return found ? found.nombre : 'Sucursal seleccionada';
    });

    const availableEmployees = computed(() => {
      if (filterBranch.value === 'TODAS') return props.employees || [];
      return (props.employees || []).filter(e => Number(e.sucursal_id) === Number(filterBranch.value));
    });

    const availableDevices = computed(() => {
      const pool = (props.companyDevices && props.companyDevices.length) ? props.companyDevices : (props.devices || []);
      if (filterBranch.value === 'TODAS') return pool;
      return pool.filter(d => Number(d.sucursal_id) === Number(filterBranch.value));
    });

    const availableAreaOptions = computed(() => {
      const basePool = (props.companyAreas && props.companyAreas.length) ? props.companyAreas : (props.areas || []);
      const pool = filterBranch.value === 'TODAS'
        ? basePool
        : basePool.filter(a => Number(a.sucursal_id) === Number(filterBranch.value));
      const seen = new Set();
      const out = [];
      for (const a of pool) {
        if (!a?.nombre || seen.has(a.nombre)) continue;
        seen.add(a.nombre);
        out.push(a.nombre);
      }
      return out;
    });

    const employeeSelectOptions = computed(() => [
      { value: 'TODOS', label: 'Todos los Empleados', subtitle: 'Plantilla filtrada', icon: 'ph-users-three' },
      ...availableEmployees.value.map(emp => ({
        value: emp.codigo_empleado,
        label: `#${emp.codigo_empleado} - ${emp.nombre}`,
        subtitle: emp.area_nombre || emp.puesto || '',
        icon: 'ph-user'
      }))
    ]);

    const relojSelectOptions = computed(() => [
      { value: 'TODOS', label: 'Todos los Relojes', subtitle: 'Todas las terminales', icon: 'ph-fingerprint' },
      ...availableDevices.value.map(dev => ({
        value: dev.nombre,
        label: dev.nombre,
        subtitle: dev.sucursal_nombre || dev.ip || '',
        icon: 'ph-fingerprint'
      }))
    ]);

    const areaSelectOptions = computed(() => [
      { value: 'TODAS', label: 'Todas las Áreas', subtitle: 'Todos los departamentos', icon: 'ph-stack' },
      ...availableAreaOptions.value.map(aName => ({
        value: aName,
        label: aName,
        icon: 'ph-tag'
      }))
    ]);

    const statusSelectOptions = [
      { value: 'todos', label: 'Todos los Registros', subtitle: 'Válidas y rebotes', icon: 'ph-list-bullets' },
      { value: 'validas', label: 'Solo Checadas Válidas', subtitle: 'Sin rebotes (<180s)', icon: 'ph-check-circle' },
      { value: 'rebotes', label: 'Solo Rebotes (<180s)', subtitle: 'Marcajes duplicados', icon: 'ph-warning-circle' }
    ];

    const sortSelectOptions = computed(() =>
      currentSortOptions.value.map(opt => ({
        value: opt.key,
        label: opt.label,
        icon: 'ph-arrows-down-up'
      }))
    );

    const reportData = ref({
      title: 'Pre-Nómina y Asistencia por Colaborador',
      summary: {},
      headers: [],
      data: []
    });
    const isLoading = ref(false);

    const isEmailModalOpen = ref(false);
    const emailSending = ref(false);
    const emailForm = ref({
      to_email: '',
      subject: '',
      notes: '',
      attach_csv: true
    });
    const emailConfig = ref({
      is_configured: false,
      smtp_user: '',
      destinatario_default: ''
    });

    const isConfigModalOpen = ref(false);
    const smtpForm = ref({
      smtp_host: 'smtp.gmail.com',
      smtp_port: 587,
      smtp_security: 'STARTTLS',
      smtp_user: '',
      smtp_password: '',
      remitente_nombre: 'notificaciones@access.com',
      remitente_email: '',
      destinatario_default: ''
    });
    const showSmtpPass = ref(false);
    const isSavingSmtp = ref(false);
    const isTestingSmtp = ref(false);
    const smtpFeedback = ref({ type: '', message: '' });

    const isContpaqiModalOpen = ref(false);
    const isExportingContpaqi = ref(false);
    const contpaqiForm = ref({
      area_nombre: 'TODAS',
      tipo_periodo: 'Quincenal',
      numero_periodo: 1,
      ejercicio: new Date().getFullYear(),
      concepto_falta: 'Faltas injustificadas',
      concepto_retardo: 'Retardos',
      concepto_extra: 'Horas extras dobles'
    });

    function openContpaqiModal() {
      contpaqiForm.value.ejercicio = new Date().getFullYear();
      contpaqiForm.value.area_nombre = (filterArea.value && filterArea.value !== 'TODAS') ? filterArea.value : 'TODAS';
      isContpaqiModalOpen.value = true;
    }

    async function downloadContpaqiTxt() {
      isExportingContpaqi.value = true;
      try {
        const params = new URLSearchParams({
          start_date: customStartDate.value || '',
          end_date: customEndDate.value || '',
          area_nombre: contpaqiForm.value.area_nombre || 'TODAS',
          tipo_periodo: contpaqiForm.value.tipo_periodo,
          numero_periodo: String(contpaqiForm.value.numero_periodo || 1),
          ejercicio: String(contpaqiForm.value.ejercicio || new Date().getFullYear()),
          concepto_falta: contpaqiForm.value.concepto_falta || 'Faltas injustificadas',
          concepto_retardo: contpaqiForm.value.concepto_retardo || 'Retardos',
          concepto_extra: contpaqiForm.value.concepto_extra || 'Horas extras dobles'
        });
        if (props.empresaId) params.set('empresa_id', String(props.empresaId));
        params.set('sucursal_id', effectiveSucursalParam.value);

        const res = await fetch(`/api/reports/export-contpaqi?${params.toString()}`);
        if (!res.ok) {
          emit('toast', 'Error al generar archivo para CONTPAQi', 'error');
          return;
        }
        const blob = await res.blob();
        if (blob.size === 0) {
          emit('toast', 'No se detectaron faltas, retardos ni horas extra en el periodo seleccionado', 'info');
          isContpaqiModalOpen.value = false;
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `CONTPAQi_Incidencias_P${contpaqiForm.value.numero_periodo || 1}.txt`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        isContpaqiModalOpen.value = false;
        emit('toast', 'Layout CONTPAQi (.txt) generado y descargado');
      } catch (e) {
        emit('toast', 'Error de red al exportar archivo CONTPAQi', 'error');
      } finally {
        isExportingContpaqi.value = false;
      }
    }

    function updateDatePreset(preset) {
      datePreset.value = preset;
      const today = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const formatYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

      if (preset === 'hoy') {
        const str = formatYMD(today);
        customStartDate.value = str;
        customEndDate.value = str;
      } else if (preset === 'ayer') {
        const y = new Date();
        y.setDate(today.getDate() - 1);
        const str = formatYMD(y);
        customStartDate.value = str;
        customEndDate.value = str;
      } else if (preset === 'semana') {
        const d = new Date();
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setDate(diff));
        customStartDate.value = formatYMD(monday);
        customEndDate.value = formatYMD(today);
      } else if (preset === 'quincena') {
        const year = today.getFullYear();
        const month = today.getMonth();
        if (today.getDate() <= 15) {
          customStartDate.value = `${year}-${pad(month + 1)}-01`;
          customEndDate.value = `${year}-${pad(month + 1)}-15`;
        } else {
          customStartDate.value = `${year}-${pad(month + 1)}-16`;
          const lastDay = new Date(year, month + 1, 0).getDate();
          customEndDate.value = `${year}-${pad(month + 1)}-${pad(lastDay)}`;
        }
      } else if (preset === 'mes') {
        const year = today.getFullYear();
        const month = today.getMonth();
        customStartDate.value = `${year}-${pad(month + 1)}-01`;
        const lastDay = new Date(year, month + 1, 0).getDate();
        customEndDate.value = `${year}-${pad(month + 1)}-${pad(lastDay)}`;
      } else if (preset === 'todos') {
        customStartDate.value = '';
        customEndDate.value = '';
      }
      fetchReport();
    }

    function onCustomDateChange(which) {
      datePreset.value = 'custom';
      if (customStartDate.value && customEndDate.value && customStartDate.value > customEndDate.value) {
        if (which === 'start') {
          customEndDate.value = customStartDate.value;
        } else {
          customStartDate.value = customEndDate.value;
        }
      }
      fetchReport();
    }

    async function fetchReport() {
      isLoading.value = true;
      try {
        const params = new URLSearchParams({
          type: activeReportType.value,
          start_date: customStartDate.value || '',
          end_date: customEndDate.value || '',
          employee_id: filterEmployee.value,
          area: filterArea.value,
          reloj: filterReloj.value,
          status: filterStatus.value
        });
        if (props.empresaId) params.set('empresa_id', props.empresaId);
        params.set('sucursal_id', effectiveSucursalParam.value);
        const res = await fetch(`/api/reports/query?${params.toString()}`);
        if (!res.ok) return;
        const json = await res.json();
        if (json.report) {
          reportData.value = json.report;
        }
      } catch (e) {
        console.error('Error fetching report:', e);
      } finally {
        isLoading.value = false;
      }
    }

    async function loadEmailConfig() {
      try {
        const res = await fetch('/api/email/config');
        if (!res.ok) return;
        const json = await res.json();
        if (json.config) {
          emailConfig.value = json.config;
          smtpForm.value = {
            ...smtpForm.value,
            ...json.config,
            smtp_password: json.config.has_password ? '••••••••' : ''
          };
          if (!emailForm.value.to_email) {
            emailForm.value.to_email = json.config.destinatario_default || '';
          }
        }
      } catch (e) {
        // silent
      }
    }

    function compareSortValues(aVal, bVal, type) {
      if (type === 'number') {
        const na = Number(aVal ?? 0);
        const nb = Number(bVal ?? 0);
        return (Number.isNaN(na) ? 0 : na) - (Number.isNaN(nb) ? 0 : nb);
      }
      const sa = String(aVal ?? '').replace(/^#/, '').trim();
      const sb = String(bVal ?? '').replace(/^#/, '').trim();
      return sa.localeCompare(sb, 'es', { numeric: true, sensitivity: 'base' });
    }

    function toggleSort(key) {
      if (sortKey.value === key) {
        sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey.value = key;
        const opt = currentSortOptions.value.find(o => o.key === key);
        sortDir.value = (opt && opt.type === 'number') ? 'desc' : 'asc';
      }
    }

    function toggleSortDir() {
      sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
    }

    function sortIconClass(key) {
      if (sortKey.value !== key) return 'ph-arrows-down-up text-charcoal-300';
      return sortDir.value === 'asc' ? 'ph-caret-up text-charcoal-900' : 'ph-caret-down text-charcoal-900';
    }

    const filteredRows = computed(() => {
      const base = reportData.value.data || [];
      const q = searchQuery.value.trim().toLowerCase();
      const filtered = !q
        ? [...base]
        : base.filter(item => Object.values(item).some(val => String(val).toLowerCase().includes(q)));

      const activeKey = sortKey.value;
      if (!activeKey) return filtered;
      const opt = currentSortOptions.value.find(o => o.key === activeKey);
      const valType = opt ? opt.type : 'text';
      const dirFactor = sortDir.value === 'desc' ? -1 : 1;
      const fallbackDef = DEFAULT_SORT_BY_TYPE[activeReportType.value];

      filtered.sort((a, b) => {
        const aVal = activeKey === 'dias_asistidos' ? (a.dias_asistidos ?? a.dias_activos ?? 0) : a[activeKey];
        const bVal = activeKey === 'dias_asistidos' ? (b.dias_asistidos ?? b.dias_activos ?? 0) : b[activeKey];
        const cmp = compareSortValues(aVal, bVal, valType);
        if (cmp !== 0) return cmp * dirFactor;
        if (fallbackDef && fallbackDef.key !== activeKey) {
          return compareSortValues(a[fallbackDef.key], b[fallbackDef.key], 'code');
        }
        return 0;
      });
      return filtered;
    });

    async function saveSmtpSettings() {
      isSavingSmtp.value = true;
      smtpFeedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/email/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(smtpForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          smtpFeedback.value = { type: 'success', message: 'Configuración SMTP guardada correctamente.' };
          await loadEmailConfig();
          emit('toast', 'Ajustes de correo guardados', 'info');
        } else {
          smtpFeedback.value = { type: 'error', message: data.detail || 'Error al guardar.' };
        }
      } catch (e) {
        smtpFeedback.value = { type: 'error', message: 'Error de conexión.' };
      } finally {
        isSavingSmtp.value = false;
      }
    }

    async function testSmtpSettings() {
      isTestingSmtp.value = true;
      smtpFeedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/email/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...smtpForm.value,
            to_email: smtpForm.value.destinatario_default || smtpForm.value.smtp_user
          })
        });
        const data = await res.json();
        if (res.ok) {
          smtpFeedback.value = { type: 'success', message: '¡Correo de prueba enviado con éxito!' };
          emit('toast', 'Correo de prueba enviado', 'info');
        } else {
          smtpFeedback.value = { type: 'error', message: data.detail || 'Fallo en la prueba.' };
        }
      } catch (e) {
        smtpFeedback.value = { type: 'error', message: 'Error al conectar.' };
      } finally {
        isTestingSmtp.value = false;
      }
    }

    function openSendEmailModal() {
      const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
      emailForm.value.subject = `ACCESS — ${reportData.value.title || 'Reporte de Asistencia'} (${today})`;
      emailForm.value.to_email = emailConfig.value.destinatario_default || '';
      emailForm.value.notes = '';
      emailForm.value.attach_csv = true;
      isEmailModalOpen.value = true;
    }

    async function sendReportEmail() {
      if (!emailForm.value.to_email || !emailForm.value.to_email.includes('@')) {
        emit('toast', 'Ingresa un correo destinatario válido', 'error');
        return;
      }

      emailSending.value = true;
      try {
        const payload = {
          to_email: emailForm.value.to_email,
          subject: emailForm.value.subject,
          notes: emailForm.value.notes,
          report_type: activeReportType.value,
          start_date: customStartDate.value || null,
          end_date: customEndDate.value || null,
          employee_id: filterEmployee.value,
          area: filterArea.value,
          reloj: filterReloj.value,
          status: filterStatus.value,
          attach_csv: emailForm.value.attach_csv,
          empresa_id: props.empresaId,
          sucursal_id: effectiveSucursalParam.value
        };

        const res = await fetch('/api/reports/send-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (res.ok) {
          isEmailModalOpen.value = false;
          emit('toast', `Reporte enviado con éxito a ${payload.to_email}`, 'info');
        } else {
          emit('toast', data.detail || 'Error al enviar el correo.', 'error');
        }
      } catch (e) {
        emit('toast', 'Error al comunicarse con el servidor.', 'error');
      } finally {
        emailSending.value = false;
      }
    }

    const isPayrollDownloadModalOpen = ref(false);
    const payrollExportDailyBreakdown = ref(false);

    const SPANISH_WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

    function csvCell(val) {
      const str = String(val ?? '');
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    }

    function formatDayColumnHeader(ymd) {
      const match = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) return String(ymd || '');
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const dt = new Date(y, m - 1, d);
      const dayLabel = Number.isNaN(dt.getTime()) ? '' : (SPANISH_WEEKDAYS_SHORT[dt.getDay()] || '');
      return `${dayLabel} ${match[3]}/${match[2]}/${match[1]}`.trim();
    }

    function getPayrollDateColumns(items) {
      const dateSet = new Set();
      items.forEach(emp => {
        (emp.dias_detalle || []).forEach(d => {
          if (d && d.fecha) dateSet.add(String(d.fecha).slice(0, 10));
        });
      });

      const startStr = customStartDate.value;
      const endStr = customEndDate.value;
      if (startStr && endStr && startStr <= endStr) {
        const sMatch = startStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const eMatch = endStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (sMatch && eMatch) {
          const startDt = new Date(Number(sMatch[1]), Number(sMatch[2]) - 1, Number(sMatch[3]));
          const endDt = new Date(Number(eMatch[1]), Number(eMatch[2]) - 1, Number(eMatch[3]));
          const diffDays = Math.round((endDt.getTime() - startDt.getTime()) / 86400000);
          if (diffDays >= 0 && diffDays <= 62) {
            const pad = (n) => String(n).padStart(2, '0');
            const cur = new Date(startDt.getTime());
            while (cur <= endDt) {
              dateSet.add(`${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}`);
              cur.setDate(cur.getDate() + 1);
            }
          }
        }
      }

      return Array.from(dateSet).sort((a, b) => a.localeCompare(b));
    }

    function formatDayBreakdownCell(dayItem) {
      if (!dayItem) return '—';
      if (dayItem.bloques_detalle && dayItem.bloques_detalle.length > 1) {
        return dayItem.bloques_detalle
          .map(b => {
            const ent = b.entrada || 'Sin registro';
            const sal = b.total_checadas === 0 ? '—' : (b.salida || 'Sin salida');
            return `B${b.orden_bloque}: E ${ent} / S ${sal}`;
          })
          .join(' | ');
      }
      const ent = dayItem.entrada || '—';
      const sal = dayItem.salida || '—';
      if (dayItem.comida_salida && dayItem.comida_salida !== '—') {
        const cReg = dayItem.comida_regreso || '—';
        const cMin = dayItem.comida_minutos ? ` (${dayItem.comida_minutos}m)` : '';
        return `E: ${ent} | Comida: ${dayItem.comida_salida}-${cReg}${cMin} | S: ${sal}`;
      }
      return `E: ${ent} | S: ${sal}`;
    }

    function triggerCsvDownload(rows, filename, toastMsg = 'Archivo CSV descargado') {
      const csvContent = '\uFEFF' + rows.map(e => e.join(',')).join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      emit('toast', toastMsg, 'info');
    }

    function downloadPayrollCsv() {
      const items = filteredRows.value;
      const dateStr = new Date().toISOString().slice(0, 10);
      const identHeaders = ['Código', 'Colaborador', 'Área', 'Turno'];
      const summaryHeaders = ['Días Asist.', 'Retardos', 'Incompletos', 'Horas Trab.', 'Válidas', 'Rebotes', 'Estatus Pre-Nómina'];

      const includeDaily = payrollExportDailyBreakdown.value;
      const dateCols = includeDaily ? getPayrollDateColumns(items) : [];
      const headers = includeDaily
        ? [...identHeaders, ...dateCols.map(formatDayColumnHeader), ...summaryHeaders]
        : [...identHeaders, ...summaryHeaders];

      const rows = [headers.map(csvCell)];

      items.forEach(r => {
        const identCells = [
          csvCell(r.codigo_empleado),
          csvCell(r.nombre || ''),
          csvCell(r.area_nombre || ''),
          csvCell(r.turno || '')
        ];
        const summaryCells = [
          csvCell(r.dias_asistidos ?? r.dias_activos ?? 0),
          csvCell(r.retardos ?? 0),
          csvCell(r.dias_incompletos ?? 0),
          csvCell(r.horas_trabajadas ?? 0),
          csvCell(r.total_validas ?? 0),
          csvCell(r.total_rebotes ?? 0),
          csvCell(r.estatus || '')
        ];

        let dailyCells = [];
        if (includeDaily) {
          const dayMap = new Map();
          (r.dias_detalle || []).forEach(d => {
            if (d && d.fecha) dayMap.set(String(d.fecha).slice(0, 10), d);
          });
          dailyCells = dateCols.map(dateKey => csvCell(formatDayBreakdownCell(dayMap.get(dateKey))));
        }

        rows.push([...identCells, ...dailyCells, ...summaryCells]);
      });

      isPayrollDownloadModalOpen.value = false;
      triggerCsvDownload(
        rows,
        includeDaily ? `prenomina_desglose_diario_${dateStr}.csv` : `reporte_empleados_${dateStr}.csv`,
        includeDaily ? 'Pre-Nómina con desglose diario descargada' : 'Pre-Nómina (CSV) descargada'
      );
    }

    function exportCurrentReportCsv() {
      if (activeReportType.value === 'empleados') {
        isPayrollDownloadModalOpen.value = true;
        return;
      }

      const headers = reportData.value.headers || [];
      const rows = [headers];
      const items = filteredRows.value;

      if (activeReportType.value === 'bitacora') {
        items.forEach(r => {
          rows.push([
            r.id,
            r.codigo_empleado,
            `"${(r.nombre || '').replace(/"/g, '""')}"`,
            `"${(r.area || '').replace(/"/g, '""')}"`,
            `"${(r.reloj_nombre || '').replace(/"/g, '""')}"`,
            r.metodo,
            r.fecha_hora_display,
            r.es_rebote ? 'REBOTE_IGNORADO' : 'VALIDO'
          ]);
        });
      } else if (activeReportType.value === 'relojes') {
        items.forEach(r => {
          rows.push([
            `"${(r.nombre || '').replace(/"/g, '""')}"`,
            r.ip,
            r.modelo,
            `"${(r.ubicacion || '').replace(/"/g, '""')}"`,
            r.total_eventos_periodo,
            r.validas,
            r.rebotes,
            r.usuarios_distintos,
            `"${String(r.ultimo_envio || r.ultima_actividad || 'Sin envíos').replace(/"/g, '""')}"`
          ]);
        });
      } else if (activeReportType.value === 'areas') {
        items.forEach(r => {
          rows.push([
            r.codigo,
            `"${(r.nombre || '').replace(/"/g, '""')}"`,
            `"${(r.responsable || '').replace(/"/g, '""')}"`,
            `"${(r.turno || '').replace(/"/g, '""')}"`,
            `"${(r.horario || '').replace(/"/g, '""')}"`,
            r.plantilla,
            r.colaboradores_presentes,
            `${r.cobertura_pct}%`,
            r.total_validas
          ]);
        });
      }

      const dateStr = new Date().toISOString().slice(0, 10);
      triggerCsvDownload(rows, `reporte_${activeReportType.value}_${dateStr}.csv`);
    }

    const isIncidenciasModalOpen = ref(false);
    const isLoadingIncidencias = ref(false);
    const selectedEmpIncidencias = ref(null);
    const incidenciasFilterTab = ref('incidencias');

    const displayedIncidenciasRows = computed(() => {
      const emp = selectedEmpIncidencias.value;
      if (!emp) return [];
      if (incidenciasFilterTab.value === 'incidencias') {
        return emp.incidencias_detalle || [];
      }
      return emp.dias_detalle || [];
    });

    function buildIncidenciasFallbackFromBitacora(records) {
      const byDay = new Map();
      for (const rec of records || []) {
        if (rec.es_rebote) continue;
        const dtStr = String(rec.fecha_hora_display || rec.fecha_hora_evento || '').replace('T', ' ').slice(0, 19);
        const dayKey = dtStr.slice(0, 10);
        if (!dayKey) continue;
        if (!byDay.has(dayKey)) byDay.set(dayKey, []);
        byDay.get(dayKey).push({ ...rec, _dtStr: dtStr });
      }

      let minutosRetardoTotal = 0;
      const diasDetalle = [];

      for (const [dayKey, dayRecs] of byDay.entries()) {
        dayRecs.sort((a, b) => a._dtStr.localeCompare(b._dtStr));
        const firstRec = dayRecs[0];
        const lastRec = dayRecs[dayRecs.length - 1];
        const entrada = firstRec._dtStr.length >= 19 ? firstRec._dtStr.slice(11, 19) : firstRec._dtStr;
        const isIncompleto = dayRecs.length === 1;
        const salida = isIncompleto
          ? 'Sin salida'
          : (lastRec._dtStr.length >= 19 ? lastRec._dtStr.slice(11, 19) : lastRec._dtStr);

        let horas = 0;
        if (!isIncompleto) {
          const dt1 = new Date(firstRec._dtStr.replace(' ', 'T'));
          const dt2 = new Date(lastRec._dtStr.replace(' ', 'T'));
          const diffMs = dt2.getTime() - dt1.getTime();
          if (!Number.isNaN(diffMs) && diffMs > 0) {
            horas = Math.round((diffMs / 3600000) * 10) / 10;
          }
        }

        const estatusEntrada = firstRec.estatus_prenomina || 'PUNTUAL';
        const esRetardo = estatusEntrada.startsWith('RETARDO');
        let minutosRetardo = 0;
        if (esRetardo) {
          const matchMin = estatusEntrada.match(/\+(\d+)\s*min/i);
          minutosRetardo = matchMin ? parseInt(matchMin[1], 10) : 0;
          minutosRetardoTotal += minutosRetardo;
        }

        const esManual = dayRecs.some(r => Boolean(r.es_manual));
        const notasDia = [...new Set(dayRecs.map(r => (r.nota_incidencia || '').trim()).filter(Boolean))].join(' • ');

        const tiposIncidencia = [];
        if (esRetardo) tiposIncidencia.push(estatusEntrada);
        if (isIncompleto) tiposIncidencia.push('DÍA INCOMPLETO (Sin salida)');
        if (esManual) tiposIncidencia.push('JUSTIFICADO / MANUAL');
        const tieneIncidencia = tiposIncidencia.length > 0 || Boolean(notasDia);

        diasDetalle.push({
          fecha: dayKey,
          entrada,
          salida,
          horas,
          total_checadas: dayRecs.length,
          estatus_entrada: estatusEntrada,
          es_retardo: esRetardo,
          minutos_retardo: minutosRetardo,
          es_incompleto: isIncompleto,
          es_manual: esManual,
          tiene_incidencia: tieneIncidencia,
          tipos_incidencia: tiposIncidencia,
          nota_incidencia: notasDia,
          metodo: firstRec.metodo || 'BIOMETRÍA',
          reloj: firstRec.reloj_nombre || 'Terminal'
        });
      }

      diasDetalle.sort((a, b) => b.fecha.localeCompare(a.fecha));
      return {
        diasDetalle,
        incidenciasDetalle: diasDetalle.filter(d => d.tiene_incidencia),
        minutosRetardoTotal
      };
    }

    async function openIncidenciasModal(row) {
      const areaPool = (props.companyAreas && props.companyAreas.length) ? props.companyAreas : (props.areas || []);
      const areaCfg = areaPool.find(a => a.nombre === row.area_nombre && (!row.sucursal_id || Number(a.sucursal_id) === Number(row.sucursal_id)))
        || areaPool.find(a => a.nombre === row.area_nombre);
      const baseRow = {
        ...row,
        tolerancia_min: row.tolerancia_min ?? areaCfg?.tolerancia_min ?? 10,
        horario_esperado: row.horario_esperado || areaCfg?.horario_resumen || areaCfg?.horario || row.turno || 'No definido',
        horario_detalle: row.horario_detalle || areaCfg?.horario_detalle || ''
      };

      selectedEmpIncidencias.value = baseRow;
      incidenciasFilterTab.value = (baseRow.incidencias_detalle && baseRow.incidencias_detalle.length > 0)
        ? 'incidencias'
        : 'todos';
      isIncidenciasModalOpen.value = true;

      if (!Array.isArray(row.dias_detalle) && (row.dias_asistidos > 0 || row.total_validas > 0)) {
        isLoadingIncidencias.value = true;
        try {
          const params = new URLSearchParams({
            type: 'bitacora',
            start_date: customStartDate.value || '',
            end_date: customEndDate.value || '',
            employee_id: String(row.codigo_empleado),
            reloj: filterReloj.value || 'TODOS',
            status: 'validas'
          });
          if (props.empresaId) params.set('empresa_id', String(props.empresaId));
          params.set('sucursal_id', '0');

          const res = await fetch(`/api/reports/query?${params.toString()}`);
          if (res.ok) {
            const json = await res.json();
            const records = json.report?.data || [];
            const built = buildIncidenciasFallbackFromBitacora(records);
            if (selectedEmpIncidencias.value?.codigo_empleado === row.codigo_empleado) {
              selectedEmpIncidencias.value = {
                ...baseRow,
                minutos_retardo_total: baseRow.minutos_retardo_total ?? built.minutosRetardoTotal,
                incidencias_detalle: built.incidenciasDetalle,
                dias_detalle: built.diasDetalle
              };
              incidenciasFilterTab.value = built.incidenciasDetalle.length > 0 ? 'incidencias' : 'todos';
            }
          }
        } catch (e) {
          console.error('Error loading incidencias detail:', e);
        } finally {
          isLoadingIncidencias.value = false;
        }
      } else {
        isLoadingIncidencias.value = false;
      }
    }

    function resetSortForActiveReport() {
      const def = DEFAULT_SORT_BY_TYPE[activeReportType.value] || { key: 'id', dir: 'asc' };
      sortKey.value = def.key;
      sortDir.value = def.dir;
    }

    function resetFilters() {
      filterEmployee.value = 'TODOS';
      filterReloj.value = 'TODOS';
      filterArea.value = 'TODAS';
      filterStatus.value = 'todos';
      searchQuery.value = '';
      resetSortForActiveReport();
      updateDatePreset('mes');
    }

    watch(activeReportType, () => {
      resetSortForActiveReport();
    });

    watch(() => props.empresaId, (newEmp, oldEmp) => {
      if (oldEmp !== undefined && newEmp !== oldEmp) {
        filterEmployee.value = 'TODOS';
        filterReloj.value = 'TODOS';
        filterArea.value = 'TODAS';
        filterStatus.value = 'todos';
      }
    });

    watch(filterBranch, () => {
      if (filterEmployee.value !== 'TODOS' && !availableEmployees.value.some(e => e.codigo_empleado === filterEmployee.value)) {
        filterEmployee.value = 'TODOS';
      }
      if (filterReloj.value !== 'TODOS' && !availableDevices.value.some(d => d.nombre === filterReloj.value)) {
        filterReloj.value = 'TODOS';
      }
      if (filterArea.value !== 'TODAS' && !availableAreaOptions.value.includes(filterArea.value)) {
        filterArea.value = 'TODAS';
      }
    });

    watch([activeReportType, filterBranch, filterEmployee, filterReloj, filterArea, filterStatus, () => props.empresaId], () => {
      fetchReport();
    });

    onMounted(async () => {
      updateDatePreset('mes');
      await loadEmailConfig();
    });

    expose({
      exportCurrentReportCsv,
      openSendEmailModal,
      openContpaqiModal,
      isConfigModalOpen
    });

    return {
      isDesktop,
      activeReportType,
      reportTypes,
      datePreset,
      customStartDate,
      customEndDate,
      filterBranch,
      activeBranchLabel,
      filterEmployee,
      filterReloj,
      filterArea,
      filterStatus,
      availableEmployees,
      availableDevices,
      availableAreaOptions,
      employeeSelectOptions,
      relojSelectOptions,
      areaSelectOptions,
      statusSelectOptions,
      sortSelectOptions,
      searchQuery,
      sortKey,
      sortDir,
      currentSortOptions,
      toggleSort,
      toggleSortDir,
      sortIconClass,
      reportData,
      filteredRows,
      isLoading,
      updateDatePreset,
      onCustomDateChange,
      fetchReport,
      resetFilters,
      isEmailModalOpen,
      emailSending,
      emailForm,
      emailConfig,
      openSendEmailModal,
      sendReportEmail,
      isPayrollDownloadModalOpen,
      payrollExportDailyBreakdown,
      downloadPayrollCsv,
      exportCurrentReportCsv,
      isConfigModalOpen,
      smtpForm,
      showSmtpPass,
      isSavingSmtp,
      isTestingSmtp,
      smtpFeedback,
      saveSmtpSettings,
      testSmtpSettings,
      loadEmailConfig,
      isContpaqiModalOpen,
      isExportingContpaqi,
      contpaqiForm,
      openContpaqiModal,
      downloadContpaqiTxt,
      isIncidenciasModalOpen,
      isLoadingIncidencias,
      selectedEmpIncidencias,
      incidenciasFilterTab,
      displayedIncidenciasRows,
      openIncidenciasModal
    };
  },
  template: `
    <div class="w-full flex flex-col flex-1 min-h-0">
      <ViewReportesDesktop
        v-if="isDesktop"
        v-model:active-report-type="activeReportType"
        v-model:custom-start-date="customStartDate"
        v-model:custom-end-date="customEndDate"
        v-model:filter-employee="filterEmployee"
        v-model:filter-reloj="filterReloj"
        v-model:filter-area="filterArea"
        v-model:filter-status="filterStatus"
        v-model:sort-key="sortKey"
        v-model:search-query="searchQuery"
        :report-types="reportTypes"
        :date-preset="datePreset"
        :employee-select-options="employeeSelectOptions"
        :reloj-select-options="relojSelectOptions"
        :area-select-options="areaSelectOptions"
        :status-select-options="statusSelectOptions"
        :sort-select-options="sortSelectOptions"
        :sort-dir="sortDir"
        :filtered-rows="filteredRows"
        :sort-icon-class="sortIconClass"
        @update-date-preset="updateDatePreset"
        @custom-date-change="onCustomDateChange"
        @reset-filters="resetFilters"
        @toggle-sort="toggleSort"
        @toggle-sort-dir="toggleSortDir"
        @open-incidencias="openIncidenciasModal"
      />

      <ViewReportesMobile
        v-else
        v-model:active-report-type="activeReportType"
        v-model:custom-start-date="customStartDate"
        v-model:custom-end-date="customEndDate"
        v-model:filter-employee="filterEmployee"
        v-model:filter-reloj="filterReloj"
        v-model:filter-area="filterArea"
        v-model:filter-status="filterStatus"
        v-model:sort-key="sortKey"
        v-model:search-query="searchQuery"
        :report-types="reportTypes"
        :date-preset="datePreset"
        :employee-select-options="employeeSelectOptions"
        :reloj-select-options="relojSelectOptions"
        :area-select-options="areaSelectOptions"
        :status-select-options="statusSelectOptions"
        :sort-select-options="sortSelectOptions"
        :sort-dir="sortDir"
        :filtered-rows="filteredRows"
        :is-loading="isLoading"
        :sort-icon-class="sortIconClass"
        @update-date-preset="updateDatePreset"
        @custom-date-change="onCustomDateChange"
        @reset-filters="resetFilters"
        @toggle-sort="toggleSort"
        @toggle-sort-dir="toggleSortDir"
        @fetch-report="fetchReport"
        @export-csv="exportCurrentReportCsv"
        @open-contpaqi="openContpaqiModal"
        @open-email="openSendEmailModal"
        @open-smtp="isConfigModalOpen = true"
        @open-incidencias="openIncidenciasModal"
      />

      <!-- MODAL 1: ENVIAR REPORTE POR CORREO ELECTRÓNICO -->
      <ModalBase
        v-if="isEmailModalOpen"
        title="Enviar Reporte por Correo Electrónico"
        size="xl"
        confirmLabel="Enviar Reporte"
        :confirmDisabled="emailSending"
        @close="isEmailModalOpen = false"
        @confirm="sendReportEmail">

        <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch text-xs">

          <div class="md:col-span-5 flex flex-col justify-between space-y-3.5">
            <div class="space-y-3.5">
              <div class="p-4 rounded-2xl bg-charcoal-50 border border-charcoal-200 space-y-1.5">
                <div class="font-bold text-charcoal-900 flex items-center justify-between gap-2">
                  <span>{{ reportData.title }}</span>
                  <span class="mono-code text-[11px] text-charcoal-600 font-bold shrink-0">
                    {{ filteredRows.length }} registros
                  </span>
                </div>
                <div class="text-[11px] text-charcoal-500">
                  Alcance: <b class="text-charcoal-800">{{ activeBranchLabel }}</b> ·
                  Periodo: <b class="text-charcoal-800">{{ customStartDate && customEndDate ? (customStartDate + ' al ' + customEndDate) : 'Histórico completo' }}</b>
                </div>
              </div>

              <div v-if="!emailConfig.is_configured" class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <i class="ph ph-warning-circle text-base text-amber-600 shrink-0"></i>
                  <span>El servidor SMTP aún no está configurado.</span>
                </div>
                <button
                  type="button"
                  @click="isEmailModalOpen = false; isConfigModalOpen = true"
                  class="font-bold underline text-amber-900 hover:text-black cursor-pointer shrink-0">
                  Configurar ahora
                </button>
              </div>
              <div v-else class="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-emerald-800 text-[11px] flex items-center gap-2">
                <i class="ph ph-check-circle text-base text-emerald-600 shrink-0"></i>
                <span class="truncate">Remitente: <b class="mono-code">{{ emailConfig.smtp_user }}</b></span>
              </div>
            </div>

            <label class="flex items-center gap-2.5 cursor-pointer pt-1">
              <input type="checkbox" v-model="emailForm.attach_csv" class="w-4 h-4 rounded text-black focus:ring-black" />
              <span class="font-semibold text-charcoal-800">Adjuntar archivo CSV descargable</span>
            </label>
          </div>

          <div class="md:col-span-7 space-y-3.5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Correo Electrónico Destinatario *</label>
                <input
                  type="email"
                  v-model="emailForm.to_email"
                  placeholder="ejemplo@empresa.com"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs font-mono focus:ring-2 focus:ring-black focus:outline-none"
                />
              </div>

              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Asunto del Correo</label>
                <input
                  type="text"
                  v-model="emailForm.subject"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Comentarios o Notas Adicionales (Opcional)</label>
              <textarea
                v-model="emailForm.notes"
                rows="4"
                placeholder="Escribe algún mensaje o indicación que se incluirá en el cuerpo del correo..."
                class="w-full p-3 rounded-xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none resize-none"
              ></textarea>
            </div>

            <div v-if="emailSending" class="p-3 rounded-xl bg-charcoal-100 text-charcoal-800 flex items-center justify-center gap-2 font-bold">
              <i class="ph ph-spinner animate-spin text-base"></i>
              <span>Conectando con SMTP y enviando correo...</span>
            </div>
          </div>

        </div>
      </ModalBase>

      <!-- MODAL 2: AJUSTES DIRECTOS DE SERVIDOR SMTP -->
      <ModalBase
        v-if="isConfigModalOpen"
        title="Configuración de Servidor de Correo (SMTP)"
        size="xl"
        confirmLabel="Listo"
        @close="isConfigModalOpen = false"
        @confirm="isConfigModalOpen = false">

        <div class="space-y-4 text-xs">
          
          <div class="p-3 rounded-2xl border" :class="emailConfig.is_configured ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800' : 'bg-amber-50/70 border-amber-200 text-amber-800'">
            <div class="flex items-center gap-2">
              <i :class="['ph', emailConfig.is_configured ? 'ph-check-circle text-emerald-600' : 'ph-warning-circle text-amber-600', 'text-lg']"></i>
              <div>
                <span class="font-bold">{{ emailConfig.is_configured ? 'Servidor Configurado' : 'Pendiente de Configurar' }}</span>
                <p class="text-[11px] opacity-90">Configura tu correo remitente para enviar reportes a cualquier cuenta.</p>
              </div>
            </div>
          </div>

          <div v-if="smtpFeedback.message" class="p-3 rounded-xl text-xs flex items-center justify-between" :class="smtpFeedback.type === 'success' ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-rose-100 text-rose-900 border border-rose-300'">
            <span>{{ smtpFeedback.message }}</span>
            <button type="button" @click="smtpFeedback.message = ''" class="cursor-pointer text-charcoal-500 hover:text-black">
              <i class="ph ph-x"></i>
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-700 mb-1">Servidor SMTP (Host)</label>
              <input
                type="text"
                v-model="smtpForm.smtp_host"
                placeholder="smtp.gmail.com"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white font-mono text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block font-bold text-charcoal-700 mb-1">Puerto</label>
                <input
                  type="number"
                  v-model="smtpForm.smtp_port"
                  placeholder="587"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white font-mono text-xs focus:ring-2 focus:ring-black focus:outline-none"
                />
              </div>
              <div>
                <label class="block font-bold text-charcoal-700 mb-1">Seguridad</label>
                <select
                  v-model="smtpForm.smtp_security"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-2 rounded-xl border border-charcoal-200 bg-white text-xs font-medium focus:ring-2 focus:ring-black focus:outline-none">
                  <option value="STARTTLS">STARTTLS</option>
                  <option value="SSL/TLS">SSL/TLS</option>
                  <option value="NONE">Ninguna</option>
                </select>
              </div>
            </div>

            <div>
              <label class="block font-bold text-charcoal-700 mb-1">Usuario / Correo Remitente</label>
              <input
                type="email"
                v-model="smtpForm.smtp_user"
                placeholder="tu_correo@gmail.com"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white font-mono text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="block font-bold text-charcoal-700">Contraseña de Aplicación</label>
                <button
                  type="button"
                  @click="showSmtpPass = !showSmtpPass"
                  class="text-[10px] text-charcoal-600 font-semibold cursor-pointer">
                  {{ showSmtpPass ? 'Ocultar' : 'Mostrar' }}
                </button>
              </div>
              <input
                :type="showSmtpPass ? 'text' : 'password'"
                v-model="smtpForm.smtp_password"
                placeholder="16 caracteres (App Password)"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white font-mono text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-700 mb-1">Nombre Remitente</label>
              <input
                type="text"
                v-model="smtpForm.remitente_nombre"
                placeholder="notificaciones@access.com"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>

            <div>
              <label class="block font-bold text-charcoal-700 mb-1">Destinatario por Defecto</label>
              <input
                type="email"
                v-model="smtpForm.destinatario_default"
                placeholder="destinatario@empresa.com"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3 rounded-xl border border-charcoal-200 bg-white font-mono text-xs focus:ring-2 focus:ring-black focus:outline-none"
              />
            </div>
          </div>

          <div class="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 text-[11px] text-charcoal-600">
            <strong>Gmail / Google:</strong> Genera una Contraseña de Aplicación en <em>Seguridad &gt; Verificación en 2 pasos &gt; Contraseñas de aplicaciones</em>.
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between pt-2 border-t border-charcoal-100 gap-2">
            <button
              type="button"
              @click="testSmtpSettings"
              :disabled="isTestingSmtp"
              class="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-3.5 rounded-xl bg-white hover:bg-charcoal-100 text-charcoal-800 border border-charcoal-300 font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
              <i :class="['ph', isTestingSmtp ? 'ph-spinner animate-spin' : 'ph-paper-plane-tilt']"></i>
              <span>{{ isTestingSmtp ? 'Probando...' : 'Probar Envío' }}</span>
            </button>

            <button
              type="button"
              @click="saveSmtpSettings"
              :disabled="isSavingSmtp"
              class="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-4 rounded-xl bg-[#18181B] hover:bg-black text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs">
              <i :class="['ph', isSavingSmtp ? 'ph-spinner animate-spin' : 'ph-floppy-disk']"></i>
              <span>{{ isSavingSmtp ? 'Guardando...' : 'Guardar Configuración' }}</span>
            </button>
          </div>

        </div>
      </ModalBase>

      <!-- MODAL 3: CONFIRMACIÓN DE DESCARGA DE PRE-NÓMINA (CSV) -->
      <ModalBase
        v-if="isPayrollDownloadModalOpen"
        title="Descargar Pre-Nómina"
        confirmLabel="Descargar CSV"
        :confirmDisabled="!filteredRows.length"
        size="sm"
        @close="isPayrollDownloadModalOpen = false"
        @confirm="downloadPayrollCsv">

        <div class="space-y-4 text-xs">
          <p class="text-charcoal-600 leading-relaxed">
            ¿Deseas incluir el desglose por día en el archivo CSV?
          </p>

          <div
            @click="payrollExportDailyBreakdown = !payrollExportDailyBreakdown"
            class="p-3.5 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between gap-4"
            :class="payrollExportDailyBreakdown ? 'border-[#18181B] bg-charcoal-50/70' : 'border-charcoal-200 bg-white hover:bg-charcoal-50/50'">
            <div class="min-w-0">
              <div class="font-bold text-charcoal-900">Desglose por día</div>
              <p class="text-[11px] text-charcoal-500 mt-0.5 leading-snug">
                Agrega una columna por día con la hora de entrada y salida de cada colaborador.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              :aria-checked="payrollExportDailyBreakdown"
              aria-label="Activar o desactivar desglose por día"
              @click.stop="payrollExportDailyBreakdown = !payrollExportDailyBreakdown"
              class="w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center"
              :class="payrollExportDailyBreakdown ? 'bg-[#18181B]' : 'bg-charcoal-200'">
              <span
                class="block w-4 h-4 rounded-full bg-white shadow-xs transition-transform"
                :class="payrollExportDailyBreakdown ? 'translate-x-[24px]' : 'translate-x-[4px]'"></span>
            </button>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL 4: EXPORTAR LAYOUT CONTPAQi NÓMINAS (.TXT) -->
      <ModalBase
        v-if="isContpaqiModalOpen"
        title="Exportar Incidencias para CONTPAQi Nóminas (.txt)"
        :confirmLabel="isExportingContpaqi ? 'Generando...' : 'Descargar Layout (.txt)'"
        :confirmDisabled="isExportingContpaqi"
        size="xl"
        @close="isContpaqiModalOpen = false"
        @confirm="downloadContpaqiTxt">
        <div class="space-y-4 text-xs">
          <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 text-[11px] text-charcoal-600">
            Se generará un archivo de ancho fijo (<b>Maestro-Detalle</b>) para <b class="text-charcoal-900">{{ activeBranchLabel }}</b> evaluando el rango
            <b class="mono-code">{{ customStartDate || 'últimos 14 días' }}</b> al <b class="mono-code">{{ customEndDate || 'hoy' }}</b>
            según los días laborales y tolerancias de cada área.
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Área / Departamento</label>
              <select v-model="contpaqiForm.area_nombre" class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-xl border border-charcoal-200 bg-white font-semibold">
                <option value="TODAS">Todas las áreas</option>
                <option v-for="aName in availableAreaOptions" :key="aName" :value="aName">{{ aName }}</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Tipo de Periodo</label>
              <select v-model="contpaqiForm.tipo_periodo" class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-xl border border-charcoal-200 bg-white font-semibold">
                <option value="Semanal">Semanal</option>
                <option value="Quincenal">Quincenal</option>
                <option value="Catorcenal">Catorcenal</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Número de Periodo</label>
              <input v-model.number="contpaqiForm.numero_periodo" type="number" min="1" max="53"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 mono-code font-bold">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Ejercicio</label>
              <input v-model.number="contpaqiForm.ejercicio" type="number" min="2020" max="2099"
                class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 mono-code font-bold">
            </div>
          </div>

          <div class="space-y-2.5 pt-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
              Nombres Exactos de Conceptos en CONTPAQi
            </span>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Concepto para Faltas</label>
                <input v-model="contpaqiForm.concepto_falta" type="text" maxlength="33"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200">
              </div>
              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Concepto para Retardos</label>
                <input v-model="contpaqiForm.concepto_retardo" type="text" maxlength="33"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200">
              </div>
              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Concepto para Horas Extra</label>
                <input v-model="contpaqiForm.concepto_extra" type="text" maxlength="33"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200">
              </div>
            </div>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL 5: RESUMEN DE RETARDOS E INCIDENCIAS DE PRE-NÓMINA -->
      <ModalBase
        v-if="isIncidenciasModalOpen && selectedEmpIncidencias"
        title="Resumen de Retardos e Incidencias"
        :subtitle="'Detalle individual de asistencia y puntualidad — Periodo ' + (customStartDate && customEndDate ? (customStartDate + ' al ' + customEndDate) : 'Histórico completo')"
        size="wide"
        :hideConfirm="true"
        cancelLabel="Cerrar"
        @close="isIncidenciasModalOpen = false">

        <div class="space-y-4 text-xs">

          <div class="p-4 rounded-2xl bg-charcoal-50/70 border border-charcoal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start sm:items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-full bg-[#18181B] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {{ (selectedEmpIncidencias.nombre || 'E').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-sm text-charcoal-900 truncate">{{ selectedEmpIncidencias.nombre }}</span>
                  <span class="mono-code text-[11px] font-bold text-charcoal-500">#{{ selectedEmpIncidencias.codigo_empleado }}</span>
                  <span v-if="selectedEmpIncidencias.puesto" class="text-[11px] text-charcoal-400">• {{ selectedEmpIncidencias.puesto }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-charcoal-500">
                  <span v-if="selectedEmpIncidencias.sucursal_base_nombre" class="inline-flex items-center gap-1">
                    <i class="ph ph-map-pin text-charcoal-400"></i>
                    <span>Base: {{ selectedEmpIncidencias.sucursal_base_nombre }}</span>
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <i class="ph ph-buildings text-charcoal-400"></i>
                    <span>{{ selectedEmpIncidencias.area_nombre || 'General' }}</span>
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <i class="ph ph-clock text-charcoal-400"></i>
                    <span class="mono-code">{{ selectedEmpIncidencias.horario_esperado || selectedEmpIncidencias.turno || 'No definido' }}</span>
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <i class="ph ph-timer text-charcoal-400"></i>
                    <span>{{ selectedEmpIncidencias.tolerancia_min ?? 10 }} min tolerancia</span>
                  </span>
                  <span class="inline-flex items-center gap-1">
                    <i class="ph ph-calendar-blank text-charcoal-400"></i>
                    <span class="mono-code">{{ customStartDate && customEndDate ? (customStartDate + ' al ' + customEndDate) : 'Histórico completo' }}</span>
                  </span>
                </div>
                <div v-if="selectedEmpIncidencias.horario_detalle && selectedEmpIncidencias.horario_detalle !== selectedEmpIncidencias.horario_esperado" class="text-[10px] mono-code text-charcoal-500 pt-0.5">
                  {{ selectedEmpIncidencias.horario_detalle }}
                </div>
              </div>
            </div>
            <span
              class="px-3 py-1.5 rounded-xl bg-white border border-charcoal-200 text-[11px] font-bold shrink-0 self-start sm:self-center shadow-2xs"
              :class="{
                'text-charcoal-900': selectedEmpIncidencias.estatus === 'ASISTENCIA PUNTUAL',
                'text-rose-600': selectedEmpIncidencias.estatus && selectedEmpIncidencias.estatus.includes('RETARDO'),
                'text-charcoal-600': selectedEmpIncidencias.estatus && selectedEmpIncidencias.estatus.includes('INCOMPLETO') && !selectedEmpIncidencias.estatus.includes('RETARDO'),
                'text-charcoal-400': !selectedEmpIncidencias.estatus || selectedEmpIncidencias.estatus === 'SIN REGISTROS'
              }">
              {{ selectedEmpIncidencias.estatus || 'SIN REGISTROS' }}
            </span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="bg-white rounded-2xl p-3.5 sm:p-4 border border-charcoal-200 shadow-2xs flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div
                  class="text-2xl font-black mono-code leading-none"
                  :class="(selectedEmpIncidencias.retardos > 0) ? 'text-rose-600' : 'text-charcoal-900'">
                  {{ selectedEmpIncidencias.retardos || 0 }}
                </div>
                <div class="text-xs font-bold text-charcoal-900 mt-1.5">Retardos</div>
                <div class="text-[11px] text-charcoal-400 mono-code">{{ selectedEmpIncidencias.minutos_retardo_total || 0 }} min acum.</div>
              </div>
              <i class="ph ph-clock-countdown text-xl text-charcoal-300 shrink-0"></i>
            </div>

            <div class="bg-white rounded-2xl p-3.5 sm:p-4 border border-charcoal-200 shadow-2xs flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-2xl font-black text-charcoal-900 mono-code leading-none">
                  {{ selectedEmpIncidencias.dias_incompletos || 0 }}
                </div>
                <div class="text-xs font-bold text-charcoal-900 mt-1.5">Incompletos</div>
                <div class="text-[11px] text-charcoal-400">días sin salida</div>
              </div>
              <i class="ph ph-warning-circle text-xl text-charcoal-300 shrink-0"></i>
            </div>

            <div class="bg-white rounded-2xl p-3.5 sm:p-4 border border-charcoal-200 shadow-2xs flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-2xl font-black text-charcoal-900 mono-code leading-none">
                  {{ selectedEmpIncidencias.dias_asistidos || 0 }}
                </div>
                <div class="text-xs font-bold text-charcoal-900 mt-1.5">Días Asistidos</div>
                <div class="text-[11px] text-charcoal-400 mono-code">{{ selectedEmpIncidencias.horas_trabajadas || 0 }}h trabajadas</div>
              </div>
              <i class="ph ph-calendar-check text-xl text-charcoal-300 shrink-0"></i>
            </div>

            <div class="bg-white rounded-2xl p-3.5 sm:p-4 border border-charcoal-200 shadow-2xs flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="text-2xl font-black text-charcoal-900 mono-code leading-none">
                  {{ selectedEmpIncidencias.total_validas || 0 }}
                </div>
                <div class="text-xs font-bold text-charcoal-900 mt-1.5">Marcajes</div>
                <div class="text-[11px] text-charcoal-400 mono-code">{{ selectedEmpIncidencias.total_rebotes || 0 }} rebotes</div>
              </div>
              <i class="ph ph-fingerprint text-xl text-charcoal-300 shrink-0"></i>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-charcoal-200 shadow-2xs overflow-hidden flex flex-col">
            <div class="px-4 py-3 border-b border-charcoal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-charcoal-50/50">
              <div class="flex items-center gap-2.5 min-w-0">
                <i class="ph ph-list-dashes text-base text-charcoal-400 shrink-0"></i>
                <div class="min-w-0">
                  <h4 class="text-xs font-semibold text-charcoal-900">Desglose por Día</h4>
                  <p class="text-[11px] text-charcoal-400">{{ displayedIncidenciasRows.length }} registros mostrados</p>
                </div>
              </div>

              <div class="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  @click="incidenciasFilterTab = 'incidencias'"
                  class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  :class="incidenciasFilterTab === 'incidencias' ? 'bg-[#18181B] text-white' : 'bg-white hover:bg-charcoal-100 text-charcoal-700 border border-charcoal-200'">
                  Solo Incidencias ({{ (selectedEmpIncidencias.incidencias_detalle || []).length }})
                </button>
                <button
                  type="button"
                  @click="incidenciasFilterTab = 'todos'"
                  class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  :class="incidenciasFilterTab === 'todos' ? 'bg-[#18181B] text-white' : 'bg-white hover:bg-charcoal-100 text-charcoal-700 border border-charcoal-200'">
                  Todos los Días ({{ (selectedEmpIncidencias.dias_detalle || []).length }})
                </button>
              </div>
            </div>

            <div v-if="isLoadingIncidencias" class="py-10 px-6 text-center space-y-2 bg-white">
              <i class="ph ph-spinner animate-spin text-2xl text-charcoal-400"></i>
              <p class="font-semibold text-charcoal-700 text-xs">Cargando detalle de retardos e incidencias...</p>
            </div>

            <div v-else-if="!displayedIncidenciasRows.length" class="py-10 px-6 text-center space-y-1.5 bg-white">
              <i
                class="ph text-3xl text-charcoal-300"
                :class="incidenciasFilterTab === 'incidencias' ? 'ph-check-circle' : 'ph-calendar-x'"></i>
              <p class="font-bold text-charcoal-800 text-xs">
                {{ incidenciasFilterTab === 'incidencias'
                  ? 'Sin retardos ni incidencias en el periodo seleccionado'
                  : 'Sin días asistidos registrados en el periodo seleccionado' }}
              </p>
              <p class="text-[11px] text-charcoal-400">
                {{ incidenciasFilterTab === 'incidencias'
                  ? 'El colaborador no presenta retardos, días incompletos ni incidencias manuales en estas fechas.'
                  : 'No hay checadas válidas dentro del rango de fechas y filtros activos.' }}
              </p>
            </div>

            <div v-else class="overflow-x-auto max-h-80 overflow-y-auto">
              <table class="w-full min-w-[680px] text-left border-collapse">
                <thead class="sticky top-0 z-20">
                  <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50">
                    <th class="py-2.5 px-4 sticky left-0 z-30 bg-charcoal-50 border-r border-charcoal-100">Fecha</th>
                    <th class="py-2.5 px-3">Entrada</th>
                    <th class="py-2.5 px-3">Comida</th>
                    <th class="py-2.5 px-3">Salida</th>
                    <th class="py-2.5 px-3 text-center">Horas Trab.</th>
                    <th class="py-2.5 px-3">Terminal / Método</th>
                    <th class="py-2.5 px-4 text-right">Estatus Pre-Nómina</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-charcoal-100 text-xs">
                  <tr v-for="d in displayedIncidenciasRows" :key="d.fecha" class="hover:bg-charcoal-50/60 transition-colors">
                    <td class="py-3 px-4 mono-code whitespace-nowrap sticky left-0 z-10 bg-white border-r border-charcoal-100">
                      <div class="font-bold text-charcoal-900">{{ d.fecha }}</div>
                      <div v-if="d.horario_dia" class="text-[10px] text-charcoal-400 font-normal">{{ d.horario_dia }}</div>
                    </td>
                    <td class="py-3 px-3 mono-code whitespace-nowrap">
                      <div v-if="d.bloques_detalle && d.bloques_detalle.length > 1" class="space-y-1">
                        <div
                          v-for="b in d.bloques_detalle"
                          :key="b.orden_bloque"
                          class="leading-tight"
                          :class="b.es_retardo ? 'text-rose-600 font-bold' : (b.total_checadas === 0 ? 'text-charcoal-300 font-normal' : 'text-charcoal-800 font-semibold')">
                          <span class="text-[10px] text-charcoal-400 mr-1">B{{ b.orden_bloque }}:</span>{{ b.entrada || 'Sin registro' }}
                        </div>
                      </div>
                      <span v-else class="font-semibold" :class="d.es_retardo ? 'text-rose-600' : 'text-charcoal-800'">
                        {{ d.entrada }}
                      </span>
                    </td>
                    <td class="py-3 px-3 mono-code whitespace-nowrap">
                      <div v-if="d.comida_salida && d.comida_salida !== '—'" class="leading-tight">
                        <span class="font-semibold" :class="d.es_incidencia_comida ? 'text-amber-700' : 'text-charcoal-700'">
                          {{ d.comida_salida }} → {{ d.comida_regreso }}
                        </span>
                        <div v-if="d.comida_minutos > 0" class="text-[10px]" :class="d.es_incidencia_comida ? 'text-amber-600 font-bold' : 'text-charcoal-400'">
                          {{ d.comida_minutos }} min
                        </div>
                      </div>
                      <span v-else-if="d.comida_activa" class="text-[11px] font-semibold text-amber-600">
                        Sin registro
                      </span>
                      <span v-else class="text-charcoal-300">—</span>
                    </td>
                    <td class="py-3 px-3 mono-code whitespace-nowrap">
                      <div v-if="d.bloques_detalle && d.bloques_detalle.length > 1" class="space-y-1">
                        <div
                          v-for="b in d.bloques_detalle"
                          :key="b.orden_bloque"
                          class="leading-tight"
                          :class="b.es_incompleto ? 'text-charcoal-500 font-semibold' : (b.total_checadas === 0 ? 'text-charcoal-300' : 'text-charcoal-700')">
                          {{ b.total_checadas === 0 ? '—' : b.salida }}
                        </div>
                      </div>
                      <span v-else :class="d.es_incompleto ? 'text-charcoal-500 font-semibold' : 'text-charcoal-700'">
                        {{ d.salida }}
                      </span>
                    </td>
                    <td class="py-3 px-3 text-center mono-code font-bold text-charcoal-900 bg-charcoal-50/50 whitespace-nowrap">
                      {{ d.horas > 0 ? (d.horas + 'h') : (d.es_incompleto ? '—' : '0h') }}
                    </td>
                    <td class="py-3 px-3 whitespace-nowrap">
                      <div class="font-medium text-charcoal-800">{{ d.reloj }}</div>
                      <div class="inline-flex items-center gap-1 text-[10px] text-charcoal-400">
                        <i
                          class="ph"
                          :class="d.metodo === 'ROSTRO'
                            ? 'ph-scan'
                            : (d.metodo === 'HUELLA'
                              ? 'ph-fingerprint'
                              : (d.metodo === 'MANUAL' ? 'ph-pencil-simple-line' : 'ph-key'))"></i>
                        <span>{{ d.metodo }} • {{ d.total_checadas }} reg.</span>
                      </div>
                    </td>
                    <td class="py-3 px-4 text-right whitespace-nowrap">
                      <div class="flex flex-col items-end gap-0.5">
                        <template v-if="d.tipos_incidencia && d.tipos_incidencia.length">
                          <span
                            v-for="(tipo, idx) in d.tipos_incidencia"
                            :key="idx"
                            class="inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap"
                            :class="tipo.startsWith('RETARDO')
                              ? 'text-rose-600'
                              : (tipo.includes('COMIDA')
                                ? 'text-amber-600'
                                : (tipo.includes('INCOMPLETO') ? 'text-charcoal-600' : 'text-charcoal-700'))">
                            <i
                              class="ph text-xs"
                              :class="tipo.startsWith('RETARDO')
                                ? 'ph-clock-countdown'
                                : (tipo.includes('COMIDA')
                                  ? 'ph-fork-knife'
                                  : (tipo.includes('INCOMPLETO') ? 'ph-warning-circle' : 'ph-pencil-simple-line'))"></i>
                            <span>{{ tipo }}</span>
                          </span>
                        </template>
                        <span v-else class="inline-flex items-center gap-1 text-[11px] font-semibold text-charcoal-900 whitespace-nowrap">
                          <i class="ph ph-check-circle text-xs"></i>
                          <span>ASISTENCIA PUNTUAL</span>
                        </span>
                        <span v-if="d.nota_incidencia" class="text-[10px] text-charcoal-400 italic">
                          "{{ d.nota_incidencia }}"
                        </span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </ModalBase>
    </div>
  `
};
