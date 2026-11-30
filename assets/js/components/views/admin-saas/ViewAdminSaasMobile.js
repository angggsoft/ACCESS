// Component: ViewAdminSaasMobile
// Móvil (< 768px) y Tablet (768px..1179px) para Consola Administrador SaaS:
// 5 KPIs (2x2 + full en móvil, 3 cols + col-span-2 en tablet), solicitudes apiladas,
// buscador + filtros/acciones colapsables, tarjetas con controles -/+ >= 44px en móvil
// y tabla sticky con -/+ >= 36px en tablet.

import { ref } from 'vue';
import HeaderSelect from '../../HeaderSelect.js';
import { useViewport } from '../../../composables/useViewport.js';

export default {
  name: 'ViewAdminSaasMobile',
  components: { HeaderSelect },
  props: {
    users: { type: Array, default: () => [] },
    filteredUsers: { type: Array, default: () => [] },
    pendingUsers: { type: Array, default: () => [] },
    kpis: { type: Object, required: true },
    searchQuery: { type: String, default: '' },
    filterStatus: { type: String, default: 'TODOS' },
    statusFilterOptions: { type: Array, default: () => [] },
    hasActiveFilters: { type: Boolean, default: false },
    systemEmailConfigured: { type: Boolean, default: false }
  },
  emits: [
    'update:searchQuery',
    'update:filterStatus',
    'reset-filters',
    'open-account-modal',
    'open-system-email-modal',
    'open-create-user-modal',
    'open-approve-modal',
    'reject-pending-user',
    'open-edit-subscription',
    'quick-toggle-status',
    'adjust-clock-quota'
  ],
  setup() {
    const { isMobile } = useViewport();
    const showControls = ref(!isMobile.value);
    return { isMobile, showControls };
  },
  template: `
    <div class="w-full space-y-4 animate-in fade-in duration-150 pb-6">

      <!-- 5 KPIS: 2x2 + col-span-2 EN MÓVIL, grid-cols-3 EN TABLET -->
      <div class="grid grid-cols-2 md:grid-cols-3 gap-3 shrink-0">
        <div class="bg-white rounded-2xl sm:rounded-3xl p-4 border border-charcoal-200 shadow-sm flex items-center justify-between gap-2.5">
          <div class="min-w-0">
            <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none block">{{ kpis.total_usuarios_rh }}</span>
            <p class="text-xs font-bold text-charcoal-900 mt-1 truncate">Usuarios RH</p>
            <p class="text-[10px] text-charcoal-400 truncate">registrados</p>
          </div>
          <i class="ph ph-users-three text-2xl text-charcoal-300 shrink-0"></i>
        </div>

        <div class="bg-white rounded-2xl sm:rounded-3xl p-4 border border-charcoal-200 shadow-sm flex items-center justify-between gap-2.5">
          <div class="min-w-0">
            <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none block">{{ kpis.suscripciones_activas }}</span>
            <p class="text-xs font-bold text-charcoal-900 mt-1 truncate">Activas</p>
            <p class="text-[10px] text-charcoal-400 truncate">con acceso vigente</p>
          </div>
          <i class="ph ph-check-circle text-2xl text-charcoal-300 shrink-0"></i>
        </div>

        <div class="bg-white rounded-2xl sm:rounded-3xl p-4 border border-charcoal-200 shadow-sm flex items-center justify-between gap-2.5">
          <div class="min-w-0">
            <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none block">{{ kpis.suscripciones_vencidas }}</span>
            <p class="text-xs font-bold text-charcoal-900 mt-1 truncate">Vencidas</p>
            <p class="text-[10px] text-charcoal-400 truncate">por renovar</p>
          </div>
          <i class="ph ph-clock-countdown text-2xl text-charcoal-300 shrink-0"></i>
        </div>

        <div class="bg-white rounded-2xl sm:rounded-3xl p-4 border border-charcoal-200 shadow-sm flex items-center justify-between gap-2.5">
          <div class="min-w-0">
            <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none block">{{ kpis.suscripciones_suspendidas }}</span>
            <p class="text-xs font-bold text-charcoal-900 mt-1 truncate">Suspendidas</p>
            <p class="text-[10px] text-charcoal-400 truncate">pausadas</p>
          </div>
          <i class="ph ph-pause-circle text-2xl text-charcoal-300 shrink-0"></i>
        </div>

        <div class="bg-white rounded-2xl sm:rounded-3xl p-4 border border-charcoal-200 shadow-sm flex items-center justify-between gap-3 col-span-2">
          <div class="min-w-0">
            <span class="text-2xl sm:text-3xl font-black text-charcoal-900 tracking-tight leading-none block">
              {{ kpis.total_relojes_activos || 0 }}<span class="text-charcoal-300 text-lg sm:text-xl font-bold">/{{ kpis.total_relojes_contratados || 0 }}</span>
            </span>
            <p class="text-xs font-bold text-charcoal-900 mt-1">Relojes Contratados</p>
            <p class="text-[10px] text-charcoal-400">en uso / pagados</p>
          </div>
          <i class="ph ph-fingerprint text-2xl text-charcoal-300 shrink-0"></i>
        </div>
      </div>

      <!-- SOLICITUDES PENDIENTES DE APROBACIÓN -->
      <div
        v-if="pendingUsers.length > 0"
        class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden">
        <div class="px-4 sm:px-5 py-3.5 border-b border-charcoal-100 bg-charcoal-50 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <i class="ph ph-clock-countdown text-lg text-charcoal-400 shrink-0"></i>
            <div class="min-w-0">
              <h3 class="text-sm font-semibold text-charcoal-900 truncate">Solicitudes pendientes</h3>
              <p class="text-[11px] text-charcoal-400 truncate">Autoriza cuentas registradas desde login</p>
            </div>
          </div>
          <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-charcoal-200 text-charcoal-800 mono-code shrink-0">
            {{ pendingUsers.length }}
          </span>
        </div>

        <div class="divide-y divide-charcoal-100">
          <div
            v-for="u in pendingUsers"
            :key="'mob-pending-' + u.id"
            class="p-4 flex flex-col gap-3">
            <div class="flex items-start gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-xs font-bold shrink-0">
                {{ (u.nombre || 'U').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-sm text-charcoal-900">{{ u.nombre }}</span>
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
                    Verificado
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-charcoal-100 text-charcoal-500 text-[10px] font-semibold">
                    Sin verificar
                  </span>
                </div>
                <div class="text-[11px] text-charcoal-500 mono-code break-all">
                  {{ u.email }} • @{{ u.username }}
                </div>
                <div class="text-[10px] text-charcoal-400 mono-code">
                  Solicitud: {{ u.created_at }}
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                @click="$emit('reject-pending-user', u)"
                class="min-h-[44px] px-3 rounded-2xl bg-white hover:bg-rose-50 border border-charcoal-200 hover:border-rose-200 text-rose-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-x-circle text-base"></i>
                <span>Rechazar</span>
              </button>
              <button
                type="button"
                @click="$emit('open-approve-modal', u)"
                class="min-h-[44px] px-3 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs">
                <i class="ph ph-check-circle text-base"></i>
                <span>Aprobar acceso</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- BUSCADOR + FILTROS Y ACCIONES COLAPSABLES -->
      <div class="bg-white rounded-3xl p-3.5 sm:p-4 border border-charcoal-200 shadow-sm space-y-3">
        <div class="flex items-center gap-2">
          <div class="relative flex-1 min-w-0">
            <i class="ph ph-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-400 text-base"></i>
            <input
              :value="searchQuery"
              @input="$emit('update:searchQuery', $event.target.value)"
              type="text"
              placeholder="Buscar cliente, correo o empresa..."
              class="w-full h-11 pl-10 pr-3.5 text-xs bg-offwhite border border-charcoal-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-charcoal-900">
          </div>

          <button
            type="button"
            @click="showControls = !showControls"
            class="min-h-[44px] px-3.5 rounded-2xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            :class="(showControls || filterStatus !== 'TODOS')
              ? 'bg-[#18181B] text-white border-[#18181B]'
              : 'bg-white text-charcoal-800 border-charcoal-200 hover:bg-charcoal-50'">
            <i class="ph ph-sliders-horizontal text-base"></i>
            <span class="hidden sm:inline">Filtros y Acciones</span>
            <span class="sm:hidden">Opciones</span>
            <span
              v-if="filterStatus !== 'TODOS'"
              class="w-2 h-2 rounded-full bg-emerald-400"></span>
          </button>

          <button
            type="button"
            @click="$emit('open-create-user-modal')"
            aria-label="Nuevo Usuario RH"
            class="min-h-[44px] px-3.5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs">
            <i class="ph ph-user-plus text-base"></i>
            <span>Nuevo</span>
          </button>
        </div>

        <div v-if="showControls" class="pt-3 border-t border-charcoal-100 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 animate-in fade-in duration-150">
          <div class="sm:col-span-2 md:col-span-1">
            <HeaderSelect
              :model-value="filterStatus"
              @update:model-value="$emit('update:filterStatus', $event)"
              :options="statusFilterOptions"
              icon="ph-funnel"
              ariaLabel="Filtrar por estatus de cuenta"
              menuWidth="w-64"
              block
              compact
            />
          </div>

          <button
            type="button"
            @click="$emit('open-account-modal')"
            class="min-h-[44px] px-3.5 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center justify-center gap-2 cursor-pointer transition-all">
            <i class="ph ph-user-gear text-base text-charcoal-600"></i>
            <span>Mi Cuenta</span>
          </button>

          <button
            type="button"
            @click="$emit('open-system-email-modal')"
            class="min-h-[44px] px-3.5 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center justify-center gap-2 cursor-pointer transition-all">
            <span class="w-2 h-2 rounded-full shrink-0" :class="systemEmailConfigured ? 'bg-emerald-500' : 'bg-rose-500'"></span>
            <i class="ph ph-envelope-simple text-base text-charcoal-600"></i>
            <span class="truncate">Correo del Sistema</span>
          </button>

          <button
            v-if="hasActiveFilters"
            type="button"
            @click="$emit('reset-filters')"
            class="sm:col-span-2 md:col-span-3 min-h-[44px] px-3.5 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-charcoal-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <i class="ph ph-arrow-counter-clockwise text-sm"></i>
            <span>Limpiar filtros activos</span>
          </button>
        </div>
      </div>

      <!-- LISTA DE CLIENTES: TARJETAS EN MÓVIL (< 768px) / TABLA STICKY EN TABLET (768px–1179px) -->
      <div v-if="!filteredUsers.length" class="bg-white rounded-3xl border border-charcoal-200 shadow-sm flex flex-col items-center justify-center p-8 text-center min-h-[220px]">
        <i class="ph ph-users-three text-4xl text-charcoal-300 mb-2.5"></i>
        <p class="text-sm font-bold text-charcoal-800">
          {{ users.length === 0 ? 'Sin clientes RH registrados' : 'No hay clientes que coincidan con el filtro' }}
        </p>
        <p class="text-xs text-charcoal-400 mt-1 max-w-sm">
          {{ users.length === 0 ? 'Registra un nuevo usuario RH o autoriza solicitudes recibidas.' : 'Prueba ajustando el texto de búsqueda o el estatus.' }}
        </p>
      </div>

      <!-- MÓVIL (< 768px): TARJETAS CON BOTONES DE CUOTA -/+ TÁCTILES (w-11 h-11 = 44px) -->
      <div v-else-if="isMobile" class="space-y-3">
        <div
          v-for="u in filteredUsers"
          :key="'mob-client-' + u.id"
          class="bg-white rounded-2xl border border-charcoal-200 p-4 shadow-2xs space-y-3.5 text-xs">

          <!-- Encabezado: Avatar, Nombre, ID y Badge de Plan/Estatus -->
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="w-10 h-10 rounded-full bg-charcoal-100 text-charcoal-800 flex items-center justify-center text-xs font-bold shrink-0">
                {{ (u.nombre || 'U').slice(0, 2).toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-sm text-charcoal-900 leading-tight">{{ u.nombre }}</span>
                  <span class="mono-code text-[11px] font-bold text-charcoal-400">#{{ u.id }}</span>
                </div>
                <div class="text-[11px] text-charcoal-500 mono-code truncate mt-0.5">
                  {{ u.email }}
                </div>
                <div class="text-[10px] text-charcoal-400 mono-code truncate">
                  @{{ u.username }}<span v-if="u.empresa_solicitada"> · {{ u.empresa_solicitada }}</span>
                </div>
              </div>
            </div>

            <div class="flex flex-col items-end gap-1 shrink-0">
              <span
                v-if="u.estado_aprobacion === 'PENDIENTE'"
                class="px-2.5 py-0.5 rounded-full bg-charcoal-100 text-[10px] font-bold text-charcoal-700">
                PENDIENTE
              </span>
              <span
                v-else-if="u.estado_aprobacion === 'RECHAZADO'"
                class="px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-600">
                RECHAZADA
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold"
                :class="u.subscription?.is_active
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : (u.subscription?.estado === 'SUSPENDIDA' ? 'bg-charcoal-100 border-charcoal-200 text-charcoal-600' : 'bg-rose-50 border-rose-200 text-rose-700')">
                <span class="w-1.5 h-1.5 rounded-full" :class="u.subscription?.is_active ? 'bg-emerald-500' : (u.subscription?.estado === 'SUSPENDIDA' ? 'bg-charcoal-400' : 'bg-rose-500')"></span>
                {{ u.subscription?.estado || 'VENCIDA' }}
              </span>
              <span class="mono-code text-[10px] font-bold text-charcoal-500">
                {{ u.subscription?.plan || 'MENSUAL' }}
              </span>
            </div>
          </div>

          <div v-if="!u.activo && u.estado_aprobacion === 'APROBADO'" class="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
            Cuenta bloqueada manualmente
          </div>

          <!-- Bloque central: Métricas + Ajuste Cuota de Relojes (+/- 44x44px) -->
          <div class="p-3 rounded-2xl bg-offwhite border border-charcoal-200/70 space-y-3">
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Corte / Vencimiento</span>
                <span class="mono-code font-bold text-charcoal-900 block">{{ u.subscription?.fecha_vencimiento || '—' }}</span>
                <span class="text-[10px]" :class="u.subscription?.is_active ? 'text-charcoal-500' : 'text-rose-600 font-semibold'">
                  {{ u.subscription?.is_active ? (u.subscription.dias_restantes + ' días rest.') : 'Acceso bloqueado' }}
                </span>
              </div>
              <div>
                <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Empresas</span>
                <span class="mono-code font-bold text-charcoal-900 block">
                  {{ u.empresas_vinculadas_count }} / {{ u.subscription?.max_empresas ?? 5 }}
                </span>
                <span class="text-[10px] text-charcoal-400">Datos ocultos</span>
              </div>
            </div>

            <div class="pt-2.5 border-t border-charcoal-200/70 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <span class="text-[10px] font-bold uppercase text-charcoal-400 block">Relojes Contratados</span>
                <span
                  class="mono-code text-xs font-bold"
                  :class="(u.relojes_vinculados_count || 0) >= (u.subscription?.max_relojes ?? 1) ? 'text-charcoal-900' : 'text-charcoal-600'">
                  {{ u.relojes_vinculados_count || 0 }} / {{ u.subscription?.max_relojes ?? 1 }} relojes
                </span>
              </div>
              <div class="inline-flex items-center rounded-2xl border border-charcoal-200 bg-white overflow-hidden shadow-2xs shrink-0">
                <button
                  type="button"
                  @click="$emit('adjust-clock-quota', u, -1)"
                  title="Quitar 1 licencia de reloj"
                  aria-label="Quitar 1 licencia de reloj"
                  class="w-11 h-11 flex items-center justify-center text-charcoal-800 hover:bg-charcoal-100 text-base font-black cursor-pointer">
                  -
                </button>
                <button
                  type="button"
                  @click="$emit('adjust-clock-quota', u, 1)"
                  title="Asignar +1 licencia de reloj"
                  aria-label="Asignar 1 licencia de reloj"
                  class="w-11 h-11 flex items-center justify-center text-charcoal-800 hover:bg-charcoal-100 text-base font-black border-l border-charcoal-200 cursor-pointer">
                  +
                </button>
              </div>
            </div>
          </div>

          <!-- Pie: Acciones organizadas en grid 2 columnas -->
          <div class="grid grid-cols-2 gap-2">
            <template v-if="u.estado_aprobacion === 'PENDIENTE'">
              <button
                type="button"
                @click="$emit('open-approve-modal', u)"
                class="min-h-[44px] px-3 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-check-circle text-base"></i>
                <span>Aprobar</span>
              </button>
              <button
                type="button"
                @click="$emit('reject-pending-user', u)"
                class="min-h-[44px] px-3 rounded-2xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-x-circle text-base"></i>
                <span>Rechazar</span>
              </button>
            </template>
            <template v-else>
              <button
                v-if="!u.subscription?.is_active"
                type="button"
                @click="$emit('quick-toggle-status', u, 'ACTIVA')"
                class="min-h-[44px] px-3 rounded-2xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-check-circle text-base"></i>
                <span>Activar (+30d)</span>
              </button>
              <button
                v-else
                type="button"
                @click="$emit('quick-toggle-status', u, 'SUSPENDIDA')"
                class="min-h-[44px] px-3 rounded-2xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="ph ph-pause-circle text-base"></i>
                <span>Suspender</span>
              </button>
            </template>
            <button
              type="button"
              @click="$emit('open-edit-subscription', u)"
              :class="u.estado_aprobacion === 'PENDIENTE' ? 'col-span-2' : ''"
              class="min-h-[44px] px-3 rounded-2xl bg-[#18181B] hover:bg-black text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <i class="ph ph-sliders-horizontal text-base"></i>
              <span>Moderar</span>
            </button>
          </div>
        </div>
      </div>

      <!-- TABLET (768px–1179px): TABLA CON PRIMERA COLUMNA STICKY Y BOTONES -/+ >= 36px -->
      <div v-else class="bg-white rounded-3xl border border-charcoal-200 shadow-sm overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="border-b border-charcoal-200 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 bg-charcoal-50">
                <th class="py-3.5 px-4 sticky left-0 z-10 bg-charcoal-50 border-r border-charcoal-100">Cliente / Usuario RH</th>
                <th class="py-3.5 px-3">Plan</th>
                <th class="py-3.5 px-3">Estatus</th>
                <th class="py-3.5 px-3">Vencimiento</th>
                <th class="py-3.5 px-3">Relojes</th>
                <th class="py-3.5 px-3">Empresas</th>
                <th class="py-3.5 px-4 text-right">Gestión</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-charcoal-100 text-xs">
              <tr v-for="u in filteredUsers" :key="'tab-client-' + u.id" class="hover:bg-charcoal-50/70 transition-colors">
                <td class="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-charcoal-100 min-w-[230px]">
                  <div class="flex items-center gap-2.5">
                    <div class="w-8 h-8 rounded-full bg-charcoal-100 text-charcoal-700 flex items-center justify-center text-[11px] font-bold shrink-0">
                      {{ (u.nombre || 'U').slice(0, 2).toUpperCase() }}
                    </div>
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-bold text-charcoal-900">{{ u.nombre }}</span>
                        <span class="mono-code text-[10px] text-charcoal-400">#{{ u.id }}</span>
                      </div>
                      <div class="text-[10px] text-charcoal-500 mono-code truncate max-w-[200px]">
                        {{ u.email }}
                      </div>
                    </div>
                  </div>
                </td>
                <td class="py-3.5 px-3 whitespace-nowrap">
                  <span class="mono-code text-[11px] font-semibold text-charcoal-600">{{ u.subscription?.plan || 'MENSUAL' }}</span>
                </td>
                <td class="py-3.5 px-3 whitespace-nowrap">
                  <span
                    v-if="u.estado_aprobacion === 'PENDIENTE'"
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-charcoal-700">
                    <span class="w-1.5 h-1.5 rounded-full bg-charcoal-400"></span> PENDIENTE
                  </span>
                  <span
                    v-else-if="u.estado_aprobacion === 'RECHAZADO'"
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600">
                    <span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span> RECHAZADA
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-1.5 text-[11px] font-semibold"
                    :class="u.subscription?.is_active ? 'text-charcoal-900' : (u.subscription?.estado === 'SUSPENDIDA' ? 'text-charcoal-500' : 'text-rose-600')">
                    <span class="w-1.5 h-1.5 rounded-full" :class="u.subscription?.is_active ? 'bg-emerald-500' : (u.subscription?.estado === 'SUSPENDIDA' ? 'bg-charcoal-300' : 'bg-rose-500')"></span>
                    {{ u.subscription?.estado || 'VENCIDA' }}
                  </span>
                </td>
                <td class="py-3.5 px-3 whitespace-nowrap">
                  <div class="mono-code font-bold text-charcoal-900">{{ u.subscription?.fecha_vencimiento }}</div>
                  <div class="text-[10px]" :class="u.subscription?.is_active ? 'text-charcoal-400' : 'text-rose-600 font-semibold'">
                    {{ u.subscription?.is_active ? (u.subscription.dias_restantes + ' días') : 'Bloqueado' }}
                  </div>
                </td>
                <td class="py-3.5 px-3 whitespace-nowrap">
                  <div class="flex items-center gap-2">
                    <span class="mono-code text-[11px] font-semibold text-charcoal-800">
                      {{ u.relojes_vinculados_count || 0 }}/{{ u.subscription?.max_relojes ?? 1 }}
                    </span>
                    <div class="inline-flex items-center rounded-xl border border-charcoal-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        @click="$emit('adjust-clock-quota', u, -1)"
                        title="Quitar 1 licencia de reloj"
                        aria-label="Quitar 1 licencia de reloj"
                        class="w-9 h-9 flex items-center justify-center text-charcoal-800 hover:bg-charcoal-100 font-black text-sm cursor-pointer">
                        -
                      </button>
                      <button
                        type="button"
                        @click="$emit('adjust-clock-quota', u, 1)"
                        title="Asignar +1 licencia de reloj"
                        aria-label="Asignar 1 licencia de reloj"
                        class="w-9 h-9 flex items-center justify-center text-charcoal-800 hover:bg-charcoal-100 font-black text-sm border-l border-charcoal-200 cursor-pointer">
                        +
                      </button>
                    </div>
                  </div>
                </td>
                <td class="py-3.5 px-3 whitespace-nowrap">
                  <span class="mono-code text-xs text-charcoal-700 font-semibold">
                    {{ u.empresas_vinculadas_count }} / {{ u.subscription?.max_empresas ?? 5 }}
                  </span>
                </td>
                <td class="py-3.5 px-4 text-right whitespace-nowrap">
                  <div class="inline-flex items-center justify-end gap-1.5">
                    <template v-if="u.estado_aprobacion === 'PENDIENTE'">
                      <button
                        type="button"
                        @click="$emit('open-approve-modal', u)"
                        class="min-h-[38px] px-3 rounded-xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                        <i class="ph ph-check-circle"></i> Aprobar
                      </button>
                      <button
                        type="button"
                        @click="$emit('reject-pending-user', u)"
                        class="min-h-[38px] px-3 rounded-xl border border-charcoal-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <i class="ph ph-x-circle"></i> Rechazar
                      </button>
                    </template>
                    <template v-else>
                      <button
                        v-if="!u.subscription?.is_active"
                        type="button"
                        @click="$emit('quick-toggle-status', u, 'ACTIVA')"
                        class="min-h-[38px] px-3 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                        <i class="ph ph-check-circle"></i> Activar
                      </button>
                      <button
                        v-else
                        type="button"
                        @click="$emit('quick-toggle-status', u, 'SUSPENDIDA')"
                        class="min-h-[38px] px-3 rounded-xl border border-charcoal-200 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                        <i class="ph ph-pause-circle"></i> Suspender
                      </button>
                    </template>
                    <button
                      type="button"
                      @click="$emit('open-edit-subscription', u)"
                      class="min-h-[38px] px-3.5 rounded-xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <i class="ph ph-sliders-horizontal"></i> Moderar
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `
};
