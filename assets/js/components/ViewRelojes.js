// Component: ViewRelojes
// Gestión de Relojes Checadores Biométricos Hikvision — Protocolo Unidireccional One-Way Push (Reloj ➔ Servidor)

import { ref, computed } from 'vue';
import ModalBase from './ModalBase.js';
import { confirmDialog } from './ModalConfirm.js';

export default {
  name: 'ViewRelojes',
  components: { ModalBase },
  props: {
    devices: { type: Array, default: () => [] },
    areas: { type: Array, default: () => [] },
    branches: { type: Array, default: () => [] },
    empresaId: { type: [Number, String, null], default: 1 },
    sucursalId: { type: [Number, String, null], default: 1 },
    subscription: { type: Object, default: () => ({}) },
    isSyncing: { type: Boolean, default: false }
  },
  emits: ['refresh', 'toast'],
  setup(props, { emit, expose }) {
    const isAddModalOpen = ref(false);
    const isGuideModalOpen = ref(false);
    const guideDevice = ref(null);
    const busyDeviceId = ref(null);

    const maxRelojes = computed(() => props.subscription?.max_relojes ?? 1);
    const relojesUsados = computed(() => props.subscription?.relojes_usados ?? props.devices.length);
    const canAddClock = computed(() => relojesUsados.value < maxRelojes.value);
    const isAllBranches = computed(() => Number(props.sucursalId) === 0 && props.branches.length > 1);

    const newClock = ref({
      id: null,
      sucursal_id: null,
      marca: 'HIKVISION',
      nombre: '',
      modelo: 'DS-K1T320MFWX-B',
      serie: '',
      ip: 'DHCP / Sucursal',
      puerto: 80,
      area_asignada: 'Operaciones Generales',
      ubicacion: 'Acceso Principal',
      red_tipo: 'Cloud Push (HTTP Listening)'
    });

    function setBrand(marca) {
      newClock.value.marca = marca;
      if (marca === 'ZKTECO') {
        if (!newClock.value.id || newClock.value.modelo === 'DS-K1T320MFWX-B') {
          newClock.value.modelo = 'SpeedFace-V5L / MB360';
        }
        newClock.value.red_tipo = 'ADMS Cloud Push (/iclock)';
      } else {
        if (!newClock.value.id || newClock.value.modelo === 'SpeedFace-V5L / MB360') {
          newClock.value.modelo = 'DS-K1T320MFWX-B';
        }
        newClock.value.red_tipo = 'Cloud Push (HTTP Listening)';
      }
    }

    function openAddModal() {
      if (!canAddClock.value) {
        emit('toast', `Capacidad alcanzada (${relojesUsados.value}/${maxRelojes.value} relojes contratados). Amplía tu suscripción o libera un reloj.`, 'error');
        return;
      }
      const targetSuc = (Number(props.sucursalId) > 0 ? Number(props.sucursalId) : (props.branches[0]?.id || 1));
      const branchAreas = props.areas.filter(a => Number(a.sucursal_id) === Number(targetSuc));
      newClock.value = {
        id: null,
        sucursal_id: targetSuc,
        marca: 'HIKVISION',
        nombre: '',
        modelo: 'DS-K1T320MFWX-B',
        serie: '',
        ip: 'DHCP / Sucursal',
        puerto: 80,
        area_asignada: branchAreas[0]?.nombre || props.areas[0]?.nombre || 'General',
        ubicacion: 'Acceso Principal',
        red_tipo: 'Cloud Push (HTTP Listening)'
      };
      isAddModalOpen.value = true;
    }

    function openEditModal(dev) {
      newClock.value = {
        id: dev.id,
        sucursal_id: dev.sucursal_id || (Number(props.sucursalId) > 0 ? Number(props.sucursalId) : (props.branches[0]?.id || 1)),
        marca: (dev.marca || 'HIKVISION').toUpperCase(),
        nombre: dev.nombre || '',
        modelo: dev.modelo || 'DS-K1T320MFWX-B',
        serie: dev.serie || dev.serial || '',
        ip: dev.ip || 'DHCP / Sucursal',
        puerto: dev.puerto || 80,
        area_asignada: dev.area_asignada || props.areas[0]?.nombre || 'General',
        ubicacion: dev.ubicacion || 'Acceso Principal',
        red_tipo: dev.red_tipo || 'Cloud Push (HTTP Listening)'
      };
      isAddModalOpen.value = true;
    }

    function openSetupGuide(dev) {
      guideDevice.value = dev;
      isGuideModalOpen.value = true;
    }

    function getConnectionInfo(dev) {
      if (!dev) return { host: window.location.hostname, port: '443', protocol: 'HTTPS', path: '', fullUrl: '', token: '' };
      let host = window.location.hostname;
      let protocol = window.location.protocol === 'https:' ? 'HTTPS' : 'HTTP';
      let port = window.location.protocol === 'https:' ? '443' : (window.location.port || '8080');
      const fullUrl = dev.webhook_url || '';
      try {
        if (fullUrl) {
          const u = new URL(fullUrl);
          host = u.hostname;
          protocol = u.protocol === 'https:' ? 'HTTPS' : 'HTTP';
          port = u.port || (u.protocol === 'https:' ? '443' : '80');
        }
      } catch (e) {}
      const isZk = (dev.marca || 'HIKVISION').toUpperCase() === 'ZKTECO';
      const path = dev.webhook_path || (isZk ? '/iclock/cdata' : `/api/v1/webhooks/hikvision/${dev.webhook_token || ''}`);
      return {
        host,
        port,
        protocol,
        path,
        fullUrl: fullUrl || `${protocol.toLowerCase()}://${host}${port === '443' || port === '80' ? '' : ':' + port}${path}${isZk && dev.serial ? ('?SN=' + dev.serial) : ''}`,
        token: isZk ? (dev.serial || '') : (dev.webhook_token || '')
      };
    }

    async function copyText(text, label = 'Dato') {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(String(text));
        emit('toast', `${label} copiado al portapapeles`);
      } catch (e) {
        emit('toast', String(text));
      }
    }

    async function copyWebhookUrl(url) {
      await copyText(url, 'URL de Webhook Push');
    }

    async function saveNewClock() {
      if (!newClock.value.nombre) {
        emit('toast', 'El nombre del reloj checador es obligatorio', 'error');
        return;
      }
      if (newClock.value.marca === 'ZKTECO' && !(newClock.value.serie || '').trim()) {
        emit('toast', 'Para relojes ZKTeco ADMS el Número de Serie (SN) es obligatorio', 'error');
        return;
      }
      try {
        const res = await fetch('/api/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...newClock.value,
            empresa_id: props.empresaId,
            sucursal_id: newClock.value.sucursal_id || props.sucursalId
          })
        });
        const data = await res.json();
        if (res.ok) {
          const isEditing = Boolean(newClock.value.id);
          const createdName = newClock.value.nombre;
          const createdMarca = newClock.value.marca;
          emit('toast', isEditing
            ? `Reloj '${createdName}' actualizado.`
            : `Reloj '${createdName}' (${createdMarca}) registrado.`);
          isAddModalOpen.value = false;
          emit('refresh');
          if (!isEditing) {
            guideDevice.value = {
              id: data.id,
              nombre: data.nombre || createdName,
              marca: data.marca || createdMarca,
              modelo: data.modelo || newClock.value.modelo,
              serial: data.serial || newClock.value.serie,
              webhook_token: data.webhook_token,
              webhook_path: data.webhook_path || (createdMarca === 'ZKTECO' ? '/iclock/cdata' : `/api/v1/webhooks/hikvision/${data.webhook_token}`),
              webhook_url: data.webhook_url
            };
            isGuideModalOpen.value = true;
          }
        } else {
          emit('toast', data.detail || 'Error al registrar reloj', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al guardar reloj', 'error');
      }
    }

    async function deleteClock(dev) {
      if (!dev) return;
      const ok = await confirmDialog({
        title: `¿Eliminar reloj '${dev.nombre}'?`,
        message: 'Se desvinculará este reloj y se liberará 1 licencia de reloj de tu suscripción.',
        detail: `Token: ${dev.webhook_token || 'N/A'}`,
        variant: 'danger',
        confirmLabel: 'Eliminar Reloj'
      });
      if (!ok) return;

      busyDeviceId.value = dev.id;
      try {
        const res = await fetch(`/api/devices/${dev.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          emit('toast', `Reloj '${dev.nombre}' eliminado. Licencia liberada.`);
          emit('refresh');
        } else {
          emit('toast', data.detail || 'Error al eliminar el reloj', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al eliminar reloj', 'error');
      } finally {
        busyDeviceId.value = null;
      }
    }

    expose({
      openAddModal
    });

    return {
      isAddModalOpen,
      isGuideModalOpen,
      guideDevice,
      busyDeviceId,
      maxRelojes,
      relojesUsados,
      canAddClock,
      isAllBranches,
      newClock,
      setBrand,
      openAddModal,
      openEditModal,
      openSetupGuide,
      getConnectionInfo,
      copyText,
      copyWebhookUrl,
      saveNewClock,
      deleteClock
    };
  },
  template: `
    <div class="w-full flex-1 flex flex-col space-y-5 sm:space-y-6 animate-in fade-in duration-150 pb-6 sm:pb-0">

      <!-- BANNER ARQUITECTURA ONE-WAY PUSH -->
      <div class="bg-white rounded-3xl p-4 sm:p-6 border border-charcoal-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-5">
        <div class="flex items-start gap-3 sm:gap-4 min-w-0">
          <span class="w-5 flex items-center justify-center shrink-0 mt-0.5">
            <i class="ph ph-cloud-arrow-up text-lg text-charcoal-400"></i>
          </span>
          <div class="space-y-1 min-w-0">
            <h2 class="text-base font-bold text-charcoal-900 tracking-tight">Relojes Checadores</h2>
            <p class="text-xs sm:text-sm text-charcoal-500 leading-relaxed max-w-2xl">
              Administra los relojes donde registran su asistencia tus colaboradores. Cada checada se envía automáticamente al sistema conforme ocurre.
            </p>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-5 w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-charcoal-100">
          <!-- KPI de cupo de relojes -->
          <div class="flex items-center gap-3 sm:pr-5 sm:border-r sm:border-charcoal-100">
            <span class="text-2xl sm:text-3xl font-black tracking-tight leading-none mono-code" :class="canAddClock ? 'text-charcoal-900' : 'text-rose-600'">
              {{ relojesUsados }}<span class="text-charcoal-300 font-bold">/{{ maxRelojes }}</span>
            </span>
            <div class="leading-tight min-w-0">
              <p class="text-xs sm:text-sm font-bold text-charcoal-900">Relojes</p>
              <p class="text-[11px] sm:text-xs text-charcoal-500">
                {{ canAddClock ? ((maxRelojes - relojesUsados) + ' disponibles') : 'Cupo completo' }}
              </p>
            </div>
          </div>

          <button
            type="button"
            :disabled="!canAddClock"
            @click="openAddModal"
            class="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-2xl sm:rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 transition-all"
            :class="canAddClock
              ? 'bg-[#18181B] hover:bg-black text-white cursor-pointer'
              : 'bg-charcoal-100 text-charcoal-500 border border-charcoal-200 cursor-not-allowed'">
            <i :class="['ph text-base', canAddClock ? 'ph-plus-circle' : 'ph-lock-key']"></i>
            <span>{{ canAddClock ? 'Agregar Reloj' : 'Límite Alcanzado' }}</span>
          </button>
        </div>
      </div>

      <!-- ESTADO VACÍO: SIN RELOJES REGISTRADOS -->
      <div v-if="!devices.length" class="flex-1 bg-white rounded-3xl p-6 sm:p-10 border border-charcoal-200 shadow-sm text-center flex flex-col items-center justify-center min-h-[260px] sm:min-h-[320px]">
        <i class="ph ph-fingerprint text-5xl text-charcoal-300 mb-3"></i>
        <h3 class="text-sm font-semibold text-charcoal-900">No hay relojes checadores en esta sucursal</h3>
        <p class="text-xs text-charcoal-500 mt-1.5 max-w-md leading-relaxed">
          {{ canAddClock
            ? 'Registra tu primer reloj Hikvision para comenzar a recibir las checadas de tus colaboradores en tiempo real.'
            : 'Has alcanzado el cupo máximo de relojes contratados en tu plan (' + relojesUsados + '/' + maxRelojes + '). Contacta al administrador para ampliar tu capacidad.' }}
        </p>
        <button
          type="button"
          :disabled="!canAddClock"
          @click="openAddModal"
          class="mt-5 min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-2xl sm:rounded-full text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs"
          :class="canAddClock
            ? 'bg-[#18181B] hover:bg-black text-white cursor-pointer'
            : 'bg-charcoal-100 text-charcoal-500 border border-charcoal-200 cursor-not-allowed'">
          <i :class="['ph text-base', canAddClock ? 'ph-plus-circle' : 'ph-lock-key']"></i>
          <span>{{ canAddClock ? 'Dar de Alta Primer Reloj' : ('Límite Alcanzado (' + relojesUsados + '/' + maxRelojes + ' Relojes)') }}</span>
        </button>
      </div>

      <!-- DEVICES GRID -->
      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <div
          v-for="dev in devices"
          :key="dev.id"
          class="bg-white rounded-3xl p-4 sm:p-7 border border-charcoal-200 shadow-sm flex flex-col justify-between gap-5 sm:gap-6 min-w-0">
          
          <div class="space-y-4 sm:space-y-6 min-w-0">
            <!-- Top Row -->
            <div class="flex items-start gap-3 sm:gap-4 min-w-0">
              <span class="w-5 flex items-center justify-center shrink-0 mt-0.5">
                <i class="ph ph-fingerprint text-lg text-charcoal-400"></i>
              </span>
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center gap-2 flex-wrap">
                  <h3 class="text-base font-bold text-charcoal-900 tracking-tight break-words">{{ dev.nombre }}</h3>
                  <span v-if="dev.sucursal_nombre" class="text-[11px] sm:text-xs font-semibold px-2.5 py-0.5 sm:py-1 rounded-full bg-charcoal-100 text-charcoal-700">{{ dev.sucursal_nombre }}</span>
                  <span class="text-[11px] sm:text-xs mono-code font-semibold uppercase tracking-wider text-charcoal-400">{{ dev.marca || 'HIKVISION' }}</span>
                </div>
                <p class="text-xs sm:text-sm text-charcoal-600 break-words">{{ dev.area_asignada }} • {{ dev.ubicacion }}</p>
                <p class="text-xs font-medium flex items-center gap-1.5 text-charcoal-500">
                  <i class="ph ph-clock-clockwise text-sm text-charcoal-400 shrink-0"></i>
                  <span class="truncate">{{ dev.ultima_sincronizacion ? ('Última actualización ' + dev.ultima_sincronizacion) : 'Sin actualizaciones' }}</span>
                </p>
              </div>
            </div>

            <!-- Hardware Specs Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 sm:gap-y-4 p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-offwhite border border-charcoal-200/80 min-w-0">
              <div class="space-y-1 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">Modelo</span>
                <span class="text-xs sm:text-sm font-semibold text-charcoal-900 mono-code block break-words">{{ dev.modelo }}</span>
              </div>
              <div class="space-y-1 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">Protocolo</span>
                <span class="text-xs sm:text-sm font-semibold text-charcoal-900 flex items-center gap-1.5">
                  <i class="ph ph-cloud-arrow-up text-base text-charcoal-400 shrink-0"></i>
                  <span>{{ (dev.marca || 'HIKVISION') === 'ZKTECO' ? 'ADMS /iclock' : 'ISAPI Push' }}</span>
                </span>
              </div>
              <div class="space-y-1 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">Eventos recibidos</span>
                <span class="text-xs sm:text-sm font-semibold text-charcoal-900 mono-code block">{{ dev.total_eventos }} checadas</span>
              </div>
              <div class="space-y-1 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">Última actualización</span>
                <span class="text-xs sm:text-sm font-medium text-charcoal-700 mono-code block">{{ dev.ultima_sincronizacion || 'Sin registros' }}</span>
              </div>
              <div class="space-y-1 sm:col-span-2 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">No. serie / Identificador</span>
                <div class="flex items-center justify-between gap-2 min-w-0">
                  <span class="text-xs sm:text-sm font-medium text-charcoal-700 mono-code min-w-0 break-all select-all">{{ dev.serial || '—' }}</span>
                  <button
                    v-if="dev.serial"
                    type="button"
                    @click="copyText(dev.serial, 'Número de Serie')"
                    aria-label="Copiar número de serie"
                    class="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors">
                    <i class="ph ph-copy text-sm"></i>
                    <span class="hidden sm:inline">Copiar</span>
                  </button>
                </div>
              </div>
              <div class="space-y-1 sm:col-span-2 min-w-0">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                  {{ (dev.marca || 'HIKVISION') === 'ZKTECO' ? 'Serial ADMS' : 'Token de enlace' }}
                </span>
                <div class="flex items-center justify-between gap-2 min-w-0">
                  <span class="text-xs sm:text-sm font-medium text-charcoal-700 mono-code min-w-0 break-all select-all">
                    {{ (dev.marca || 'HIKVISION') === 'ZKTECO' ? (dev.serial || '—') : (dev.webhook_token || '—') }}
                  </span>
                  <button
                    v-if="(dev.marca || 'HIKVISION') === 'ZKTECO' ? dev.serial : dev.webhook_token"
                    type="button"
                    @click="copyText((dev.marca || 'HIKVISION') === 'ZKTECO' ? dev.serial : dev.webhook_token, (dev.marca || 'HIKVISION') === 'ZKTECO' ? 'Serial ADMS' : 'Token de enlace')"
                    aria-label="Copiar token o serial"
                    class="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors">
                    <i class="ph ph-copy text-sm"></i>
                    <span class="hidden sm:inline">Copiar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Action Buttons: 2 arriba + 1 abajo en móvil, fila en >=640px -->
          <div class="pt-4 sm:pt-5 border-t border-charcoal-100 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2 sm:gap-3">
            <div class="contents sm:flex sm:items-center sm:gap-2.5">
              <button
                type="button"
                @click="openSetupGuide(dev)"
                class="min-h-[44px] sm:min-h-0 px-3 sm:px-4 py-2.5 rounded-2xl sm:rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer">
                <i class="ph ph-book-open-text text-base shrink-0"></i>
                <span class="truncate">Guía de Enlace</span>
              </button>
              <button
                type="button"
                @click="openEditModal(dev)"
                class="min-h-[44px] sm:min-h-0 px-3 sm:px-4 py-2.5 rounded-2xl sm:rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer">
                <i class="ph ph-pencil-simple text-base shrink-0"></i>
                <span>Editar</span>
              </button>
            </div>

            <button
              type="button"
              :disabled="busyDeviceId === dev.id"
              @click="deleteClock(dev)"
              class="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-2xl sm:rounded-full text-rose-600 sm:text-charcoal-500 hover:text-rose-700 bg-rose-50/50 sm:bg-transparent hover:bg-rose-50 border border-rose-200/70 sm:border-0 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50">
              <i class="ph ph-trash text-base shrink-0"></i>
              <span>Eliminar Reloj</span>
            </button>
          </div>

        </div>
      </div>

      <!-- MODAL: REGISTRAR / EDITAR RELOJ EN SUCURSAL -->
      <ModalBase
        v-if="isAddModalOpen"
        :title="newClock.id ? ('Editar Reloj Checador — ' + newClock.nombre) : 'Registrar Reloj Checador en Sucursal (Push)'"
        :confirmLabel="newClock.id ? 'Guardar Cambios' : 'Guardar Reloj'"
        size="xl"
        @close="isAddModalOpen = false"
        @confirm="saveNewClock">
        
        <div class="space-y-4 text-xs">
          <!-- Selector de Marca -->
          <div>
            <label class="block font-bold text-charcoal-800 mb-1.5">Marca y Protocolo del Reloj</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                @click="setBrand('HIKVISION')"
                class="min-h-[48px] p-3.5 rounded-2xl border text-left transition-all cursor-pointer"
                :class="newClock.marca === 'HIKVISION' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-offwhite text-charcoal-800 border-charcoal-200 hover:bg-white'">
                <div class="font-bold text-xs">Hikvision</div>
                <div class="text-[10px]" :class="newClock.marca === 'HIKVISION' ? 'text-charcoal-300' : 'text-charcoal-500'">ISAPI HTTP Listening</div>
              </button>
              <button
                type="button"
                @click="setBrand('ZKTECO')"
                class="min-h-[48px] p-3.5 rounded-2xl border text-left transition-all cursor-pointer"
                :class="newClock.marca === 'ZKTECO' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-offwhite text-charcoal-800 border-charcoal-200 hover:bg-white'">
                <div class="font-bold text-xs">ZKTeco</div>
                <div class="text-[10px]" :class="newClock.marca === 'ZKTECO' ? 'text-charcoal-300' : 'text-charcoal-500'">Protocolo ADMS (/iclock)</div>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Nombre Identificador del Reloj</label>
              <input v-model="newClock.nombre" type="text" placeholder="Ej: Reloj Entrada Planta Norte"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Modelo del Equipo</label>
              <input v-model="newClock.modelo" type="text" :placeholder="newClock.marca === 'ZKTECO' ? 'SpeedFace-V5L / MB360' : 'DS-K1T320MFWX-B'"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 mono-code">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">
                Número de Serie (SN)
                <span v-if="newClock.marca === 'ZKTECO'" class="text-rose-600">* Obligatorio</span>
                <span v-else class="text-charcoal-400 font-normal">(Opcional)</span>
              </label>
              <input v-model="newClock.serie" type="text" :placeholder="newClock.marca === 'ZKTECO' ? 'Ej: BJ4D221260045' : 'Ej: DS-K1T320...'"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border mono-code"
                :class="newClock.marca === 'ZKTECO' ? 'border-charcoal-900 font-bold' : 'border-charcoal-200'">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div v-if="isAllBranches && branches.length > 1 && !newClock.id" class="sm:col-span-2">
              <label class="block font-bold text-charcoal-800 mb-1">Sucursal Destino</label>
              <select v-model="newClock.sucursal_id" class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white">
                <option v-for="b in branches" :key="b.id" :value="b.id">{{ b.nombre }}</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Área Principal Asignada</label>
              <select v-model="newClock.area_asignada" class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white">
                <option v-for="a in areas" :key="a.id" :value="a.nombre">{{ a.nombre }}</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">Ubicación en la Sucursal</label>
              <input v-model="newClock.ubicacion" type="text" placeholder="Ej: Caseta de Vigilancia"
                class="w-full h-11 sm:h-10 px-3.5 rounded-xl border border-charcoal-200">
            </div>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: GUÍA DE CONFIGURACIÓN Y CÓDIGO DE CONEXIÓN EN RELOJ -->
      <ModalBase
        v-if="isGuideModalOpen && guideDevice"
        :title="'Conexión del Reloj ' + (guideDevice.marca || 'HIKVISION') + ' — ' + guideDevice.nombre"
        subtitle="Copia estos parámetros en la configuración de red del reloj checador físico."
        confirmLabel="Entendido"
        size="lg"
        @close="isGuideModalOpen = false"
        @confirm="isGuideModalOpen = false">
        <div v-if="(guideDevice.marca || 'HIKVISION') === 'ZKTECO'" class="space-y-3.5 text-xs min-w-0">
          <p class="text-charcoal-600">
            En el menú del reloj físico ZKTeco entra a <b>Red / Comm ➔ Ajuste de Servidor en la Nube (Cloud Server / ADMS Setting)</b> y configura estos parámetros:
          </p>
          <div class="p-3.5 sm:p-4 rounded-2xl bg-offwhite border border-charcoal-200 space-y-3 mono-code min-w-0">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">IP / Dominio:</span> <b class="text-charcoal-900 break-all select-all">{{ getConnectionInfo(guideDevice).host }}</b></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).host, 'Dominio')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0"><span class="text-charcoal-400">Puerto:</span> <b class="text-charcoal-900">{{ getConnectionInfo(guideDevice).port }}</b> <span class="text-charcoal-400 font-sans">({{ getConnectionInfo(guideDevice).protocol }})</span></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).port, 'Puerto')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">Ruta ADMS:</span> <b class="text-indigo-700 break-all select-all">{{ getConnectionInfo(guideDevice).path }}</b></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).path, 'Ruta ADMS')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">Número de Serie (SN):</span> <b class="text-emerald-700 break-all select-all">{{ guideDevice.serial }}</b></div>
              <button type="button" @click="copyText(guideDevice.serial, 'Número de Serie')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
          </div>
          <p class="text-[11px] text-charcoal-500 break-words">
            El reloj ZKTeco enviará automáticamente sus registros a <code class="break-all">/iclock/cdata?SN={{ guideDevice.serial }}</code> y los empleados nuevos se registrarán en su primera checada.
          </p>
        </div>

        <div v-else class="space-y-3.5 text-xs min-w-0">
          <p class="text-charcoal-600">
            Ingresa a la interfaz web del reloj Hikvision (<b>Red ➔ Avanzado ➔ HTTP(S) ➔ HTTP Listening</b>) y pega estos parámetros:
          </p>
          <div class="p-3.5 sm:p-4 rounded-2xl bg-offwhite border border-charcoal-200 space-y-3 mono-code min-w-0">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">IP/Domain Name:</span> <b class="text-charcoal-900 break-all select-all">{{ getConnectionInfo(guideDevice).host }}</b></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).host, 'Dominio')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">URL:</span> <b class="text-emerald-700 break-all select-all">{{ getConnectionInfo(guideDevice).path }}</b></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).path, 'URL Push')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div class="min-w-0"><span class="text-charcoal-400">Port / Protocol:</span> <b class="text-charcoal-900">{{ getConnectionInfo(guideDevice).port }} ({{ getConnectionInfo(guideDevice).protocol }})</b></div>
              <button type="button" @click="copyText(getConnectionInfo(guideDevice).port, 'Puerto')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-charcoal-200/80 min-w-0">
              <div class="min-w-0 overflow-x-auto"><span class="text-charcoal-400">Token:</span> <b class="text-charcoal-900 break-all select-all">{{ guideDevice.webhook_token }}</b></div>
              <button type="button" @click="copyText(guideDevice.webhook_token, 'Token')" class="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl sm:rounded-lg bg-white hover:bg-charcoal-100 border border-charcoal-200 text-charcoal-700 text-xs sm:text-[11px] font-sans font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar</button>
            </div>
          </div>
          <div class="p-3 rounded-xl bg-charcoal-50 border border-charcoal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            <span class="mono-code text-[11px] text-charcoal-600 break-all overflow-x-auto select-all">{{ getConnectionInfo(guideDevice).fullUrl }}</span>
            <button type="button" @click="copyWebhookUrl(getConnectionInfo(guideDevice).fullUrl)" class="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-[#18181B] hover:bg-black text-white text-xs sm:text-[11px] font-semibold cursor-pointer shrink-0 w-full sm:w-auto">Copiar URL completa</button>
          </div>
          <p class="text-[11px] text-charcoal-500">
            Cuando des de alta un empleado directamente en el reloj físico y realice su primera checada, aparecerá automáticamente en la pestaña de <b>Empleados y Biometría</b> de esta sucursal.
          </p>
        </div>
      </ModalBase>

    </div>
  `
};
