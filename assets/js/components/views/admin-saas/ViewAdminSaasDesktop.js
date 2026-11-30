// Component: ViewAdminSaasDesktop
// Desktop layout (>= 1180px) para Consola Administrador SaaS

import HeaderSelect from '../../HeaderSelect.js';

export default {
  name: 'ViewAdminSaasDesktop',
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
                @click="$emit('reject-pending-user', u)"
                class="h-9 px-3.5 rounded-2xl bg-white hover:bg-rose-50 border border-charcoal-200 hover:border-rose-200 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs">
                <i class="ph ph-x-circle text-sm"></i>
                <span>Rechazar</span>
              </button>
              <button
                type="button"
                @click="$emit('open-approve-modal', u)"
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
            :value="searchQuery"
            @input="$emit('update:searchQuery', $event.target.value)"
            type="text"
            placeholder="Buscar cliente por nombre, correo, usuario o empresa..."
            class="w-full pl-10 pr-4 py-2 text-xs bg-offwhite border border-charcoal-200 rounded-full focus:outline-none focus:ring-2 focus:ring-charcoal-900">
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <HeaderSelect
            :model-value="filterStatus"
            @update:model-value="$emit('update:filterStatus', $event)"
            :options="statusFilterOptions"
            icon="ph-funnel"
            ariaLabel="Filtrar por estatus de cuenta"
            menuWidth="w-64"
            compact
          />

          <button
            v-if="hasActiveFilters"
            type="button"
            @click="$emit('reset-filters')"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 bg-offwhite hover:bg-charcoal-100 text-charcoal-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors">
            <i class="ph ph-arrow-counter-clockwise text-sm"></i>
            <span>Limpiar</span>
          </button>

          <button
            type="button"
            @click="$emit('open-account-modal')"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs whitespace-nowrap">
            <i class="ph ph-user-gear text-sm text-charcoal-600"></i>
            <span>Mi Cuenta</span>
          </button>

          <button
            type="button"
            @click="$emit('open-system-email-modal')"
            class="h-9 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-xs font-bold text-charcoal-800 inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-xs whitespace-nowrap">
            <span class="w-1.5 h-1.5 rounded-full" :class="systemEmailConfigured ? 'bg-emerald-500' : 'bg-rose-500'"></span>
            <i class="ph ph-envelope-simple text-sm text-charcoal-600"></i>
            <span>Correo del Sistema</span>
          </button>

          <button
            type="button"
            @click="$emit('open-create-user-modal')"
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
                        @click="$emit('adjust-clock-quota', u, -1)"
                        title="Quitar 1 licencia de reloj"
                        class="w-6 h-6 flex items-center justify-center text-charcoal-700 hover:bg-charcoal-100 font-bold cursor-pointer">
                        -
                      </button>
                      <button
                        type="button"
                        @click="$emit('adjust-clock-quota', u, 1)"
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
                      @click="$emit('open-approve-modal', u)"
                      class="h-8 px-3 rounded-2xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs">
                      <i class="ph ph-check-circle"></i> Aprobar
                    </button>
                    <button
                      type="button"
                      @click="$emit('reject-pending-user', u)"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-x-circle"></i> Rechazar
                    </button>
                  </template>
                  <template v-else>
                    <button
                      v-if="!u.subscription?.is_active"
                      type="button"
                      @click="$emit('quick-toggle-status', u, 'ACTIVA')"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-check-circle"></i> Activar (+30d)
                    </button>
                    <button
                      v-else
                      type="button"
                      @click="$emit('quick-toggle-status', u, 'SUSPENDIDA')"
                      class="h-8 px-3 rounded-2xl border border-charcoal-200 hover:border-charcoal-300 bg-white hover:bg-charcoal-50 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shadow-xs">
                      <i class="ph ph-pause-circle"></i> Suspender
                    </button>
                  </template>
                  <button
                    type="button"
                    @click="$emit('open-edit-subscription', u)"
                    class="h-8 px-3.5 rounded-2xl bg-[#18181B] hover:bg-black text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs">
                    <i class="ph ph-sliders-horizontal"></i> Moderar
                  </button>
                </div></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `
};
