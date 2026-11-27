// Component: ViewAdminSaas
// Consola Exclusiva del Administrador SaaS — Gestión de Usuarios y Suscripciones
// Aislamiento de Privacidad: Este rol NO tiene acceso a empresas, sucursales, relojes ni checadas.

import { ref, computed, onMounted } from 'vue';
import ModalBase from './ModalBase.js';
import HeaderSelect from './HeaderSelect.js';
import { confirmDialog } from './ModalConfirm.js';

export default {
  name: 'ViewAdminSaas',
  components: { ModalBase, HeaderSelect },
  props: {
    user: { type: Object, default: () => ({}) }
  },
  emits: ['toast', 'update-user'],
  setup(props, { emit }) {
    const users = ref([]);
    const kpis = ref({
      total_usuarios_rh: 0,
      suscripciones_activas: 0,
      suscripciones_vencidas: 0,
      suscripciones_suspendidas: 0,
      pendientes_aprobacion: 0,
      total_relojes_contratados: 0,
      total_relojes_activos: 0
    });
    const searchQuery = ref('');
    const filterStatus = ref('TODOS');
    const isLoading = ref(false);
    const statusFilterOptions = [
      { value: 'TODOS', label: 'Todas las cuentas', icon: 'ph-funnel' },
      { value: 'PENDIENTE', label: 'Pendientes de aprobación', icon: 'ph-clock-countdown' },
      { value: 'ACTIVA', label: 'Activas', icon: 'ph-check-circle' },
      { value: 'VENCIDA', label: 'Vencidas', icon: 'ph-calendar-x' },
      { value: 'SUSPENDIDA', label: 'Suspendidas', icon: 'ph-pause-circle' },
      { value: 'RECHAZADO', label: 'Rechazadas', icon: 'ph-x-circle' }
    ];
    const hasActiveFilters = computed(() => !!searchQuery.value || filterStatus.value !== 'TODOS');
    function resetFilters() {
      searchQuery.value = '';
      filterStatus.value = 'TODOS';
    }

    // Solicitudes Pendientes de Aprobación
    const pendingUsers = computed(() => {
      return users.value.filter(u => u.estado_aprobacion === 'PENDIENTE');
    });

    const isApproveModalOpen = ref(false);
    const approvingUser = ref(null);
    const isApproving = ref(false);
    const approveForm = ref({
      plan: 'MENSUAL',
      dias_vigencia: 30,
      max_relojes: 1,
      max_empresas: 5,
      notas: 'Cuenta aprobada por Administrador'
    });

    // Configuración de Correo del Sistema (SMTP Global)
    const isSystemEmailModalOpen = ref(false);
    const systemEmailConfigured = ref(false);
    const systemEmailSaving = ref(false);
    const systemEmailTesting = ref(false);
    const showSmtpPassword = ref(false);
    const adminNotificationEmail = ref('');
    const systemEmailTestRecipient = ref('');
    const systemEmailFeedback = ref({ type: '', message: '' });

    // Modal Pruebas de Plantillas de Correo (desde menú Acciones)
    const isEmailTemplatesTestModalOpen = ref(false);

    // Modal Mi Cuenta de Administrador (editar correo, usuario, nombre y contraseña)
    const isAccountModalOpen = ref(false);
    const isSavingAccount = ref(false);
    const showAccountPasswords = ref(false);
    const accountFeedback = ref({ type: '', message: '' });
    const accountForm = ref({
      nombre: '',
      email: '',
      username: '',
      rol: '',
      current_password: '',
      new_password: '',
      confirm_password: ''
    });
    const selectedTemplateType = ref('test');
    const templateTestRecipient = ref('');
    const templateTestSending = ref(false);
    const templateTestFeedback = ref({ type: '', message: '' });
    const EMAIL_TEMPLATE_OPTIONS = [
      { id: 'test', label: 'Prueba de Conexión SMTP', desc: 'Verifica que el servidor saliente envía correctamente.', icon: 'ph-check-circle' },
      { id: 'verify', label: 'Verificación de Registro (6 dígitos)', desc: 'Código enviado al usuario tras registrarse.', icon: 'ph-envelope-simple' },
      { id: 'reset', label: 'Recuperación de Contraseña (6 dígitos)', desc: 'Código dinámico para restablecer contraseña.', icon: 'ph-key' },
      { id: 'pending_admin', label: 'Aviso de Nuevo Registro al Admin', desc: 'Notificación de solicitud pendiente de autorización.', icon: 'ph-user-plus' },
      { id: 'approved', label: 'Cuenta Aprobada al Usuario', desc: 'Bienvenida con plan, vigencia y botón de acceso.', icon: 'ph-seal-check' },
      { id: 'report', label: 'Reporte de Asistencia', desc: 'Tabla de checadas, KPIs y notas adjuntas.', icon: 'ph-chart-bar' },
      { id: 'dashboard_summary', label: 'Resumen de Inicio por Periodo', desc: 'KPIs ejecutivos, sucursales y tráfico diario.', icon: 'ph-presentation-chart' }
    ];
    const systemEmailForm = ref({
      email_provider: 'BREVO',
      smtp_host: 'smtp.gmail.com',
      smtp_port: 587,
      smtp_security: 'STARTTLS',
      smtp_user: '',
      smtp_password: '',
      remitente_nombre: 'ACCESS - Notificaciones',
      remitente_email: '',
      destinatario_default: ''
    });

    // Modal Crear Usuario RH
    const isCreateModalOpen = ref(false);
    const newUserForm = ref({
      nombre: '',
      email: '',
      username: '',
      password: '',
      rol: 'Gerente de Recursos Humanos',
      plan: 'MENSUAL',
      estado: 'ACTIVA',
      dias_vigencia: 30,
      max_empresas: 5,
      max_relojes: 1,
      notas: ''
    });

    // Modal Editar Suscripción
    const isEditModalOpen = ref(false);
    const editingUser = ref(null);
    const showEditPassword = ref(false);
    const editForm = ref({
      nombre: '',
      email: '',
      username: '',
      rol: '',
      plan: 'MENSUAL',
      estado: 'ACTIVA',
      fecha_vencimiento: '',
      max_empresas: 5,
      max_relojes: 1,
      activo: true,
      new_password: '',
      notas: ''
    });

    const filteredUsers = computed(() => {
      return users.value.filter(u => {
        const subState = u.subscription?.estado || 'VENCIDA';
        const aprobState = u.estado_aprobacion || 'APROBADO';
        if (filterStatus.value === 'PENDIENTE') {
          if (aprobState !== 'PENDIENTE') return false;
        } else if (filterStatus.value === 'RECHAZADO') {
          if (aprobState !== 'RECHAZADO') return false;
        } else if (filterStatus.value !== 'TODOS' && subState !== filterStatus.value) {
          return false;
        }
        if (searchQuery.value.trim()) {
          const q = searchQuery.value.toLowerCase();
          return (
            (u.nombre || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q) ||
            (u.username || '').toLowerCase().includes(q) ||
            (u.empresa_solicitada || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
    });

    async function fetchAdminUsers() {
      isLoading.value = true;
      try {
        const res = await fetch('/api/admin/users');
        if (!res.ok) return;
        const data = await res.json();
        users.value = data.users || [];
        if (data.kpis) kpis.value = data.kpis;
      } catch (e) {
        console.error(e);
      } finally {
        isLoading.value = false;
      }
    }

    function openCreateUserModal() {
      newUserForm.value = {
        nombre: '',
        email: '',
        username: '',
        password: '123456',
        rol: 'Gerente de Recursos Humanos',
        plan: 'MENSUAL',
        estado: 'ACTIVA',
        dias_vigencia: 30,
        max_empresas: 5,
        max_relojes: 1,
        notas: 'Alta manual por Administrador'
      };
      isCreateModalOpen.value = true;
    }

    async function saveNewUser() {
      if (!newUserForm.value.nombre || !newUserForm.value.email) {
        emit('toast', 'Nombre y correo electrónico son obligatorios', 'error');
        return;
      }
      try {
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newUserForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Usuario RH creado con éxito');
          isCreateModalOpen.value = false;
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'Error al crear usuario', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al crear usuario', 'error');
      }
    }

    function openEditSubscription(u) {
      editingUser.value = u;
      showEditPassword.value = false;
      editForm.value = {
        nombre: u.nombre || '',
        email: u.email || '',
        username: u.username || '',
        rol: u.puesto || '',
        plan: u.subscription?.plan || 'MENSUAL',
        estado: u.subscription?.estado || 'ACTIVA',
        fecha_vencimiento: u.subscription?.fecha_vencimiento || new Date().toISOString().slice(0, 10),
        max_empresas: u.subscription?.max_empresas ?? 5,
        max_relojes: u.subscription?.max_relojes ?? 1,
        activo: Boolean(u.activo),
        new_password: '',
        notas: u.subscription?.notas || ''
      };
      isEditModalOpen.value = true;
    }

    async function adjustClockQuota(u, delta) {
      const currentMax = u.subscription?.max_relojes ?? 1;
      const nextMax = Math.max(0, Number(currentMax) + delta);
      try {
        const res = await fetch(`/api/admin/users/${u.id}/subscription`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ max_relojes: nextMax })
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', `Capacidad de ${u.nombre}: ${nextMax} reloj(es) contratado(s)`);
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'No se pudo ajustar el cupo de relojes', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al ajustar cupo', 'error');
      }
    }

    async function deleteUserAccount(u) {
      if (!u) return;
      const confirmed = await confirmDialog({
        title: `¿Eliminar cuenta de ${u.nombre}?`,
        message: 'Esta acción eliminará al usuario, su suscripción y sus sesiones activas.',
        detail: `${u.email} (@${u.username})`,
        variant: 'danger',
        confirmLabel: 'Eliminar Cuenta'
      });
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          emit('toast', data.message || 'Cuenta eliminada');
          isEditModalOpen.value = false;
          editingUser.value = null;
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'Error al eliminar la cuenta', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al eliminar cuenta', 'error');
      }
    }

    function setQuickRenewal(days) {
      const d = new Date();
      d.setDate(d.getDate() + days);
      editForm.value.fecha_vencimiento = d.toISOString().slice(0, 10);
      editForm.value.estado = 'ACTIVA';
    }

    async function saveSubscriptionChanges() {
      if (!editingUser.value) return;
      try {
        const res = await fetch(`/api/admin/users/${editingUser.value.id}/subscription`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(editForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', `Suscripción de ${editingUser.value.nombre} actualizada`);
          isEditModalOpen.value = false;
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'Error al actualizar suscripción', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red', 'error');
      }
    }

    async function quickToggleStatus(u, newState) {
      const payload = {
        plan: u.subscription?.plan || 'MENSUAL',
        estado: newState,
        fecha_vencimiento: u.subscription?.fecha_vencimiento,
        max_empresas: u.subscription?.max_empresas || 5,
        max_relojes: u.subscription?.max_relojes || 10
      };
      if (newState === 'ACTIVA') {
        const today = new Date().toISOString().slice(0, 10);
        if (!payload.fecha_vencimiento || payload.fecha_vencimiento < today) {
          const nextMonth = new Date();
          nextMonth.setDate(nextMonth.getDate() + 30);
          payload.fecha_vencimiento = nextMonth.toISOString().slice(0, 10);
        }
      }
      const res = await fetch(`/api/admin/users/${u.id}/subscription`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        emit('toast', `Estado de ${u.nombre} cambiado a ${newState}`);
        await fetchAdminUsers();
      }
    }

    function openApproveModal(u) {
      approvingUser.value = u;
      approveForm.value = {
        plan: u.subscription?.plan || 'MENSUAL',
        dias_vigencia: 30,
        max_relojes: u.subscription?.max_relojes ?? 1,
        max_empresas: u.subscription?.max_empresas ?? 5,
        notas: 'Cuenta aprobada por Administrador'
      };
      isApproveModalOpen.value = true;
    }

    async function confirmApproveUser() {
      if (!approvingUser.value || isApproving.value) return;
      isApproving.value = true;
      try {
        const res = await fetch(`/api/admin/users/${approvingUser.value.id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(approveForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          const mailNote = data.email_sent ? ' y notificada por correo' : '';
          emit('toast', `Cuenta de ${approvingUser.value.nombre} aprobada${mailNote}`);
          isApproveModalOpen.value = false;
          approvingUser.value = null;
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'No se pudo aprobar la cuenta', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al aprobar cuenta', 'error');
      } finally {
        isApproving.value = false;
      }
    }

    async function rejectPendingUser(u) {
      if (!u) return;
      const confirmed = await confirmDialog({
        title: `¿Rechazar solicitud de ${u.nombre}?`,
        message: 'La cuenta permanecerá bloqueada y no podrá iniciar sesión.',
        detail: `${u.email}${u.empresa_solicitada ? ' • ' + u.empresa_solicitada : ''}`,
        variant: 'danger',
        confirmLabel: 'Rechazar Solicitud'
      });
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/admin/users/${u.id}/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ motivo: 'Solicitud rechazada por Administrador' })
        });
        const data = await res.json();
        if (res.ok) {
          emit('toast', `Solicitud de ${u.nombre} rechazada`);
          await fetchAdminUsers();
        } else {
          emit('toast', data.detail || 'No se pudo rechazar la solicitud', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al rechazar solicitud', 'error');
      }
    }

    async function fetchSystemEmailConfig() {
      try {
        const res = await fetch('/api/admin/email/config');
        if (!res.ok) return;
        const data = await res.json();
        const cfg = data.config || {};
        systemEmailConfigured.value = Boolean(cfg.is_configured);
        adminNotificationEmail.value = data.admin_notification_email || '';
        systemEmailForm.value = {
          email_provider: cfg.email_provider || 'SMTP',
          smtp_host: cfg.smtp_host || 'smtp.gmail.com',
          smtp_port: cfg.smtp_port || 587,
          smtp_security: cfg.smtp_security || 'STARTTLS',
          smtp_user: cfg.smtp_user || '',
          smtp_password: cfg.has_password ? '••••••••' : '',
          remitente_nombre: cfg.remitente_nombre || 'ACCESS - Notificaciones',
          remitente_email: cfg.remitente_email || '',
          destinatario_default: cfg.destinatario_default || ''
        };
        if (!systemEmailTestRecipient.value) {
          systemEmailTestRecipient.value = cfg.destinatario_default || data.admin_notification_email || cfg.smtp_user || '';
        }
      } catch (e) {
        console.error(e);
      }
    }

    async function openSystemEmailModal() {
      showSmtpPassword.value = false;
      systemEmailFeedback.value = { type: '', message: '' };
      await fetchSystemEmailConfig();
      isSystemEmailModalOpen.value = true;
    }

    async function saveSystemEmailConfig() {
      if (systemEmailSaving.value) return;
      systemEmailSaving.value = true;
      systemEmailFeedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/admin/email/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(systemEmailForm.value)
        });
        const data = await res.json();
        if (res.ok) {
          systemEmailConfigured.value = Boolean(data.config?.is_configured);
          adminNotificationEmail.value = data.admin_notification_email || '';
          systemEmailFeedback.value = { type: 'success', message: data.message || 'Configuración SMTP guardada correctamente.' };
          emit('toast', data.message || 'Correo del sistema guardado');
        } else {
          systemEmailFeedback.value = { type: 'error', message: data.detail || 'No se pudo guardar la configuración SMTP.' };
          emit('toast', data.detail || 'No se pudo guardar la configuración SMTP', 'error');
        }
      } catch (e) {
        systemEmailFeedback.value = { type: 'error', message: 'Error de red al guardar correo del sistema.' };
        emit('toast', 'Error de red al guardar correo del sistema', 'error');
      } finally {
        systemEmailSaving.value = false;
      }
    }

    async function testSystemEmailConfig() {
      if (systemEmailTesting.value) return;
      systemEmailTesting.value = true;
      systemEmailFeedback.value = { type: '', message: '' };
      try {
        const payload = {
          ...systemEmailForm.value,
          to_email: (systemEmailTestRecipient.value || systemEmailForm.value.destinatario_default || systemEmailForm.value.smtp_user || '').trim()
        };
        const res = await fetch('/api/admin/email/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
          systemEmailFeedback.value = { type: 'success', message: data.message || `¡Correo de prueba enviado con éxito a ${payload.to_email}!` };
          emit('toast', data.message || 'Correo de prueba enviado con éxito');
        } else {
          systemEmailFeedback.value = { type: 'error', message: data.detail || 'Error al enviar correo de prueba.' };
          emit('toast', data.detail || 'Error al enviar correo de prueba', 'error');
        }
      } catch (e) {
        systemEmailFeedback.value = { type: 'error', message: 'Error de red al probar correo del sistema.' };
        emit('toast', 'Error de red al probar correo del sistema', 'error');
      } finally {
        systemEmailTesting.value = false;
      }
    }

    async function openEmailTemplatesTestModal() {
      templateTestFeedback.value = { type: '', message: '' };
      await fetchSystemEmailConfig();
      if (!templateTestRecipient.value) {
        templateTestRecipient.value = systemEmailForm.value.destinatario_default || adminNotificationEmail.value || systemEmailForm.value.smtp_user || '';
      }
      isEmailTemplatesTestModalOpen.value = true;
    }

    async function sendSelectedTemplateTest() {
      if (templateTestSending.value) return;
      const to = (templateTestRecipient.value || '').trim();
      if (!to || !to.includes('@')) {
        templateTestFeedback.value = { type: 'error', message: 'Ingresa un correo destinatario válido.' };
        return;
      }
      templateTestSending.value = true;
      templateTestFeedback.value = { type: '', message: '' };
      try {
        const res = await fetch('/api/admin/email/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            template_type: selectedTemplateType.value,
            to_email: to
          })
        });
        const data = await res.json();
        if (res.ok) {
          templateTestFeedback.value = { type: 'success', message: data.message || `Correo de muestra enviado a ${to}` };
          emit('toast', `Muestra enviada a ${to}`);
        } else {
          templateTestFeedback.value = { type: 'error', message: data.detail || 'No se pudo enviar la muestra.' };
          emit('toast', data.detail || 'No se pudo enviar la muestra', 'error');
        }
      } catch (e) {
        templateTestFeedback.value = { type: 'error', message: 'Error de red al enviar la prueba.' };
      } finally {
        templateTestSending.value = false;
      }
    }

    function openAccountModal() {
      accountFeedback.value = { type: '', message: '' };
      showAccountPasswords.value = false;
      accountForm.value = {
        nombre: props.user?.name || 'Administrador General SaaS',
        email: props.user?.email || '',
        username: props.user?.username || '',
        rol: props.user?.role || 'Gestor de Cuentas y Suscripciones',
        current_password: '',
        new_password: '',
        confirm_password: ''
      };
      isAccountModalOpen.value = true;
    }

    async function saveAccountChanges() {
      if (isSavingAccount.value) return;
      accountFeedback.value = { type: '', message: '' };

      const nombre = (accountForm.value.nombre || '').trim();
      const email = (accountForm.value.email || '').trim();
      const username = (accountForm.value.username || '').trim();
      const newPassword = (accountForm.value.new_password || '').trim();
      const currentPassword = accountForm.value.current_password || '';
      const confirmPassword = (accountForm.value.confirm_password || '').trim();

      if (!nombre || !email || !username) {
        accountFeedback.value = { type: 'error', message: 'Nombre, correo electrónico y usuario son obligatorios.' };
        return;
      }
      if (newPassword) {
        if (!currentPassword) {
          accountFeedback.value = { type: 'error', message: 'Ingresa tu contraseña actual para confirmar el cambio.' };
          return;
        }
        if (newPassword.length < 6) {
          accountFeedback.value = { type: 'error', message: 'La nueva contraseña debe tener al menos 6 caracteres.' };
          return;
        }
        if (newPassword !== confirmPassword) {
          accountFeedback.value = { type: 'error', message: 'La nueva contraseña y su confirmación no coinciden.' };
          return;
        }
      }

      isSavingAccount.value = true;
      try {
        const res = await fetch('/api/auth/me', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nombre,
            email,
            username,
            rol: (accountForm.value.rol || '').trim(),
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword
          })
        });
        const data = await res.json();
        if (res.ok && data.user) {
          emit('update-user', data.user);
          emit('toast', data.message || 'Cuenta de administrador actualizada correctamente.');
          isAccountModalOpen.value = false;
        } else {
          accountFeedback.value = { type: 'error', message: data.detail || 'No se pudo actualizar la cuenta.' };
        }
      } catch (e) {
        accountFeedback.value = { type: 'error', message: 'Error de red al guardar los cambios.' };
      } finally {
        isSavingAccount.value = false;
      }
    }

    onMounted(() => {
      fetchAdminUsers();
      fetchSystemEmailConfig();
    });

    return {
      users,
      kpis,
      searchQuery,
      filterStatus,
      statusFilterOptions,
      hasActiveFilters,
      resetFilters,
      filteredUsers,
      pendingUsers,
      isLoading,
      isCreateModalOpen,
      newUserForm,
      openCreateUserModal,
      saveNewUser,
      isEditModalOpen,
      editingUser,
      showEditPassword,
      editForm,
      openEditSubscription,
      setQuickRenewal,
      saveSubscriptionChanges,
      quickToggleStatus,
      adjustClockQuota,
      deleteUserAccount,
      fetchAdminUsers,
      isApproveModalOpen,
      approvingUser,
      isApproving,
      approveForm,
      openApproveModal,
      confirmApproveUser,
      rejectPendingUser,
      isSystemEmailModalOpen,
      systemEmailConfigured,
      systemEmailSaving,
      systemEmailTesting,
      showSmtpPassword,
      adminNotificationEmail,
      systemEmailTestRecipient,
      systemEmailFeedback,
      systemEmailForm,
      openSystemEmailModal,
      saveSystemEmailConfig,
      testSystemEmailConfig,
      isEmailTemplatesTestModalOpen,
      selectedTemplateType,
      templateTestRecipient,
      templateTestSending,
      templateTestFeedback,
      EMAIL_TEMPLATE_OPTIONS,
      openEmailTemplatesTestModal,
      sendSelectedTemplateTest,
      isAccountModalOpen,
      isSavingAccount,
      showAccountPasswords,
      accountFeedback,
      accountForm,
      openAccountModal,
      saveAccountChanges
    };
  },
  template: `
    <div class="w-full flex-1 flex flex-col space-y-5 animate-in fade-in duration-150">

      <!-- 5 KPIS DE SUSCRIPCIONES Y RELOJES -->
      <div class="grid grid-cols-2 lg:grid-cols-5 gap-4 shrink-0">
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex items-center gap-4">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ kpis.total_usuarios_rh }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Usuarios RH</p>
            <p class="text-[11px] text-charcoal-400">registrados</p>
          </div>
          <i class="ph ph-users-three text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </div>
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex items-center gap-4">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ kpis.suscripciones_activas }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Activas</p>
            <p class="text-[11px] text-charcoal-400">con acceso vigente</p>
          </div>
          <i class="ph ph-check-circle text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </div>
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex items-center gap-4">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ kpis.suscripciones_vencidas }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Vencidas</p>
            <p class="text-[11px] text-charcoal-400">requieren renovación</p>
          </div>
          <i class="ph ph-clock-countdown text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </div>
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex items-center gap-4">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ kpis.suscripciones_suspendidas }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Suspendidas</p>
            <p class="text-[11px] text-charcoal-400">pausadas manualmente</p>
          </div>
          <i class="ph ph-pause-circle text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </div>
        <div class="bg-white rounded-3xl px-6 py-4 border border-charcoal-200 shadow-sm flex items-center gap-4 col-span-2 lg:col-span-1">
          <span class="text-4xl lg:text-5xl font-black text-charcoal-900 tracking-tight leading-none">{{ kpis.total_relojes_activos || 0 }}<span class="text-charcoal-300 text-xl lg:text-2xl font-bold">/{{ kpis.total_relojes_contratados || 0 }}</span></span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-charcoal-900">Relojes Contratados</p>
            <p class="text-[11px] text-charcoal-400">en uso / pagados</p>
          </div>
          <i class="ph ph-fingerprint text-2xl text-charcoal-300 ml-auto shrink-0"></i>
        </div>
      </div>

      <!-- SOLICITUDES PENDIENTES DE APROBACIÓN -->
      <div
        v-if="pendingUsers.length > 0"
        class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden shrink-0">
        <div class="px-6 py-4 border-b border-charcoal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-charcoal-50">
          <div class="flex items-center gap-2.5">
            <span class="w-5 flex items-center justify-center shrink-0"><i class="ph ph-clock-countdown text-lg text-charcoal-400"></i></span>
            <div>
              <div class="flex items-center gap-2">
                <h3 class="text-sm font-semibold text-charcoal-900">Solicitudes pendientes de aprobación</h3>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 mono-code">
                  {{ pendingUsers.length }}
                </span>
              </div>
              <p class="text-[11px] text-charcoal-400 mt-0.5">
                Nuevos usuarios que solicitaron acceso desde el login. Autoriza su cuenta para asignarles plan y habilitar su entrada.
              </p>
            </div>
          </div>
        </div>

        <div class="divide-y divide-charcoal-100">
          <div
            v-for="u in pendingUsers"
            :key="'pending-' + u.id"
            class="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-charcoal-50/50 transition-colors">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                {{ (u.nombre || 'U').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-bold text-sm text-charcoal-900 truncate">{{ u.nombre }}</span>
                  <span
                    v-if="u.empresa_solicitada"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-700 text-[10px] font-semibold">
                    <i class="ph ph-buildings text-xs text-charcoal-400"></i>
                    {{ u.empresa_solicitada }}
                  </span>
                  <span
                    v-if="u.email_verificado"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#18181B] text-white text-[10px] font-semibold">
                    <i class="ph ph-seal-check text-xs text-white"></i>
                    Correo verificado
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-500 text-[10px] font-semibold">
                    <i class="ph ph-envelope-simple text-xs"></i>
                    Sin verificar correo
                  </span>
                </div>
                <div class="text-[11px] text-charcoal-500 mono-code truncate">
                  {{ u.email }} • @{{ u.username }} • {{ u.created_at }}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                @click="rejectPendingUser(u)"
                class="h-9 px-3.5 rounded-2xl bg-white hover:bg-rose-50 border border-charcoal-200 hover:border-rose-200 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs">
                <i class="ph ph-x-circle text-sm"></i>
                <span>Rechazar</span>
              </button>
              <button
                type="button"
                @click="openApproveModal(u)"
                class="h-9 px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs">
                <i class="ph ph-check-circle text-sm"></i>
                <span>Aprobar acceso</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- BARRA DE BÚSQUEDA, FILTRO Y ALTA -->
      <div class="bg-white rounded-3xl p-4 border border-charcoal-200 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shrink-0">
        <div class="relative flex-1 max-w-md">
          <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400"></i>
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Buscar cliente por nombre, correo, usuario o empresa..."
            class="w-full pl-10 pr-4 py-2 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900">
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <HeaderSelect
            v-model="filterStatus"
            :options="statusFilterOptions"
            icon="ph-funnel"
            ariaLabel="Filtrar por estatus de cuenta"
            menuWidth="w-64"
            compact
          />

          <button
            v-if="hasActiveFilters"
            type="button"
            @click="resetFilters"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-charcoal-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors">
            <i class="ph ph-arrow-counter-clockwise text-sm"></i>
            <span>Limpiar</span>
          </button>

          <button
            type="button"
            @click="openAccountModal"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs whitespace-nowrap">
            <i class="ph ph-user-gear text-sm text-charcoal-600"></i>
            <span>Mi Cuenta</span>
          </button>

          <button
            type="button"
            @click="openSystemEmailModal"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs whitespace-nowrap">
            <span class="w-1.5 h-1.5 rounded-full" :class="systemEmailConfigured ? 'bg-emerald-500' : 'bg-rose-500'"></span>
            <i class="ph ph-envelope-simple text-sm text-charcoal-600"></i>
            <span>Correo del Sistema</span>
          </button>

          <button
            type="button"
            @click="openCreateUserModal"
            class="h-9 px-4 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs whitespace-nowrap">
            <i class="ph ph-user-plus text-sm"></i>
            <span>Nuevo Usuario RH</span>
          </button>
        </div>
      </div>

      <!-- TABLA DE CLIENTES RH Y SUSCRIPCIONES -->
      <div class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden flex-1 flex flex-col">
        <div v-if="!filteredUsers.length" class="flex-1 flex flex-col items-center justify-center p-10 text-center min-h-[280px]">
          <i class="ph ph-users-three text-5xl text-charcoal-300 mb-3"></i>
          <p class="text-sm font-bold text-charcoal-800">
            {{ users.length === 0 ? 'Sin clientes RH registrados' : 'No hay clientes que coincidan con el filtro' }}
          </p>
          <p class="text-[11px] text-charcoal-400 mt-1 max-w-sm">
            {{ users.length === 0 ? 'Registra un nuevo usuario RH o autoriza las solicitudes de acceso recibidas desde el login.' : 'Prueba ajustando el texto de búsqueda o el estatus seleccionado.' }}
          </p>
        </div>

        <div v-else class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50">
                <th class="py-3.5 px-6">ID</th>
                <th class="py-3.5 px-4">Cliente / Usuario RH</th>
                <th class="py-3.5 px-4">Plan Contratado</th>
                <th class="py-3.5 px-4">Estatus Suscripción</th>
                <th class="py-3.5 px-4">Corte / Vencimiento</th>
                <th class="py-3.5 px-4">Relojes Contratados</th>
                <th class="py-3.5 px-4">Empresas</th>
                <th class="py-3.5 px-6 text-right">Gestión</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="u in filteredUsers" :key="u.id" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-4 px-6 mono-code font-bold text-charcoal-500">#{{ u.id }}</td>
                <td class="py-4 px-4">
                  <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                      {{ (u.nombre || 'U').slice(0, 2).toUpperCase() }}
                    </div>
                    <div>
                      <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-bold text-charcoal-900 text-sm">{{ u.nombre }}</span>
                        <span
                          v-if="u.estado_aprobacion === 'PENDIENTE'"
                          class="px-2 py-0.5 rounded-full bg-charcoal-100 text-[10px] font-bold text-charcoal-700">
                          Pendiente de aprobación
                        </span>
                        <span
                          v-else-if="u.estado_aprobacion === 'RECHAZADO'"
                          class="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-600">
                          Rechazada
                        </span>
                        <span
                          v-else-if="!u.activo"
                          class="text-[11px] font-semibold text-rose-600">
                          Cuenta bloqueada
                        </span>
                      </div>
                      <div class="text-[11px] text-charcoal-500 mono-code">
                        {{ u.email }} • @{{ u.username }}
                        <span v-if="u.empresa_solicitada" class="text-charcoal-400">• {{ u.empresa_solicitada }}</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td class="py-4 px-4">
                  <span class="mono-code text-[11px] font-semibold text-charcoal-600">
                    {{ u.subscription?.plan || 'MENSUAL' }}
                  </span>
                </td>
                <td class="py-4 px-4">
                  <span
                    v-if="u.estado_aprobacion === 'PENDIENTE'"
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-700">
                    <span class="w-1.5 h-1.5 rounded-full bg-charcoal-400"></span>
                    PENDIENTE
                  </span>
                  <span
                    v-else-if="u.estado_aprobacion === 'RECHAZADO'"
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600">
                    <span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    RECHAZADA
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold"
                    :class="u.subscription?.is_active ? 'text-charcoal-900' : (u.subscription?.estado === 'SUSPENDIDA' ? 'text-charcoal-500' : 'text-rose-600')">
                    <span class="w-1.5 h-1.5 rounded-full" :class="u.subscription?.is_active ? 'bg-emerald-500' : (u.subscription?.estado === 'SUSPENDIDA' ? 'bg-charcoal-300' : 'bg-rose-500')"></span>
                    {{ u.subscription?.estado || 'VENCIDA' }}
                  </span>
                </td>
                <td class="py-4 px-4">
                  <div class="mono-code font-bold text-charcoal-900">{{ u.subscription?.fecha_vencimiento }}</div>
                  <div class="text-[11px]" :class="u.subscription?.is_active ? 'text-charcoal-400 font-medium' : 'text-rose-600 font-semibold'">
                    {{ u.subscription?.is_active ? (u.subscription.dias_restantes + ' días restantes') : 'Acceso bloqueado' }}
                  </div>
                </td>
                <td class="py-4 px-4">
                  <div class="flex items-center gap-2">
                    <span
                      class="mono-code text-[11px] font-semibold"
                      :class="(u.relojes_vinculados_count || 0) >= (u.subscription?.max_relojes ?? 1) ? 'text-charcoal-900' : 'text-charcoal-500'">
                      {{ u.relojes_vinculados_count || 0 }} / {{ u.subscription?.max_relojes ?? 1 }} relojes
                    </span>
                    <div class="inline-flex items-center rounded-lg border border-charcoal-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        @click="adjustClockQuota(u, -1)"
                        title="Quitar 1 licencia de reloj"
                        class="w-6 h-6 flex items-center justify-center text-charcoal-700 hover:bg-charcoal-100 font-bold cursor-pointer">
                        -
                      </button>
                      <button
                        type="button"
                        @click="adjustClockQuota(u, 1)"
                        title="Asignar +1 licencia de reloj"
                        class="w-6 h-6 flex items-center justify-center text-charcoal-700 hover:bg-charcoal-100 font-bold border-l border-charcoal-200 cursor-pointer">
                        +
                      </button>
                    </div>
                  </div>
                </td>
                <td class="py-4 px-4">
                  <span class="mono-code text-xs text-charcoal-700 font-semibold">
                    {{ u.empresas_vinculadas_count }} / {{ u.subscription?.max_empresas ?? 5 }}
                  </span>
                  <div class="text-[10px] text-charcoal-400">Datos internos ocultos</div>
                </td>
                <td class="py-4 px-6 text-right whitespace-nowrap"><div class="inline-flex items-center justify-end gap-1.5">
                  <template v-if="u.estado_aprobacion === 'PENDIENTE'">
                    <button
                      type="button"
                      @click="openApproveModal(u)"
                      class="h-8 px-3 rounded-2xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs">
                      <i class="ph ph-check-circle"></i> Aprobar
                    </button>
                    <button
                      type="button"
                      @click="rejectPendingUser(u)"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-x-circle"></i> Rechazar
                    </button>
                  </template>
                  <template v-else>
                    <button
                      v-if="!u.subscription?.is_active"
                      type="button"
                      @click="quickToggleStatus(u, 'ACTIVA')"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-check-circle"></i> Activar (+30d)
                    </button>
                    <button
                      v-else
                      type="button"
                      @click="quickToggleStatus(u, 'SUSPENDIDA')"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-pause-circle"></i> Suspender
                    </button>
                  </template>
                  <button
                    type="button"
                    @click="openEditSubscription(u)"
                    class="h-8 px-3.5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs">
                    <i class="ph ph-sliders-horizontal"></i> Moderar
                  </button>
                </div></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- MODAL: CREAR NUEVO USUARIO RH + SUSCRIPCIÓN -->
      <ModalBase
        v-if="isCreateModalOpen"
        title="Registrar Nuevo Cliente RH"
        subtitle="Configura las credenciales iniciales, plan de suscripción y cupo contratado."
        confirmLabel="Crear Cuenta y Activar"
        size="xl"
        @close="isCreateModalOpen = false"
        @confirm="saveNewUser">
        <div class="space-y-4 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Nombre Completo</label>
              <input v-model="newUserForm.nombre" type="text" placeholder="Ej: Laura Méndez"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Correo Electrónico (Login)</label>
              <input v-model="newUserForm.email" type="email" placeholder="laura@empresa.com"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Contraseña Inicial</label>
              <input v-model="newUserForm.password" type="text"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Puesto / Descripción</label>
              <input v-model="newUserForm.rol" type="text"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Plan</label>
              <select v-model="newUserForm.plan" class="w-full px-3 py-2.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                <option value="MENSUAL">MENSUAL</option>
                <option value="ANUAL ENTERPRISE">ANUAL ENTERPRISE</option>
                <option value="PRUEBA">PRUEBA (TRIAL)</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Días Vigencia</label>
              <input v-model.number="newUserForm.dias_vigencia" type="number" min="1"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Relojes Contratados</label>
              <input v-model.number="newUserForm.max_relojes" type="number" min="0"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Máx. Empresas</label>
              <input v-model.number="newUserForm.max_empresas" type="number" min="1"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: MODERAR CUENTA Y SUSCRIPCIÓN DE USUARIO RH -->
      <ModalBase
        v-if="isEditModalOpen && editingUser"
        title="Moderar Cuenta y Suscripción"
        :subtitle="'Gestión de acceso, plan y licencias — Cliente #' + editingUser.id"
        confirmLabel="Guardar Cambios"
        size="wide"
        @close="isEditModalOpen = false"
        @confirm="saveSubscriptionChanges">

        <template #footer-left>
          <button
            type="button"
            @click="deleteUserAccount(editingUser)"
            class="h-9 px-4 rounded-2xl text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
            <i class="ph ph-trash text-sm"></i>
            <span>Eliminar Cuenta</span>
          </button>
        </template>

        <div class="space-y-5 text-xs">
          <!-- Ficha del Cliente RH (alineada al estilo de ficha de Reportes / Configuración) -->
          <div class="p-4 rounded-2xl bg-charcoal-50/70 border border-charcoal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start sm:items-center gap-3 min-w-0">
              <div class="w-9 h-9 rounded-full bg-[#18181B] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {{ (editingUser.nombre || 'U').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0 space-y-0.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-sm text-charcoal-900 truncate">{{ editingUser.nombre }}</span>
                  <span class="mono-code text-[11px] font-bold text-charcoal-500">#{{ editingUser.id }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-charcoal-500 mono-code break-all">
                  <span>{{ editingUser.email }}</span>
                  <span>• @{{ editingUser.username }}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              @click="editForm.activo = !editForm.activo"
              class="px-3.5 py-2 rounded-xl border text-[11px] font-bold inline-flex items-center gap-2 shrink-0 self-start sm:self-center shadow-2xs cursor-pointer transition-colors"
              :class="editForm.activo
                ? 'bg-white border-charcoal-200 text-charcoal-900 hover:bg-charcoal-50'
                : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'">
              <span class="w-2 h-2 rounded-full" :class="editForm.activo ? 'bg-emerald-500' : 'bg-rose-500'"></span>
              <span>{{ editForm.activo ? 'Acceso habilitado' : 'Cuenta bloqueada' }}</span>
              <i class="ph ph-arrows-left-right text-charcoal-400"></i>
            </button>
          </div>

          <!-- Distribución fluida en columnas lado a lado en escritorio -->
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-stretch">

            <!-- Columna 1: Datos de la Cuenta -->
            <div class="p-4 sm:p-5 rounded-2xl bg-white border border-charcoal-200 space-y-3.5 flex flex-col min-w-0">
              <div class="flex items-center gap-2 pb-2 border-b border-charcoal-100">
                <i class="ph ph-user-circle text-base text-charcoal-400 shrink-0"></i>
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400">
                  Datos del Cliente RH
                </span>
              </div>

              <div class="space-y-3 flex-1">
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Nombre Completo</label>
                  <input v-model="editForm.nombre" type="text"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Correo Electrónico</label>
                  <input v-model="editForm.email" type="email"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Usuario (Username)</label>
                  <input v-model="editForm.username" type="text"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Puesto / Cargo</label>
                  <input v-model="editForm.rol" type="text"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
              </div>
            </div>

            <!-- Columna 2: Suscripción, Vigencia y Notas -->
            <div class="p-4 sm:p-5 rounded-2xl bg-white border border-charcoal-200 space-y-3.5 flex flex-col min-w-0">
              <div class="flex items-center gap-2 pb-2 border-b border-charcoal-100">
                <i class="ph ph-credit-card text-base text-charcoal-400 shrink-0"></i>
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400">
                  Suscripción y Vigencia
                </span>
              </div>

              <div class="space-y-3 flex-1">
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Plan de Suscripción</label>
                  <select v-model="editForm.plan" class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                    <option value="MENSUAL">MENSUAL</option>
                    <option value="ANUAL ENTERPRISE">ANUAL ENTERPRISE</option>
                    <option value="PRUEBA">PRUEBA (TRIAL)</option>
                  </select>
                </div>
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Estatus de Suscripción</label>
                  <select v-model="editForm.estado" class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                    <option value="ACTIVA">ACTIVA (Acceso Permitido)</option>
                    <option value="SUSPENDIDA">SUSPENDIDA (Acceso Pausado)</option>
                    <option value="VENCIDA">VENCIDA (Requiere Pago)</option>
                  </select>
                </div>
                <div>
                  <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                    <label class="font-bold text-charcoal-800">Fecha de Vencimiento</label>
                    <div class="flex items-center gap-1">
                      <button type="button" @click="setQuickRenewal(30)" class="px-2 py-0.5 rounded-md bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 font-bold text-[10px] border border-charcoal-200 cursor-pointer transition-colors">+30d</button>
                      <button type="button" @click="setQuickRenewal(365)" class="px-2 py-0.5 rounded-md bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 font-bold text-[10px] border border-charcoal-200 cursor-pointer transition-colors">+1 año</button>
                    </div>
                  </div>
                  <input v-model="editForm.fecha_vencimiento" type="date"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
                <div>
                  <label class="block font-bold text-charcoal-800 mb-1">Notas Administrativas</label>
                  <input v-model="editForm.notas" type="text" placeholder="Ej: Factura #402 pagada"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                </div>
              </div>
            </div>

            <!-- Columna 3: Capacidad, Cupo de Relojes/Empresas y Seguridad -->
            <div class="md:col-span-2 xl:col-span-1 flex flex-col gap-4 min-w-0">
              <div class="p-4 sm:p-5 rounded-2xl bg-offwhite border border-charcoal-200 space-y-3.5 flex-1">
                <div class="flex items-center gap-2 pb-2 border-b border-charcoal-200/70">
                  <i class="ph ph-fingerprint text-base text-charcoal-400 shrink-0"></i>
                  <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400">
                    Licencias y Cupo
                  </span>
                </div>

                <div class="space-y-2.5">
                  <div>
                    <span class="font-bold text-charcoal-900 block">Relojes Checadores Contratados</span>
                    <span class="text-[11px] text-charcoal-500">
                      Uso actual: <b class="mono-code text-charcoal-800">{{ editingUser.relojes_vinculados_count || 0 }} / {{ editForm.max_relojes ?? 0 }}</b> reloj(es) vinculado(s)
                    </span>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5">
                    <button v-for="q in [1, 3, 5, 10]" :key="q" type="button" @click="editForm.max_relojes = q"
                      class="px-2.5 py-1 rounded-xl border text-[11px] font-bold mono-code cursor-pointer transition-colors"
                      :class="Number(editForm.max_relojes) === q ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white text-charcoal-700 border-charcoal-200 hover:bg-charcoal-100'">
                      {{ q }}
                    </button>
                    <button type="button" @click="editForm.max_relojes = Number(editForm.max_relojes || 0) + 1"
                      class="px-2.5 py-1 rounded-xl bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-900 text-[11px] font-bold mono-code cursor-pointer transition-colors">
                      +1
                    </button>
                  </div>
                </div>

                <div class="w-full h-1.5 rounded-full bg-charcoal-200 overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    :class="(editingUser.relojes_vinculados_count || 0) >= Number(editForm.max_relojes || 0) ? 'bg-rose-500' : 'bg-[#18181B]'"
                    :style="{ width: (Number(editForm.max_relojes) > 0 ? Math.min(100, Math.round(((editingUser.relojes_vinculados_count || 0) / Number(editForm.max_relojes)) * 100)) : 100) + '%' }">
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3 pt-1">
                  <div class="min-w-0">
                    <label class="block font-bold text-charcoal-800 mb-1">Capacidad de Relojes</label>
                    <input v-model.number="editForm.max_relojes" type="number" min="0"
                      class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                  </div>
                  <div class="min-w-0">
                    <label class="block font-bold text-charcoal-800 mb-1">Límite de Empresas</label>
                    <input v-model.number="editForm.max_empresas" type="number" min="1"
                      class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                  </div>
                </div>
              </div>

              <!-- Seguridad: Restablecer Contraseña -->
              <div class="p-4 sm:p-5 rounded-2xl bg-white border border-charcoal-200 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <div class="flex items-center gap-1.5">
                    <i class="ph ph-lock-key text-sm text-charcoal-400 shrink-0"></i>
                    <label class="font-bold text-charcoal-800">Restablecer Contraseña (Opcional)</label>
                  </div>
                  <button type="button" @click="showEditPassword = !showEditPassword" class="text-[10px] text-charcoal-600 hover:text-charcoal-900 font-semibold cursor-pointer">
                    {{ showEditPassword ? 'Ocultar' : 'Mostrar' }}
                  </button>
                </div>
                <input v-model="editForm.new_password" :type="showEditPassword ? 'text' : 'password'" placeholder="Dejar vacío para no cambiar"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>
            </div>

          </div>
        </div>
      </ModalBase>

      <!-- MODAL: APROBAR SOLICITUD DE REGISTRO -->
      <ModalBase
        v-if="isApproveModalOpen && approvingUser"
        title="Autorizar Acceso de Nuevo Cliente"
        :subtitle="approvingUser.nombre + ' (' + approvingUser.email + ')'"
        :confirmLabel="isApproving ? 'Aprobando...' : 'Aprobar y Notificar'"
        :confirmDisabled="isApproving"
        size="lg"
        @close="isApproveModalOpen = false"
        @confirm="confirmApproveUser">
        <div class="space-y-4 text-xs">
          <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 flex items-center gap-3">
            <div class="w-9 h-9 rounded-full bg-[#18181B] text-white flex items-center justify-center text-xs font-bold shrink-0">
              {{ (approvingUser.nombre || 'U').slice(0, 2).toUpperCase() }}
            </div>
            <div class="min-w-0">
              <div class="font-bold text-charcoal-900 text-sm truncate">{{ approvingUser.nombre }}</div>
              <div class="text-[11px] text-charcoal-500 mono-code truncate">
                {{ approvingUser.email }}
                <span v-if="approvingUser.empresa_solicitada"> • {{ approvingUser.empresa_solicitada }}</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Plan</label>
              <select v-model="approveForm.plan" class="w-full px-3 py-2.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                <option value="MENSUAL">MENSUAL</option>
                <option value="ANUAL ENTERPRISE">ANUAL ENTERPRISE</option>
                <option value="PRUEBA">PRUEBA (TRIAL)</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Días Vigencia</label>
              <input v-model.number="approveForm.dias_vigencia" type="number" min="1"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Relojes</label>
              <input v-model.number="approveForm.max_relojes" type="number" min="0"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Empresas</label>
              <input v-model.number="approveForm.max_empresas" type="number" min="1"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div>
            <label class="block font-bold text-charcoal-800 mb-1">Notas de autorización</label>
            <input v-model="approveForm.notas" type="text" placeholder="Ej: Cuenta autorizada por administración"
              class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: CONFIGURACIÓN DE CORREO DEL SISTEMA (SMTP GLOBAL) -->
      <ModalBase
        v-if="isSystemEmailModalOpen"
        title="Correo del Sistema (SMTP)"
        subtitle="Servidor global para envío de códigos de recuperación (6 dígitos) y avisos de aprobación."
        :confirmLabel="systemEmailSaving ? 'Guardando...' : 'Guardar Configuración'"
        :confirmDisabled="systemEmailSaving"
        size="xl"
        @close="isSystemEmailModalOpen = false"
        @confirm="saveSystemEmailConfig">

        <template #footer-left>
          <button
            type="button"
            @click="testSystemEmailConfig"
            :disabled="systemEmailTesting"
            class="h-9 px-4 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-charcoal-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-xs disabled:opacity-60">
            <i class="ph ph-paper-plane-tilt text-sm"></i>
            <span>{{ systemEmailTesting ? 'Enviando prueba...' : 'Enviar Prueba' }}</span>
          </button>
        </template>

        <div class="space-y-4 text-xs">
          <div class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 flex items-center justify-between gap-3">
            <div class="flex items-center gap-2.5">
              <span class="w-2 h-2 rounded-full" :class="systemEmailConfigured ? 'bg-emerald-500' : 'bg-rose-500'"></span>
              <span class="font-semibold text-charcoal-800">
                {{ systemEmailConfigured ? 'Servicio de correo del sistema activo' : 'Falta configurar proveedor de correo para envío automático' }}
              </span>
            </div>
            <span v-if="adminNotificationEmail" class="text-[11px] text-charcoal-500 mono-code">
              Avisos a: <b class="text-charcoal-800">{{ adminNotificationEmail }}</b>
            </span>
          </div>

          <!-- Selector de Proveedor de Correo -->
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Método de Envío</label>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                @click="systemEmailForm.email_provider = 'BREVO'; if (systemEmailForm.smtp_password === '••••••••') systemEmailForm.smtp_password = '';"
                class="p-2.5 rounded-xl border text-left transition-all cursor-pointer"
                :class="systemEmailForm.email_provider === 'BREVO' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                <div class="font-bold flex items-center justify-between">
                  <span>Brevo API (HTTPS)</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded-full font-semibold" :class="systemEmailForm.email_provider === 'BREVO' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'">Gratis</span>
                </div>
                <div class="text-[10px] mt-0.5" :class="systemEmailForm.email_provider === 'BREVO' ? 'text-charcoal-300' : 'text-charcoal-500'">300/día de por vida · Ideal Railway</div>
              </button>
              <button
                type="button"
                @click="systemEmailForm.email_provider = 'RESEND'; if (systemEmailForm.smtp_password === '••••••••') systemEmailForm.smtp_password = '';"
                class="p-2.5 rounded-xl border text-left transition-all cursor-pointer"
                :class="systemEmailForm.email_provider === 'RESEND' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                <div class="font-bold flex items-center justify-between">
                  <span>Resend API (HTTPS)</span>
                  <span class="text-[9px] px-1.5 py-0.5 rounded-full font-semibold" :class="systemEmailForm.email_provider === 'RESEND' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-700'">Gratis</span>
                </div>
                <div class="text-[10px] mt-0.5" :class="systemEmailForm.email_provider === 'RESEND' ? 'text-charcoal-300' : 'text-charcoal-500'">3,000/mes de por vida · HTTPS 443</div>
              </button>
              <button
                type="button"
                @click="systemEmailForm.email_provider = 'SMTP'"
                class="p-2.5 rounded-xl border text-left transition-all cursor-pointer"
                :class="systemEmailForm.email_provider === 'SMTP' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                <div class="font-bold">SMTP Tradicional</div>
                <div class="text-[10px] mt-0.5" :class="systemEmailForm.email_provider === 'SMTP' ? 'text-charcoal-300' : 'text-charcoal-500'">Local / Railway Pro (587/465)</div>
              </button>
            </div>
          </div>

          <div v-if="systemEmailForm.email_provider === 'BREVO'" class="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 text-[11px] text-charcoal-600 leading-relaxed">
            <b class="text-charcoal-900">Cómo usar Brevo gratis de por vida (sin tarjeta ni dominio propio):</b>
            1) Crea tu cuenta gratis en <span class="mono-code font-semibold text-charcoal-800">brevo.com</span>.
            2) Ve a <i>SMTP &amp; API → pestaña <b>API Keys</b></i> (no uses el usuario de SMTP), genera una clave (<span class="mono-code">xkeysib-...</span>) y pégala en <b>API Key</b>.
            3) En <b>Correo Remitente Verificado</b> pon tu correo real verificado en Brevo (ej. <span class="mono-code">angggggjfm@gmail.com</span>), no <span class="mono-code">@smtp-brevo.com</span>.
          </div>

          <div v-else-if="systemEmailForm.email_provider === 'RESEND'" class="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 text-[11px] text-charcoal-600 leading-relaxed">
            <b class="text-charcoal-900">Cómo usar Resend gratis de por vida:</b>
            Crea tu cuenta en <span class="mono-code font-semibold text-charcoal-800">resend.com</span>, genera una <b>API Key</b> y verifica tu dominio remitente.
          </div>

          <div v-if="systemEmailForm.email_provider === 'SMTP'" class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Servidor SMTP (Host)</label>
              <input v-model="systemEmailForm.smtp_host" type="text" placeholder="smtp.gmail.com"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Puerto</label>
              <input v-model.number="systemEmailForm.smtp_port" type="number" placeholder="587"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Seguridad</label>
              <select v-model="systemEmailForm.smtp_security" class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                <option value="STARTTLS">STARTTLS (587)</option>
                <option value="SSL/TLS">SSL/TLS (465)</option>
                <option value="NONE">Sin cifrado</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">
                {{ systemEmailForm.email_provider === 'SMTP' ? 'Usuario / Correo Remitente' : 'Correo Remitente Verificado' }}
              </label>
              <input v-model="systemEmailForm.smtp_user" type="text" inputmode="email" name="system_sender_email" autocomplete="off"
                placeholder="angggggjfm@gmail.com"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="font-bold text-charcoal-800">
                  {{ systemEmailForm.email_provider === 'SMTP' ? 'Contraseña de Aplicación' : 'API Key (' + systemEmailForm.email_provider + ')' }}
                </label>
                <button type="button" @click="showSmtpPassword = !showSmtpPassword" class="text-[10px] text-charcoal-500 hover:text-charcoal-900 font-semibold cursor-pointer">
                  {{ showSmtpPassword ? 'Ocultar' : 'Mostrar' }}
                </button>
              </div>
              <input v-model="systemEmailForm.smtp_password" :type="showSmtpPassword ? 'text' : 'password'"
                name="system_email_secret" autocomplete="one-time-code" data-lpignore="true" data-1p-ignore="true"
                :placeholder="systemEmailForm.email_provider === 'BREVO' ? 'xkeysib-...' : (systemEmailForm.email_provider === 'RESEND' ? 're_...' : 'Contraseña SMTP o App Password')"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Nombre del Remitente</label>
              <input v-model="systemEmailForm.remitente_nombre" type="text" placeholder="ACCESS - Notificaciones"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Correo del Administrador (Avisos de Registro)</label>
              <input v-model="systemEmailForm.destinatario_default" type="email" placeholder="tu_correo@gmail.com"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <!-- Probar envío de correo -->
          <div class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 space-y-2.5">
            <label class="block font-bold text-charcoal-800">Probar envío de correo</label>
            <div class="flex flex-col sm:flex-row gap-2.5">
              <input
                v-model="systemEmailTestRecipient"
                type="email"
                placeholder="Destinatario de prueba (ej. tu_correo@gmail.com)"
                class="flex-1 px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              <button
                type="button"
                @click="testSystemEmailConfig"
                :disabled="systemEmailTesting"
                class="h-10 px-5 rounded-2xl bg-white hover:bg-charcoal-50 border border-charcoal-200 hover:border-charcoal-300 text-charcoal-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs disabled:opacity-60 shrink-0">
                <i class="ph ph-paper-plane-tilt text-sm"></i>
                <span>{{ systemEmailTesting ? 'Enviando prueba...' : 'Enviar Correo de Prueba' }}</span>
              </button>
            </div>
          </div>

          <div
            v-if="systemEmailFeedback.message"
            class="p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2.5"
            :class="systemEmailFeedback.type === 'success'
              ? 'bg-offwhite border-charcoal-200 text-charcoal-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'">
            <i :class="['ph text-base shrink-0', systemEmailFeedback.type === 'success' ? 'ph-check-circle text-charcoal-700' : 'ph-warning-circle text-rose-600']"></i>
            <span>{{ systemEmailFeedback.message }}</span>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: PRUEBAS DE PLANTILLAS DE CORREO -->
      <ModalBase
        v-if="isEmailTemplatesTestModalOpen"
        title="Pruebas de Correo"
        subtitle="Elige la plantilla HTML que deseas enviar como muestra a tu bandeja de entrada."
        :confirmLabel="templateTestSending ? 'Enviando...' : 'Enviar Prueba'"
        :confirmDisabled="templateTestSending"
        size="lg"
        @close="isEmailTemplatesTestModalOpen = false"
        @confirm="sendSelectedTemplateTest">
        <div class="space-y-4 text-xs">
          <div>
            <label class="block font-bold text-charcoal-800 mb-2">Tipo de plantilla</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                v-for="tpl in EMAIL_TEMPLATE_OPTIONS"
                :key="tpl.id"
                type="button"
                @click="selectedTemplateType = tpl.id"
                class="p-3 rounded-2xl border text-left flex items-start gap-3 transition-all cursor-pointer"
                :class="selectedTemplateType === tpl.id
                  ? 'bg-[#18181B] text-white border-[#18181B] shadow-xs'
                  : 'bg-white hover:bg-charcoal-50 text-charcoal-800 border-charcoal-200'">
                <i
                  :class="['ph', tpl.icon, 'text-lg shrink-0 mt-0.5', selectedTemplateType === tpl.id ? 'text-white' : 'text-charcoal-500']"></i>
                <div class="min-w-0">
                  <div class="font-bold leading-tight">{{ tpl.label }}</div>
                  <div
                    class="text-[11px] mt-0.5 leading-snug"
                    :class="selectedTemplateType === tpl.id ? 'text-charcoal-300' : 'text-charcoal-500'">
                    {{ tpl.desc }}
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div>
            <label class="block font-bold text-charcoal-800 mb-1">Correo destinatario</label>
            <input
              v-model="templateTestRecipient"
              type="email"
              placeholder="tu_correo@gmail.com"
              class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>

          <div
            v-if="templateTestFeedback.message"
            class="p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2.5"
            :class="templateTestFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'">
            <i :class="['ph text-base shrink-0', templateTestFeedback.type === 'success' ? 'ph-check-circle text-emerald-600' : 'ph-warning-circle text-rose-600']"></i>
            <span>{{ templateTestFeedback.message }}</span>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: MI CUENTA DE ADMINISTRADOR SAAS -->
      <ModalBase
        v-if="isAccountModalOpen"
        title="Mi Cuenta de Administrador"
        subtitle="Actualiza tu nombre, correo, usuario y contraseña de acceso al panel."
        :confirmLabel="isSavingAccount ? 'Guardando...' : 'Guardar Cambios'"
        :confirmDisabled="isSavingAccount"
        size="lg"
        @close="isAccountModalOpen = false"
        @confirm="saveAccountChanges">
        <div class="space-y-4 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Nombre completo</label>
              <input
                v-model="accountForm.nombre"
                type="text"
                placeholder="Administrador General SaaS"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Puesto / Rol</label>
              <input
                v-model="accountForm.rol"
                type="text"
                placeholder="Gestor de Cuentas y Suscripciones"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Correo electrónico</label>
              <input
                v-model="accountForm.email"
                type="email"
                placeholder="angggggjfm@gmail.com"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Usuario</label>
              <input
                v-model="accountForm.username"
                type="text"
                placeholder="angggjfm.quodo"
                class="w-full px-3.5 py-2.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>

          <div class="p-4 rounded-2xl bg-charcoal-50 border border-charcoal-200 space-y-3">
            <div class="flex items-center justify-between">
              <div>
                <h4 class="text-xs font-bold text-charcoal-900">Cambiar Contraseña</h4>
                <p class="text-[11px] text-charcoal-500">Déjalo en blanco si deseas conservar tu contraseña actual.</p>
              </div>
              <button
                type="button"
                @click="showAccountPasswords = !showAccountPasswords"
                class="text-[11px] font-semibold text-charcoal-600 hover:text-charcoal-900 inline-flex items-center gap-1 cursor-pointer">
                <i :class="['ph', showAccountPasswords ? 'ph-eye-slash' : 'ph-eye', 'text-sm']"></i>
                <span>{{ showAccountPasswords ? 'Ocultar' : 'Mostrar' }}</span>
              </button>
            </div>

            <div>
              <label class="block font-bold text-charcoal-700 mb-1">Contraseña actual</label>
              <input
                v-model="accountForm.current_password"
                :type="showAccountPasswords ? 'text' : 'password'"
                placeholder="••••••••"
                autocomplete="current-password"
                class="w-full px-3.5 py-2 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-charcoal-700 mb-1">Nueva contraseña (mín. 6 caracteres)</label>
                <input
                  v-model="accountForm.new_password"
                  :type="showAccountPasswords ? 'text' : 'password'"
                  placeholder="Nueva contraseña segura"
                  autocomplete="new-password"
                  class="w-full px-3.5 py-2 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>
              <div>
                <label class="block font-bold text-charcoal-700 mb-1">Confirmar nueva contraseña</label>
                <input
                  v-model="accountForm.confirm_password"
                  :type="showAccountPasswords ? 'text' : 'password'"
                  placeholder="Repite la nueva contraseña"
                  autocomplete="new-password"
                  class="w-full px-3.5 py-2 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
              </div>
            </div>
          </div>

          <div
            v-if="accountFeedback.message"
            class="p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2.5"
            :class="accountFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'">
            <i :class="['ph text-base shrink-0', accountFeedback.type === 'success' ? 'ph-check-circle text-emerald-600' : 'ph-warning-circle text-rose-600']"></i>
            <span>{{ accountFeedback.message }}</span>
          </div>
        </div>
      </ModalBase>

    </div>
  `
};
