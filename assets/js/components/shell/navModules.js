// Shared Navigation Metadata and Period Options for App Shell (Desktop & Mobile/Tablet)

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

export const PERIOD_OPTIONS = [
  { id: 'hoy', label: 'Hoy', subtitle: 'Solo registros de hoy' },
  { id: '7d', label: 'Últimos 7 días', subtitle: 'Semana reciente' },
  { id: '14d', label: 'Últimos 14 días', subtitle: 'Quincena operativa' },
  { id: '30d', label: 'Últimos 30 días', subtitle: 'Último mes' },
  { id: 'mes', label: 'Este mes', subtitle: 'Mes calendario actual' },
  { id: 'all', label: 'Todo el historial', subtitle: 'Sin límite de fecha' }
];
