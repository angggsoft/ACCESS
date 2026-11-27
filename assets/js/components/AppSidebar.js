// Component: AppSidebar
// Collapsible navigation sidebar with ACCESS modules, Multi-Tenant shortcuts and Role separation

import GooeyTooltip from './GooeyTooltip.js';

export const MODULES_NAV = [
  { 
    id: 'inicio', 
    title: 'Inicio', 
    shortLabel: 'Inicio', 
    description: 'Resumen ejecutivo, indicadores del periodo y accesos rápidos.',
    icon: 'ph-house',
    actions: [
      { id: 'send_period_email_home', label: 'Enviar Reporte del Periodo', subtitle: 'Enviar resumen automático por correo según periodo activo', icon: 'ph-paper-plane-tilt', type: 'home-send-email' },
      { id: 'open_companies_home', label: 'Cambiar Empresa / Sucursal', subtitle: 'Alternar entre tus empresas y sedes', icon: 'ph-buildings', type: 'modal-companies' },
      { id: 'invite_totp_home', label: 'Invitar RH (Clave 5 min)', subtitle: 'Compartir código y clave dinámica TOTP', icon: 'ph-key', type: 'modal-invite' },
      { id: 'refresh_home', label: 'Actualizar Datos', subtitle: 'Refrescar checadas y estado del reloj', icon: 'ph-arrows-clockwise', type: 'refresh' }
    ]
  },
  { 
    id: 'monitor', 
    title: 'Monitor de Checadas en Vivo', 
    shortLabel: 'Monitor en Vivo', 
    description: 'Visualiza entradas y salidas en tiempo real y exporta bitácoras.',
    icon: 'ph-broadcast',
    actions: [
      { id: 'refresh_mon', label: 'Actualizar Monitor', subtitle: 'Consultar últimas checadas recibidas', icon: 'ph-arrows-clockwise', type: 'refresh' },
      { id: 'export_csv', label: 'Exportar Bitácora (CSV)', subtitle: 'Descargar registros de la sucursal', icon: 'ph-download-simple', type: 'export-csv' }
    ]
  },
  { 
    id: 'relojes', 
    title: 'Relojes Checadores', 
    shortLabel: 'Relojes Checadores', 
    description: 'Administra los relojes checadores de cada sucursal y revisa sus últimos envíos.',
    icon: 'ph-fingerprint',
    actions: [
      { id: 'add_clock', label: 'Registrar Reloj en Sucursal', subtitle: 'Vincular un nuevo reloj checador en la sucursal activa', icon: 'ph-plus-circle', type: 'modal-clock' },
      { id: 'refresh_dev', label: 'Actualizar Estado', subtitle: 'Consultar el último envío recibido de cada reloj', icon: 'ph-arrows-clockwise', type: 'refresh' }
    ]
  },
  { 
    id: 'empleados', 
    title: 'Plantilla de Empleados', 
    shortLabel: 'Empleados y Biometría', 
    description: 'Consulta colaboradores sincronizados, biometría y áreas asignadas.',
    icon: 'ph-users-three',
    actions: [
      { id: 'refresh_emp', label: 'Actualizar Plantilla', subtitle: 'Sincronizar empleados detectados en reloj', icon: 'ph-arrows-clockwise', type: 'refresh' }
    ]
  },
  { 
    id: 'areas', 
    title: 'Empresa, Sucursales y Áreas', 
    shortLabel: 'Empresa y Áreas', 
    description: 'Configura empresas, sedes, departamentos, horarios y equipo RH.',
    icon: 'ph-buildings',
    actions: [
      { id: 'new_area', label: 'Nueva Área / Turno', subtitle: 'Crear departamento, horario y días laborales', icon: 'ph-plus-circle', type: 'modal-area' },
      { id: 'new_comp', label: 'Crear Nueva Empresa', subtitle: 'Registrar razón social y sucursal matriz', icon: 'ph-buildings', type: 'empresa-nueva' },
      { id: 'invite_rh', label: 'Equipo y Código de Acceso', subtitle: 'Unirse a empresa, generar código o gestionar miembros', icon: 'ph-users-three', type: 'modal-invite' }
    ]
  },
  { 
    id: 'reportes', 
    title: 'Reportes', 
    shortLabel: 'Reportes', 
    description: 'Genera pre-nómina, análisis de asistencia y envíos por correo.',
    icon: 'ph-chart-bar',
    actions: [
      { id: 'send_report_email', label: 'Enviar Reporte por Correo', subtitle: 'Despachar reporte actual vía SMTP', icon: 'ph-paper-plane-tilt', type: 'report-send-email' },
      { id: 'export_payroll', label: 'Descargar Reporte (CSV)', subtitle: 'Exportar vista actual a archivo CSV', icon: 'ph-file-csv', type: 'export-csv' },
      { id: 'export_contpaqi', label: 'Exportar CONTPAQi (.txt)', subtitle: 'Generar layout de incidencias para nómina', icon: 'ph-file-txt', type: 'report-export-contpaqi' },
      { id: 'smtp_config', label: 'Configurar Correo (SMTP)', subtitle: 'Ajustar servidor y contraseña de aplicación', icon: 'ph-gear', type: 'report-smtp-config' }
    ]
  },
  { 
    id: 'configuracion', 
    title: 'Configuración del Sistema', 
    shortLabel: 'Configuración', 
    description: 'Ajusta parámetros generales, filtro anti-rebote e invitaciones.',
    icon: 'ph-gear',
    actions: [
      { id: 'open_companies_cfg', label: 'Empresas e Invitaciones', subtitle: 'Gestionar empresas, sucursales y clave 5 min', icon: 'ph-buildings', type: 'modal-companies' }
    ]
  }
];

