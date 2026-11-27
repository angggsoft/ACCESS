// Component: ViewAreas (Módulo de Empresa, Sucursales, Áreas/Turnos y Acceso RH)
// Centraliza la gestión de Empresas, Sucursales, Áreas/Turnos/Horarios y Clave Dinámica TOTP (5 min)

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import ModalBase, { morphCollapseHooks } from './ModalBase.js';
import ScheduleBlocksEditor from './ScheduleBlocksEditor.js';
import { confirmDialog } from './ModalConfirm.js';

export default {
  name: 'ViewAreas',
  components: { ModalBase, ScheduleBlocksEditor },
  props: {
    areas: { type: Array, default: () => [] },
    schedules: { type: Array, default: () => [] },
    companies: { type: Array, default: () => [] },
    empresaId: { type: [Number, String, null], default: 1 },
    sucursalId: { type: [Number, String, null], default: 1 },
    initialSection: { type: String, default: 'empresas' } // 'empresas' | 'areas' | 'horarios' | 'invitar' | 'unirse' | 'nueva_empresa'
  },
  emits: ['refresh', 'toast', 'select-scope', 'refresh-companies'],
  setup(props, { emit }) {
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
    const TOLERANCE_PRESETS = [0, 5, 10, 15, 20, 30];

    const form = ref({
      id: null,
      codigo: '',
      nombre: '',
      responsable: '',
      turno: 'Matutino',
      horario_id: null,
      horario: '08:00 - 17:00',
      tolerancia_min: 10,
      dias_laborales: '1,2,3,4,5',
      prefijo_id: '',
      ubicacion: 'Sucursal Activa'
    });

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
      if (!isAreaScheduleDropdownOpen.value) return;
      const inside = e.target.closest && e.target.closest('[data-area-schedule-dropdown]');
      if (!inside) {
        isAreaScheduleDropdownOpen.value = false;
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

    function stepScheduleTolerance(delta) {
      setScheduleTolerance((Number(scheduleForm.value.tolerancia_min) || 0) + delta);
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

    function isWorkDaySelected(dayNum) {
      const list = String(form.value.dias_laborales || '1,2,3,4,5').split(',').map(x => x.trim());
      return list.includes(String(dayNum));
    }

    function toggleWorkDay(dayNum) {
      const curr = new Set(String(form.value.dias_laborales || '').split(',').map(x => x.trim()).filter(Boolean));
      const key = String(dayNum);
      if (curr.has(key)) {
        if (curr.size > 1) curr.delete(key);
      } else {
        curr.add(key);
      }
      form.value.dias_laborales = Array.from(curr).sort((a, b) => Number(a) - Number(b)).join(',');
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
      const defSched = (props.schedules || []).find(s => Number(s.id) === Number(defaultBranchScheduleId.value)) || (props.schedules || [])[0] || null;
      const fallbackBranch = (activeCompany.value?.sucursales || [])[0] || null;
      form.value = {
        id: null,
        sucursal_id: isAllBranches.value ? (fallbackBranch?.id || null) : props.sucursalId,
        codigo: `AREA-0${props.areas.length + 1}`,
        nombre: '',
        responsable: '',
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
      const hasLinked = a.horario_id && (props.schedules || []).some(s => Number(s.id) === Number(a.horario_id));
      const targetSchedId = hasLinked ? Number(a.horario_id) : defaultBranchScheduleId.value;
      const linkedSched = (props.schedules || []).find(s => Number(s.id) === Number(targetSchedId)) || null;
      const quickHorario = (a.hora_entrada && a.hora_salida) ? `${a.hora_entrada} - ${a.hora_salida}` : '08:00 - 17:00';
      form.value = {
        ...a,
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

    return {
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
      fetchInviteTotp,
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
      selectCompanyAndBranch,
      configureBranchAreas,
      WEEK_DAYS,
      TOLERANCE_PRESETS,
      isModalOpen,
      isReapplyingRules,
      isAreaScheduleDropdownOpen,
      isAreaScheduleDetailVisible,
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
      stepScheduleTolerance,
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
      isWorkDaySelected,
      toggleWorkDay,
      formatWorkDays,
      openNewArea,
      editArea,
      reapplyRules,
      saveArea,
      deleteArea
    };
  },
  template: `
    <div class="w-full flex-1 flex flex-col space-y-6 animate-in fade-in duration-150 pb-8">

      <!-- PESTAÑAS DEL MÓDULO DE EMPRESA -->
      <div class="bg-white rounded-3xl p-3 px-4 border border-charcoal-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          <button
            type="button"
            @click="setSection('empresas')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'empresas' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-buildings text-base" :class="activeSection === 'empresas' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Empresas y Sucursales</span>
          </button>

          <button
            type="button"
            @click="setSection('areas')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'areas' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-clock-user text-base" :class="activeSection === 'areas' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Áreas</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'areas' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ areas.length }}
            </span>
          </button>

          <button
            type="button"
            @click="setSection('horarios')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'horarios' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-calendar-check text-base" :class="activeSection === 'horarios' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Horarios y Turnos</span>
            <span class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'horarios' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ schedules.length }}
            </span>
          </button>

          <button
            type="button"
            @click="setSection('invitar')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'invitar' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-users-three text-base" :class="activeSection === 'invitar' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Equipo y Acceso (Código)</span>
            <span v-if="activeCompany" class="text-[10px] mono-code px-1.5 py-0.5 rounded-full"
              :class="activeSection === 'invitar' ? 'bg-white/20 text-white' : 'bg-charcoal-100 text-charcoal-700'">
              {{ activeCompany?.usuarios_miembros?.length || 0 }}
            </span>
          </button>

          <button
            type="button"
            @click="setSection('nueva_empresa')"
            class="px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap"
            :class="activeSection === 'nueva_empresa' ? 'bg-[#18181B] text-white' : 'text-charcoal-600 hover:bg-charcoal-100'">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-plus-circle text-base" :class="activeSection === 'nueva_empresa' ? 'text-white' : 'text-charcoal-400'"></i></span>
            <span>Nueva Empresa</span>
          </button>
        </div>

        <div v-if="activeCompany" class="text-[11px] text-charcoal-500 flex items-center gap-2 px-2">
          <span class="font-bold text-charcoal-900">{{ activeCompany.nombre }}</span>
          <span v-if="activeBranch" class="mono-code px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700">
            {{ activeBranch.nombre }}
          </span>
        </div>
      </div>

      <!-- ALERTA DE FEEDBACK -->
      <div v-if="feedback.message" class="p-4 rounded-2xl text-xs flex items-center justify-between"
        :class="feedback.type === 'error' ? 'bg-rose-50 text-rose-800 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'">
        <div class="flex items-center gap-2">
          <i :class="['ph', feedback.type === 'error' ? 'ph-warning-circle text-rose-600' : 'ph-check-circle text-emerald-600', 'text-base']"></i>
          <span class="font-medium">{{ feedback.message }}</span>
        </div>
        <button type="button" @click="feedback.message = ''" class="cursor-pointer"><i class="ph ph-x"></i></button>
      </div>

      <!-- ================= TAB 1: EMPRESAS Y SUCURSALES ================= -->
      <div v-if="activeSection === 'empresas'" class="space-y-6 text-xs">
        <div v-if="!companies.length" class="bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[300px]">
          <i class="ph ph-buildings text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no tienes empresas registradas</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea tu primera empresa y sucursal matriz, o únete a una empresa existente usando su código de invitación y clave dinámica.
          </p>
          <div class="mt-5 flex items-center gap-3 flex-wrap justify-center">
            <button
              type="button"
              @click="setSection('nueva_empresa')"
              class="px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer">
              <i class="ph ph-plus-circle text-base"></i>
              <span>Crear Primera Empresa</span>
            </button>
            <button
              type="button"
              @click="setSection('unirse')"
              class="px-5 py-2.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-bold flex items-center gap-2 cursor-pointer">
              <i class="ph ph-sign-in text-base"></i>
              <span>Unirme con Código</span>
            </button>
          </div>
        </div>

        <div v-else class="space-y-5">
          <div v-for="comp in companies" :key="comp.id"
            class="p-6 rounded-3xl border transition-all"
            :class="comp.id === empresaId ? 'bg-white border-charcoal-300 shadow-sm' : 'bg-white/90 border-charcoal-200'">

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-charcoal-200/70">
              <div>
                <div class="flex items-center gap-3 flex-wrap">
                  <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-buildings text-lg text-charcoal-400"></i></span>
                  <h4 class="text-sm font-semibold text-charcoal-900">{{ comp.nombre }}</h4>
                  <span class="text-[10px] mono-code font-semibold tracking-wider"
                    :class="comp.is_owner ? 'text-charcoal-900' : 'text-charcoal-400'">
                    {{ comp.is_owner ? 'ADMINISTRADOR (CREADOR)' : 'MIEMBRO RH' }}
                  </span>
                </div>
                <p class="text-[11px] text-charcoal-500 mt-1">
                  {{ comp.industria }}
                  <span v-if="comp.rfc"> • RFC: <b class="mono-code text-charcoal-700">{{ comp.rfc }}</b></span>
                  • Código Empresa: <b class="mono-code text-charcoal-800">{{ comp.codigo_invitacion }}</b>
                </p>
              </div>

              <div class="flex items-center gap-2 flex-wrap">
                <button
                  v-if="comp.is_owner"
                  type="button"
                  @click="selectCompanyAndBranch(comp.id, (comp.sucursales || []).length > 1 ? 0 : comp.sucursales[0]?.id); setSection('invitar')"
                  class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                  <i class="ph ph-key"></i> Clave Invitación
                </button>
                <button
                  type="button"
                  @click="selectCompanyAndBranch(comp.id, (comp.sucursales || []).length > 1 ? 0 : comp.sucursales[0]?.id); isAddingBranch = true"
                  class="px-3.5 py-1.5 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer">
                  <i class="ph ph-plus"></i> Nueva Sucursal
                </button>
              </div>
            </div>

            <!-- Lista de Sucursales de esta Empresa -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-5">
              <div
                v-for="suc in comp.sucursales"
                :key="suc.id"
                @click="selectCompanyAndBranch(comp.id, suc.id)"
                class="p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 cursor-pointer"
                :class="(comp.id === empresaId && suc.id === sucursalId)
                  ? 'bg-white text-charcoal-900 border-charcoal-900 ring-1 ring-charcoal-900/10'
                  : 'bg-offwhite hover:bg-charcoal-50 text-charcoal-900 border-charcoal-200'">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-bold text-xs flex items-center gap-2">
                      <span class="w-4 flex items-center justify-center shrink-0"><i class="ph ph-map-pin text-sm text-charcoal-400"></i></span>
                      <span>{{ suc.nombre }}</span>
                    </div>
                    <p class="text-[10px] mt-1 text-charcoal-500">
                      {{ suc.relojes_count || 0 }} reloj(es) • {{ suc.empleados_count || 0 }} empleados
                    </p>
                  </div>
                  <i v-if="comp.id === empresaId && suc.id === sucursalId" class="ph-fill ph-check-circle text-charcoal-900 text-base shrink-0"></i>
                </div>

                <div class="flex items-center justify-between pt-2 border-t border-charcoal-200/70">
                  <span class="text-[10px] mono-code text-charcoal-400">
                    {{ suc.codigo || 'SUC' }}
                  </span>
                  <button
                    type="button"
                    @click.stop="configureBranchAreas(comp.id, suc.id)"
                    class="text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer text-charcoal-600 hover:text-charcoal-900">
                    <i class="ph ph-clock-user text-sm text-charcoal-400"></i>
                    <span>Áreas y Turnos</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Formulario Inline para Agregar Nueva Sucursal a la Empresa Activa -->
          <div v-if="isAddingBranch && activeCompany" class="p-6 rounded-3xl bg-white border border-charcoal-300 shadow-sm space-y-5">
            <div class="flex items-center justify-between">
              <h5 class="text-sm font-semibold text-charcoal-900 flex items-center gap-3"><span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-map-pin-plus text-lg text-charcoal-400"></i></span><span>Agregar Nueva Sucursal en {{ activeCompany.nombre }}</span></h5>
              <button type="button" @click="isAddingBranch = false" class="text-charcoal-400 hover:text-black cursor-pointer"><i class="ph ph-x"></i></button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Nombre de la Sucursal</label>
                <input v-model="newBranchForm.nombre" type="text" placeholder="Ej: Sucursal Querétaro Sur"
                  class="w-full px-4 py-2.5 rounded-xl border border-charcoal-200 bg-white">
              </div>
              <div>
                <label class="block font-bold text-charcoal-700 mb-1.5">Ubicación / Dirección</label>
                <input v-model="newBranchForm.ubicacion" type="text" placeholder="Ej: Parque Industrial Bernardo Quintana"
                  class="w-full px-4 py-2.5 rounded-xl border border-charcoal-200 bg-white">
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" @click="isAddingBranch = false"
                class="px-4 py-2 rounded-full bg-charcoal-100 text-charcoal-700 font-bold text-xs cursor-pointer">
                Cancelar
              </button>
              <button type="button" @click="submitCreateBranch"
                class="px-5 py-2 rounded-full bg-[#18181B] text-white font-bold text-xs cursor-pointer">
                Guardar Sucursal
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= TAB 2: ÁREAS, TURNOS Y HORARIOS ================= -->
      <div v-else-if="activeSection === 'areas'" class="space-y-5">
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0">
              <i class="ph ph-clock-user text-lg text-charcoal-400"></i>
            </span>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Áreas, Turnos y Horarios</h3>
              <p class="text-[11px] text-charcoal-400">
                Entrada, salida, tolerancia y días laborales en <b class="text-charcoal-700">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              :disabled="isReapplyingRules || !areas.length"
              @click="reapplyRules"
              class="px-4 py-2 rounded-full bg-charcoal-100 hover:bg-charcoal-200 disabled:opacity-50 text-charcoal-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors">
              <i :class="['ph text-sm', isReapplyingRules ? 'ph-spinner animate-spin' : 'ph-arrows-clockwise']"></i>
              <span>{{ isReapplyingRules ? 'Aplicando...' : 'Re-aplicar reglas a empleados' }}</span>
            </button>
            <button
              type="button"
              @click="openNewArea"
              class="px-4 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <i class="ph ph-plus-circle text-sm"></i>
              <span>Nueva Área / Turno</span>
            </button>
          </div>
        </div>

        <!-- ESTADO VACÍO: SIN ÁREAS -->
        <div v-if="!areas.length" class="flex-1 bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[280px]">
          <i class="ph ph-clock-user text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay áreas o turnos configurados</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea las áreas operativas con su horario de entrada y tolerancia en minutos para calcular los retardos de pre-nómina.
          </p>
          <button
            type="button"
            @click="openNewArea"
            class="mt-5 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-xs">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primera Área</span>
          </button>
        </div>

        <!-- AREAS CARDS GRID -->
        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div
            v-for="a in areas"
            :key="a.id"
            class="bg-white rounded-3xl p-6 border border-charcoal-200 shadow-sm flex flex-col justify-between">

            <div>
              <div class="flex items-start justify-between gap-3 mb-4">
                <div class="flex items-center gap-3">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-buildings text-lg text-charcoal-400"></i>
                  </span>
                  <div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <h3 class="text-sm font-semibold text-charcoal-900">{{ a.nombre }}</h3>
                      <span v-if="isAllBranches && a.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ a.sucursal_nombre }}</span>
                    </div>
                    <span class="text-[10px] mono-code text-charcoal-400">{{ a.codigo }}</span>
                  </div>
                </div>

                <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mono-code">
                  {{ a.empleados_count || 0 }} colaboradores
                </span>
              </div>

              <div class="grid grid-cols-2 gap-3 p-4 rounded-3xl bg-offwhite border border-charcoal-200/70 text-xs">
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Responsable</span>
                  <span class="font-bold text-charcoal-900">{{ a.responsable }}</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Ubicación / Sede</span>
                  <span class="font-semibold text-charcoal-700">{{ a.ubicacion }}</span>
                </div>
                <div class="col-span-2 sm:col-span-1">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Horario Base</span>
                  <span class="font-bold text-charcoal-900 block">{{ a.horario_nombre || a.turno }}</span>
                  <span class="font-semibold text-charcoal-700 mono-code text-[11px]">{{ a.horario_resumen || a.horario }}</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Tolerancia Entrada</span>
                  <span class="font-bold text-emerald-700 mono-code">{{ a.tolerancia_min }} minutos</span>
                </div>
                <div v-if="a.horario_es_mixto && a.horario_detalle" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Desglose Semanal</span>
                  <span class="font-medium text-charcoal-700 mono-code text-[11px]">{{ a.horario_detalle }}</span>
                </div>
                <div class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Días Laborales (Pre-Nómina)</span>
                  <span class="font-semibold text-charcoal-800">{{ formatWorkDays(a.dias_laborales) }}</span>
                </div>
                <div v-if="a.prefijo_id" class="col-span-2">
                  <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Prefijos de Auto-Asignación</span>
                  <span class="font-bold text-charcoal-900 mono-code">{{ a.prefijo_id }}</span>
                </div>
              </div>
            </div>

            <div class="pt-4 mt-4 border-t border-charcoal-100 flex items-center justify-end gap-2">
              <button
                type="button"
                @click="editArea(a)"
                class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-semibold cursor-pointer">
                <i class="ph ph-pencil-simple"></i> Editar
              </button>
              <button
                type="button"
                @click="deleteArea(a)"
                class="px-3 py-1.5 rounded-full text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer">
                <i class="ph ph-trash"></i>
              </button>
            </div>

          </div>
        </div>
      </div>

      <!-- ================= TAB 2B: CATÁLOGO DE HORARIOS FLEXIBLES ================= -->
      <div v-else-if="activeSection === 'horarios'" class="space-y-5">
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-5 flex items-center justify-center shrink-0">
              <i class="ph ph-calendar-check text-lg text-charcoal-400"></i>
            </span>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900">Configuración de Horarios</h3>
              <p class="text-[11px] text-charcoal-400">
                Administra las jornadas, tolerancias y bloques de entrada o salida disponibles para áreas y colaboradores en <b class="text-charcoal-700">{{ activeBranch?.nombre || 'la sucursal activa' }}</b>
              </p>
            </div>
          </div>
          <button
            type="button"
            @click="openNewSchedule"
            class="px-4 py-2 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
            <i class="ph ph-plus-circle text-sm"></i>
            <span>Nuevo Horario</span>
          </button>
        </div>

        <div v-if="!schedules.length" class="flex-1 bg-white rounded-3xl p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[280px]">
          <i class="ph ph-calendar-check text-5xl text-charcoal-300 mb-3"></i>
          <h3 class="text-sm font-semibold text-charcoal-900">Aún no hay plantillas de horario registradas</h3>
          <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
            Crea horarios fijos, partidos o mixtos por día de la semana para asignarlos a áreas o a colaboradores específicos.
          </p>
          <button
            type="button"
            @click="openNewSchedule"
            class="mt-5 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-all shadow-xs">
            <i class="ph ph-plus-circle text-base"></i>
            <span>Crear Primer Horario</span>
          </button>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          <div
            v-for="s in schedules"
            :key="s.id"
            class="bg-white rounded-3xl p-5 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-4">

            <div class="space-y-3.5">
              <!-- Encabezado compacto alineado al diseño general -->
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-calendar-check text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <h3 class="text-sm font-semibold text-charcoal-900 truncate">{{ s.nombre }}</h3>
                      <span v-if="isAllBranches && s.sucursal_nombre" class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-charcoal-100 text-charcoal-700">{{ s.sucursal_nombre }}</span>
                      <span
                        v-if="Number(s.id) === Number(defaultBranchScheduleId)"
                        class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Por defecto
                      </span>
                    </div>
                    <p v-if="s.descripcion" class="text-[11px] text-charcoal-500 mt-0.5 truncate">{{ s.descripcion }}</p>
                  </div>
                </div>

                <span
                  class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mono-code shrink-0"
                  :class="s.es_mixto ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                  {{ s.es_mixto ? 'Mixto' : 'Fijo' }}
                </span>
              </div>

              <!-- Resumen limpio de la jornada -->
              <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200/70 space-y-2.5">
                <div class="text-xs mono-code font-bold text-charcoal-900 leading-relaxed">
                  {{ s.resumen_detalle || s.resumen_corto }}
                </div>

                <div class="flex items-center justify-between gap-2 pt-2 border-t border-charcoal-200/60 text-[11px]">
                  <!-- Indicador compacto Lun-Dom -->
                  <div class="flex items-center gap-1">
                    <span
                      v-for="d in WEEK_DAYS"
                      :key="d.num"
                      :title="d.label + ': ' + formatDayBlocksSummary(s, d.num)"
                      class="w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center"
                      :class="formatDayBlocksSummary(s, d.num) === 'Descanso'
                        ? 'bg-charcoal-100/80 text-charcoal-400'
                        : 'bg-[#18181B] text-white'">
                      {{ d.label.slice(0, 1) }}
                    </span>
                  </div>

                  <div class="flex items-center gap-2 mono-code text-[11px]">
                    <span class="font-bold text-charcoal-900">{{ s.horas_semanales }}h/sem</span>
                    <span class="text-charcoal-300">·</span>
                    <span class="font-bold text-emerald-700">{{ s.tolerancia_min }}m tol.</span>
                  </div>
                </div>
                <div v-if="s.comida_activa" class="pt-2 border-t border-charcoal-200/60 flex items-center justify-between gap-2 text-[11px]">
                  <span class="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                    <i class="ph ph-fork-knife text-xs"></i>
                    <span>Comida ({{ s.comida_modo === 'bloque' ? 'Bloque' : 'Duración' }})</span>
                  </span>
                  <span class="mono-code font-bold text-charcoal-800">{{ s.comida_resumen }}</span>
                </div>
              </div>
            </div>

            <!-- Pie con switch predeterminado, asignación y acciones -->
            <div class="pt-3 border-t border-charcoal-100 space-y-2.5">
              <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-offwhite border border-charcoal-200/70">
                <div class="min-w-0">
                  <span class="text-[11px] font-bold text-charcoal-800 block leading-tight">Predeterminado</span>
                  <span class="text-[10px] text-charcoal-500 block truncate">
                    {{ Number(s.id) === Number(defaultBranchScheduleId) ? 'Horario base para nuevas áreas' : 'Activar como base de sucursal' }}
                  </span>
                </div>
                <button
                  type="button"
                  :disabled="settingDefaultScheduleId === s.id"
                  @click="requestSetDefaultSchedule(s)"
                  class="w-10 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center disabled:opacity-50"
                  :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'bg-emerald-600' : 'bg-charcoal-200 hover:bg-charcoal-300'">
                  <span
                    class="block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="Number(s.id) === Number(defaultBranchScheduleId) ? 'translate-x-[22px]' : 'translate-x-[3px]'"></span>
                </button>
              </div>

              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] text-charcoal-500 mono-code">
                  {{ s.areas_count || 0 }} área(s) · {{ s.empleados_count || 0 }} colab.
                </span>

                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    @click="editSchedule(s)"
                    class="px-3.5 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs font-semibold cursor-pointer">
                    <i class="ph ph-pencil-simple"></i> Editar
                  </button>
                  <button
                    type="button"
                    :disabled="schedules.length <= 1"
                    :title="schedules.length <= 1 ? 'Siempre debe existir al menos un horario en la sucursal' : 'Eliminar horario'"
                    @click="deleteSchedule(s)"
                    class="px-2.5 py-1.5 rounded-full text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold cursor-pointer">
                    <i class="ph ph-trash"></i>
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      <!-- ================= TAB 3: EQUIPO RH Y UNIRSE CON CÓDIGO ================= -->
      <div v-else-if="activeSection === 'invitar'" class="space-y-5 text-xs">

        <!-- FILA SUPERIOR: INVITAR AL EQUIPO / NIVEL DE ACCESO + UNIRSE A EMPRESA -->
        <div :class="activeCompany ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch' : ''">

          <!-- 1. INVITAR AL EQUIPO / CLAVE DINÁMICA (OWNER) O NIVEL DE ACCESO (MIEMBRO RH) -->
          <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">

            <template v-if="activeCompany.is_owner">
              <div class="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-key text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Invitar a {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 mt-0.5">Comparte acceso temporal de 5 min con personal de RH</p>
                  </div>
                </div>
                <span
                  v-if="!isTotpVisible"
                  class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-600 shrink-0">
                  TOTP · 5 min
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1.5 text-[11px] mono-code font-bold text-charcoal-900 shrink-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>{{ formattedCountdown }}</span>
                </span>
              </div>

              <div v-if="!isTotpVisible" class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-charcoal-100">
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all">
                        {{ activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <span class="text-[11px] text-charcoal-400 shrink-0">Código fijo</span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    Por seguridad, la clave dinámica de 6 dígitos solo se genera bajo demanda y expira automáticamente cada 5 minutos.
                  </p>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center justify-between gap-3 flex-wrap">
                  <span class="text-[11px] text-charcoal-400 flex items-center gap-1.5">
                    <i class="ph ph-shield-check text-sm"></i>
                    <span>Solo visible para administradores</span>
                  </span>
                  <button
                    type="button"
                    :disabled="isLoadingTotp"
                    @click="requestInviteTotp"
                    class="h-10 px-5 rounded-full bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0 shadow-2xs">
                    <i :class="['ph text-sm', isLoadingTotp ? 'ph-spinner animate-spin' : 'ph-key']"></i>
                    <span>{{ isLoadingTotp ? 'Generando...' : 'Generar clave dinámica' }}</span>
                  </button>
                </div>
              </div>

              <div v-else class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-charcoal-100">
                    <div class="pb-4 sm:pb-0 sm:pr-5">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">1. Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-1 block select-all">
                        {{ totpData.codigo_invitacion || activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <div class="pt-4 sm:pt-0 sm:pl-5">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">2. Clave dinámica (6 dígitos)</span>
                      <span class="text-2xl mono-code font-black tracking-[0.18em] text-charcoal-900 mt-0.5 block leading-tight select-all">
                        {{ isLoadingTotp ? '--- ---' : totpData.clave_formateada }}
                      </span>
                    </div>
                  </div>

                  <div class="space-y-2">
                    <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                      <div
                        class="h-full bg-[#18181B] rounded-full transition-all duration-1000"
                        :style="{ width: countdownProgressPct + '%' }"></div>
                    </div>
                    <p class="text-[11px] text-charcoal-400 leading-relaxed">
                      Se renueva automáticamente cada 5 minutos mientras permanezca visible. Compártela solo con personal RH autorizado.
                    </p>
                  </div>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center justify-end gap-2 flex-wrap">
                  <button
                    type="button"
                    @click="hideInviteTotp"
                    class="h-9 px-4 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                    <i class="ph ph-eye-slash text-sm"></i>
                    <span>Ocultar</span>
                  </button>
                  <button
                    type="button"
                    @click="copyInviteCredentials"
                    class="h-9 px-4 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs">
                    <i class="ph ph-copy text-sm"></i>
                    <span>Copiar datos</span>
                  </button>
                </div>
              </div>
            </template>

            <template v-else>
              <div class="px-6 py-4 border-b border-charcoal-100 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-shield-check text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <h3 class="text-sm font-semibold text-charcoal-900 truncate">Acceso en {{ activeCompany.nombre }}</h3>
                    <p class="text-[11px] text-charcoal-400 mt-0.5">Nivel de permisos de tu cuenta en esta empresa</p>
                  </div>
                </div>
                <span class="text-[10px] mono-code font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-charcoal-100 text-charcoal-700 shrink-0">
                  Miembro RH
                </span>
              </div>

              <div class="p-6 flex-1 flex flex-col justify-between gap-5">
                <div class="space-y-4">
                  <div class="flex items-baseline justify-between gap-4 pb-4 border-b border-charcoal-100">
                    <div>
                      <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 block">Código de empresa</span>
                      <span class="text-lg mono-code font-black tracking-tight text-charcoal-900 mt-0.5 block select-all">
                        {{ activeCompany.codigo_invitacion }}
                      </span>
                    </div>
                    <span class="text-[11px] text-charcoal-400 shrink-0">Solo lectura</span>
                  </div>
                  <p class="text-xs text-charcoal-500 leading-relaxed">
                    Solo el creador o administrador de esta empresa puede generar claves dinámicas de invitación o revocar miembros. Puedes usar el formulario contiguo para unirte a otra empresa.
                  </p>
                </div>

                <div class="pt-4 border-t border-charcoal-100 flex items-center gap-2 text-[11px] text-charcoal-400">
                  <i class="ph ph-lock-simple text-sm shrink-0"></i>
                  <span>Gestión de invitaciones restringida al administrador</span>
                </div>
              </div>
            </template>

          </div>

          <!-- 2. UNIRSE A UNA EMPRESA CON CÓDIGO -->
          <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col overflow-hidden">
            <div class="px-6 py-4 border-b border-charcoal-100 flex items-center gap-3">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i class="ph ph-sign-in text-lg text-charcoal-400"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900">Unirse a una empresa</h3>
                <p class="text-[11px] text-charcoal-400 mt-0.5">Vincula tu cuenta usando el código y clave dinámica de 6 dígitos</p>
              </div>
            </div>

            <form @submit.prevent="submitJoinCompany" class="p-6 flex-1 flex flex-col justify-between gap-5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Código de invitación</label>
                  <input
                    v-model="joinForm.codigo_invitacion"
                    type="text"
                    placeholder="Ej: EMP-QUODO-01"
                    class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold uppercase focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10 transition-colors">
                </div>
                <div>
                  <label class="block text-xs font-bold text-charcoal-800 mb-1.5">Clave dinámica (6 dígitos)</label>
                  <input
                    v-model="joinForm.clave_dinamica"
                    type="text"
                    maxlength="7"
                    placeholder="Ej: 482910"
                    class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white text-xs text-charcoal-900 placeholder:text-charcoal-400 mono-code font-bold tracking-[0.2em] focus:outline-none focus:border-charcoal-900 focus:ring-2 focus:ring-charcoal-900/10 transition-colors">
                </div>
              </div>

              <div class="pt-4 border-t border-charcoal-100 flex items-center justify-between gap-3 flex-wrap">
                <span class="text-[11px] text-charcoal-400">Solicita ambos datos al creador de la empresa</span>
                <button
                  type="submit"
                  :disabled="isJoining"
                  class="h-10 px-5 rounded-full bg-[#18181B] hover:bg-black disabled:opacity-50 text-white font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-2xs">
                  <i :class="['ph text-sm', isJoining ? 'ph-spinner animate-spin' : 'ph-sign-in']"></i>
                  <span>{{ isJoining ? 'Verificando...' : 'Unirme' }}</span>
                </button>
              </div>
            </form>
          </div>

        </div>

        <!-- 3. GESTIÓN DE PERSONAS UNIDAS (TARJETA TABLA ESTILO APP) -->
        <div v-if="activeCompany" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col">
          <div class="px-6 py-4 border-b border-charcoal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
            <div class="flex items-center gap-3 min-w-0">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i class="ph ph-users-three text-lg text-charcoal-400"></i>
              </span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900 truncate">Personas con acceso a {{ activeCompany.nombre }}</h3>
                <p class="text-[11px] text-charcoal-400 mt-0.5">
                  {{ activeCompany.is_owner ? 'Administra quién forma parte del equipo RH de esta empresa.' : 'Listado de colaboradores RH vinculados a esta empresa.' }}
                </p>
              </div>
            </div>
            <span class="text-[11px] mono-code font-semibold px-3 py-1 rounded-full bg-charcoal-100 text-charcoal-700 self-start sm:self-auto shrink-0">
              {{ activeCompany.usuarios_miembros?.length || 0 }} integrante(s)
            </span>
          </div>

          <div v-if="activeCompany.usuarios_miembros && activeCompany.usuarios_miembros.length" class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-charcoal-100 bg-charcoal-50/80 text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
                  <th class="py-3 px-6">Integrante</th>
                  <th class="py-3 px-4">Correo</th>
                  <th class="py-3 px-4">Rol</th>
                  <th class="py-3 px-4">Fecha de ingreso</th>
                  <th v-if="activeCompany.is_owner" class="py-3 px-6 text-right">Acceso</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-charcoal-100 text-xs">
                <tr
                  v-for="m in activeCompany.usuarios_miembros"
                  :key="m.id"
                  class="hover:bg-charcoal-50/70 transition-colors">
                  <td class="py-3.5 px-6">
                    <div class="flex items-center gap-3 min-w-0">
                      <div
                        class="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                        :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                        {{ getMemberInitials(m.nombre) }}
                      </div>
                      <span class="font-bold text-charcoal-900 truncate">{{ m.nombre }}</span>
                    </div>
                  </td>
                  <td class="py-3.5 px-4 mono-code text-charcoal-600">
                    {{ m.email }}
                  </td>
                  <td class="py-3.5 px-4">
                    <span
                      class="px-2.5 py-0.5 rounded-full text-[10px] mono-code font-bold uppercase tracking-wider"
                      :class="m.rol_empresa === 'OWNER' ? 'bg-[#18181B] text-white' : 'bg-charcoal-100 text-charcoal-700'">
                      {{ m.rol_empresa === 'OWNER' ? 'Administrador' : 'Miembro RH' }}
                    </span>
                  </td>
                  <td class="py-3.5 px-4 mono-code text-charcoal-500">
                    {{ m.joined_at ? String(m.joined_at).slice(0, 10) : '—' }}
                  </td>
                  <td v-if="activeCompany.is_owner" class="py-3.5 px-6 text-right">
                    <button
                      v-if="m.rol_empresa !== 'OWNER'"
                      type="button"
                      :disabled="isRemovingMember === m.id"
                      @click="removeMember(m)"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 hover:border-rose-200 bg-white hover:bg-rose-50 disabled:opacity-50 text-charcoal-600 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer">
                      <i :class="['ph text-sm', isRemovingMember === m.id ? 'ph-spinner animate-spin' : 'ph-user-minus']"></i>
                      <span>{{ isRemovingMember === m.id ? 'Revocando...' : 'Revocar' }}</span>
                    </button>
                    <span v-else class="text-[11px] text-charcoal-400 font-medium">Creador</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="p-10 text-center flex flex-col items-center justify-center">
            <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
            <p class="text-sm font-bold text-charcoal-800">Sin integrantes vinculados</p>
          </div>

          <div
            v-if="activeCompany.is_owner && !activeCompany.usuarios_miembros?.some(m => m.rol_empresa !== 'OWNER')"
            class="px-6 py-3.5 border-t border-charcoal-100 bg-charcoal-50/40 text-[11px] text-charcoal-500 flex items-center gap-2.5">
            <i class="ph ph-info text-base text-charcoal-400 shrink-0"></i>
            <span>Aún no hay otros miembros de RH unidos a esta empresa. Cuando necesites invitar a alguien, genera una clave dinámica arriba y sus accesos aparecerán aquí para gestionarlos.</span>
          </div>
        </div>
      </div>

      <!-- ================= TAB 5: CREAR NUEVA EMPRESA ================= -->
      <div v-else-if="activeSection === 'nueva_empresa'" class="bg-white rounded-3xl p-6 border border-charcoal-200 shadow-sm space-y-6 text-xs">
        <div>
          <h3 class="text-sm font-semibold text-charcoal-900 flex items-center gap-3"><span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-plus-circle text-lg text-charcoal-400"></i></span><span>Registrar Nueva Empresa</span></h3>
          <p class="text-xs text-charcoal-500 mt-0.5">Crea una nueva razón social con su sucursal matriz y área operativa inicial.</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Razón Social / Nombre de la Empresa</label>
            <input v-model="newCompForm.nombre" type="text" placeholder="Ej: Grupo Textil del Centro S.A."
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">RFC / Identificador Fiscal (Opcional)</label>
            <input v-model="newCompForm.rfc" type="text" placeholder="GTC260101AAA"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200 mono-code uppercase">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Giro / Industria</label>
            <input v-model="newCompForm.industria" type="text" placeholder="Ej: Manufactura, Retail, Corporativo"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Nombre de la Primera Sucursal</label>
            <input v-model="newCompForm.sucursal_inicial" type="text" placeholder="Ej: Planta Matriz"
              class="w-full px-4 py-3 rounded-xl border border-charcoal-200">
          </div>
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="button"
            :disabled="isCreatingComp"
            @click="submitCreateCompany"
            class="px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-black text-white font-bold text-xs flex items-center gap-2 cursor-pointer">
            <i class="ph ph-buildings"></i>
            <span>{{ isCreatingComp ? 'Creando...' : 'Crear Empresa y Sucursal' }}</span>
          </button>
        </div>
      </div>

      <!-- MODAL UNIFICADO: CREACIÓN DE ÁREA <-> CREACIÓN DE HORARIO (SE CONVIERTE EN EL MISMO MODAL AL PULSAR +) -->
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

        <!-- VISTA 1: MODAL ÚNICAMENTE PARA CREACIÓN / EDICIÓN DEL ÁREA -->
        <div v-if="!isScheduleModalOpen" key="view-area-only" class="space-y-4 text-xs animate-in fade-in duration-150">
          <!-- Fila 1: Código + Nombre del Área -->
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div class="sm:col-span-4">
              <label class="block font-bold text-charcoal-800 mb-1.5">Código</label>
              <input
                v-model="form.codigo"
                type="text"
                placeholder="AREA-01"
                class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div class="sm:col-span-8">
              <label class="block font-bold text-charcoal-800 mb-1.5">Nombre del Área / Departamento *</label>
              <input
                v-model="form.nombre"
                type="text"
                placeholder="Ej: Producción Planta B"
                class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <!-- Fila 2: Jefe / Responsable + Ubicación / Sede -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1.5">Jefe / Responsable</label>
              <input
                v-model="form.responsable"
                type="text"
                placeholder="Nombre del responsable"
                class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1.5">Ubicación / Sede</label>
              <input
                v-model="form.ubicacion"
                type="text"
                placeholder="Ej: Sucursal Matriz"
                class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <!-- Fila 3: Selector Propio de Horario + Botón [+] al lado  |  Prefijos de ID -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1.5">Horario Base del Área</label>
              <div class="flex items-center gap-2">
                <!-- Selector propio de la aplicación -->
                <div class="relative flex-1 min-w-0" data-area-schedule-dropdown>
                  <button
                    type="button"
                    @click="toggleAreaScheduleDropdown($event)"
                    class="w-full h-10 px-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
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

                  <!-- Panel Desplegable Propio de Horarios -->
                  <div
                    v-if="isAreaScheduleDropdownOpen"
                    @click.stop
                    class="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl border border-charcoal-200 shadow-2xl overflow-hidden z-50 flex flex-col">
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
                              class="px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider"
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

                <!-- Botón de Vista [ph-eye]: Ver detalle del horario seleccionado -->
                <button
                  type="button"
                  @click="toggleAreaScheduleDetail($event)"
                  :title="isAreaScheduleDetailVisible ? 'Ocultar detalle del horario' : 'Ver detalle del horario seleccionado'"
                  class="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  :class="isAreaScheduleDetailVisible
                    ? 'bg-charcoal-900 text-white border-charcoal-900'
                    : 'bg-white hover:bg-charcoal-100 text-charcoal-700 border-charcoal-200'">
                  <i :class="['ph text-base', isAreaScheduleDetailVisible ? 'ph-eye-slash' : 'ph-eye']"></i>
                </button>

                <!-- Botón [+] a un lado del selector: convierte este mismo modal en el de creación de horario -->
                <button
                  type="button"
                  @click="openNewScheduleFromArea($event)"
                  title="Crear nuevo horario"
                  class="w-10 h-10 rounded-xl bg-[#18181B] hover:bg-black text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-2xs">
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
                class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              <p class="text-[11px] text-charcoal-400 mt-1">
                Auto-asigna empleados cuyos IDs del reloj inicien con estos prefijos.
              </p>
            </div>
          </div>

          <!-- Panel Desplegable de Vista de Detalle del Horario Seleccionado -->
          <div
            v-if="isAreaScheduleDetailVisible && selectedAreaSchedule"
            class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 space-y-3 animate-in fade-in duration-150">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="w-5 flex items-center justify-center shrink-0">
                  <i class="ph ph-calendar-check text-base text-charcoal-400"></i>
                </span>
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
                <span class="font-bold text-emerald-700">{{ selectedAreaSchedule.tolerancia_min }} min tolerancia</span>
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

        <!-- VISTA 2: MODAL DE CREACIÓN / EDICIÓN DE HORARIO (EL MISMO MODAL SE CONVIERTE AQUÍ) -->
        <div v-else key="view-schedule-creator" class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch text-xs animate-in fade-in duration-150">

          <!-- COLUMNA IZQUIERDA (4 cols): IDENTIFICACIÓN, TOLERANCIA Y COMIDA -->
          <div class="lg:col-span-4 flex flex-col gap-3.5">
            <div class="p-4 rounded-3xl bg-white border border-charcoal-200 space-y-3.5">
              <div class="flex items-center gap-3 pb-2.5 border-b border-charcoal-100">
                <span class="w-5 flex items-center justify-center shrink-0">
                  <i class="ph ph-calendar-check text-lg text-charcoal-400"></i>
                </span>
                <div>
                  <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                    Datos del Horario
                  </span>
                  <span class="text-[11px] text-charcoal-500">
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
                  class="w-full h-9 px-3.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>

              <div>
                <label class="block font-bold text-charcoal-800 mb-1">Descripción / Referencia (Opcional)</label>
                <input
                  v-model="scheduleForm.descripcion"
                  type="text"
                  placeholder="Ej: L-M-V partido 8-11 y 15-18, M-J tarde"
                  class="w-full h-9 px-3.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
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
                  class="w-10 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center"
                  :class="scheduleForm.es_predeterminado ? 'bg-emerald-600' : 'bg-charcoal-200'">
                  <span
                    class="block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="scheduleForm.es_predeterminado ? 'translate-x-[22px]' : 'translate-x-[3px]'"></span>
                </button>
              </div>
            </div>

            <!-- Slider único de Tolerancia de Entrada (sin botones ni +/-) -->
            <div class="p-4 rounded-3xl bg-white border border-charcoal-200 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-3">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-clock-countdown text-lg text-charcoal-400"></i>
                  </span>
                  <div>
                    <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                      Tolerancia de Entrada
                    </span>
                    <span class="text-[11px] text-charcoal-500">
                      Desliza para definir el margen sin retardo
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
                  <span>0 min</span>
                  <span>15 min</span>
                  <span>30 min</span>
                  <span>45 min</span>
                  <span>60 min</span>
                </div>
              </div>
            </div>

            <!-- Tarjeta Configurable: Horario de Comida -->
            <div class="p-4 rounded-3xl bg-white border border-charcoal-200">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="w-5 flex items-center justify-center shrink-0">
                    <i class="ph ph-fork-knife text-lg text-charcoal-400"></i>
                  </span>
                  <div class="min-w-0">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                      Horario de Comida
                    </span>
                    <span class="text-[11px] text-charcoal-500 block truncate">
                      {{ scheduleForm.comida_activa ? 'Registro de salida y regreso activo' : 'No requiere checada de comida' }}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  @click="scheduleForm.comida_activa = !scheduleForm.comida_activa"
                  class="w-10 h-5 rounded-full transition-colors relative cursor-pointer shrink-0 flex items-center"
                  :class="scheduleForm.comida_activa ? 'bg-[#18181B]' : 'bg-charcoal-200'">
                  <span
                    class="block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform"
                    :class="scheduleForm.comida_activa ? 'translate-x-[22px]' : 'translate-x-[3px]'"></span>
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
                        class="py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                        :class="scheduleForm.comida_modo === 'duracion' ? 'bg-white text-charcoal-900 shadow-2xs' : 'text-charcoal-600 hover:text-charcoal-900'">
                        Por tiempo (min)
                      </button>
                      <button
                        type="button"
                        @click="scheduleForm.comida_modo = 'bloque'"
                        class="py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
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
                            class="py-1 rounded-lg text-[11px] mono-code font-bold border transition-colors cursor-pointer"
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
                              class="w-full h-8 px-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />
                          </div>
                          <div>
                            <label class="block text-[10px] font-bold uppercase tracking-wider text-charcoal-400 mb-1">Fin</label>
                            <input
                              v-model="scheduleForm.comida_fin"
                              type="time"
                              class="w-full h-8 px-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold text-xs focus:outline-none focus:ring-2 focus:ring-charcoal-900" />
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

          <!-- COLUMNA DERECHA (8 cols): MATRIZ SEMANAL EXTENDIDA A TODO EL ALTO -->
          <div class="lg:col-span-8 flex flex-col">
            <ScheduleBlocksEditor v-model="scheduleForm.bloques" />
          </div>

        </div>
      </ModalBase>

    </div>
  `
};
