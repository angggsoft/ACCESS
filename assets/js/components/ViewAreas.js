// Component: ViewAreas (Controlador)
// Mantiene lógica de negocio, estado reactivo, API calls, modal dual Área <-> Horario
// y expose({ setSection, openNewArea }). Renderiza ViewAreasDesktop o ViewAreasMobile según useViewport().

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import ModalBase, { morphCollapseHooks } from './ModalBase.js';
import ViewOrgChart from './ViewOrgChart.js';
import ScheduleBlocksEditor from './ScheduleBlocksEditor.js';
import { confirmDialog } from './ModalConfirm.js';
import { useViewport } from '../composables/useViewport.js';
import ViewAreasDesktop from './views/areas/ViewAreasDesktop.js';
import ViewAreasMobile from './views/areas/ViewAreasMobile.js';

export default {
  name: 'ViewAreas',
  components: {
    ModalBase,
    ViewOrgChart,
    ScheduleBlocksEditor,
    ViewAreasDesktop,
    ViewAreasMobile
  },
  props: {
    areas: { type: Array, default: () => [] },
    schedules: { type: Array, default: () => [] },
    companies: { type: Array, default: () => [] },
    companyEmployees: { type: Array, default: () => [] },
    companyAreas: { type: Array, default: () => [] },
    empresaId: { type: [Number, String, null], default: 1 },
    sucursalId: { type: [Number, String, null], default: 1 },
    initialSection: { type: String, default: 'empresas' }
  },
  emits: ['refresh', 'toast', 'select-scope', 'refresh-companies'],
  setup(props, { emit, expose }) {
    const { isDesktop } = useViewport();
    const activeSection = ref('empresas');
    const feedback = ref({ type: '', message: '' });

    // ==========================================
    // SECCIÓN 1: EMPRESAS, SUCURSALES Y CLAVE TOTP
    // ==========================================
    const totpData = ref({
      codigo_invitacion: '',
      clave_dinamica: '------',
      clave_formateada: '--- ---',
      expires_in_seconds: 300,
      window_seconds: 300
    });
    const isLoadingTotp = ref(false);
    const isTotpVisible = ref(false);
    const isRemovingMember = ref(null);
    let totpCountdownTimer = null;

    const joinForm = ref({
      codigo_invitacion: '',
      clave_dinamica: ''
    });
    const isJoining = ref(false);

    const newCompForm = ref({
      nombre: '',
      rfc: '',
      industria: 'Manufactura y Operaciones',
      sucursal_inicial: 'Sucursal Matriz'
    });
    const isCreatingComp = ref(false);

    const isAddingBranch = ref(false);
    const newBranchForm = ref({
      nombre: '',
      ubicacion: '',
      codigo: '',
      debounce_seconds: 180,
      tolerancia_minutos: 10
    });

    const activeCompany = computed(() => {
      return props.companies.find(c => c.id === props.empresaId) || props.companies[0] || null;
    });

    const isAllBranches = computed(() => {
      return Number(props.sucursalId) === 0 && (activeCompany.value?.sucursales || []).length > 1;
    });

    const activeBranch = computed(() => {
      if (Number(props.sucursalId) === 0) {
        return { id: 0, nombre: 'Todas las sucursales', isAll: true };
      }
      const sucs = activeCompany.value?.sucursales || [];
      return sucs.find(s => Number(s.id) === Number(props.sucursalId)) || sucs[0] || null;
    });

    const formattedCountdown = computed(() => {
      const sec = Math.max(0, Number(totpData.value.expires_in_seconds || 0));
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    });

    const countdownProgressPct = computed(() => {
      const total = Number(totpData.value.window_seconds || 300);
      const rem = Math.max(0, Number(totpData.value.expires_in_seconds || 0));
      return Math.min(100, Math.round((rem / total) * 100));
    });

    function setSection(section) {
      feedback.value = { type: '', message: '' };
      orgChartCompany.value = null;
      if (section === 'crear' || section === 'nueva_empresa') {
        activeSection.value = 'nueva_empresa';
      } else if (section === 'agregar_sucursal') {
        activeSection.value = 'empresas';
        isAddingBranch.value = true;
      } else if (section === 'selector' || section === 'empresas') {
        activeSection.value = 'empresas';
      } else if (section === 'invitar' || section === 'unirse' || section === 'equipo') {
        activeSection.value = 'invitar';
      } else if (section === 'areas') {
        activeSection.value = 'areas';
      } else if (section === 'horarios' || section === 'schedules') {
        activeSection.value = 'horarios';
      } else {
        activeSection.value = 'empresas';
      }
    }

    async function fetchInviteTotp() {
      if (!activeCompany.value || !activeCompany.value.is_owner) return false;
      isLoadingTotp.value = true;
      try {
        const res = await fetch(`/api/companies/${activeCompany.value.id}/invite-totp`);
        const data = await res.json();
        if (!res.ok) {
          feedback.value = { type: 'error', message: data.detail || 'No se pudo generar la clave dinámica.' };
          return false;
        }
        if (data.invitation) {
          totpData.value = data.invitation;
        }
        return true;
      } catch (e) {
        console.error(e);
        feedback.value = { type: 'error', message: 'Error de conexión al generar la clave dinámica.' };
        return false;
      } finally {
        isLoadingTotp.value = false;
      }
    }

    function startTotpTimer() {
      stopTotpTimer();
      totpCountdownTimer = setInterval(() => {
        if (!isTotpVisible.value) {
          stopTotpTimer();
          return;
        }
        if (totpData.value.expires_in_seconds > 1) {
          totpData.value.expires_in_seconds -= 1;
        } else {
          fetchInviteTotp();
        }
      }, 1000);
    }

    function stopTotpTimer() {
      if (totpCountdownTimer) {
        clearInterval(totpCountdownTimer);
        totpCountdownTimer = null;
      }
    }

    async function requestInviteTotp() {
      if (!activeCompany.value || !activeCompany.value.is_owner) return;
      feedback.value = { type: '', message: '' };
      isTotpVisible.value = true;
      const ok = await fetchInviteTotp();
      if (ok && isTotpVisible.value) {
        startTotpTimer();
      } else if (!ok) {
        hideInviteTotp();
      }
    }

    function hideInviteTotp() {
      stopTotpTimer();
      isTotpVisible.value = false;
    }

    async function removeMember(member) {
      if (!activeCompany.value || !activeCompany.value.is_owner || !member || member.rol_empresa === 'OWNER') return;
      const ok = await confirmDialog({
        title: '¿Revocar acceso del miembro?',
        message: `Se retirará el acceso de ${member.nombre} (${member.email}) de la empresa "${activeCompany.value.nombre}".`,
        detail: 'Podrá volver a unirse únicamente si le proporcionas una nueva clave dinámica.',
        variant: 'danger',
        confirmLabel: 'Revocar acceso'
      });
      if (!ok) return;

      isRemovingMember.value = member.id;
      feedback.value = { type: '', message: '' };
      try {
        const res = await fetch(`/api/companies/${activeCompany.value.id}/members/${member.id}`, {
          method: 'DELETE'
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Acceso del miembro revocado correctamente');
          emit('refresh-companies', { empresaId: activeCompany.value.id });
        } else {
          feedback.value = { type: 'error', message: data.detail || 'No se pudo revocar el acceso.' };
        }
      } catch (e) {
        feedback.value = { type: 'error', message: 'Error de conexión con el servidor.' };
      } finally {
        isRemovingMember.value = null;
      }
    }

    function getMemberInitials(name) {
      const parts = String(name || 'RH').trim().split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return (parts[0] || 'RH').slice(0, 2).toUpperCase();
    }

    watch([activeSection, () => props.empresaId], () => {
      stopTotpTimer();
      isTotpVisible.value = false;
    });

    onMounted(() => {
      if (props.initialSection) {
        setSection(props.initialSection);
      }
    });

    onUnmounted(() => {
      stopTotpTimer();
    });

    function selectCompanyAndBranch(compId, branchId) {
      emit('select-scope', { empresaId: compId, sucursalId: branchId });
    }

    function openNewBranchForCompany(comp) {
      const sucs = comp.sucursales || [];
      selectCompanyAndBranch(comp.id, sucs.length > 1 ? 0 : sucs[0]?.id);
      isAddingBranch.value = true;
    }

    function configureBranchAreas(compId, branchId) {
      emit('select-scope', { empresaId: compId, sucursalId: branchId });
      activeSection.value = 'areas';
    }

    async function copyInviteCredentials() {
      const text = `Empresa: ${activeCompany.value?.nombre}\nCódigo de Invitación: ${totpData.value.codigo_invitacion}\nClave Dinámica (5 min): ${totpData.value.clave_dinamica}`;
      try {
        await navigator.clipboard.writeText(text);
        emit('toast', 'Código de invitación y Clave Dinámica copiados al portapapeles');
      } catch (e) {
        emit('toast', 'Copiado: ' + totpData.value.clave_dinamica);
      }
    }

    async function submitJoinCompany() {
      if (!joinForm.value.codigo_invitacion || !joinForm.value.clave_dinamica) {
        feedback.value = { type: 'error', message: 'Ingresa tanto el Código de Invitación como la Clave Dinámica de 6 dígitos.' };
        return;
      }
      isJoining.value = true;
      feedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/companies/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(joinForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Unido a la empresa exitosamente');
          emit('refresh-companies', { empresaId: data.empresa_id });
          joinForm.value = { codigo_invitacion: '', clave_dinamica: '' };
          activeSection.value = 'empresas';
        } else {
          feedback.value = { type: 'error', message: data.detail || 'No se pudo validar la invitación.' };
        }
      } catch (e) {
        feedback.value = { type: 'error', message: 'Error de conexión con el servidor.' };
      } finally {
        isJoining.value = false;
      }
    }

    async function submitCreateCompany() {
      if (!newCompForm.value.nombre.trim()) {
        feedback.value = { type: 'error', message: 'El nombre de la empresa es obligatorio.' };
        return;
      }
      isCreatingComp.value = true;
      feedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/companies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newCompForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Empresa creada con éxito');
          emit('refresh-companies', {
            empresaId: data.company?.empresa_id,
            sucursalId: data.company?.sucursal_id
          });
          newCompForm.value = { nombre: '', rfc: '', industria: 'Manufactura y Operaciones', sucursal_inicial: 'Sucursal Matriz' };
          activeSection.value = 'empresas';
        } else {
          feedback.value = { type: 'error', message: data.detail || 'Error al crear la empresa.' };
        }
      } catch (e) {
        feedback.value = { type: 'error', message: 'Error de red.' };
      } finally {
        isCreatingComp.value = false;
      }
    }

    async function submitCreateBranch() {
      if (!newBranchForm.value.nombre.trim() || !activeCompany.value) {
        feedback.value = { type: 'error', message: 'El nombre de la sucursal es obligatorio.' };
        return;
      }
      try {
        const res = await fetch('/api/branches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empresa_id: activeCompany.value.id,
            ...newBranchForm.value
          })
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Sucursal creada');
          isAddingBranch.value = false;
          newBranchForm.value = { nombre: '', ubicacion: '', codigo: '', debounce_seconds: 180, tolerancia_minutos: 10 };
          emit('refresh-companies', {
            empresaId: activeCompany.value.id,
            sucursalId: data.branch?.id
          });
        } else {
          feedback.value = { type: 'error', message: data.detail || 'Error al crear sucursal.' };
        }
      } catch (e) {
        feedback.value = { type: 'error', message: 'Error de red.' };
      }
    }

    async function deleteBranch(comp, suc) {
      if (!comp || !suc || !comp.is_owner) return;
      if ((comp.sucursales || []).length <= 1) {
        emit('toast', 'No puedes eliminar la única sucursal activa de la empresa.', 'error');
        return;
      }
      const clocksCnt = Number(suc.relojes_count || 0);
      const empsCnt = Number(suc.empleados_count || 0);
      if (clocksCnt > 0 || empsCnt > 0) {
        const msg = `No se puede eliminar '${suc.nombre}' porque tiene ${clocksCnt} reloj(es) y ${empsCnt} colaborador(es) asociados.`;
        feedback.value = { type: 'error', message: msg };
        emit('toast', msg, 'error');
        return;
      }

      const ok = await confirmDialog({
        title: `¿Eliminar sucursal '${suc.nombre}'?`,
        message: `Se eliminará la sucursal de '${comp.nombre}' junto con sus áreas y horarios plantilla vacíos.`,
        detail: `Código: ${suc.codigo || 'SUC'}`,
        variant: 'danger',
        confirmLabel: 'Eliminar Sucursal'
      });
      if (!ok) return;

      try {
        const res = await fetch(`/api/branches/${suc.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || `Sucursal '${suc.nombre}' eliminada.`);
          const remaining = (comp.sucursales || []).filter(s => Number(s.id) !== Number(suc.id));
          const fallbackSucId = Number(props.sucursalId) === Number(suc.id)
            ? (remaining[0]?.id || 0)
            : props.sucursalId;
          emit('refresh-companies', {
            empresaId: comp.id,
            sucursalId: fallbackSucId
          });
        } else {
          const errMsg = data.detail || 'No se pudo eliminar la sucursal.';
          feedback.value = { type: 'error', message: errMsg };
          emit('toast', errMsg, 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al eliminar sucursal.', 'error');
      }
    }

    // ==========================================
    // SECCIÓN 2: ÁREAS, TURNOS Y DÍAS LABORALES
    // ==========================================
    const WEEK_DAYS = [
      { num: '1', label: 'Lun' },
      { num: '2', label: 'Mar' },
      { num: '3', label: 'Mié' },
      { num: '4', label: 'Jue' },
      { num: '5', label: 'Vie' },
      { num: '6', label: 'Sáb' },
      { num: '7', label: 'Dom' }
    ];

    const isModalOpen = ref(false);
    const isReapplyingRules = ref(false);
    const isAreaScheduleDropdownOpen = ref(false);
    const isAreaScheduleDetailVisible = ref(false);
    const isAreaManagerDropdownOpen = ref(false);
    const areaManagerSearch = ref('');
    const isAreaParentDropdownOpen = ref(false);
    const orgChartCompany = ref(null);
    const TOLERANCE_PRESETS = [0, 5, 10, 15, 20, 30];

    const form = ref({
      id: null,
      codigo: '',
      nombre: '',
      responsable: '',
      responsable_empleado_id: null,
      area_padre_id: null,
      turno: 'Matutino',
      horario_id: null,
      horario: '08:00 - 17:00',
      tolerancia_min: 10,
      dias_laborales: '1,2,3,4,5',
      prefijo_id: '',
      ubicacion: 'Sucursal Activa'
    });

    function openOrgChart(comp) {
      orgChartCompany.value = comp || activeCompany.value || null;
    }

    function closeOrgChart() {
      orgChartCompany.value = null;
    }

    function handleOrgChartUpdated() {
      emit('refresh');
    }

    const selectedAreaManager = computed(() => {
      if (!form.value.responsable_empleado_id) return null;
      return (props.companyEmployees || []).find(
        e => Number(e.id) === Number(form.value.responsable_empleado_id)
      ) || null;
    });

    const filteredAreaManagerCandidates = computed(() => {
      const list = props.companyEmployees || [];
      const q = areaManagerSearch.value.trim().toLowerCase();
      if (!q) return list;
      return list.filter(e =>
        String(e.nombre || '').toLowerCase().includes(q) ||
        String(e.puesto || '').toLowerCase().includes(q) ||
        String(e.codigo_empleado || '').toLowerCase().includes(q)
      );
    });

    const availableParentAreas = computed(() => {
      const list = (props.companyAreas && props.companyAreas.length) ? props.companyAreas : (props.areas || []);
      const targetBranchId = Number(form.value.sucursal_id || props.sucursalId || 0);
      const branchFiltered = targetBranchId > 0
        ? list.filter(item => Number(item.sucursal_id || 0) === targetBranchId)
        : list;
      const selfId = form.value.id ? Number(form.value.id) : null;
      if (!selfId) return branchFiltered;
      const childrenMap = new Map();
      for (const item of branchFiltered) {
        const pid = item.area_padre_id != null ? Number(item.area_padre_id) : null;
        if (pid !== null) {
          if (!childrenMap.has(pid)) childrenMap.set(pid, []);
          childrenMap.get(pid).push(Number(item.id));
        }
      }
      const forbidden = new Set([selfId]);
      const queue = [selfId];
      while (queue.length) {
        const curr = queue.shift();
        for (const chId of (childrenMap.get(curr) || [])) {
          if (!forbidden.has(chId)) {
            forbidden.add(chId);
            queue.push(chId);
          }
        }
      }
      return branchFiltered.filter(item => !forbidden.has(Number(item.id)));
    });

    const selectedAreaParent = computed(() => {
      if (!form.value.area_padre_id) return null;
      const list = (props.companyAreas && props.companyAreas.length) ? props.companyAreas : (props.areas || []);
      return list.find(a => Number(a.id) === Number(form.value.area_padre_id)) || null;
    });

    function toggleAreaManagerDropdown(event) {
      if (event) event.stopPropagation();
      isAreaScheduleDropdownOpen.value = false;
      isAreaParentDropdownOpen.value = false;
      isAreaManagerDropdownOpen.value = !isAreaManagerDropdownOpen.value;
      if (isAreaManagerDropdownOpen.value) areaManagerSearch.value = '';
    }

    function selectAreaManager(emp, event) {
      if (event) event.stopPropagation();
      if (emp) {
        form.value.responsable_empleado_id = Number(emp.id);
        form.value.responsable = emp.nombre || '';
      } else {
        form.value.responsable_empleado_id = null;
        form.value.responsable = 'Por asignar';
      }
      isAreaManagerDropdownOpen.value = false;
    }

    function toggleAreaParentDropdown(event) {
      if (event) event.stopPropagation();
      isAreaScheduleDropdownOpen.value = false;
      isAreaManagerDropdownOpen.value = false;
      isAreaParentDropdownOpen.value = !isAreaParentDropdownOpen.value;
    }

    function selectAreaParent(area, event) {
      if (event) event.stopPropagation();
      form.value.area_padre_id = area ? Number(area.id) : null;
      isAreaParentDropdownOpen.value = false;
    }

    const defaultBranchScheduleId = computed(() => {
      const list = props.schedules || [];
      if (!list.length) return null;
      const def = list.find(s => Boolean(s.es_predeterminado));
      if (def) return Number(def.id);
      const mat = list.find(s => String(s.nombre || '').toLowerCase().includes('matutino'));
      return Number((mat || list[0]).id);
    });

    const justSavedSchedule = ref(null);

    const selectedAreaSchedule = computed(() => {
      const list = props.schedules || [];
      if (form.value.horario_id && form.value.horario_id !== '__simple__') {
        const found = list.find(s => Number(s.id) === Number(form.value.horario_id));
        if (found) return found;
        if (justSavedSchedule.value && Number(justSavedSchedule.value.id) === Number(form.value.horario_id)) {
          return justSavedSchedule.value;
        }
      }
      if (!list.length) return justSavedSchedule.value || null;
      return list.find(s => Number(s.id) === Number(defaultBranchScheduleId.value)) || list[0] || null;
    });

    function toggleAreaScheduleDropdown(event) {
      if (event) event.stopPropagation();
      isAreaManagerDropdownOpen.value = false;
      isAreaParentDropdownOpen.value = false;
      isAreaScheduleDropdownOpen.value = !isAreaScheduleDropdownOpen.value;
    }

    function toggleAreaScheduleDetail(event) {
      if (event) event.stopPropagation();
      isAreaScheduleDropdownOpen.value = false;
      isAreaScheduleDetailVisible.value = !isAreaScheduleDetailVisible.value;
    }

    function selectAreaSchedule(s, event) {
      if (event) event.stopPropagation();
      if (!s) return;
      form.value.horario_id = Number(s.id);
      form.value.turno = s.nombre || 'Matutino';
      form.value.tolerancia_min = s.tolerancia_min ?? 10;
      isAreaScheduleDropdownOpen.value = false;
    }

    function handleGlobalClickAreaDropdown(e) {
      if (isAreaScheduleDropdownOpen.value) {
        const insideSched = e.target.closest && e.target.closest('[data-area-schedule-dropdown]');
        if (!insideSched) isAreaScheduleDropdownOpen.value = false;
      }
      if (isAreaManagerDropdownOpen.value) {
        const insideMgr = e.target.closest && e.target.closest('[data-area-manager-dropdown]');
        if (!insideMgr) isAreaManagerDropdownOpen.value = false;
      }
      if (isAreaParentDropdownOpen.value) {
        const insideParent = e.target.closest && e.target.closest('[data-area-parent-dropdown]');
        if (!insideParent) isAreaParentDropdownOpen.value = false;
      }
    }

    onMounted(() => window.addEventListener('click', handleGlobalClickAreaDropdown));
    onUnmounted(() => window.removeEventListener('click', handleGlobalClickAreaDropdown));

    // ==========================================
    // SECCIÓN 2B: CATÁLOGO DE HORARIOS FLEXIBLES
    // ==========================================
    const isScheduleModalOpen = ref(false);
    const isSavingSchedule = ref(false);
    const settingDefaultScheduleId = ref(null);
    const returnToAreaModal = ref(false);
    const LUNCH_DURATION_PRESETS = [30, 45, 60, 90];
    const scheduleForm = ref({
      id: null,
      nombre: '',
      descripcion: '',
      tolerancia_min: 10,
      es_predeterminado: false,
      comida_activa: false,
      comida_modo: 'duracion',
      comida_inicio: '14:00',
      comida_fin: '15:00',
      comida_duracion_min: 60,
      comida_tolerancia_min: 10,
      bloques: []
    });

    function parseHHMMToMin(hhmm) {
      if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return null;
      const [h, m] = hhmm.split(':').map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
      return h * 60 + m;
    }

    const computedBlockLunchMinutes = computed(() => {
      const s = parseHHMMToMin(scheduleForm.value.comida_inicio);
      const e = parseHHMMToMin(scheduleForm.value.comida_fin);
      if (s === null || e === null || e <= s) return 0;
      return e - s;
    });

    function setScheduleTolerance(val) {
      const clamped = Math.max(0, Math.min(180, Math.round(Number(val) || 0)));
      scheduleForm.value.tolerancia_min = clamped;
    }

    function setLunchDuration(val) {
      const clamped = Math.max(15, Math.min(240, Math.round(Number(val) || 60)));
      scheduleForm.value.comida_duracion_min = clamped;
    }

    function setLunchTolerance(val) {
      const clamped = Math.max(0, Math.min(120, Math.round(Number(val) || 0)));
      scheduleForm.value.comida_tolerancia_min = clamped;
    }

    function defaultStandardBlocks() {
      return [1, 2, 3, 4, 5].map(d => ({
        dia_semana: d,
        orden_bloque: 1,
        hora_entrada: '08:00',
        hora_salida: '17:00'
      }));
    }

    function openNewSchedule(fromAreaModal = false) {
      if (!fromAreaModal) {
        activeSection.value = 'horarios';
        returnToAreaModal.value = false;
      }
      isAreaScheduleDropdownOpen.value = false;
      scheduleForm.value = {
        id: null,
        nombre: '',
        descripcion: '',
        tolerancia_min: 10,
        es_predeterminado: !(props.schedules && props.schedules.length),
        comida_activa: false,
        comida_modo: 'duracion',
        comida_inicio: '14:00',
        comida_fin: '15:00',
        comida_duracion_min: 60,
        comida_tolerancia_min: 10,
        bloques: defaultStandardBlocks()
      };
      if (fromAreaModal && isModalOpen.value) {
        returnToAreaModal.value = true;
        isModalOpen.value = false;
      }
      isScheduleModalOpen.value = true;
    }

    function openNewScheduleFromArea(event) {
      if (event) event.stopPropagation();
      openNewSchedule(true);
    }

    function editSchedule(s, event) {
      if (event) event.stopPropagation();
      if (!s) return;
      isAreaScheduleDropdownOpen.value = false;
      const cameFromArea = Boolean(isModalOpen.value);
      scheduleForm.value = {
        id: s.id,
        sucursal_id: s.sucursal_id || props.sucursalId,
        nombre: s.nombre || '',
        descripcion: s.descripcion || '',
        tolerancia_min: s.tolerancia_min ?? 10,
        es_predeterminado: Boolean(s.es_predeterminado || Number(s.id) === Number(defaultBranchScheduleId.value)),
        comida_activa: Boolean(s.comida_activa),
        comida_modo: s.comida_modo === 'bloque' ? 'bloque' : 'duracion',
        comida_inicio: String(s.comida_inicio || '14:00').slice(0, 5),
        comida_fin: String(s.comida_fin || '15:00').slice(0, 5),
        comida_duracion_min: Number(s.comida_duracion_min ?? 60),
        comida_tolerancia_min: Number(s.comida_tolerancia_min ?? 10),
        bloques: (s.bloques || []).map(b => ({
          dia_semana: Number(b.dia_semana),
          orden_bloque: Number(b.orden_bloque || 1),
          hora_entrada: String(b.hora_entrada || '08:00').slice(0, 5),
          hora_salida: String(b.hora_salida || '17:00').slice(0, 5)
        }))
      };
      if (cameFromArea) {
        returnToAreaModal.value = true;
        isModalOpen.value = false;
      } else {
        returnToAreaModal.value = false;
      }
      isScheduleModalOpen.value = true;
    }

    function closeScheduleModal() {
      isScheduleModalOpen.value = false;
      if (returnToAreaModal.value) {
        returnToAreaModal.value = false;
        isModalOpen.value = true;
      }
    }

    async function saveSchedule() {
      if (!scheduleForm.value.nombre.trim()) {
        emit('toast', 'El nombre del horario es obligatorio', 'error');
        return;
      }
      isSavingSchedule.value = true;
      try {
        const res = await fetch('/api/schedules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...scheduleForm.value,
            es_plantilla: 1,
            empresa_id: props.empresaId,
            sucursal_id: scheduleForm.value.sucursal_id || props.sucursalId
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          emit('toast', data.message || 'Horario guardado correctamente');
          if (data.schedule && data.schedule.id) {
            justSavedSchedule.value = data.schedule;
            if (returnToAreaModal.value || isModalOpen.value) {
              form.value.horario_id = Number(data.schedule.id);
              form.value.turno = data.schedule.nombre || form.value.turno;
              form.value.tolerancia_min = data.schedule.tolerancia_min ?? form.value.tolerancia_min;
            }
          }
          isScheduleModalOpen.value = false;
          if (returnToAreaModal.value) {
            returnToAreaModal.value = false;
            isModalOpen.value = true;
          }
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo guardar el horario', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al guardar el horario', 'error');
      } finally {
        isSavingSchedule.value = false;
      }
    }

    async function toggleScheduleFormDefault() {
      if (scheduleForm.value.es_predeterminado) {
        const isExistingDefault = Boolean(
          scheduleForm.value.id && Number(scheduleForm.value.id) === Number(defaultBranchScheduleId.value)
        );
        if (isExistingDefault) {
          emit('toast', 'Este horario ya es el predeterminado. Activa el switch en otro horario para cambiarlo.', 'info');
          return;
        }
        scheduleForm.value.es_predeterminado = false;
        return;
      }

      const targetName = scheduleForm.value.nombre.trim() || 'Este horario';
      const ok = await confirmDialog({
        title: '¿Activar como horario predeterminado?',
        message: `"${targetName}" pasará a ser el horario predeterminado de ${activeBranch.value?.nombre || 'la sucursal activa'}.`,
        detail: 'Las nuevas áreas y colaboradores sin horario específico tomarán este horario automáticamente.',
        variant: 'info',
        confirmLabel: 'Sí, activar predeterminado'
      });
      if (ok) {
        scheduleForm.value.es_predeterminado = true;
      }
    }

    async function requestSetDefaultSchedule(s) {
      if (!s) return;
      if (Number(s.id) === Number(defaultBranchScheduleId.value)) {
        emit('toast', 'Este horario ya es el predeterminado. Activa el switch en otro horario para cambiarlo.', 'info');
        return;
      }
      const ok = await confirmDialog({
        title: '¿Activar como horario predeterminado?',
        message: `"${s.nombre}" pasará a ser el horario predeterminado de ${s.sucursal_nombre || activeBranch.value?.nombre || 'la sucursal'}.`,
        detail: 'Las nuevas áreas y colaboradores sin horario específico tomarán este horario automáticamente. El horario predeterminado anterior dejará de serlo.',
        variant: 'info',
        confirmLabel: 'Sí, activar predeterminado'
      });
      if (!ok) return;

      settingDefaultScheduleId.value = s.id;
      try {
        const res = await fetch(`/api/schedules/${s.id}/set-default`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          emit('toast', data.message || `"${s.nombre}" ahora es el horario predeterminado`);
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo cambiar el horario predeterminado', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al actualizar el horario predeterminado', 'error');
      } finally {
        settingDefaultScheduleId.value = null;
      }
    }

    async function deleteSchedule(s) {
      const ok = await confirmDialog({
        title: '¿Eliminar esta plantilla de horario?',
        message: `Se eliminará "${s.nombre}" de la sucursal.`,
        detail: s.empleados_count > 0
          ? `${s.empleados_count} colaborador(es) asignados pasarán automáticamente a heredar el horario de su área.`
          : 'Esta acción no se puede deshacer.',
        variant: 'danger',
        confirmLabel: 'Eliminar horario'
      });
      if (!ok) return;
      try {
        const res = await fetch(`/api/schedules/${s.id}`, { method: 'DELETE' });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          emit('toast', data.message || `Horario '${s.nombre}' eliminado`);
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo eliminar el horario', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al eliminar el horario', 'error');
      }
    }

    function formatDayBlocksSummary(s, dayNum) {
      const list = (s?.bloques_por_dia && s.bloques_por_dia[String(dayNum)]) || [];
      if (!list.length) return 'Descanso';
      return list.map(b => `${b.hora_entrada}-${b.hora_salida}`).join(', ');
    }

    function formatWorkDays(str) {
      const map = Object.fromEntries(WEEK_DAYS.map(d => [d.num, d.label]));
      return String(str || '1,2,3,4,5')
        .split(',')
        .map(x => map[x.trim()])
        .filter(Boolean)
        .join(', ');
    }

    function openNewArea() {
      activeSection.value = 'areas';
      isAreaScheduleDropdownOpen.value = false;
      isAreaManagerDropdownOpen.value = false;
      isAreaParentDropdownOpen.value = false;
      const defSched = (props.schedules || []).find(s => Number(s.id) === Number(defaultBranchScheduleId.value)) || (props.schedules || [])[0] || null;
      const fallbackBranch = (activeCompany.value?.sucursales || [])[0] || null;
      form.value = {
        id: null,
        sucursal_id: isAllBranches.value ? (fallbackBranch?.id || null) : props.sucursalId,
        codigo: `AREA-0${props.areas.length + 1}`,
        nombre: '',
        responsable: '',
        responsable_empleado_id: null,
        area_padre_id: null,
        turno: defSched?.nombre || 'Matutino',
        horario_id: defSched ? Number(defSched.id) : defaultBranchScheduleId.value,
        horario: '08:00 - 17:00',
        tolerancia_min: defSched?.tolerancia_min ?? 10,
        dias_laborales: '1,2,3,4,5',
        prefijo_id: '',
        ubicacion: (isAllBranches.value ? fallbackBranch?.nombre : activeBranch.value?.nombre) || 'Sucursal Activa'
      };
      isModalOpen.value = true;
    }

    function editArea(a) {
      isAreaScheduleDropdownOpen.value = false;
      isAreaManagerDropdownOpen.value = false;
      isAreaParentDropdownOpen.value = false;
      const hasLinked = a.horario_id && (props.schedules || []).some(s => Number(s.id) === Number(a.horario_id));
      const targetSchedId = hasLinked ? Number(a.horario_id) : defaultBranchScheduleId.value;
      const linkedSched = (props.schedules || []).find(s => Number(s.id) === Number(targetSchedId)) || null;
      const quickHorario = (a.hora_entrada && a.hora_salida) ? `${a.hora_entrada} - ${a.hora_salida}` : '08:00 - 17:00';
      form.value = {
        ...a,
        responsable_empleado_id: a.responsable_empleado_id ?? null,
        area_padre_id: a.area_padre_id ?? null,
        turno: linkedSched?.nombre || a.turno || 'Matutino',
        horario_id: targetSchedId,
        horario: (a.horario && !String(a.horario).startsWith('Mixto')) ? a.horario : quickHorario,
        dias_laborales: a.dias_laborales || '1,2,3,4,5',
        prefijo_id: a.prefijo_id || ''
      };
      isModalOpen.value = true;
    }

    async function reapplyRules() {
      if (!props.areas.length) {
        emit('toast', 'Crea al menos un área antes de re-aplicar reglas.', 'error');
        return;
      }
      const ok = await confirmDialog({
        title: '¿Re-aplicar reglas de área a empleados?',
        message: `Se reasignará el área de todos los empleados y checadas de "${activeBranch.value?.nombre || 'la sucursal activa'}" usando la cascada configurada.`,
        detail: 'Orden: 1) Prefijos de ID configurados en cada área, 2) Área asignada al reloj, 3) Primera área activa de la sucursal.',
        confirmLabel: 'Re-aplicar reglas'
      });
      if (!ok) return;

      isReapplyingRules.value = true;
      try {
        const res = await fetch('/api/areas/reapply-rules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empresa_id: props.empresaId,
            sucursal_id: props.sucursalId
          })
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Reglas aplicadas correctamente');
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudieron re-aplicar las reglas', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al re-aplicar reglas', 'error');
      } finally {
        isReapplyingRules.value = false;
      }
    }

    async function saveArea() {
      if (!form.value.nombre) {
        emit('toast', 'El nombre del área es obligatorio', 'error');
        return;
      }
      try {
        const chosenSched = selectedAreaSchedule.value;
        const payload = {
          ...form.value,
          turno: chosenSched?.nombre || form.value.turno || 'Matutino',
          horario_id: chosenSched ? Number(chosenSched.id) : (form.value.horario_id || '__simple__'),
          empresa_id: props.empresaId,
          sucursal_id: form.value.sucursal_id || props.sucursalId
        };
        const res = await fetch('/api/areas', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Área guardada');
          isModalOpen.value = false;
          emit('refresh');
        } else {
          emit('toast', data.detail || 'Error al guardar área', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red', 'error');
      }
    }

    async function deleteArea(a) {
      const ok = await confirmDialog({
        title: '¿Eliminar esta área?',
        message: `Se eliminará el área "${a.nombre}" de la sucursal.`,
        detail: 'Esta acción no se puede deshacer.',
        variant: 'danger',
        confirmLabel: 'Eliminar área'
      });
      if (!ok) return;
      await fetch(`/api/areas/${a.id}`, { method: 'DELETE' });
      emit('toast', `Área '${a.nombre}' eliminada`);
      emit('refresh');
    }

    expose({
      setSection,
      openNewArea
    });

    return {
      isDesktop,
      activeSection,
      setSection,
      feedback,
      activeCompany,
      activeBranch,
      isAllBranches,
      totpData,
      isLoadingTotp,
      isTotpVisible,
      isRemovingMember,
      formattedCountdown,
      countdownProgressPct,
      requestInviteTotp,
      hideInviteTotp,
      copyInviteCredentials,
      removeMember,
      getMemberInitials,
      joinForm,
      isJoining,
      submitJoinCompany,
      newCompForm,
      isCreatingComp,
      submitCreateCompany,
      isAddingBranch,
      newBranchForm,
      submitCreateBranch,
      deleteBranch,
      selectCompanyAndBranch,
      openNewBranchForCompany,
      configureBranchAreas,
      WEEK_DAYS,
      TOLERANCE_PRESETS,
      isModalOpen,
      isReapplyingRules,
      isAreaScheduleDropdownOpen,
      isAreaScheduleDetailVisible,
      isAreaManagerDropdownOpen,
      areaManagerSearch,
      isAreaParentDropdownOpen,
      orgChartCompany,
      openOrgChart,
      closeOrgChart,
      handleOrgChartUpdated,
      selectedAreaManager,
      filteredAreaManagerCandidates,
      availableParentAreas,
      selectedAreaParent,
      toggleAreaManagerDropdown,
      selectAreaManager,
      toggleAreaParentDropdown,
      selectAreaParent,
      toggleAreaScheduleDropdown,
      toggleAreaScheduleDetail,
      selectAreaSchedule,
      form,
      defaultBranchScheduleId,
      selectedAreaSchedule,
      isScheduleModalOpen,
      isSavingSchedule,
      settingDefaultScheduleId,
      returnToAreaModal,
      LUNCH_DURATION_PRESETS,
      scheduleForm,
      computedBlockLunchMinutes,
      setScheduleTolerance,
      setLunchDuration,
      setLunchTolerance,
      morphCollapseHooks,
      toggleScheduleFormDefault,
      requestSetDefaultSchedule,
      openNewSchedule,
      openNewScheduleFromArea,
      editSchedule,
      closeScheduleModal,
      saveSchedule,
      deleteSchedule,
      formatDayBlocksSummary,
      formatWorkDays,
      openNewArea,
      editArea,
      reapplyRules,
      saveArea,
      deleteArea
    };
  },
  template: `
    <div class="w-full flex-1 flex flex-col min-h-0">
      <ViewOrgChart
        v-if="orgChartCompany"
        :company="orgChartCompany"
        @back="closeOrgChart"
        @updated="handleOrgChartUpdated"
        @toast="(msg, type) => $emit('toast', msg, type)"
      />

      <ViewAreasDesktop
        v-else-if="isDesktop"
        :active-section="activeSection"
        :feedback="feedback"
        :companies="companies"
        :areas="areas"
        :schedules="schedules"
        :empresa-id="empresaId"
        :sucursal-id="sucursalId"
        :active-company="activeCompany"
        :active-branch="activeBranch"
        :is-all-branches="isAllBranches"
        :is-adding-branch="isAddingBranch"
        :new-branch-form="newBranchForm"
        :is-reapplying-rules="isReapplyingRules"
        :default-branch-schedule-id="defaultBranchScheduleId"
        :setting-default-schedule-id="settingDefaultScheduleId"
        :WEEK_DAYS="WEEK_DAYS"
        :is-totp-visible="isTotpVisible"
        :is-loading-totp="isLoadingTotp"
        :totp-data="totpData"
        :formatted-countdown="formattedCountdown"
        :countdown-progress-pct="countdownProgressPct"
        :join-form="joinForm"
        :is-joining="isJoining"
        :is-removing-member="isRemovingMember"
        :new-comp-form="newCompForm"
        :is-creating-comp="isCreatingComp"
        :format-day-blocks-summary="formatDayBlocksSummary"
        :format-work-days="formatWorkDays"
        :get-member-initials="getMemberInitials"
        @set-section="setSection"
        @clear-feedback="feedback.message = ''"
        @select-company-branch="selectCompanyAndBranch"
        @configure-branch-areas="configureBranchAreas"
        @open-new-branch="openNewBranchForCompany"
        @close-new-branch="isAddingBranch = false"
        @submit-create-branch="submitCreateBranch"
        @delete-branch="deleteBranch"
        @reapply-rules="reapplyRules"
        @open-new-area="openNewArea"
        @edit-area="editArea"
        @delete-area="deleteArea"
        @open-new-schedule="openNewSchedule()"
        @edit-schedule="editSchedule"
        @delete-schedule="deleteSchedule"
        @request-set-default-schedule="requestSetDefaultSchedule"
        @request-invite-totp="requestInviteTotp"
        @hide-invite-totp="hideInviteTotp"
        @copy-invite-credentials="copyInviteCredentials"
        @submit-join-company="submitJoinCompany"
        @remove-member="removeMember"
        @submit-create-company="submitCreateCompany"
        @open-org-chart="openOrgChart"
      />

      <ViewAreasMobile
        v-else
        :active-section="activeSection"
        :feedback="feedback"
        :companies="companies"
        :areas="areas"
        :schedules="schedules"
        :empresa-id="empresaId"
        :sucursal-id="sucursalId"
        :active-company="activeCompany"
        :active-branch="activeBranch"
        :is-all-branches="isAllBranches"
        :is-adding-branch="isAddingBranch"
        :new-branch-form="newBranchForm"
        :is-reapplying-rules="isReapplyingRules"
        :default-branch-schedule-id="defaultBranchScheduleId"
        :setting-default-schedule-id="settingDefaultScheduleId"
        :WEEK_DAYS="WEEK_DAYS"
        :is-totp-visible="isTotpVisible"
        :is-loading-totp="isLoadingTotp"
        :totp-data="totpData"
        :formatted-countdown="formattedCountdown"
        :countdown-progress-pct="countdownProgressPct"
        :join-form="joinForm"
        :is-joining="isJoining"
        :is-removing-member="isRemovingMember"
        :new-comp-form="newCompForm"
        :is-creating-comp="isCreatingComp"
        :format-day-blocks-summary="formatDayBlocksSummary"
        :format-work-days="formatWorkDays"
        :get-member-initials="getMemberInitials"
        @set-section="setSection"
        @clear-feedback="feedback.message = ''"
        @select-company-branch="selectCompanyAndBranch"
        @configure-branch-areas="configureBranchAreas"
        @open-new-branch="openNewBranchForCompany"
        @close-new-branch="isAddingBranch = false"
        @submit-create-branch="submitCreateBranch"
        @delete-branch="deleteBranch"
        @reapply-rules="reapplyRules"
        @open-new-area="openNewArea"
        @edit-area="editArea"
        @delete-area="deleteArea"
        @open-new-schedule="openNewSchedule()"
        @edit-schedule="editSchedule"
        @delete-schedule="deleteSchedule"
        @request-set-default-schedule="requestSetDefaultSchedule"
        @request-invite-totp="requestInviteTotp"
        @hide-invite-totp="hideInviteTotp"
        @copy-invite-credentials="copyInviteCredentials"
        @submit-join-company="submitJoinCompany"
        @remove-member="removeMember"
        @submit-create-company="submitCreateCompany"
        @open-org-chart="openOrgChart"
      />

      <!-- MODAL UNIFICADO: CREACIÓN DE ÁREA <-> CREACIÓN DE HORARIO -->
      <ModalBase
        v-if="isModalOpen || isScheduleModalOpen"
        :title="isScheduleModalOpen
          ? (scheduleForm.id ? 'Editar Plantilla de Horario' : 'Crear Nuevo Horario / Jornada')
          : (form.id ? 'Editar Área Operativa' : 'Crear Nueva Área Operativa')"
        :subtitle="isScheduleModalOpen
          ? 'Configura horarios fijos, parciales o mixtos con múltiples bloques por día.'
          : ('Define los datos del departamento y selecciona su horario base en ' + (activeBranch?.nombre || 'la sucursal activa') + '.')"
        :cancelLabel="(isScheduleModalOpen && returnToAreaModal) ? 'Volver al Área' : 'Cancelar'"
        :confirmLabel="isScheduleModalOpen
          ? (isSavingSchedule ? 'Guardando...' : 'Guardar Horario')
          : 'Guardar Área'"
        :confirmDisabled="isScheduleModalOpen ? isSavingSchedule : false"
        :size="isScheduleModalOpen ? 'wide' : 'xl'"
        :noScroll="true"
        @close="isScheduleModalOpen ? closeScheduleModal() : (isModalOpen = false)"
        @confirm="isScheduleModalOpen ? saveSchedule() : saveArea()">

        <!-- VISTA 1: CREACIÓN / EDICIÓN DEL ÁREA -->
        <div v-if="!isScheduleModalOpen" key="view-area-only" class="space-y-4 text-xs animate-in fade-in duration-150">
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-4">
            <div class="sm:col-span-4">
              <label class="block font-bold text-charcoal-800 mb-1.5">Código</label>
              <input
                v-model="form.codigo"
                type="text"
                placeholder="AREA-01"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div class="sm:col-span-8">
              <label class="block font-bold text-charcoal-800 mb-1.5">Nombre del Área / Departamento *</label>
              <input
                v-model="form.nombre"
                type="text"
                placeholder="Ej: Producción Planta B"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <!-- Selector de Jefe / Responsable desde el catálogo de empleados -->
            <div class="relative" data-area-manager-dropdown>
              <label class="block font-bold text-charcoal-800 mb-1.5">Jefe / Responsable del Área</label>
              <button
                type="button"
                @click="toggleAreaManagerDropdown($event)"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                :class="isAreaManagerDropdownOpen
                  ? 'bg-charcoal-50 border-charcoal-900 ring-2 ring-charcoal-900/10'
                  : 'bg-white hover:bg-charcoal-50 border-charcoal-200 hover:border-charcoal-300'">
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    v-if="selectedAreaManager"
                    class="w-6 h-6 rounded-full bg-[#18181B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {{ getMemberInitials(selectedAreaManager.nombre) }}
                  </span>
                  <span v-else class="w-4 flex items-center justify-center shrink-0">
                    <i class="ph ph-user-circle text-base text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0 flex-1">
                    <span class="font-bold text-charcoal-900 truncate block">
                      {{ selectedAreaManager ? selectedAreaManager.nombre : (form.responsable && form.responsable !== 'Por asignar' ? form.responsable : 'Sin jefe asignado') }}
                    </span>
                    <span v-if="selectedAreaManager" class="text-[10px] text-charcoal-500 truncate block">
                      {{ selectedAreaManager.puesto }} · <span class="mono-code">{{ selectedAreaManager.codigo_empleado }}</span>
                    </span>
                  </div>
                </div>
                <i
                  class="ph ph-caret-down text-xs text-charcoal-400 transition-transform duration-200 shrink-0"
                  :class="{ 'rotate-180 text-charcoal-900': isAreaManagerDropdownOpen }"></i>
              </button>

              <div
                v-if="isAreaManagerDropdownOpen"
                @click.stop
                class="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-charcoal-200 shadow-2xl overflow-hidden z-50 flex flex-col max-w-full">
                <div class="p-2 border-b border-charcoal-100 bg-offwhite">
                  <div class="relative">
                    <i class="ph ph-magnifying-glass text-xs text-charcoal-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                    <input
                      v-model="areaManagerSearch"
                      type="text"
                      placeholder="Buscar empleado, puesto o ID..."
                      class="w-full h-8 pl-7 pr-2.5 rounded-lg border border-charcoal-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />
                  </div>
                </div>
                <div class="p-1.5 max-h-52 overflow-y-auto space-y-1">
                  <button
                    type="button"
                    @click="selectAreaManager(null, $event)"
                    class="w-full text-left px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="!form.responsable_empleado_id ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-700'">
                    <span class="font-semibold text-xs">Sin jefe asignado</span>
                    <i v-if="!form.responsable_empleado_id" class="ph ph-check text-sm text-white shrink-0"></i>
                  </button>

                  <button
                    v-for="emp in filteredAreaManagerCandidates"
                    :key="'area-mgr-' + emp.id"
                    type="button"
                    @click="selectAreaManager(emp, $event)"
                    class="w-full text-left px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="Number(form.responsable_empleado_id) === Number(emp.id)
                      ? 'bg-[#18181B] text-white'
                      : 'hover:bg-charcoal-50 text-charcoal-800'">
                    <div class="min-w-0 flex-1">
                      <div class="font-bold text-xs truncate">{{ emp.nombre }}</div>
                      <div
                        class="text-[10px] truncate mt-0.5"
                        :class="Number(form.responsable_empleado_id) === Number(emp.id) ? 'text-white/75' : 'text-charcoal-500'">
                        {{ emp.puesto || 'Colaborador' }} · <span class="mono-code">{{ emp.codigo_empleado }}</span>
                      </div>
                    </div>
                    <i
                      v-if="Number(form.responsable_empleado_id) === Number(emp.id)"
                      class="ph ph-check text-sm text-white shrink-0"></i>
                  </button>

                  <div v-if="!filteredAreaManagerCandidates.length" class="px-3 py-3 text-center text-[11px] text-charcoal-400">
                    No se encontraron empleados con ese criterio.
                  </div>
                </div>
              </div>
            </div>

            <!-- Selector de Área Superior (Opcional) -->
            <div class="relative" data-area-parent-dropdown>
              <label class="block font-bold text-charcoal-800 mb-1.5">Depende de / Área superior (Opcional)</label>
              <button
                type="button"
                @click="toggleAreaParentDropdown($event)"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                :class="isAreaParentDropdownOpen
                  ? 'bg-charcoal-50 border-charcoal-900 ring-2 ring-charcoal-900/10'
                  : 'bg-white hover:bg-charcoal-50 border-charcoal-200 hover:border-charcoal-300'">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-4 flex items-center justify-center shrink-0">
                    <i class="ph ph-git-branch text-sm text-charcoal-400"></i>
                  </span>
                  <span class="font-bold text-charcoal-900 truncate">
                    {{ selectedAreaParent ? selectedAreaParent.nombre : 'Ninguna (Nivel raíz / Dirección)' }}
                  </span>
                </div>
                <i
                  class="ph ph-caret-down text-xs text-charcoal-400 transition-transform duration-200 shrink-0"
                  :class="{ 'rotate-180 text-charcoal-900': isAreaParentDropdownOpen }"></i>
              </button>

              <div
                v-if="isAreaParentDropdownOpen"
                @click.stop
                class="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-charcoal-200 shadow-2xl overflow-hidden z-50 flex flex-col max-w-full">
                <div class="p-1.5 max-h-56 overflow-y-auto space-y-1">
                  <button
                    type="button"
                    @click="selectAreaParent(null, $event)"
                    class="w-full text-left px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="!form.area_padre_id ? 'bg-[#18181B] text-white' : 'hover:bg-charcoal-50 text-charcoal-800'">
                    <span class="font-bold text-xs">Ninguna (Nivel raíz / Dirección)</span>
                    <i v-if="!form.area_padre_id" class="ph ph-check text-sm text-white shrink-0"></i>
                  </button>

                  <button
                    v-for="pa in availableParentAreas"
                    :key="'area-parent-' + pa.id"
                    type="button"
                    @click="selectAreaParent(pa, $event)"
                    class="w-full text-left px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="Number(form.area_padre_id) === Number(pa.id)
                      ? 'bg-[#18181B] text-white'
                      : 'hover:bg-charcoal-50 text-charcoal-800'">
                    <div class="min-w-0 flex-1">
                      <div class="font-bold text-xs truncate">{{ pa.nombre }}</div>
                      <div
                        class="text-[10px] mono-code truncate mt-0.5"
                        :class="Number(form.area_padre_id) === Number(pa.id) ? 'text-white/75' : 'text-charcoal-500'">
                        {{ pa.codigo }}{{ pa.sucursal_nombre ? ' · ' + pa.sucursal_nombre : '' }}
                      </div>
                    </div>
                    <i
                      v-if="Number(form.area_padre_id) === Number(pa.id)"
                      class="ph ph-check text-sm text-white shrink-0"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Ubicación / Sede</label>
            <input
              v-model="form.ubicacion"
              type="text"
              placeholder="Ej: Sucursal Matriz"
              class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 items-start">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1.5">Horario Base del Área</label>
              <div class="flex items-center gap-2">
                <div class="relative flex-1 min-w-0" data-area-schedule-dropdown>
                  <button
                    type="button"
                    @click="toggleAreaScheduleDropdown($event)"
                    class="w-full h-11 sm:h-10 px-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                    :class="isAreaScheduleDropdownOpen
                      ? 'bg-charcoal-50 border-charcoal-900 ring-2 ring-charcoal-900/10'
                      : 'bg-white hover:bg-charcoal-50 border-charcoal-200 hover:border-charcoal-300'">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="w-4 flex items-center justify-center shrink-0">
                        <i class="ph ph-clock-user text-sm text-charcoal-400"></i>
                      </span>
                      <span class="font-bold text-charcoal-900 truncate">
                        {{ selectedAreaSchedule ? selectedAreaSchedule.nombre : 'Horario Matutino' }}
                      </span>
                      <span
                        v-if="selectedAreaSchedule"
                        class="text-[11px] mono-code text-charcoal-500 truncate hidden md:inline">
                        ({{ selectedAreaSchedule.resumen_corto }})
                      </span>
                    </div>
                    <i
                      class="ph ph-caret-down text-xs text-charcoal-400 transition-transform duration-200 shrink-0"
                      :class="{ 'rotate-180 text-charcoal-900': isAreaScheduleDropdownOpen }"></i>
                  </button>

                  <div
                    v-if="isAreaScheduleDropdownOpen"
                    @click.stop
                    class="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-charcoal-200 shadow-2xl overflow-hidden z-50 flex flex-col max-w-full">
                    <div class="p-1.5 max-h-56 overflow-y-auto space-y-1">
                      <button
                        v-for="s in schedules"
                        :key="s.id"
                        type="button"
                        @click="selectAreaSchedule(s, $event)"
                        class="w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                        :class="selectedAreaSchedule && Number(selectedAreaSchedule.id) === Number(s.id)
                          ? 'bg-[#18181B] text-white'
                          : 'hover:bg-charcoal-50 text-charcoal-800'">
                        <div class="min-w-0 flex-1">
                          <div class="flex items-center gap-2">
                            <span class="font-bold text-xs truncate">{{ s.nombre }}</span>
                            <span
                              v-if="Number(s.id) === Number(defaultBranchScheduleId)"
                              class="px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0"
                              :class="selectedAreaSchedule && Number(selectedAreaSchedule.id) === Number(s.id)
                                ? 'bg-white/15 text-white'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'">
                              Por defecto
                            </span>
                          </div>
                          <div
                            class="text-[10px] mono-code mt-0.5 truncate"
                            :class="selectedAreaSchedule && Number(selectedAreaSchedule.id) === Number(s.id) ? 'text-white/75' : 'text-charcoal-500'">
                            {{ s.es_mixto ? ((s.dias_laborales ? String(s.dias_laborales).split(',').filter(Boolean).length + ' días' : 'Flexible')) : s.resumen_corto }} · {{ s.horas_semanales }}h/sem · {{ s.tolerancia_min }}m tol.
                          </div>
                        </div>
                        <i
                          v-if="selectedAreaSchedule && Number(selectedAreaSchedule.id) === Number(s.id)"
                          class="ph ph-check text-sm text-white shrink-0"></i>
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  @click="toggleAreaScheduleDetail($event)"
                  :title="isAreaScheduleDetailVisible ? 'Ocultar detalle del horario' : 'Ver detalle del horario seleccionado'"
                  aria-label="Ver detalle del horario"
                  class="w-11 h-11 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  :class="isAreaScheduleDetailVisible
                    ? 'bg-charcoal-900 text-white border-charcoal-900'
                    : 'bg-white hover:bg-charcoal-100 text-charcoal-700 border-charcoal-200'">
                  <i :class="['ph text-base', isAreaScheduleDetailVisible ? 'ph-eye-slash' : 'ph-eye']"></i>
                </button>

                <button
                  type="button"
                  @click="openNewScheduleFromArea($event)"
                  title="Crear nuevo horario"
                  aria-label="Crear nuevo horario"
                  class="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-[#18181B] hover:bg-black text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-2xs">
                  <i class="ph ph-plus text-base"></i>
                </button>
              </div>
              <p class="text-[11px] text-charcoal-400 mt-1">
                Elige un horario, pulsa el icono de <b>vista</b> para ver su desglose o <b>+</b> para crear uno nuevo.
              </p>
            </div>

            <div>
              <label class="block font-bold text-charcoal-800 mb-1.5">Prefijos de ID para auto-asignación (Opcional)</label>
              <input
                v-model="form.prefijo_id"
                type="text"
                placeholder="Ej: 11, 12 (o dejar vacío)"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              <p class="text-[11px] text-charcoal-400 mt-1">
                Auto-asigna empleados cuyos IDs del reloj inicien con estos prefijos.
              </p>
            </div>
          </div>

          <div
            v-if="isAreaScheduleDetailVisible && selectedAreaSchedule"
            class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 space-y-3 animate-in fade-in duration-150">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <i class="ph ph-calendar-check text-base text-charcoal-400"></i>
                <span class="font-bold text-charcoal-900">{{ selectedAreaSchedule.nombre }}</span>
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mono-code"
                  :class="selectedAreaSchedule.es_mixto ? 'bg-[#18181B] text-white' : 'bg-white border border-charcoal-200 text-charcoal-700'">
                  {{ selectedAreaSchedule.es_mixto ? 'Mixto / Parcial' : 'Fijo' }}
                </span>
              </div>
              <div class="flex items-center gap-2 mono-code text-[11px] flex-wrap">
                <span class="font-bold text-charcoal-900">{{ selectedAreaSchedule.horas_semanales }}h / sem</span>
                <span class="text-charcoal-300">·</span>
                <span class="font-bold text-emerald-700">{{ selectedAreaSchedule.tolerancia_min }} min tol.</span>
                <template v-if="selectedAreaSchedule.comida_activa">
                  <span class="text-charcoal-300">·</span>
                  <span class="inline-flex items-center gap-1 font-bold text-amber-700">
                    <i class="ph ph-fork-knife text-xs"></i>
                    <span>{{ selectedAreaSchedule.comida_resumen }}</span>
                  </span>
                </template>
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              <div
                v-for="d in WEEK_DAYS"
                :key="'area-preview-' + d.num"
                class="p-2.5 rounded-xl border text-center flex flex-col justify-between min-h-[60px]"
                :class="formatDayBlocksSummary(selectedAreaSchedule, d.num) === 'Descanso'
                  ? 'bg-charcoal-50/70 border-charcoal-200/60 text-charcoal-400'
                  : 'bg-white border-charcoal-200 text-charcoal-900 shadow-2xs'">
                <span class="text-[10px] font-bold uppercase tracking-wider block">{{ d.label }}</span>
                <span class="text-[10px] mono-code font-bold leading-tight mt-1 block">
                  {{ formatDayBlocksSummary(selectedAreaSchedule, d.num) }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- VISTA 2: CREACIÓN / EDICIÓN DE HORARIO -->
        <div v-else key="view-schedule-creator" class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch text-xs animate-in fade-in duration-150 min-w-0">

          <div class="lg:col-span-4 flex flex-col gap-3.5 min-w-0">
            <div class="p-4 rounded-3xl bg-white border border-charcoal-200 space-y-3.5">
              <div class="flex items-center gap-3 pb-2.5 border-b border-charcoal-100">
                <i class="ph ph-calendar-check text-lg text-charcoal-400 shrink-0"></i>
                <div class="min-w-0">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                    Datos del Horario
                  </span>
                  <span class="text-[11px] text-charcoal-500 block truncate">
                    Nombre identificador en áreas y empleados
                  </span>
                </div>
              </div>

              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Nombre del Horario *</label>
                <input
                  v-model="scheduleForm.nombre"
                  type="text"
                  placeholder="Ej: Mixto Partido Sistemas"
                  class="w-full h-10 sm:h-9 px-3.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>

              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Descripción / Referencia (Opcional)</label>
                <input
                  v-model="scheduleForm.descripcion"
                  type="text"
                  placeholder="Ej: L-M-V partido 8-11 y 15-18"
                  class="w-full h-10 sm:h-9 px-3.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>

              <div class="pt-2.5 border-t border-charcoal-100 flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <span class="font-bold text-charcoal-800 block">Horario predeterminado</span>
                  <span class="text-[11px] text-charcoal-500 block truncate">
                    {{ scheduleForm.es_predeterminado ? 'Se asigna por defecto en esta sucursal' : 'Opcional para nuevas áreas y personal' }}
                  </span>
                </div>
                <button
                  type="button"
                  @click="toggleScheduleFormDefault"
                  class="w-11 h-6 sm:w-10 sm:h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center"
                  :class="scheduleForm.es_predeterminado ? 'bg-emerald-600' : 'bg-charcoal-200'">
                  <span
                    class="block w-4 h-4 sm:w-3.5 sm:h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="scheduleForm.es_predeterminado ? 'translate-x-[24px] sm:translate-x-[22px]' : 'translate-x-[4px] sm:translate-x-[3px]'"></span>
                </button>
              </div>
            </div>

            <div class="p-4 rounded-3xl bg-white border border-charcoal-200 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <i class="ph ph-clock-countdown text-lg text-charcoal-400 shrink-0"></i>
                  <div class="min-w-0">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                      Tolerancia de Entrada
                    </span>
                    <span class="text-[11px] text-charcoal-500 block truncate">
                      Margen sin retardo
                    </span>
                  </div>
                </div>
                <span class="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 mono-code font-bold text-xs shrink-0">
                  {{ scheduleForm.tolerancia_min }} min
                </span>
              </div>

              <div class="pt-1 space-y-1.5">
                <input
                  type="range"
                  min="0"
                  max="60"
                  step="1"
                  :value="scheduleForm.tolerancia_min"
                  @input="setScheduleTolerance($event.target.value)"
                  :style="{
                    background: 'linear-gradient(to right, #18181B 0%, #18181B ' + Math.min(100, Math.round((Number(scheduleForm.tolerancia_min || 0) / 60) * 100)) + '%, #E4E4E7 ' + Math.min(100, Math.round((Number(scheduleForm.tolerancia_min || 0) / 60) * 100)) + '%, #E4E4E7 100%)'
                  }"
                  class="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#18181B]" />
                <div class="flex items-center justify-between text-[10px] mono-code font-semibold text-charcoal-400">
                  <span>0m</span>
                  <span>15m</span>
                  <span>30m</span>
                  <span>45m</span>
                  <span>60m</span>
                </div>
              </div>
            </div>

            <div class="p-4 rounded-3xl bg-white border border-charcoal-200">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <i class="ph ph-fork-knife text-lg text-charcoal-400 shrink-0"></i>
                  <div class="min-w-0">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                      Horario de Comida
                    </span>
                    <span class="text-[11px] text-charcoal-500 block truncate">
                      {{ scheduleForm.comida_activa ? 'Registro activo' : 'Sin checada de comida' }}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  @click="scheduleForm.comida_activa = !scheduleForm.comida_activa"
                  class="w-11 h-6 sm:w-10 sm:h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center"
                  :class="scheduleForm.comida_activa ? 'bg-[#18181B]' : 'bg-charcoal-200'">
                  <span
                    class="block w-4 h-4 sm:w-3.5 sm:h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="scheduleForm.comida_activa ? 'translate-x-[24px] sm:translate-x-[22px]' : 'translate-x-[4px] sm:translate-x-[3px]'"></span>
                </button>
              </div>

              <Transition
                :css="false"
                @before-enter="morphCollapseHooks.onBeforeEnter"
                @enter="morphCollapseHooks.onEnter"
                @after-enter="morphCollapseHooks.onAfterEnter"
                @enter-cancelled="morphCollapseHooks.onEnterCancelled"
                @before-leave="morphCollapseHooks.onBeforeLeave"
                @leave="morphCollapseHooks.onLeave"
                @after-leave="morphCollapseHooks.onAfterLeave"
                @leave-cancelled="morphCollapseHooks.onLeaveCancelled">
                <div v-if="scheduleForm.comida_activa" class="origin-top">
                  <div class="mt-3 pt-3 border-t border-charcoal-100 space-y-3">
                    <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-charcoal-100/80">
                      <button
                        type="button"
                        @click="scheduleForm.comida_modo = 'duracion'"
                        class="min-h-[36px] sm:min-h-0 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                        :class="scheduleForm.comida_modo === 'duracion' ? 'bg-white text-charcoal-900 shadow-2xs' : 'text-charcoal-600 hover:text-charcoal-900'">
                        Por tiempo (min)
                      </button>
                      <button
                        type="button"
                        @click="scheduleForm.comida_modo = 'bloque'"
                        class="min-h-[36px] sm:min-h-0 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                        :class="scheduleForm.comida_modo === 'bloque' ? 'bg-white text-charcoal-900 shadow-2xs' : 'text-charcoal-600 hover:text-charcoal-900'">
                        Bloque horario
                      </button>
                    </div>

                    <Transition name="morph-label-swap" mode="out-in">
                      <div v-if="scheduleForm.comida_modo === 'duracion'" key="area-lunch-dur" class="space-y-2">
                        <div class="flex items-center justify-between">
                          <span class="text-[11px] font-bold text-charcoal-700">Duración permitida</span>
                          <span class="mono-code font-bold text-xs text-charcoal-900">{{ scheduleForm.comida_duracion_min }} min</span>
                        </div>
                        <div class="grid grid-cols-4 gap-1.5">
                          <button
                            v-for="preset in LUNCH_DURATION_PRESETS"
                            :key="'lunch-p-' + preset"
                            type="button"
                            @click="setLunchDuration(preset)"
                            class="min-h-[36px] sm:min-h-0 py-1 rounded-lg text-[11px] mono-code font-bold border transition-colors cursor-pointer"
                            :class="Number(scheduleForm.comida_duracion_min) === preset
                              ? 'bg-[#18181B] text-white border-[#18181B]'
                              : 'bg-white hover:bg-charcoal-50 text-charcoal-700 border-charcoal-200'">
                            {{ preset }}m
                          </button>
                        </div>
                        <input
                          type="range"
                          min="15"
                          max="120"
                          step="5"
                          :value="scheduleForm.comida_duracion_min"
                          @input="setLunchDuration($event.target.value)"
                          class="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#18181B] bg-charcoal-200" />
                      </div>

                      <div v-else key="area-lunch-blk" class="space-y-2">
                        <div class="grid grid-cols-2 gap-2">
                          <div>
                            <label class="block text-[10px] font-bold uppercase tracking-wider text-charcoal-400 mb-1">Inicio</label>
                            <input
                              v-model="scheduleForm.comida_inicio"
                              type="time"
                              class="w-full h-10 sm:h-8 px-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />
                          </div>
                          <div>
                            <label class="block text-[10px] font-bold uppercase tracking-wider text-charcoal-400 mb-1">Fin</label>
                            <input
                              v-model="scheduleForm.comida_fin"
                              type="time"
                              class="w-full h-10 sm:h-8 px-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />
                          </div>
                        </div>
                        <div class="flex items-center justify-between text-[11px]">
                          <span class="text-charcoal-500">Duración del bloque:</span>
                          <span
                            class="mono-code font-bold"
                            :class="computedBlockLunchMinutes >= 15 ? 'text-charcoal-900' : 'text-rose-600'">
                            {{ computedBlockLunchMinutes >= 15 ? (computedBlockLunchMinutes + ' min') : 'Rango inválido' }}
                          </span>
                        </div>
                      </div>
                    </Transition>

                    <div class="space-y-1">
                      <div class="flex items-center justify-between text-[11px]">
                        <span class="font-semibold text-charcoal-700">Tolerancia de regreso</span>
                        <span class="mono-code font-bold text-emerald-700">+{{ scheduleForm.comida_tolerancia_min }} min</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="30"
                        step="1"
                        :value="scheduleForm.comida_tolerancia_min"
                        @input="setLunchTolerance($event.target.value)"
                        class="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#18181B] bg-charcoal-200" />
                    </div>
                  </div>
                </div>
              </Transition>
            </div>
          </div>

          <div class="lg:col-span-8 flex flex-col min-w-0">
            <ScheduleBlocksEditor v-model="scheduleForm.bloques" />
          </div>

        </div>
      </ModalBase>

    </div>
  `
};
