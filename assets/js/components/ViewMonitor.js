// Component: ViewMonitor
// Mapa de Cobertura por Áreas y Turnos en Tiempo Real (KPIs de Cobertura, Tarjetas por Área y Detalle Operativo)

import { ref, computed, onMounted, onUnmounted } from 'vue';

export default {
  name: 'ViewMonitor',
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
  setup(props, { emit }) {
    const selectedArea = ref('all');
    const areaDropdownOpen = ref(false);
    const areaDropdownRef = ref(null);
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

    // Modal de checada manual
    const showManualModal = ref(false);
    const isSavingManual = ref(false);
    const manualForm = ref({
      codigo_empleado: '',
      fecha_hora_evento: '',
      nota_incidencia: ''
    });

    // Modal rápido para nombrar colaborador autodescubierto
    const showRenameModal = ref(false);
    const isSavingRename = ref(false);
    const renameForm = ref({
      codigo_empleado: '',
      nombre: '',
      area_nombre: 'General',
      sucursal_id: null
    });

    const todayKey = computed(() => new Date().toLocaleDateString('sv-SE'));
    const currentIsoWeekday = computed(() => {
      const d = new Date().getDay();
      return d === 0 ? 7 : d;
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

    // Agrupación de cobertura por área (ordenada de menor a mayor % para detectar huecos rápido)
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
      if (areaDropdownRef.value && !areaDropdownRef.value.contains(e.target)) {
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

          // 'estado' por defecto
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

    // Modal Checada Manual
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

    // Modal Nombrar Colaborador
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

    return {
      selectedArea,
      areaDropdownOpen,
      areaDropdownRef,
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
    <div class="w-full flex-1 min-h-0 flex flex-col space-y-4 animate-in fade-in duration-150">

      <!-- 3 KPIs DE COBERTURA -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 shrink-0">
        <button
          type="button"
          @click="statusFilter = 'all'"
          class="text-left bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm hover:shadow-md active:translate-y-0.5 active:scale-[0.98] active:shadow-inner transition-all duration-150 flex items-center gap-4 cursor-pointer">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ overallCoveragePct }}%</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Cobertura hoy</p>
            <p class="text-[11px] text-charcoal-400 mono-code">{{ totalPresent }}/{{ roster.length }} presentes</p>
          </div>
          <i class="ph ph-chart-pie-slice text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>

        <button
          type="button"
          @click="statusFilter = statusFilter === 'inside' ? 'all' : 'inside'"
          class="text-left rounded-3xl px-6 py-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center gap-4 cursor-pointer"
          :class="statusFilter === 'inside' ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalInside }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>En turno ahora</span>
            </p>
            <p class="text-[11px] text-charcoal-400">{{ totalDone }} cerraron jornada</p>
          </div>
          <i class="ph ph-users-three text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>

        <button
          type="button"
          @click="statusFilter = statusFilter === 'absent' ? 'all' : 'absent'"
          class="text-left rounded-3xl px-6 py-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 flex items-center gap-4 cursor-pointer"
          :class="statusFilter === 'absent' ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ totalAbsent }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Sin checada hoy</p>
            <p class="text-[11px] text-charcoal-400">
              <span v-if="totalLate > 0" class="text-rose-600 font-semibold">{{ totalLate }} {{ totalLate === 1 ? 'retardo' : 'retardos' }}</span>
              <span v-else>sin retardos registrados</span>
            </p>
          </div>
          <i class="ph ph-clock-user text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </button>
      </div>

      <!-- TARJETAS DE COBERTURA POR ÁREA (INTELIGENTE: AUTO-AJUSTE <= 5, COLAPSADO > 5) -->
      <div v-if="areaCoverage.length && areaCoverage.length <= 5" class="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-3 shrink-0">
        <button
          v-for="ar in areaCoverage"
          :key="ar.name"
          type="button"
          @click="selectedArea = selectedArea === ar.name ? 'all' : ar.name"
          class="text-left rounded-3xl p-4 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2.5 lg:flex-1 lg:min-w-[160px]"
          :class="selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-300 shadow-inner translate-y-0.5 scale-[0.99]' : 'bg-white border-charcoal-200 shadow-sm hover:shadow-md'">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-charcoal-900 truncate">{{ ar.name }}</span>
            <span class="text-xs font-bold text-charcoal-900 mono-code shrink-0">
              {{ ar.presentCount }}/{{ ar.total }}
              <span class="text-charcoal-400 font-medium">· {{ ar.coveragePct }}%</span>
            </span>
          </div>

          <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-300"
              style="background-color: #41C464;"
              :style="{ width: ar.coveragePct + '%' }">
            </div>
          </div>

          <div class="text-[11px] text-charcoal-400 truncate">
            <span>{{ ar.insideCount }} en turno · {{ ar.absentCount }} pendientes</span>
            <span v-if="ar.lateCount > 0" class="text-rose-600 font-semibold">
              · {{ ar.lateCount }} {{ ar.lateCount === 1 ? 'retardo' : 'retardos' }}
            </span>
          </div>
        </button>
      </div>

      <!-- MODO COLAPSADO (> 5 ÁREAS): SELECTOR DESPLEGABLE ESTILO HEADER -->
      <div v-else-if="areaCoverage.length > 5" ref="areaDropdownRef" class="relative shrink-0">
        <button
          type="button"
          @click="toggleAreaDropdown"
          class="w-full bg-white rounded-2xl px-4 py-2.5 border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 cursor-pointer"
          :class="areaDropdownOpen || selectedArea !== 'all' ? 'border-charcoal-900' : 'border-charcoal-200'">
          <div class="flex items-center gap-3 min-w-0">
            <span class="w-8 h-8 rounded-xl bg-charcoal-100 text-charcoal-700 flex items-center justify-center shrink-0">
              <i class="ph ph-buildings text-base"></i>
            </span>
            <div class="text-left min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">
                  {{ selectedAreaObj ? selectedAreaObj.name : ('Cobertura por área (' + areaCoverage.length + ')') }}
                </span>
                <span v-if="selectedAreaObj" class="text-[11px] font-bold text-charcoal-700 mono-code">
                  {{ selectedAreaObj.presentCount }}/{{ selectedAreaObj.total }} · {{ selectedAreaObj.coveragePct }}%
                </span>
              </div>
              <p class="text-[11px] text-charcoal-400 truncate">
                <template v-if="selectedAreaObj">
                  {{ selectedAreaObj.insideCount }} en turno · {{ selectedAreaObj.absentCount }} pendientes
                  <span v-if="selectedAreaObj.lateCount > 0" class="text-rose-600 font-semibold">· {{ selectedAreaObj.lateCount }} {{ selectedAreaObj.lateCount === 1 ? 'retardo' : 'retardos' }}</span>
                </template>
                <template v-else>
                  Haz clic para desplegar todas las áreas y filtrar por ocupación
                </template>
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <span
              v-if="selectedArea !== 'all'"
              @click.stop="selectedArea = 'all'"
              class="text-[11px] font-semibold text-charcoal-500 hover:text-charcoal-900 px-2 py-1 rounded-full hover:bg-charcoal-100 transition-colors cursor-pointer">
              Ver todas
            </span>
            <i class="ph ph-caret-down text-sm text-charcoal-500 transition-transform duration-150" :class="areaDropdownOpen ? 'rotate-180 text-charcoal-900' : ''"></i>
          </div>
        </button>

        <!-- Panel desplegable estilo HeaderSelect -->
        <div
          v-if="areaDropdownOpen"
          class="absolute left-0 right-0 mt-2 z-30 bg-white rounded-3xl border border-charcoal-200 shadow-xl p-3 space-y-2.5 animate-in fade-in duration-150">
          <div class="flex items-center justify-between px-1">
            <span class="text-[10px] font-bold uppercase tracking-wider text-charcoal-400">
              Selecciona un área ({{ areaCoverage.length }})
            </span>
            <button
              v-if="selectedArea !== 'all'"
              type="button"
              @click="selectedArea = 'all'; areaDropdownOpen = false"
              class="text-xs font-semibold text-charcoal-500 hover:text-charcoal-900 cursor-pointer">
              Mostrar todas
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto p-0.5">
            <button
              v-for="ar in areaCoverage"
              :key="ar.name"
              type="button"
              @click="selectAreaFromDropdown(ar.name)"
              class="text-left rounded-2xl p-3.5 border active:translate-y-0.5 active:scale-[0.98] transition-all duration-150 cursor-pointer flex flex-col justify-between gap-2"
              :class="selectedArea === ar.name ? 'bg-charcoal-50 border-charcoal-300 shadow-inner' : 'bg-white border-charcoal-200 hover:border-charcoal-400 hover:shadow-xs'">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-charcoal-900 truncate">{{ ar.name }}</span>
                <span class="text-xs font-bold text-charcoal-900 mono-code shrink-0">
                  {{ ar.presentCount }}/{{ ar.total }}
                  <span class="text-charcoal-400 font-medium">· {{ ar.coveragePct }}%</span>
                </span>
              </div>

              <div class="w-full h-1.5 rounded-full bg-charcoal-100 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  style="background-color: #41C464;"
                  :style="{ width: ar.coveragePct + '%' }">
                </div>
              </div>

              <div class="text-[11px] text-charcoal-400 truncate">
                <span>{{ ar.insideCount }} en turno · {{ ar.absentCount }} pendientes</span>
                <span v-if="ar.lateCount > 0" class="text-rose-600 font-semibold">
                  · {{ ar.lateCount }} {{ ar.lateCount === 1 ? 'retardo' : 'retardos' }}
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- TABLA DE DETALLE DE PLANTILLA -->
      <div class="w-full bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex flex-col flex-1 min-h-[220px]">

        <div class="px-6 py-3.5 border-b border-charcoal-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0">
          <div class="flex flex-wrap items-center gap-3">
            <h3 class="text-sm font-semibold text-charcoal-900">
              {{ selectedArea === 'all' ? 'Cobertura de plantilla hoy' : selectedArea }}
            </h3>
            <button
              v-if="selectedArea !== 'all'"
              type="button"
              @click="selectedArea = 'all'"
              class="text-xs font-medium text-charcoal-400 hover:text-charcoal-900 cursor-pointer">
              Ver todas
            </button>
            <span class="text-charcoal-200 hidden sm:inline">|</span>
            <div class="flex flex-wrap items-center gap-3">
              <button
                v-for="st in [
                  { id: 'all', label: 'Todos' },
                  { id: 'inside', label: 'En turno' },
                  { id: 'absent', label: 'Pendientes' },
                  { id: 'late', label: 'Retardos' },
                  { id: 'done', label: 'Salieron' }
                ]"
                :key="st.id"
                type="button"
                @click="statusFilter = st.id"
                class="text-xs transition-colors cursor-pointer"
                :class="statusFilter === st.id ? 'text-charcoal-900 font-bold' : 'text-charcoal-400 font-medium hover:text-charcoal-700'">
                {{ st.label }}
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex-1 sm:w-52">
              <i class="ph ph-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-400 text-sm"></i>
              <input
                v-model="searchQuery"
                type="text"
                placeholder="Buscar colaborador o turno..."
                class="w-full pl-8 pr-3 py-1.5 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900 text-charcoal-900">
            </div>

            <button
              type="button"
              @click="openManualModal('', 'Olvido de checada autorizado')"
              class="px-4 py-1.5 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0">
              <i class="ph ph-plus-circle text-sm"></i>
              <span>Checada Manual</span>
            </button>
          </div>
        </div>

        <div v-if="!filteredRoster.length" class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2"></i>
          <p class="text-sm font-bold text-charcoal-800">Sin colaboradores que coincidan</p>
          <p class="text-xs text-charcoal-400 mt-1 max-w-sm">
            Ajusta los filtros de área, estatus o búsqueda para ver más registros.
          </p>
        </div>

        <div v-else class="flex-1 overflow-y-auto min-h-0">
          <table class="w-full text-left border-collapse">
            <thead class="sticky top-0 z-10 bg-charcoal-50/95 backdrop-blur-sm border-b border-charcoal-100 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 select-none">
              <tr>
                <th @click="toggleSort('nombre')" class="py-2.5 px-6 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Colaborador <i :class="['ph text-xs', sortIconClass('nombre')]"></i></span>
                </th>
                <th @click="toggleSort('area')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Área / Horario <i :class="['ph text-xs', sortIconClass('area')]"></i></span>
                </th>
                <th @click="toggleSort('estado')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Estado Hoy <i :class="['ph text-xs', sortIconClass('estado')]"></i></span>
                </th>
                <th @click="toggleSort('entrada')" class="py-2.5 px-3 cursor-pointer hover:text-charcoal-700 transition-colors">
                  <span class="inline-flex items-center gap-1">Entrada / Última <i :class="['ph text-xs', sortIconClass('entrada')]"></i></span>
                </th>
                <th class="py-2.5 px-6 text-right">Acción</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="item in filteredRoster" :key="item.code" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-3 px-6">
                  <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                      {{ item.nombre.slice(0, 2).toUpperCase() }}
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-charcoal-900 truncate">{{ item.nombre }}</div>
                      <div class="text-[10px] text-charcoal-400 mono-code truncate">
                        #{{ item.code }}<span v-if="item.baseBranchName"> · {{ item.baseBranchName }}</span><span v-if="item.isUnnamed"> · Sin nombre</span>
                      </div>
                    </div>
                  </div>
                </td>

                <td class="py-3 px-3">
                  <div class="font-medium text-charcoal-800">{{ item.area }}</div>
                  <div class="text-[10px] text-charcoal-400 truncate max-w-[180px]">{{ item.scheduleText }}</div>
                </td>

                <td class="py-3 px-3">
                  <div v-if="item.liveState === 'inside'" class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-900">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>En turno</span>
                  </div>
                  <div v-else-if="item.liveState === 'done'" class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-600">
                    <i class="ph ph-check-circle text-sm text-charcoal-400"></i>
                    <span>Salió</span>
                  </div>
                  <div v-else class="inline-flex items-center gap-1.5 text-[11px] font-medium text-charcoal-400">
                    <i class="ph ph-clock text-sm"></i>
                    <span>Pendiente</span>
                  </div>

                  <div v-if="item.isLate" class="mt-0.5 text-[10px] font-semibold text-rose-600">
                    {{ item.lastStatus.startsWith('RETARDO') ? item.lastStatus : 'RETARDO' }}
                  </div>
                </td>

                <td class="py-3 px-3 mono-code">
                  <div v-if="item.punchCount > 0" class="font-semibold text-charcoal-800">
                    {{ item.firstTime }}<span v-if="item.punchCount > 1"> → {{ item.lastTime }}</span>
                  </div>
                  <span v-else class="text-[11px] text-charcoal-400">—</span>
                  <div v-if="item.lastClock" class="text-[10px] text-charcoal-400 font-sans truncate max-w-[150px]">
                    {{ item.lastClock }}
                  </div>
                </td>

                <td class="py-3 px-6 text-right">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <button
                      v-if="item.isUnnamed"
                      type="button"
                      @click="openRenameModal(item)"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph ph-user-plus text-xs text-charcoal-500"></i>
                      <span>Nombrar</span>
                    </button>
                    <button
                      v-if="item.isLate"
                      type="button"
                      @click="openManualModal(item.code, 'Retardo justificado')"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph ph-check-circle text-xs text-charcoal-500"></i>
                      <span>Justificar</span>
                    </button>
                    <button
                      v-else-if="item.liveState !== 'done'"
                      type="button"
                      @click="openManualModal(item.code, item.liveState === 'inside' ? 'Salida manual autorizada' : 'Olvido de checada autorizado')"
                      class="px-3 py-1.5 rounded-full border border-charcoal-200 bg-white hover:bg-charcoal-50 hover:border-charcoal-300 text-[11px] font-semibold text-charcoal-700 hover:text-charcoal-900 inline-flex items-center gap-1.5 shadow-xs active:translate-y-0.5 active:scale-[0.98] transition-all cursor-pointer">
                      <i class="ph text-xs text-charcoal-500" :class="item.liveState === 'inside' ? 'ph-sign-out' : 'ph-plus-circle'"></i>
                      <span>{{ item.liveState === 'inside' ? 'Salida' : 'Checada' }}</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

      </div>

      <!-- MODAL CHECADA MANUAL / JUSTIFICACIÓN -->
      <div v-if="showManualModal" class="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop-anim animate-in fade-in duration-200">
        <div class="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-charcoal-200 space-y-5">
          <div class="flex items-center justify-between pb-3 border-b border-charcoal-100">
            <div class="flex items-center gap-2.5">
              <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-pencil-simple-line text-lg text-charcoal-400"></i></span>
              <div>
                <h3 class="text-sm font-semibold text-charcoal-900">Registrar Checada Manual</h3>
                <p class="text-[11px] text-charcoal-400">Incidencia autorizada para pre-nómina</p>
              </div>
            </div>
            <button @click="showManualModal = false" class="text-charcoal-400 hover:text-charcoal-700 text-lg cursor-pointer">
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
                  class="w-full h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-black focus:outline-none">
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
                  class="w-full h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs font-semibold focus:ring-2 focus:ring-black focus:outline-none">
              </div>
            </div>

            <div>
              <label class="block text-xs font-bold text-charcoal-700 mb-1">Motivo / Nota de Incidencia</label>
              <input
                type="text"
                v-model="manualForm.nota_incidencia"
                required
                placeholder="Ej. Olvido de checada autorizado, Permiso médico..."
                class="w-full h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">

              <div class="flex flex-wrap gap-1.5 mt-2">
                <button
                  type="button"
                  v-for="tag in ['Olvido de checada autorizado', 'Retardo justificado', 'Permiso médico', 'Comisión externa', 'Salida manual autorizada']"
                  :key="tag"
                  @click="setQuickNote(tag)"
                  class="text-[10px] px-2.5 py-1 bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-700 rounded-lg transition-colors cursor-pointer">
                  + {{ tag }}
                </button>
              </div>
            </div>

            <div class="pt-3 flex items-center justify-end gap-2 border-t border-charcoal-100">
              <button
                type="button"
                @click="showManualModal = false"
                class="px-4 py-2 text-xs font-semibold text-charcoal-600 hover:bg-charcoal-100 rounded-full transition-colors cursor-pointer">
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="isSavingManual"
                class="px-5 py-2 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-md transition-all flex items-center gap-2 cursor-pointer">
                <i v-if="!isSavingManual" class="ph ph-check"></i>
                <div v-else class="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                <span>{{ isSavingManual ? 'Guardando...' : 'Guardar Incidencia' }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- MODAL RÁPIDO: NOMBRAR COLABORADOR AUTODESCUBIERTO -->
      <div v-if="showRenameModal" class="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop-anim animate-in fade-in duration-200">
        <div class="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-charcoal-200 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-charcoal-100">
            <div>
              <h3 class="text-sm font-semibold text-charcoal-900">Asignar Nombre</h3>
              <p class="text-[11px] text-charcoal-400 mono-code">ID en reloj: #{{ renameForm.codigo_empleado }}</p>
            </div>
            <button @click="showRenameModal = false" class="text-charcoal-400 hover:text-charcoal-700 text-lg cursor-pointer">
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
                class="w-full h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">
            </div>

            <div>
              <label class="block text-xs font-bold text-charcoal-700 mb-1">Área / Departamento</label>
              <input
                v-model="renameForm.area_nombre"
                type="text"
                placeholder="General"
                class="w-full h-10 px-3 rounded-2xl border border-charcoal-200 bg-white text-xs focus:ring-2 focus:ring-black focus:outline-none">
            </div>

            <div class="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                @click="showRenameModal = false"
                class="px-4 py-2 text-xs font-semibold text-charcoal-600 hover:bg-charcoal-100 rounded-full transition-colors cursor-pointer">
                Cancelar
              </button>
              <button
                type="submit"
                :disabled="isSavingRename"
                class="px-5 py-2 bg-[#18181B] hover:bg-black text-white text-xs font-bold rounded-full shadow-md transition-all flex items-center gap-2 cursor-pointer">
                <span>{{ isSavingRename ? 'Guardando...' : 'Guardar' }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

    </div>
  `
};
