// Component: ViewMonitor (Controlador)
// Mantiene lógica de cobertura por áreas, filtros, ordenamiento, modales inline adaptados a móvil/tablet y expose().
// Renderiza ViewMonitorDesktop (>= 1180px) o ViewMonitorMobile (< 1180px) según useViewport().

import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useViewport } from '../composables/useViewport.js';
import ViewMonitorDesktop from './views/monitor/ViewMonitorDesktop.js';
import ViewMonitorMobile from './views/monitor/ViewMonitorMobile.js';

export default {
  name: 'ViewMonitor',
  components: {
    ViewMonitorDesktop,
    ViewMonitorMobile
  },
  props: {
    records: { type: Array, default: () => [] },
    summary: { type: Object, default: () => ({}) },
    employees: { type: Array, default: () => [] },
    devices: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    schedules: { type: Array, default: () => [] },
    branches: { type: Array, default: () => [] },
    branchName: { type: String, default: '' },
    empresaId: { type: [Number, String, null], default: null },
    sucursalId: { type: [Number, String, null], default: null },
    isSyncing: { type: Boolean, default: false },
    lastUpdated: { type: String, default: '' }
  },
  emits: ['sync-clock', 'export-csv', 'refresh', 'toast'],
  setup(props, { emit, expose }) {
    const { isDesktop } = useViewport();
    const selectedArea = ref('all');
    const areaDropdownOpen = ref(false);
    const statusFilter = ref('all'); // 'all' | 'inside' | 'absent' | 'late' | 'done'
    const searchQuery = ref('');
    const sortKey = ref('estado'); // 'nombre' | 'area' | 'estado' | 'entrada'
    const sortDir = ref('asc');

    function toggleSort(key) {
      if (sortKey.value === key) {
        sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
      } else {
        sortKey.value = key;
        sortDir.value = key === 'entrada' ? 'desc' : 'asc';
      }
    }

    function sortIconClass(key) {
      if (sortKey.value !== key) return 'ph-arrows-down-up text-charcoal-300';
      return sortDir.value === 'asc' ? 'ph-caret-up text-charcoal-900' : 'ph-caret-down text-charcoal-900';
    }

    const showManualModal = ref(false);
    const isSavingManual = ref(false);
    const manualForm = ref({
      codigo_empleado: '',
      fecha_hora_evento: '',
      nota_incidencia: ''
    });

    const showRenameModal = ref(false);
    const isSavingRename = ref(false);
    const renameForm = ref({
      codigo_empleado: '',
      nombre: '',
      area_nombre: 'General',
      sucursal_id: null
    });

    const formatMexicoDate = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(d);
    const todayKey = computed(() => formatMexicoDate(new Date()));
    const currentIsoWeekday = computed(() => {
      const wdMap = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
      const label = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', weekday: 'short' }).format(new Date());
      return wdMap[label] || 1;
    });
    const isAllBranches = computed(() => Number(props.sucursalId) === 0 || !props.sucursalId);

    const schedulesMap = computed(() => {
      const m = {};
      (props.schedules || []).forEach(s => {
        m[Number(s.id)] = s;
      });
      return m;
    });

    const branchNameMap = computed(() => {
      const m = {};
      (props.branches || []).forEach(b => {
        m[Number(b.id)] = b.nombre;
      });
      return m;
    });

    function getTodayScheduleText(emp) {
      const schedId = Number(emp.horario_id || 0);
      if (schedId && schedulesMap.value[schedId]) {
        const sched = schedulesMap.value[schedId];
        const blocks = Array.isArray(sched.bloques)
          ? sched.bloques.filter(b => Number(b.dia_semana) === currentIsoWeekday.value)
          : [];
        if (blocks.length) {
          return blocks.map(b => `${b.hora_entrada}-${b.hora_salida}`).join(', ');
        }
        return `${sched.nombre || 'Horario'} (Descanso)`;
      }
      return emp.turno || 'Turno General';
    }

    function isDefaultName(name, code) {
      const n = (name || '').trim();
      if (!n) return true;
      return n.toLowerCase() === `empleado #${String(code || '').trim()}`.toLowerCase();
    }

    const todayValidRecords = computed(() => {
      const key = todayKey.value;
      return (props.records || []).filter(
        r => !r.es_rebote && (r.fecha_hora_display || '').slice(0, 10) === key
      );
    });

    const todayPunchesByEmp = computed(() => {
      const map = {};
      const asc = [...todayValidRecords.value].reverse();
      asc.forEach(r => {
        const code = String(r.codigo_empleado || '').trim();
        if (!code) return;
        if (!map[code]) map[code] = [];
        map[code].push(r);
      });
      return map;
    });

    const scopedEmployees = computed(() => {
      const activeBranchNum = Number(props.sucursalId || 0);
      const list = [];
      const seen = new Set();

      (props.employees || []).forEach(emp => {
        if ((emp.estado || 'ACTIVO').toUpperCase() === 'INACTIVO') return;
        const code = String(emp.codigo_empleado || '').trim();
        if (!code || seen.has(code)) return;

        const punches = todayPunchesByEmp.value[code] || [];
        const checkedInHere = punches.some(p => Number(p.sucursal_id) === activeBranchNum);
        const belongsHere = isAllBranches.value || Number(emp.sucursal_id) === activeBranchNum;

        if (belongsHere || checkedInHere) {
          seen.add(code);
          list.push(emp);
        }
      });

      Object.entries(todayPunchesByEmp.value).forEach(([code, punches]) => {
        if (seen.has(code) || !punches.length) return;
        const latest = punches[punches.length - 1];
        seen.add(code);
        list.push({
          codigo_empleado: code,
          nombre: latest.nombre || `Empleado #${code}`,
          sin_nombre: Boolean(latest.sin_nombre),
          area_nombre: latest.area || 'General',
          sucursal_id: latest.sucursal_id,
          turno: 'Turno General',
          estado: 'ACTIVO'
        });
      });

      return list;
    });

    const roster = computed(() => {
      return scopedEmployees.value.map(emp => {
        const code = String(emp.codigo_empleado || '').trim();
        const punches = todayPunchesByEmp.value[code] || [];
        const firstPunch = punches[0] || null;
        const lastPunch = punches.length ? punches[punches.length - 1] : null;
        const punchCount = punches.length;

        let liveState = 'absent';
        if (punchCount > 0) {
          liveState = punchCount % 2 === 1 ? 'inside' : 'done';
        }

        const isLate = punches.some(p => (p.estatus_prenomina || '').startsWith('RETARDO'));
        const isUnnamed = Boolean(emp.sin_nombre) || isDefaultName(emp.nombre, code);
        const areaName = (emp.area_nombre || emp.area || 'General').trim() || 'General';

        return {
          code,
          nombre: emp.nombre || `Empleado #${code}`,
          area: areaName,
          sucursal_id: emp.sucursal_id,
          baseBranchName: branchNameMap.value[Number(emp.sucursal_id)] || '',
          scheduleText: getTodayScheduleText(emp),
          punchCount,
          firstTime: firstPunch ? (firstPunch.fecha_hora_display || '').slice(11, 16) : '',
          lastTime: lastPunch ? (lastPunch.fecha_hora_display || '').slice(11, 16) : '',
          lastClock: lastPunch ? (lastPunch.reloj_nombre || '') : '',
          lastStatus: lastPunch ? (lastPunch.estatus_prenomina || '') : '',
          liveState,
          isLate,
          isUnnamed
        };
      });
    });

    const totalInside = computed(() => roster.value.filter(r => r.liveState === 'inside').length);
    const totalDone = computed(() => roster.value.filter(r => r.liveState === 'done').length);
    const totalAbsent = computed(() => roster.value.filter(r => r.liveState === 'absent').length);
    const totalLate = computed(() => roster.value.filter(r => r.isLate).length);
    const totalPresent = computed(() => totalInside.value + totalDone.value);
    const overallCoveragePct = computed(() => {
      if (!roster.value.length) return 0;
      return Math.round((totalPresent.value / roster.value.length) * 100);
    });

    const areaCoverage = computed(() => {
      const groups = {};
      roster.value.forEach(item => {
        if (!groups[item.area]) {
          groups[item.area] = {
            name: item.area,
            total: 0,
            presentCount: 0,
            insideCount: 0,
            absentCount: 0,
            doneCount: 0,
            lateCount: 0
          };
        }
        const g = groups[item.area];
        g.total += 1;
        if (item.liveState === 'inside') {
          g.insideCount += 1;
          g.presentCount += 1;
        } else if (item.liveState === 'done') {
          g.doneCount += 1;
          g.presentCount += 1;
        } else {
          g.absentCount += 1;
        }
        if (item.isLate) g.lateCount += 1;
      });

      return Object.values(groups)
        .map(g => ({
          ...g,
          coveragePct: g.total ? Math.round((g.presentCount / g.total) * 100) : 0
        }))
        .sort((a, b) => a.coveragePct - b.coveragePct || b.absentCount - a.absentCount || a.name.localeCompare(b.name, 'es'));
    });

    const selectedAreaObj = computed(() => {
      if (selectedArea.value === 'all') return null;
      return areaCoverage.value.find(a => a.name === selectedArea.value) || null;
    });

    function toggleAreaDropdown(e) {
      if (e) e.stopPropagation();
      areaDropdownOpen.value = !areaDropdownOpen.value;
    }

    function selectAreaFromDropdown(name) {
      selectedArea.value = selectedArea.value === name ? 'all' : name;
      areaDropdownOpen.value = false;
    }

    function handleAreaClickOutside(e) {
      if (areaDropdownOpen.value && !e.target.closest('[data-area-dropdown]')) {
        areaDropdownOpen.value = false;
      }
    }

    function handleAreaKeydown(e) {
      if (e.key === 'Escape' && areaDropdownOpen.value) {
        areaDropdownOpen.value = false;
      }
    }

    onMounted(() => {
      window.addEventListener('click', handleAreaClickOutside);
      window.addEventListener('keydown', handleAreaKeydown);
    });

    onUnmounted(() => {
      window.removeEventListener('click', handleAreaClickOutside);
      window.removeEventListener('keydown', handleAreaKeydown);
    });

    const filteredRoster = computed(() => {
      const q = searchQuery.value.trim().toLowerCase();
      return roster.value
        .filter(item => {
          if (selectedArea.value !== 'all' && item.area !== selectedArea.value) return false;
          if (statusFilter.value === 'inside' && item.liveState !== 'inside') return false;
          if (statusFilter.value === 'absent' && item.liveState !== 'absent') return false;
          if (statusFilter.value === 'done' && item.liveState !== 'done') return false;
          if (statusFilter.value === 'late' && !item.isLate) return false;

          if (q) {
            return (
              item.nombre.toLowerCase().includes(q) ||
              item.code.toLowerCase().includes(q) ||
              item.area.toLowerCase().includes(q) ||
              item.scheduleText.toLowerCase().includes(q)
            );
          }
          return true;
        })
        .sort((a, b) => {
          const dirFactor = sortDir.value === 'desc' ? -1 : 1;
          const key = sortKey.value;
          const byName = () => a.nombre.localeCompare(b.nombre, 'es');

          if (key === 'nombre') {
            return byName() * dirFactor;
          }
          if (key === 'area') {
            const cmp = a.area.localeCompare(b.area, 'es');
            return cmp !== 0 ? cmp * dirFactor : byName();
          }
          if (key === 'entrada') {
            const aTime = a.firstTime || '';
            const bTime = b.firstTime || '';
            if (!aTime && !bTime) return byName();
            if (!aTime) return 1;
            if (!bTime) return -1;
            const cmp = aTime.localeCompare(bTime);
            return cmp !== 0 ? cmp * dirFactor : byName();
          }

          const order = { absent: 0, inside: 1, done: 2 };
          if (order[a.liveState] !== order[b.liveState]) {
            return (order[a.liveState] - order[b.liveState]) * dirFactor;
          }
          if (a.isLate !== b.isLate) {
            return (a.isLate ? -1 : 1) * dirFactor;
          }
          return byName();
        });
    });

    const openManualModal = (empCode = '', defaultNote = 'Olvido de checada autorizado') => {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const localIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const fallbackEmp = props.employees && props.employees.length ? props.employees[0].codigo_empleado : '1';
      manualForm.value = {
        codigo_empleado: empCode ? String(empCode) : String(fallbackEmp),
        fecha_hora_evento: localIso,
        nota_incidencia: defaultNote || 'Olvido de checada autorizado'
      };
      showManualModal.value = true;
    };

    const setQuickNote = (note) => {
      manualForm.value.nota_incidencia = note;
    };

    const submitManualCheckin = async () => {
      if (!manualForm.value.codigo_empleado || !manualForm.value.fecha_hora_evento) {
        emit('toast', 'Selecciona colaborador y fecha/hora.', 'error');
        return;
      }
      isSavingManual.value = true;
      try {
        const res = await fetch('/api/attendance/manual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...manualForm.value,
            empresa_id: props.empresaId,
            sucursal_id: props.sucursalId
          })
        });
        const data = await res.json();
        if (res.ok && data.status === 'success') {
          showManualModal.value = false;
          emit('toast', `Checada manual registrada para colaborador #${manualForm.value.codigo_empleado}.`, 'info');
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo guardar la checada manual.', 'error');
        }
      } catch (err) {
        emit('toast', 'No se pudo conectar con el servidor.', 'error');
      } finally {
        isSavingManual.value = false;
      }
    };

    const openRenameModal = (item) => {
      renameForm.value = {
        codigo_empleado: item.code,
        nombre: item.isUnnamed ? '' : item.nombre,
        area_nombre: item.area || 'General',
        sucursal_id: item.sucursal_id || props.sucursalId || null
      };
      showRenameModal.value = true;
    };

    const submitRenameEmployee = async () => {
      const cleanName = (renameForm.value.nombre || '').trim();
      if (!cleanName) {
        emit('toast', 'Ingresa el nombre del colaborador.', 'error');
        return;
      }
      isSavingRename.value = true;
      try {
        const res = await fetch('/api/employees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empresa_id: props.empresaId,
            sucursal_id: renameForm.value.sucursal_id,
            codigo_empleado: renameForm.value.codigo_empleado,
            nombre: cleanName,
            area_nombre: renameForm.value.area_nombre || 'General'
          })
        });
        const data = await res.json();
        if (res.ok && data.status === 'success') {
          showRenameModal.value = false;
          emit('toast', `Colaborador #${renameForm.value.codigo_empleado} actualizado a ${cleanName}.`, 'info');
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo actualizar el colaborador.', 'error');
        }
      } catch (err) {
        emit('toast', 'Error de red al guardar colaborador.', 'error');
      } finally {
        isSavingRename.value = false;
      }
    };

    expose({ openManualModal, openRenameModal });

    return {
      isDesktop,
      selectedArea,
      areaDropdownOpen,
      selectedAreaObj,
      toggleAreaDropdown,
      selectAreaFromDropdown,
      statusFilter,
      searchQuery,
      sortKey,
      sortDir,
      toggleSort,
      sortIconClass,
      roster,
      totalInside,
      totalDone,
      totalAbsent,
      totalLate,
      totalPresent,
      overallCoveragePct,
      areaCoverage,
      filteredRoster,
      showManualModal,
      isSavingManual,
      manualForm,
      openManualModal,
      setQuickNote,
      submitManualCheckin,
      showRenameModal,
      isSavingRename,
      renameForm,
      openRenameModal,
      submitRenameEmployee
    };
  },
  template: `
    <div class="w-full flex flex-col flex-1 min-h-0">
      <ViewMonitorDesktop
        v-if="isDesktop"
        v-model:selected-area="selectedArea"
        v-model:area-dropdown-open="areaDropdownOpen"
        v-model:status-filter="statusFilter"
        v-model:search-query="searchQuery"
        :selected-area-obj="selectedAreaObj"
        :roster="roster"
        :total-inside="totalInside"
        :total-done="totalDone"
        :total-absent="totalAbsent"
        :total-late="totalLate"
        :total-present="totalPresent"
        :overall-coverage-pct="overallCoveragePct"
        :area-coverage="areaCoverage"
        :filtered-roster="filteredRoster"
        :sort-icon-class="sortIconClass"
        @toggle-area-dropdown="toggleAreaDropdown"
        @select-area-dropdown="selectAreaFromDropdown"
        @toggle-sort="toggleSort"
        @open-manual="openManualModal"
        @open-rename="openRenameModal"
      />

      <ViewMonitorMobile
        v-else
        v-model:selected-area="selectedArea"
        v-model:area-dropdown-open="areaDropdownOpen"
        v-model:status-filter="statusFilter"
        v-model:search-query="searchQuery"
        :selected-area-obj="selectedAreaObj"
        :roster="roster"
        :total-inside="totalInside"
        :total-done="totalDone"
        :total-absent="totalAbsent"
        :total-late="totalLate"
        :total-present="totalPresent"
        :overall-coverage-pct="overallCoveragePct"
        :area-coverage="areaCoverage"
        :filtered-roster="filteredRoster"
        :sort-icon-class="sortIconClass"
        @toggle-area-dropdown="toggleAreaDropdown"
        @select-area-dropdown="selectAreaFromDropdown"
        @toggle-sort="toggleSort"
        @open-manual="openManualModal"
        @open-rename="openRenameModal"
      />

      <!-- MODAL CHECADA MANUAL / JUSTIFICACIÓN (Bottom Sheet en móvil) -->
      <Teleport to="body">
        <div
          v-if="showManualModal"
          @click.self="showManualModal = false"
          class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-transparent modal-backdrop-anim">
          <div class="bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-8 shadow-2xl border border-charcoal-200 space-y-5 modal-card-anim">
            <div class="flex items-center justify-between pb-3 border-b border-charcoal-100">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-pencil-simple-line text-lg text-charcoal-400"></i></span>
                <div class="min-w-0">
                  <h3 class="text-sm font-semibold text-charcoal-900 truncate">Registrar Checada Manual</h3>
                  <p class="text-[11px] text-charcoal-400">Incidencia autorizada para pre-nómina</p>
                </div>
              </div>
              <button
                type="button"
                @click="showManualModal = false"
                aria-label="Cerrar modal"
                class="min-w-[44px] min-h-[44px] w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-100 text-lg cursor-pointer shrink-0">
                <i class="ph ph-x"></i>
              </button>
            </div>

            <form @submit.prevent="submitManualCheckin" class="space-y-4">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-bold text-charcoal-700 mb-1">Colaborador</label>
                  <select
                    v-model="manualForm.codigo_empleado"
                    required
                    class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-black focus:outline-none">
                    <option v-for="emp in employees" :key="emp.codigo_empleado" :value="emp.codigo_empleado">
                      #{{ emp.codigo_empleado }} — {{ emp.nombre }} ({{ emp.area_nombre || emp.area }})
                    </option>
                  </select>
                </div>

                <div>
                  <label class="block text-xs font-bold text-charcoal-700 mb-1">Fecha y Hora del Evento</label>
                  <input
                    type="datetime-local"
                    v-model="manualForm.fecha_hora_evento"
                    required
                    class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-black focus:outline-none">
                </div>
              </div>

              <div>
                <label class="block text-xs font-bold text-charcoal-700 mb-1">Motivo / Nota de Incidencia</label>
                <input
                  type="text"
                  v-model="manualForm.nota_incidencia"
                  required
                  placeholder="Ej. Olvido de checada autorizado, Permiso médico..."
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">

                <div class="flex flex-wrap gap-1.5 mt-2">
                  <button
                    type="button"
                    v-for="tag in ['Olvido de checada autorizado', 'Retardo justificado', 'Permiso médico', 'Comisión externa', 'Salida manual autorizada']"
                    :key="tag"
                    @click="setQuickNote(tag)"
                    class="min-h-[36px] sm:min-h-0 text-[11px] sm:text-[10px] px-3 sm:px-2.5 py-1.5 sm:py-1 bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-700 rounded-xl sm:rounded-lg transition-colors cursor-pointer">
                    + {{ tag }}
                  </button>
                </div>
              </div>

              <div class="pt-3 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 border-t border-charcoal-100">
                <button
                  type="button"
                  @click="showManualModal = false"
                  class="min-h-[44px] sm:min-h-0 px-5 py-2.5 sm:py-2 text-xs font-semibold text-charcoal-600 hover:bg-charcoal-100 border border-charcoal-200 sm:border-0 rounded-full transition-colors cursor-pointer">
                  Cancelar
                </button>
                <button
                  type="submit"
                  :disabled="isSavingManual"
                  class="min-h-[44px] sm:min-h-0 px-5 py-2.5 sm:py-2 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
                  <i v-if="!isSavingManual" class="ph ph-check"></i>
                  <div v-else class="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  <span>{{ isSavingManual ? 'Guardando...' : 'Guardar Incidencia' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </Teleport>

      <!-- MODAL RÁPIDO: NOMBRAR COLABORADOR AUTODESCUBIERTO (Bottom Sheet en móvil) -->
      <Teleport to="body">
        <div
          v-if="showRenameModal"
          @click.self="showRenameModal = false"
          class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-transparent modal-backdrop-anim">
          <div class="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-2xl border border-charcoal-200 space-y-4 modal-card-anim">
            <div class="flex items-center justify-between pb-3 border-b border-charcoal-100">
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-charcoal-900">Asignar Nombre</h3>
                <p class="text-[11px] text-charcoal-400 mono-code">ID en reloj: #{{ renameForm.codigo_empleado }}</p>
              </div>
              <button
                type="button"
                @click="showRenameModal = false"
                aria-label="Cerrar modal"
                class="min-w-[44px] min-h-[44px] w-11 h-11 sm:min-w-0 sm:min-h-0 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-charcoal-400 hover:text-charcoal-700 hover:bg-charcoal-100 text-lg cursor-pointer shrink-0">
                <i class="ph ph-x"></i>
              </button>
            </div>

            <form @submit.prevent="submitRenameEmployee" class="space-y-3">
              <div>
                <label class="block text-xs font-bold text-charcoal-700 mb-1">Nombre completo</label>
                <input
                  v-model="renameForm.nombre"
                  type="text"
                  required
                  placeholder="Ej. Ana García López"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">
              </div>

              <div>
                <label class="block text-xs font-bold text-charcoal-700 mb-1">Área / Departamento</label>
                <input
                  v-model="renameForm.area_nombre"
                  type="text"
                  placeholder="General"
                  class="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">
              </div>

              <div class="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <button
                  type="button"
                  @click="showRenameModal = false"
                  class="min-h-[44px] sm:min-h-0 px-5 py-2.5 sm:py-2 text-xs font-semibold text-charcoal-600 hover:bg-charcoal-100 border border-charcoal-200 sm:border-0 rounded-full transition-colors cursor-pointer">
                  Cancelar
                </button>
                <button
                  type="submit"
                  :disabled="isSavingRename"
                  class="min-h-[44px] sm:min-h-0 px-5 py-2.5 sm:py-2 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer">
                  <span>{{ isSavingRename ? 'Guardando...' : 'Guardar' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </Teleport>
    </div>
  `
};
