// Main Vue 3 Root Application — ACCESS Cloud SaaS
// Soporta Multi-Empresa, Multi-Sucursal, Clave Dinámica 5 min (TOTP), Protocolo One-Way Push y Rol ADMIN_SAAS

import { createApp, ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useViewport } from './composables/useViewport.js';
import AppHeader from './components/AppHeader.js';
import AppSidebar, { MODULES_NAV, ADMIN_MODULES_NAV } from './components/AppSidebar.js';
import AppBottomNav from './components/shell/AppBottomNav.js';
import ViewInicio from './components/ViewInicio.js';
import ViewMonitor from './components/ViewMonitor.js';
import ViewRelojes from './components/ViewRelojes.js';
import ViewEmpleados from './components/ViewEmpleados.js';
import ViewAreas from './components/ViewAreas.js';
import ViewReportes from './components/ViewReportes.js';
import ViewConfiguracion from './components/ViewConfiguracion.js';
import ViewAdminSaas from './components/ViewAdminSaas.js';
import ModalConfig from './components/ModalConfig.js';
import ModalConfirmHost from './components/ModalConfirm.js';

const App = {
  components: {
    AppHeader,
    AppSidebar,
    AppBottomNav,
    ViewInicio,
    ViewMonitor,
    ViewRelojes,
    ViewEmpleados,
    ViewAreas,
    ViewReportes,
    ViewConfiguracion,
    ViewAdminSaas,
    ModalConfirmHost,
    ModalConfig
  },
  setup() {
    const { isMobile, isCompact } = useViewport();
    const activeModule = ref('inicio');
    const isSidebarCollapsed = ref(false);
    const isMobileDrawerOpen = ref(false);
    const isSyncing = ref(false);

    // Modales Globales y Sección Activa del Módulo Empresa
    const isConfigModalOpen = ref(false);
    const configInitialSection = ref('perfil');
    const empresaSection = ref('empresas');

    // Referencias a vistas activas para disparar acciones desde el Header
    const inicioRef = ref(null);
    const relojesRef = ref(null);
    const empleadosRef = ref(null);
    const areasRef = ref(null);
    const reportesRef = ref(null);
    const adminSaasRef = ref(null);

    // Estado de Sesión, Rol y Suscripción
    const currentUser = ref({
      id: 1,
      name: localStorage.getItem('quodo_access_user') || 'Operador RH',
      role: 'Director de RH y Operaciones',
      role_type: 'CLIENTE_RH',
      avatar: 'AF',
      subscription: {
        plan: 'ANUAL ENTERPRISE',
        estado: 'ACTIVA',
        is_active: true,
        fecha_vencimiento: '2027-11-13',
        dias_restantes: 365
      }
    });

    const isAdminSaas = computed(() => currentUser.value?.role_type === 'ADMIN_SAAS');
    const isSubscriptionActive = computed(() => {
      if (isAdminSaas.value) return true;
      return Boolean(currentUser.value?.subscription?.is_active);
    });
    const showBottomNav = computed(() => isMobile.value && !isAdminSaas.value && isSubscriptionActive.value);

    function handleToggleSidebar() {
      if (isCompact.value) {
        isMobileDrawerOpen.value = !isMobileDrawerOpen.value;
      } else {
        isSidebarCollapsed.value = !isSidebarCollapsed.value;
      }
    }

    // Estado Multi-Empresa y Multi-Sucursal
    const companies = ref([]);
    const activeCompanyId = ref(Number(localStorage.getItem('access_company_id')) || null);
    const rawSavedBranch = localStorage.getItem('access_branch_id');
    const activeBranchId = ref(rawSavedBranch === '0' ? 0 : (Number(rawSavedBranch) || null));

    const activeCompany = computed(() => {
      return companies.value.find(c => c.id === activeCompanyId.value) || companies.value[0] || {
        id: null,
        nombre: 'Sin empresa',
        codigo_invitacion: '',
        is_owner: true,
        sucursales: []
      };
    });

    const activeBranch = computed(() => {
      if (activeBranchId.value === 0) {
        return {
          id: 0,
          nombre: 'Todas las sucursales',
          ubicacion: 'Consolidado de empresa'
        };
      }
      const sucs = activeCompany.value?.sucursales || [];
      return sucs.find(s => s.id === activeBranchId.value) || sucs[0] || {
        id: null,
        nombre: 'Sin sucursal',
        ubicacion: ''
      };
    });

    const activeCompanyBranches = computed(() => {
      return activeCompany.value?.sucursales || [];
    });

    // Periodo activo del Dashboard (hoy | 7d | 14d | 30d | mes | all)
    const selectedPeriod = ref(localStorage.getItem('access_period') || '14d');

    function setPeriod(p) {
      selectedPeriod.value = p;
      localStorage.setItem('access_period', p);
      if (!isAdminSaas.value && isSubscriptionActive.value) {
        fetchOverview(true);
      }
    }

    const formatMexicoDate = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(d);

    const periodRecords = computed(() => {
      if (selectedPeriod.value === 'all') return records.value;
      const now = new Date();
      const todayStr = formatMexicoDate(now);
      if (selectedPeriod.value === 'hoy') {
        return records.value.filter(r => (r.fecha_hora_display || '').startsWith(todayStr));
      }
      if (selectedPeriod.value === 'mes') {
        const monthPrefix = todayStr.slice(0, 7);
        return records.value.filter(r => (r.fecha_hora_display || '').startsWith(monthPrefix));
      }
      const days = selectedPeriod.value === '7d' ? 7 : (selectedPeriod.value === '30d' ? 30 : 14);
      const cutoff = new Date(now.getTime() - (days - 1) * 86400000);
      const cutoffStr = formatMexicoDate(cutoff);
      return records.value.filter(r => (r.fecha_hora_display || '').slice(0, 10) >= cutoffStr);
    });

    // Global Reactive Data from Backend (Scoped to active Company & Branch)
    const summary = ref({
      total_checadas: 0,
      checadas_hoy: 0,
      validas_hoy: 0,
      rebotes_hoy: 0,
      total_empleados: 0,
      total_areas: 0,
      total_relojes: 0,
      relojes_online: 0
    });
    const periodStats = ref(null);
    const records = ref([]);
    const devices = ref([]);
    const employees = ref([]);
    const areas = ref([]);
    const schedules = ref([]);
    const companyEmployees = ref([]);
    const companyAreas = ref([]);
    const companySchedules = ref([]);
    const companyDevices = ref([]);

    // Toast & Dynamic Island Notifications
    const toast = ref({
      visible: false,
      title: '',
      subtitle: '',
      badge: '',
      type: 'checkin'
    });
    let toastTimer = null;
    let islandTimer = null;
    const islandActivity = ref(null);
    const notifyUnnamedEmployees = ref(true);
    let pollTimer = null;
    let lastTopRecordId = null;
    let overviewRequestSeq = 0;

    const currentModuleMeta = computed(() => {
      if (isAdminSaas.value) return ADMIN_MODULES_NAV[0];
      return MODULES_NAV.find(m => m.id === activeModule.value) || MODULES_NAV[0];
    });

    const primaryClock = computed(() => {
      return devices.value[0] || {
        id: 1,
        nombre: activeBranch.value?.nombre || 'Sucursal Principal',
        ip: 'Push Cloud',
        ubicacion: activeBranch.value?.ubicacion || 'Acceso Principal'
      };
    });

    function showIslandActivity({ title, clock = '', method = '', badge = '', type = 'checkin', empNo = null }, ms = 4200) {
      if (islandTimer) clearTimeout(islandTimer);
      islandActivity.value = { id: Date.now(), title, clock, method, badge, type, empNo };
      islandTimer = setTimeout(() => { islandActivity.value = null; }, ms);
    }

    function showToast({ title, subtitle = '', badge = 'EN VIVO', type = 'checkin' }) {
      if (toastTimer) clearTimeout(toastTimer);
      toast.value = { visible: true, title, subtitle, badge, type };
      toastTimer = setTimeout(() => { toast.value.visible = false; }, 5000);
    }

    function onToast(msg, kind) {
      showToast({
        title: msg,
        subtitle: '',
        badge: kind === 'error' ? 'ALERTA' : 'LISTO',
        type: kind === 'error' ? 'rebote' : 'info'
      });
    }

    async function loadSessionUser() {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) return;
        const data = await res.json();
        if (data.user) {
          currentUser.value = data.user;
          if (data.user.role_type === 'ADMIN_SAAS') {
            activeModule.value = 'admin_saas';
          }
        }
        if (Array.isArray(data.companies) && data.companies.length) {
          companies.value = data.companies;
          const validComp = data.companies.find(c => Number(c.id) === Number(activeCompanyId.value)) || data.companies[0];
          activeCompanyId.value = validComp.id;
          const sucs = validComp.sucursales || [];
          const hasMulti = sucs.length > 1;
          if (activeBranchId.value === 0 && hasMulti) {
            activeBranchId.value = 0;
          } else if (activeBranchId.value !== null && activeBranchId.value !== 0) {
            const validSuc = sucs.find(s => Number(s.id) === Number(activeBranchId.value));
            activeBranchId.value = validSuc ? validSuc.id : (hasMulti ? 0 : (sucs[0]?.id ?? null));
          } else {
            activeBranchId.value = hasMulti ? 0 : (sucs[0]?.id ?? null);
          }
        }
      } catch (e) {
        console.error(e);
      }
    }

    async function fetchOverview(silent = true) {
      if (isAdminSaas.value || !isSubscriptionActive.value) return;
      const reqSeq = ++overviewRequestSeq;
      const reqCompanyId = activeCompanyId.value;
      const reqBranchId = activeBranchId.value;
      try {
        const q = new URLSearchParams();
        if (reqCompanyId) q.set('empresa_id', String(reqCompanyId));
        if (reqBranchId !== null && reqBranchId !== undefined) {
          q.set('sucursal_id', String(reqBranchId));
        }
        q.set('period', selectedPeriod.value || '14d');

        const res = await fetch(`/api/dashboard/overview?${q.toString()}`);
        if (!res.ok) return;
        const data = await res.json();

        // Ignorar respuestas obsoletas si el usuario cambió de empresa/sucursal/periodo mientras esta petición viajaba
        if (reqSeq !== overviewRequestSeq) return;

        if (Array.isArray(data.companies)) {
          companies.value = data.companies;
        }
        if (data.active_empresa_id) {
          activeCompanyId.value = data.active_empresa_id;
          localStorage.setItem('access_company_id', String(data.active_empresa_id));
        }
        if (data.active_sucursal_id !== null && data.active_sucursal_id !== undefined) {
          activeBranchId.value = data.active_sucursal_id;
          localStorage.setItem('access_branch_id', String(data.active_sucursal_id));
        }

        if (data.summary) summary.value = data.summary;
        periodStats.value = data.period_stats || null;
        if (data.subscription && currentUser.value) {
          currentUser.value = { ...currentUser.value, subscription: data.subscription };
        }
        if (data.settings) {
          notifyUnnamedEmployees.value = data.settings.notify_unnamed_employees === undefined
            ? true
            : (data.settings.notify_unnamed_employees === '1' || data.settings.notify_unnamed_employees === true);
        }
        if (Array.isArray(data.devices)) devices.value = data.devices;
        if (Array.isArray(data.employees)) employees.value = data.employees;
        if (Array.isArray(data.areas)) areas.value = data.areas;
        if (Array.isArray(data.schedules)) schedules.value = data.schedules;
        companyEmployees.value = Array.isArray(data.company_employees) ? data.company_employees : (data.employees || []);
        companyAreas.value = Array.isArray(data.company_areas) ? data.company_areas : (data.areas || []);
        companySchedules.value = Array.isArray(data.company_schedules) ? data.company_schedules : (data.schedules || []);
        companyDevices.value = Array.isArray(data.company_devices) ? data.company_devices : (data.devices || []);

        if (Array.isArray(data.recent_records)) {
          const newest = data.recent_records[0];
          if (newest && lastTopRecordId !== null && newest.id > lastTopRecordId) {
            const isBounce = Boolean(newest.es_rebote);
            const isUnnamed = Boolean(newest.sin_nombre);
            const nm = (newest.nombre || '').trim();
            if (isUnnamed && notifyUnnamedEmployees.value) {
              showIslandActivity({
                title: `${nm || ('Empleado #' + newest.codigo_empleado)} · Asignar nombre`,
                clock: newest.reloj_nombre || primaryClock.value.nombre,
                method: newest.metodo || 'BIOMÉTRICO',
                badge: 'SIN NOMBRE',
                type: 'unnamed',
                empNo: newest.codigo_empleado
              }, 5800);
            } else {
              showIslandActivity({
                title: nm || 'Empleado #' + newest.codigo_empleado,
                clock: newest.reloj_nombre || primaryClock.value.nombre,
                method: newest.metodo || 'BIOMÉTRICO',
                badge: isBounce ? 'REBOTE' : 'VÁLIDO',
                type: isBounce ? 'rebote' : 'checkin'
              });
            }
          }
          if (newest) {
            lastTopRecordId = newest.id;
          } else {
            lastTopRecordId = 0;
          }
          records.value = data.recent_records;
        }
      } catch (e) {
        if (!silent) console.error('Error actualizando dashboard:', e);
      }
    }

    async function selectCompanyScope({ empresaId, sucursalId }) {
      activeCompanyId.value = empresaId;
      localStorage.setItem('access_company_id', String(empresaId));
      const comp = companies.value.find(c => Number(c.id) === Number(empresaId));
      const sucs = comp?.sucursales || [];
      const hasMulti = sucs.length > 1;
      const branchId = (sucursalId === 0)
        ? 0
        : (sucursalId || (hasMulti ? 0 : (sucs[0]?.id || null)));
      activeBranchId.value = branchId;
      if (branchId !== null && branchId !== undefined) {
        localStorage.setItem('access_branch_id', String(branchId));
      }
      lastTopRecordId = null;
      await fetchOverview(false);
      showToast({
        title: `${activeCompany.value.nombre} • ${activeBranch.value.nombre}`,
        subtitle: 'Contexto operativo actualizado',
        badge: 'SEDE ACTIVA',
        type: 'info'
      });
    }

    async function handleRefreshCompanies(scopeHint) {
      await loadSessionUser();
      if (scopeHint && scopeHint.empresaId) {
        await selectCompanyScope(scopeHint);
      } else {
        await fetchOverview(false);
      }
    }

    async function refreshDashboard() {
      if (isSyncing.value || isAdminSaas.value) return;
      isSyncing.value = true;
      try {
        await fetchOverview(false);
        onToast('Datos actualizados');
      } catch (e) {
        console.error(e);
      } finally {
        isSyncing.value = false;
      }
    }

    function exportRecordsCsv() {
      const rows = [
        ['ID', 'Empresa', 'Sucursal', 'SerialReloj', 'IDEmpleado', 'Nombre', 'Area', 'Metodo', 'FechaHoraReloj', 'EstatusPreNomina', 'Reloj']
      ];
      records.value.forEach(r => {
        rows.push([
          r.id,
          `"${activeCompany.value.nombre}"`,
          `"${r.sucursal_nombre || activeBranch.value.nombre}"`,
          r.serial_no || '',
          r.codigo_empleado,
          `"${(r.nombre || '').replace(/"/g, '""')}"`,
          `"${(r.area || 'General').replace(/"/g, '""')}"`,
          r.metodo || 'BIOMETRÍA',
          r.fecha_hora_evento,
          r.estatus_prenomina || (r.es_rebote ? 'REBOTE_IGNORADO' : 'VALIDO'),
          `"${r.reloj_nombre || primaryClock.value.nombre}"`
        ]);
      });
      const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + rows.map(e => e.join(',')).join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `bitacora_${activeBranch.value.nombre.toLowerCase().replace(/\s+/g, '_')}_${formatMexicoDate(new Date())}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    function openCompaniesModal(tab = 'empresas') {
      const targetSection = tab === 'selector' ? 'empresas' : tab;
      empresaSection.value = targetSection;
      navigateTo('areas');
      nextTick(() => {
        if (areasRef.value && areasRef.value.setSection) {
          areasRef.value.setSection(targetSection);
        }
      });
    }

    function navigateTo(moduleId) {
      isMobileDrawerOpen.value = false;
      if (isAdminSaas.value) {
        activeModule.value = 'admin_saas';
        return;
      }
      if (MODULES_NAV.some(m => m.id === moduleId)) {
        activeModule.value = moduleId;
        window.location.hash = `#/${moduleId}`;
      }
    }

    function handleQuickAction(actionType) {
      if (actionType === 'refresh' || actionType === 'sync-clock' || actionType === 'simulate-push') {
        refreshDashboard();
      } else if (actionType === 'modal-companies') {
        openCompaniesModal('empresas');
      } else if (actionType === 'empresa-nueva') {
        openCompaniesModal('nueva_empresa');
      } else if (actionType === 'modal-invite') {
        openCompaniesModal('invitar');
      } else if (actionType === 'export-csv') {
        if (activeModule.value === 'reportes' && reportesRef.value && reportesRef.value.exportCurrentReportCsv) {
          reportesRef.value.exportCurrentReportCsv();
        } else {
          exportRecordsCsv();
        }
      } else if (actionType === 'modal-clock') {
        navigateTo('relojes');
        nextTick(() => {
          if (relojesRef.value && relojesRef.value.openAddModal) {
            relojesRef.value.openAddModal();
          }
        });
      } else if (actionType && actionType.startsWith('edit-unnamed:')) {
        const empNo = actionType.slice('edit-unnamed:'.length);
        navigateTo('empleados');
        nextTick(() => {
          if (empleadosRef.value && empleadosRef.value.openEditByCode) {
            empleadosRef.value.openEditByCode(empNo);
          }
        });
      } else if (actionType === 'modal-area') {
        navigateTo('areas');
        nextTick(() => {
          if (areasRef.value && areasRef.value.openNewArea) {
            areasRef.value.openNewArea();
          }
        });
      } else if (actionType === 'home-send-email') {
        navigateTo('inicio');
        nextTick(() => {
          if (inicioRef.value && inicioRef.value.openPeriodEmailModal) {
            inicioRef.value.openPeriodEmailModal();
          }
        });
      } else if (actionType === 'report-send-email') {
        navigateTo('reportes');
        nextTick(() => {
          if (reportesRef.value && reportesRef.value.openSendEmailModal) {
            reportesRef.value.openSendEmailModal();
          }
        });
      } else if (actionType === 'report-export-contpaqi') {
        navigateTo('reportes');
        nextTick(() => {
          if (reportesRef.value && reportesRef.value.openContpaqiModal) {
            reportesRef.value.openContpaqiModal();
          }
        });
      } else if (actionType === 'report-smtp-config') {
        navigateTo('reportes');
        nextTick(() => {
          if (reportesRef.value) {
            reportesRef.value.isConfigModalOpen = true;
          }
        });
      } else if (actionType === 'admin-email-tests') {
        adminSaasRef.value?.openEmailTemplatesTestModal?.();
      } else if (actionType === 'admin-smtp-config') {
        adminSaasRef.value?.openSystemEmailModal?.();
      } else if (actionType === 'admin-new-user') {
        adminSaasRef.value?.openCreateUserModal?.();
      }
    }

    function onUpdateUser(newU) {
      currentUser.value = { ...currentUser.value, ...newU };
    }

    function openConfigModal(section = 'perfil') {
      if (isAdminSaas.value) {
        adminSaasRef.value?.openAccountModal?.();
        return;
      }
      configInitialSection.value = section;
      isConfigModalOpen.value = true;
    }

    function handleHashChange() {
      if (isAdminSaas.value) return;
      const hash = (window.location.hash || '').replace('#/', '').trim();
      if (hash && MODULES_NAV.some(m => m.id === hash)) {
        activeModule.value = hash;
      }
    }

    onMounted(async () => {
      await loadSessionUser();
      handleHashChange();
      window.addEventListener('hashchange', handleHashChange);
      if (!isAdminSaas.value && isSubscriptionActive.value) {
        await fetchOverview(false);
      }
      pollTimer = setInterval(() => {
        if (!isAdminSaas.value && isSubscriptionActive.value) {
          fetchOverview(true);
        }
      }, 2500);
    });

    onUnmounted(() => {
      window.removeEventListener('hashchange', handleHashChange);
      if (pollTimer) clearInterval(pollTimer);
      if (toastTimer) clearTimeout(toastTimer);
      if (islandTimer) clearTimeout(islandTimer);
    });

    return {
      isMobile,
      isCompact,
      showBottomNav,
      activeModule,
      isSidebarCollapsed,
      isMobileDrawerOpen,
      handleToggleSidebar,
      isSyncing,
      islandActivity,
      isConfigModalOpen,
      configInitialSection,
      empresaSection,
      openCompaniesModal,
      companies,
      activeCompanyId,
      activeBranchId,
      activeCompany,
      activeBranch,
      activeCompanyBranches,
      selectCompanyScope,
      handleRefreshCompanies,
      summary,
      periodStats,
      records,
      periodRecords,
      selectedPeriod,
      setPeriod,
      devices,
      employees,
      areas,
      schedules,
      companyEmployees,
      companyAreas,
      companySchedules,
      companyDevices,
      toast,
      currentUser,
      isAdminSaas,
      adminSaasRef,
      isSubscriptionActive,
      currentModuleMeta,
      primaryClock,
      fetchOverview,
      refreshDashboard,
      navigateTo,
      handleQuickAction,
      onToast,
      exportRecordsCsv,
      openConfigModal,
      onUpdateUser,
      inicioRef,
      relojesRef,
      empleadosRef,
      areasRef,
      reportesRef
    };
  },
  template: `
    <div class="h-[100dvh] w-full flex flex-col bg-[#E9ECF1] overflow-hidden">
      
      <!-- Top Header with Dynamic Island -->
      <AppHeader
        :title="isAdminSaas ? 'Inicio' : currentModuleMeta.title"
        :branches="devices"
        :selected-branch-id="activeBranch.id"
        :active-module="activeModule"
        :module-icon="currentModuleMeta.icon"
        :user="currentUser"
        :company-name="activeCompany.nombre"
        :branch-name="activeBranch.nombre"
        :companies="companies"
        :selected-company-id="activeCompanyId"
        :period="selectedPeriod"
        :live-count="summary.total_checadas || records.length"
        :activity="islandActivity"
        :is-syncing="isSyncing"
        :branch-ip="primaryClock.ip"
        :is-sidebar-collapsed="isSidebarCollapsed"
        @toggle-sidebar="handleToggleSidebar"
        @open-config="openConfigModal"
        @open-companies="openCompaniesModal"
        @select-company="selectCompanyScope"
        @update:period="setPeriod"
        @navigate="navigateTo"
        @quick-action="handleQuickAction"
      />

      <!-- Main Workspace Layout -->
      <div class="flex-1 flex overflow-hidden relative min-h-0">
        
        <!-- Left Collapsible Sidebar (Desktop) / Off-Canvas Drawer (Mobile & Tablet) -->
        <AppSidebar
          :active-module="activeModule"
          :is-collapsed="isSidebarCollapsed"
          :is-mobile-drawer-open="isMobileDrawerOpen"
          :is-admin-saas="isAdminSaas"
          :company-name="activeCompany.nombre"
          :branch-name="activeBranch.nombre"
          @close-drawer="isMobileDrawerOpen = false"
          @select-module="navigateTo"
          @quick-action="handleQuickAction"
        />

        <!-- Active Module Viewport -->
        <main
          class="flex-1 h-full overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-8 bg-[#E9ECF1] relative"
          :class="[
            isCompact ? 'block' : 'flex flex-col',
            showBottomNav ? 'pb-24 md:pb-6' : ''
          ]">

          <!-- 1. ROL ADMINISTRADOR SAAS: GESTIÓN EXCLUSIVA DE USUARIOS Y SUSCRIPCIONES -->
          <ViewAdminSaas
            v-if="isAdminSaas"
            ref="adminSaasRef"
            :user="currentUser"
            @toast="onToast"
            @update-user="onUpdateUser"
          />

          <!-- 2. ROL CLIENTE RH CON SUSCRIPCIÓN VENCIDA O SUSPENDIDA (BLOQUEO DE SEGURIDAD) -->
          <div
            v-else-if="!isSubscriptionActive"
            class="min-h-full flex-1 flex items-center justify-center p-4">
            <div class="max-w-lg w-full bg-white rounded-3xl p-8 border border-charcoal-200 shadow-lg text-center space-y-5">
              <div class="w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center text-3xl mx-auto">
                <i class="ph ph-lock-key"></i>
              </div>
              <div>
                <span class="text-[10px] mono-code font-bold uppercase px-3 py-1 rounded-full bg-rose-100 text-rose-800">
                  SUSCRIPCIÓN {{ currentUser.subscription?.estado || 'INACTIVA' }}
                </span>
                <h2 class="text-xl font-bold text-charcoal-900 mt-3">Tu suscripción requiere renovación</h2>
                <p class="text-xs text-charcoal-500 mt-1.5 leading-relaxed">
                  Hola <b>{{ currentUser.name }}</b>, para acceder al monitoreo en tiempo real y pre-nómina de tus empresas y sucursales es necesario contar con una suscripción activa.
                </p>
              </div>
              <div class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 text-xs space-y-1.5 text-left">
                <div class="flex justify-between">
                  <span class="text-charcoal-500">Plan Registrado:</span>
                  <b class="mono-code text-charcoal-900">{{ currentUser.subscription?.plan }}</b>
                </div>
                <div class="flex justify-between">
                  <span class="text-charcoal-500">Fecha de Vencimiento:</span>
                  <b class="mono-code text-rose-600">{{ currentUser.subscription?.fecha_vencimiento }}</b>
                </div>
              </div>
              <div class="pt-2 flex items-center justify-center gap-3">
                <a href="/logout" class="px-6 py-3 rounded-full bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-2 transition-all">
                  <i class="ph ph-sign-out"></i>
                  <span>Cambiar de Cuenta / Contactar Admin</span>
                </a>
              </div>
            </div>
          </div>

          <!-- 3. ROL CLIENTE RH CON SUSCRIPCIÓN ACTIVA -->
          <template v-else>
            <ViewInicio
              v-if="activeModule === 'inicio'"
              ref="inicioRef"
              :summary="summary"
              :period-stats="periodStats"
              :recent-records="periodRecords"
              :devices="devices"
              :employees="employees"
              :areas="areas"
              :branches="activeCompanyBranches"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              :company-name="activeCompany.nombre"
              :branch-name="activeBranch.nombre"
              :period="selectedPeriod"
              :is-syncing="isSyncing"
              :user="currentUser"
              @navigate="navigateTo"
              @sync-clock="refreshDashboard"
              @toast="onToast"
            />

            <ViewMonitor
              v-else-if="activeModule === 'monitor'"
              :records="records"
              :summary="summary"
              :employees="companyEmployees"
              :devices="devices"
              :areas="companyAreas"
              :schedules="companySchedules"
              :branches="activeCompanyBranches"
              :branch-name="activeBranch.nombre"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              :is-syncing="isSyncing"
              @sync-clock="refreshDashboard"
              @export-csv="exportRecordsCsv"
              @refresh="fetchOverview(false)"
              @toast="onToast"
            />

            <ViewRelojes
              v-else-if="activeModule === 'relojes'"
              ref="relojesRef"
              :devices="devices"
              :areas="areas"
              :branches="activeCompanyBranches"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              :is-owner="Boolean(activeCompany.is_owner)"
              :subscription="currentUser.subscription"
              :is-syncing="isSyncing"
              @refresh="fetchOverview(false)"
              @toast="onToast"
            />

            <ViewEmpleados
              v-else-if="activeModule === 'empleados'"
              ref="empleadosRef"
              :employees="companyEmployees"
              :areas="areas"
              :schedules="schedules"
              :branches="activeCompanyBranches"
              :company-areas="companyAreas"
              :company-schedules="companySchedules"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              @refresh="fetchOverview(false)"
              @toast="onToast"
            />

            <ViewAreas
              v-else-if="activeModule === 'areas'"
              ref="areasRef"
              :areas="areas"
              :schedules="schedules"
              :companies="companies"
              :company-employees="companyEmployees"
              :company-areas="companyAreas"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              :initial-section="empresaSection"
              @refresh="fetchOverview(false)"
              @select-scope="selectCompanyScope"
              @refresh-companies="handleRefreshCompanies"
              @toast="onToast"
            />

            <ViewReportes
              v-else-if="activeModule === 'reportes'"
              ref="reportesRef"
              :records="records"
              :employees="companyEmployees"
              :devices="devices"
              :areas="areas"
              :branches="activeCompanyBranches"
              :company-areas="companyAreas"
              :company-devices="companyDevices"
              :summary="summary"
              :empresa-id="activeCompany.id"
              :sucursal-id="activeBranch.id"
              @toast="onToast"
            />

            <ViewConfiguracion
              v-else-if="activeModule === 'configuracion'"
              :devices="devices"
              :companies="companies"
              :user="currentUser"
              @toast="onToast"
              @refresh="fetchOverview(false)"
              @update-user="onUpdateUser"
            />
          </template>

        </main>

        <!-- Floating Real-Time Notification Toast -->
        <div
          v-if="toast.visible"
          class="fixed z-50 bg-white text-charcoal-900 border border-charcoal-200 modal-card-anim flex items-start"
          :class="isMobile
            ? 'left-3 right-3 top-[calc(0.5rem+env(safe-area-inset-top))] w-auto rounded-full pl-3.5 pr-2 py-2 gap-2.5 items-center shadow-lg'
            : 'bottom-6 right-6 w-[22rem] max-w-[calc(100vw-3rem)] rounded-2xl pl-4 pr-3 py-3.5 gap-3 shadow-md'">
          <span class="w-5 flex items-center justify-center shrink-0" :class="isMobile ? '' : 'mt-0.5'">
            <i
              :class="['ph text-lg', toast.type === 'rebote' ? 'ph-warning-circle text-rose-600' : (toast.type === 'info' ? 'ph-check-circle text-charcoal-400' : 'ph-fingerprint text-charcoal-400')]"></i>
          </span>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-semibold text-charcoal-900 leading-snug" :class="isMobile ? 'truncate' : ''">{{ toast.title }}</p>
            <template v-if="!isMobile">
              <p v-if="toast.subtitle" class="text-xs text-charcoal-500 mono-code mt-0.5 leading-relaxed">{{ toast.subtitle }}</p>
              <p class="text-[10px] text-charcoal-400 mono-code mt-1 uppercase tracking-wider">
                {{ toast.badge }}<span v-if="activeBranch && activeBranch.nombre"> · {{ activeBranch.nombre }}</span>
              </p>
            </template>
          </div>
          <button
            type="button"
            @click="toast.visible = false"
            aria-label="Cerrar aviso"
            class="text-charcoal-400 hover:text-charcoal-900 rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0"
            :class="isMobile ? 'w-8 h-8' : 'p-1'">
            <i class="ph ph-x text-sm"></i>
          </button>
        </div>

      </div>


      <!-- Bottom Navigation Bar (Solo teléfonos < 768px y CLIENTE_RH activo) -->
      <AppBottomNav
        v-if="showBottomNav"
        :active-module="activeModule"
        @select-module="navigateTo"
        @open-drawer="isMobileDrawerOpen = true"
      />

      <!-- System Configuration Modal -->
      <ModalConfig
        v-if="!isAdminSaas"
        :is-open="isConfigModalOpen"
        :initial-section="configInitialSection"
        :user="currentUser"
        @close="isConfigModalOpen = false"
        @navigate="navigateTo"
        @update-user="onUpdateUser"
      />

      <!-- Diálogos propios del sistema (confirmación / aviso) -->
      <ModalConfirmHost />

    </div>
  `
};

createApp(App).mount('#app');