export const ADMIN_MODULES_NAV = [
  {
    id: 'admin_saas',
    title: 'Suscripciones y Clientes RH',
    shortLabel: 'Clientes y Suscripciones',
    description: 'Gestiona cuentas de clientes RH, límites de relojes y suscripciones.',
    icon: 'ph-shield-check',
    actions: [
      { id: 'admin_email_tests', label: 'Pruebas de Correo', subtitle: 'Enviar muestra de cualquiera de las plantillas HTML', icon: 'ph-paper-plane-tilt', type: 'admin-email-tests' },
      { id: 'admin_smtp_config', label: 'Correo del Sistema (SMTP)', subtitle: 'Configurar servidor saliente y destinatario admin', icon: 'ph-envelope-simple', type: 'admin-smtp-config' },
      { id: 'admin_new_user', label: 'Nuevo Usuario RH', subtitle: 'Dar de alta una cuenta manualmente', icon: 'ph-user-plus', type: 'admin-new-user' }
    ]
  }
];

export default {
  name: 'AppSidebar',
  components: {
    GooeyTooltip
  },
  props: {
    activeModule: { type: String, default: 'inicio' },
    isCollapsed: { type: Boolean, default: false },
    isAdminSaas: { type: Boolean, default: false },
    companyName: { type: String, default: 'Mi Empresa' },
    branchName: { type: String, default: 'Sucursal Principal' },
    branchSubtitle: { type: String, default: 'One-Way Push' }
  },
  emits: ['select-module', 'quick-action'],
  setup(props, { emit }) {
    function select(id) {
      emit('select-module', id);
    }

    function executeSubAction(act) {
      emit('quick-action', act.type);
    }

    return {
      rhModules: MODULES_NAV,
      adminModules: ADMIN_MODULES_NAV,
      select,
      executeSubAction
    };
  },
  template: `
    <aside 
      class="h-full bg-white border-r border-charcoal-200 flex flex-col justify-between shrink-0 select-none sidebar-transition"
      :class="isCollapsed ? 'w-16' : 'w-64'">
      
      <div class="p-2 space-y-1 overflow-y-auto overflow-x-hidden flex-1">
        
        <div v-show="!isCollapsed" class="px-3.5 py-2 text-[10px] font-bold text-charcoal-400 uppercase tracking-wider">
          {{ isAdminSaas ? 'Consola SaaS' : 'Módulos ACCESS' }}
        </div>

        <div v-for="m in (isAdminSaas ? adminModules : rhModules)" :key="m.id" class="space-y-0.5">
          
          <GooeyTooltip
            block
            group="sidebar"
            placement="right"
            :title="m.title"
            :description="m.description"
            :icon="m.icon"
            :active="activeModule === m.id"
            :disabled="!isCollapsed">
            <button 
              type="button" 
              @click="select(m.id)"
              class="w-full h-11 flex items-center px-3.5 rounded-xl text-sm transition-all group cursor-pointer relative"
              :class="activeModule === m.id 
                ? 'bg-[#18181B] text-white font-semibold shadow-xs' 
                : 'text-charcoal-600 hover:text-charcoal-900 hover:bg-charcoal-100 font-medium'"
              :aria-label="m.title"
              :title="isCollapsed ? undefined : m.title">
              <span class="w-5 flex items-center justify-center shrink-0">
                <i :class="['ph', m.icon, 'text-lg', activeModule === m.id ? 'text-white' : 'text-charcoal-400 group-hover:text-charcoal-700']"></i>
              </span>
              <span v-show="!isCollapsed" class="ml-3 text-sm truncate flex-1 text-left" :class="{ 'font-semibold': activeModule === m.id }">
                {{ m.shortLabel }}
              </span>
            </button>
          </GooeyTooltip>

        </div>

      </div>

      <!-- MARCA DE AGUA INFERIOR: by quodo -->
      <div v-show="!isCollapsed" class="px-4 py-3.5 border-t border-charcoal-100 flex items-center justify-center gap-1.5 select-none" title="by quodo">
        <span class="text-[10px] font-medium tracking-wide text-charcoal-900">by</span>
        <img src="/assets/quodo_label.png" alt="quodo" class="h-[15px] w-auto object-contain pointer-events-none" />
      </div>

    </aside>
  `
};
