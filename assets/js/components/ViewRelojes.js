// Component: ViewRelojes
// Gestión de Relojes Checadores Biométricos Hikvision — Protocolo Unidireccional One-Way Push (Reloj ➔ Servidor)

import { ref, computed, onBeforeUnmount } from 'vue';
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
    isOwner: { type: Boolean, default: false },
    subscription: { type: Object, default: () => ({}) },
    isSyncing: { type: Boolean, default: false }
  },
  emits: ['refresh', 'toast'],
  setup(props, { emit, expose }) {
    const isAddModalOpen = ref(false);
    const isGuideModalOpen = ref(false);
    const guideDevice = ref(null);
    const busyDeviceId = ref(null);

    // Modal de configuración multi-empresa (ruteo de IDs del reloj -> empresas del mismo usuario)
    const isRoutingModalOpen = ref(false);
    const routingDevice = ref(null);
    const routingLoading = ref(false);
    const routingSaving = ref(false);
    const routingOwnerCompanyName = ref('');
    const routingAvailableCompanies = ref([]);
    const routingDetectedIds = ref([]);
    const routingActiveRuleIdx = ref(0);
    const routingForm = ref({
      es_compartido: false,
      politica_no_asignados: 'EMPRESA_BASE',
      sync_history: true,
      routes: []
    });

    // Modal de seguridad (solo OWNER + contraseña + código por correo al admin)
    const isSecurityModalOpen = ref(false);
    const securityMode = ref('RESET_RECORDS'); // 'RESET_RECORDS' | 'DELETE_CLOCK'
    const securityDevice = ref(null);
    const securityForm = ref({
      scope: 'all',
      date_from: '',
      date_to: '',
      delete_records: true,
      delete_orphan_employees: false,
      password: '',
      code: ''
    });
    const securitySendingCode = ref(false);
    const securitySubmitting = ref(false);
    const securityCodeSentTo = ref('');
    const securityCooldown = ref(0);
    let securityCooldownTimer = null;

    function clearCooldownTimer() {
      if (securityCooldownTimer) {
        clearInterval(securityCooldownTimer);
        securityCooldownTimer = null;
      }
    }

    onBeforeUnmount(() => {
      clearCooldownTimer();
    });

    function startCooldown(seconds = 45) {
      clearCooldownTimer();
      securityCooldown.value = seconds;
      securityCooldownTimer = setInterval(() => {
        if (securityCooldown.value <= 1) {
          securityCooldown.value = 0;
          clearCooldownTimer();
        } else {
          securityCooldown.value -= 1;
        }
      }, 1000);
    }

    function getDeviceRecordsCount(dev) {
      return Number(dev?.records_count ?? dev?.total_eventos ?? 0);
    }

    const canConfirmSecurityAction = computed(() => {
      if (securitySubmitting.value) return false;
      const pwdOk = (securityForm.value.password || '').trim().length > 0;
      const codeOk = /^\d{6}$/.test((securityForm.value.code || '').replace(/\s+/g, ''));
      if (!pwdOk || !codeOk) return false;
      if (securityMode.value === 'RESET_RECORDS' && securityForm.value.scope === 'range') {
        return Boolean(securityForm.value.date_from || securityForm.value.date_to);
      }
      return true;
    });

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

    function openSecurityModal(dev, mode) {
      if (!dev) return;
      if (!props.isOwner) {
        emit('toast', 'Solo el administrador propietario de la empresa puede realizar esta acción.', 'error');
        return;
      }
      securityDevice.value = dev;
      securityMode.value = mode;
      securityForm.value = {
        scope: 'all',
        date_from: '',
        date_to: '',
        delete_records: true,
        delete_orphan_employees: false,
        password: '',
        code: ''
      };
      securityCodeSentTo.value = '';
      securityCooldown.value = 0;
      clearCooldownTimer();
      isSecurityModalOpen.value = true;
    }

    function closeSecurityModal() {
      if (securitySubmitting.value) return;
      isSecurityModalOpen.value = false;
      securityDevice.value = null;
      securityForm.value.password = '';
      securityForm.value.code = '';
    }

    async function requestSecurityCode() {
      if (!securityDevice.value || securitySendingCode.value || securityCooldown.value > 0) return;
      securitySendingCode.value = true;
      try {
        const res = await fetch(`/api/devices/${securityDevice.value.id}/security-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: securityMode.value })
        });
        const data = await res.json();
        if (res.ok) {
          securityCodeSentTo.value = data.masked_email || 'correo del administrador';
          startCooldown(45);
          emit('toast', data.message || `Código enviado a ${securityCodeSentTo.value}`);
        } else {
          emit('toast', data.detail || 'No se pudo enviar el código de verificación', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al solicitar código de verificación', 'error');
      } finally {
        securitySendingCode.value = false;
      }
    }

    async function confirmSecurityAction() {
      if (!securityDevice.value || !canConfirmSecurityAction.value) return;
      const dev = securityDevice.value;
      const cleanCode = (securityForm.value.code || '').replace(/\s+/g, '');
      securitySubmitting.value = true;
      busyDeviceId.value = dev.id;
      try {
        let res;
        if (securityMode.value === 'RESET_RECORDS') {
          res = await fetch(`/api/devices/${dev.id}/reset-records`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              password: securityForm.value.password,
              code: cleanCode,
              scope: securityForm.value.scope,
              date_from: securityForm.value.date_from,
              date_to: securityForm.value.date_to,
              delete_orphan_employees: Boolean(securityForm.value.delete_orphan_employees)
            })
          });
        } else {
          res = await fetch(`/api/devices/${dev.id}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              password: securityForm.value.password,
              code: cleanCode,
              delete_records: Boolean(securityForm.value.delete_records),
              delete_orphan_employees: Boolean(securityForm.value.delete_records && securityForm.value.delete_orphan_employees)
            })
          });
        }
        const data = await res.json();
        if (res.ok) {
          const delRecs = Number(data.deleted_records || 0);
          const delEmps = Number(data.deleted_employees || 0);
          if (securityMode.value === 'RESET_RECORDS') {
            emit(
              'toast',
              `Historial reiniciado en '${dev.nombre}': ${delRecs} checadas eliminadas` +
                (delEmps > 0 ? ` y ${delEmps} empleados de prueba limpiados.` : '.')
            );
          } else {
            emit(
              'toast',
              `Reloj '${dev.nombre}' eliminado` +
                (delRecs > 0 ? ` junto con ${delRecs} checadas` : ' (historial conservado)') +
                '. Licencia liberada.'
            );
          }
          securitySubmitting.value = false;
          closeSecurityModal();
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo completar la operación', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al confirmar la operación', 'error');
      } finally {
        securitySubmitting.value = false;
        busyDeviceId.value = null;
      }
    }

    async function deleteClock(dev) {
      if (!dev) return;
      const recordsCount = getDeviceRecordsCount(dev);

      // Si el reloj tiene historial, exige flujo seguro (solo OWNER + contraseña + código por correo al admin)
      if (recordsCount > 0) {
        openSecurityModal(dev, 'DELETE_CLOCK');
        return;
      }

      // Si el reloj está vacío (0 checadas), puede eliminarse directamente sin código ni contraseña
      const ok = await confirmDialog({
        title: `¿Eliminar reloj '${dev.nombre}'?`,
        message: 'Este reloj no tiene registros de asistencia. Se desvinculará y se liberará 1 licencia de reloj de tu suscripción.',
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

    function parseRouteIdsPreview(rawText) {
      const text = String(rawText || '');
      const parts = text.split(/[,;\n\r]+/).map(s => s.trim()).filter(Boolean);
      const out = [];
      const seen = new Set();
      for (const tok of parts) {
        const m = tok.match(/^(\d+)\s*-\s*(\d+)$/);
        if (m) {
          let s = parseInt(m[1], 10);
          let e = parseInt(m[2], 10);
          if (s > e) { const tmp = s; s = e; e = tmp; }
          if (e - s <= 500) {
            const pad = (m[1].startsWith('0') && m[1].length === m[2].length) ? m[1].length : 0;
            for (let n = s; n <= e; n++) {
              const v = pad ? String(n).padStart(pad, '0') : String(n);
              if (!seen.has(v)) { seen.add(v); out.push(v); }
            }
            continue;
          }
        }
        if (!seen.has(tok)) { seen.add(tok); out.push(tok); }
      }
      return out;
    }

    function getCompanyBranchesForRouting(empresaId) {
      const comp = routingAvailableCompanies.value.find(c => Number(c.id) === Number(empresaId));
      return comp?.sucursales || [];
    }

    function getCompanyNameForRouting(empresaId) {
      const comp = routingAvailableCompanies.value.find(c => Number(c.id) === Number(empresaId));
      return comp?.nombre || `Empresa #${empresaId}`;
    }

    const routingAssignedIdMap = computed(() => {
      const map = new Map();
      if (!routingForm.value.es_compartido) return map;
      for (const r of (routingForm.value.routes || [])) {
        const compName = getCompanyNameForRouting(r.empresa_destino_id);
        for (const code of parseRouteIdsPreview(r.ids_text)) {
          if (!map.has(code)) {
            map.set(code, compName);
          }
        }
      }
      return map;
    });

    const routingDuplicateConflicts = computed(() => {
      if (!routingForm.value.es_compartido) return [];
      const seen = new Map();
      const conflicts = [];
      for (const r of (routingForm.value.routes || [])) {
        const compName = getCompanyNameForRouting(r.empresa_destino_id);
        for (const code of parseRouteIdsPreview(r.ids_text)) {
          if (seen.has(code) && seen.get(code) !== compName) {
            conflicts.push(`ID #${code} (${seen.get(code)} y ${compName})`);
          } else {
            seen.set(code, compName);
          }
        }
      }
      return conflicts;
    });

    const canSaveRouting = computed(() => {
      if (routingLoading.value || routingSaving.value) return false;
      if (routingDuplicateConflicts.value.length > 0) return false;
      return true;
    });

    function addRoutingRule() {
      const usedEmpIds = new Set(routingForm.value.routes.map(r => Number(r.empresa_destino_id)));
      const nextComp = routingAvailableCompanies.value.find(c => !usedEmpIds.has(Number(c.id))) || routingAvailableCompanies.value[0];
      if (!nextComp) return;
      const firstSuc = nextComp.sucursales?.[0]?.id || 0;
      routingForm.value.routes.push({
        empresa_destino_id: Number(nextComp.id),
        sucursal_destino_id: Number(firstSuc),
        ids_text: ''
      });
      routingActiveRuleIdx.value = routingForm.value.routes.length - 1;
    }

    function removeRoutingRule(idx) {
      routingForm.value.routes.splice(idx, 1);
      if (routingActiveRuleIdx.value >= routingForm.value.routes.length) {
        routingActiveRuleIdx.value = Math.max(0, routingForm.value.routes.length - 1);
      }
    }

    function onRoutingCompanyChange(rule) {
      const sucs = getCompanyBranchesForRouting(rule.empresa_destino_id);
      rule.sucursal_destino_id = sucs[0]?.id ? Number(sucs[0].id) : 0;
    }

    function toggleDetectedIdIntoActiveRule(code) {
      if (!routingForm.value.es_compartido) return;
      if (!routingForm.value.routes.length) {
        addRoutingRule();
      }
      const idx = Math.min(routingActiveRuleIdx.value, routingForm.value.routes.length - 1);
      const rule = routingForm.value.routes[idx];
      if (!rule) return;
      const current = parseRouteIdsPreview(rule.ids_text);
      const strCode = String(code).trim();
      const pos = current.indexOf(strCode);
      if (pos >= 0) {
        current.splice(pos, 1);
      } else {
        // Si estaba asignado en otra regla, avisar en lugar de duplicar
        const assignedTo = routingAssignedIdMap.value.get(strCode);
        if (assignedTo) {
          emit('toast', `El ID #${strCode} ya está asignado a ${assignedTo}.`, 'error');
          return;
        }
        current.push(strCode);
      }
      rule.ids_text = current.join(', ');
    }

    async function openRoutingModal(dev) {
      if (!dev || dev.is_shared_readonly) return;
      routingDevice.value = dev;
      routingLoading.value = true;
      routingSaving.value = false;
      routingActiveRuleIdx.value = 0;
      isRoutingModalOpen.value = true;
      try {
        const res = await fetch(`/api/devices/${dev.id}/routing`);
        const data = await res.json();
        if (!res.ok) {
          emit('toast', data.detail || 'No se pudo cargar la configuración de empresas', 'error');
          isRoutingModalOpen.value = false;
          return;
        }
        routingOwnerCompanyName.value = data.empresa_nombre || 'Empresa principal';
        routingAvailableCompanies.value = Array.isArray(data.available_companies) ? data.available_companies : [];
        routingDetectedIds.value = Array.isArray(data.detected_ids) ? data.detected_ids : [];
        routingForm.value = {
          es_compartido: Boolean(data.es_compartido),
          politica_no_asignados: data.politica_no_asignados || 'EMPRESA_BASE',
          sync_history: true,
          routes: (Array.isArray(data.routes) ? data.routes : []).map(r => ({
            empresa_destino_id: Number(r.empresa_destino_id),
            sucursal_destino_id: Number(r.sucursal_destino_id),
            ids_text: r.ids_text || (Array.isArray(r.ids) ? r.ids.join(', ') : '')
          }))
        };
        if (routingForm.value.es_compartido && !routingForm.value.routes.length && routingAvailableCompanies.value.length) {
          addRoutingRule();
        }
      } catch (e) {
        emit('toast', 'Error de red al cargar configuración de empresas', 'error');
        isRoutingModalOpen.value = false;
      } finally {
        routingLoading.value = false;
      }
    }

    function toggleRoutingEnabled() {
      routingForm.value.es_compartido = !routingForm.value.es_compartido;
      if (routingForm.value.es_compartido && !routingForm.value.routes.length && routingAvailableCompanies.value.length) {
        addRoutingRule();
      }
    }

    function closeRoutingModal() {
      if (routingSaving.value) return;
      isRoutingModalOpen.value = false;
      routingDevice.value = null;
    }

    async function saveRoutingConfig() {
      if (!routingDevice.value || !canSaveRouting.value) return;
      routingSaving.value = true;
      try {
        const res = await fetch(`/api/devices/${routingDevice.value.id}/routing`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            es_compartido: Boolean(routingForm.value.es_compartido),
            politica_no_asignados: routingForm.value.politica_no_asignados,
            sync_history: Boolean(routingForm.value.sync_history),
            routes: routingForm.value.routes.map(r => ({
              empresa_destino_id: Number(r.empresa_destino_id),
              sucursal_destino_id: Number(r.sucursal_destino_id),
              ids_text: r.ids_text || ''
            }))
          })
        });
        const data = await res.json();
        if (res.ok) {
          const hs = data.history_sync;
          const syncNote = (hs && Number(hs.moved_records || 0) > 0)
            ? ` Historial sincronizado: ${hs.moved_records} checadas reubicadas` +
              (hs.created_employees > 0 ? `, ${hs.created_employees} colaboradores creados.` : '.')
            : '';
          emit('toast', (routingForm.value.es_compartido
            ? `Ruteo multi-empresa guardado para '${routingDevice.value.nombre}'.`
            : `Reloj '${routingDevice.value.nombre}' configurado en modo estándar (una sola empresa).`) + syncNote);
          isRoutingModalOpen.value = false;
          routingDevice.value = null;
          emit('refresh');
        } else {
          emit('toast', data.detail || 'No se pudo guardar el ruteo multi-empresa', 'error');
        }
      } catch (e) {
        emit('toast', 'Error de red al guardar configuración de empresas', 'error');
      } finally {
        routingSaving.value = false;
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
      isRoutingModalOpen,
      routingDevice,
      routingLoading,
      routingSaving,
      routingOwnerCompanyName,
      routingAvailableCompanies,
      routingDetectedIds,
      routingActiveRuleIdx,
      routingForm,
      routingAssignedIdMap,
      routingDuplicateConflicts,
      canSaveRouting,
      parseRouteIdsPreview,
      getCompanyBranchesForRouting,
      getCompanyNameForRouting,
      addRoutingRule,
      removeRoutingRule,
      onRoutingCompanyChange,
      toggleDetectedIdIntoActiveRule,
      openRoutingModal,
      toggleRoutingEnabled,
      closeRoutingModal,
      saveRoutingConfig,
      isSecurityModalOpen,
      securityMode,
      securityDevice,
      securityForm,
      securitySendingCode,
      securitySubmitting,
      securityCodeSentTo,
      securityCooldown,
      canConfirmSecurityAction,
      getDeviceRecordsCount,
      openSecurityModal,
      closeSecurityModal,
      requestSecurityCode,
      confirmSecurityAction,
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
                  <span v-if="dev.is_shared_readonly" class="text-[11px] sm:text-xs font-semibold px-2.5 py-0.5 sm:py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 inline-flex items-center gap-1">
                    <i class="ph ph-buildings text-xs"></i>
                    <span>Compartido desde {{ dev.owner_empresa_nombre }}</span>
                  </span>
                  <span v-if="dev.is_shared_readonly" class="text-[11px] sm:text-xs font-semibold px-2 py-0.5 sm:py-1 rounded-full bg-charcoal-100 text-charcoal-600 inline-flex items-center gap-1">
                    <i class="ph ph-lock-simple text-xs"></i>
                    <span>Solo lectura</span>
                  </span>
                  <span v-else-if="dev.es_compartido && dev.shared_companies_count > 0" class="text-[11px] sm:text-xs font-semibold px-2.5 py-0.5 sm:py-1 rounded-full bg-[#18181B] text-white inline-flex items-center gap-1">
                    <i class="ph ph-buildings text-xs"></i>
                    <span>Multi-empresa (+{{ dev.shared_companies_count }})</span>
                  </span>
                  <span class="text-[11px] sm:text-xs mono-code font-semibold uppercase tracking-wider text-charcoal-400">{{ dev.marca || 'HIKVISION' }}</span>
                </div>
                <p class="text-xs sm:text-sm text-charcoal-600 break-words">{{ dev.area_asignada }} • {{ dev.ubicacion }}</p>
                <p class="text-xs font-medium flex items-center gap-1.5 text-charcoal-500">
                  <i class="ph ph-clock-clockwise text-sm text-charcoal-400 shrink-0"></i>
                  <span class="truncate">{{ dev.ultima_sincronizacion ? ('Última sincronización ' + dev.ultima_sincronizacion) : 'Sin sincronizaciones' }}</span>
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
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">Última sincronización</span>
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
              <div v-if="!dev.is_shared_readonly" class="space-y-1 sm:col-span-2 min-w-0">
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

              <!-- Resumen Multi-Empresa en reloj propio -->
              <div v-if="!dev.is_shared_readonly && dev.es_compartido" class="space-y-1.5 sm:col-span-2 min-w-0 pt-2 border-t border-charcoal-200/70">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400">Ruteo Multi-Empresa</span>
                  <span class="text-[11px] text-charcoal-500">
                    {{ dev.politica_no_asignados === 'IGNORAR' ? 'No asignados: Ignorar' : 'No asignados: Empresa principal' }}
                  </span>
                </div>
                <div v-if="dev.shared_companies_summary && dev.shared_companies_summary.length" class="flex flex-wrap gap-1.5">
                  <span
                    v-for="(sc, idx) in dev.shared_companies_summary"
                    :key="idx"
                    class="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-charcoal-200 text-charcoal-700 inline-flex items-center gap-1.5">
                    <span>{{ sc.empresa_nombre }}<span v-if="sc.sucursal_nombre" class="text-charcoal-400 font-normal"> · {{ sc.sucursal_nombre }}</span></span>
                    <span class="mono-code text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-800">{{ sc.ids_count }} ID{{ sc.ids_count === 1 ? '' : 's' }}</span>
                  </span>
                </div>
                <p v-else class="text-xs text-charcoal-500">Modo multi-empresa activo sin empresas secundarias asignadas.</p>
              </div>

              <!-- IDs asignados en reloj compartido (solo lectura) -->
              <div v-if="dev.is_shared_readonly" class="space-y-1.5 sm:col-span-2 min-w-0 pt-2 border-t border-charcoal-200/70">
                <span class="text-[11px] font-bold uppercase tracking-wider text-charcoal-400 block">
                  IDs del reloj asignados a esta empresa ({{ dev.assigned_ids_count || 0 }})
                </span>
                <div v-if="dev.assigned_ids && dev.assigned_ids.length" class="flex flex-wrap gap-1.5">
                  <span
                    v-for="cid in dev.assigned_ids.slice(0, 18)"
                    :key="cid"
                    class="text-[11px] font-bold mono-code px-2 py-0.5 rounded-lg bg-white border border-charcoal-200 text-charcoal-800">
                    #{{ cid }}
                  </span>
                  <span
                    v-if="dev.assigned_ids.length > 18"
                    class="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-charcoal-100 text-charcoal-600">
                    +{{ dev.assigned_ids.length - 18 }} más
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Action Buttons: solo lectura para compartidos, acciones completas para propios -->
          <div v-if="dev.is_shared_readonly" class="pt-4 sm:pt-5 border-t border-charcoal-100 flex items-center justify-between gap-3 text-xs text-charcoal-500">
            <span class="flex items-center gap-2 min-w-0">
              <i class="ph ph-lock-simple text-sm text-charcoal-400 shrink-0"></i>
              <span class="truncate">Administrado desde <b class="text-charcoal-700">{{ dev.owner_empresa_nombre }}</b> (solo lectura)</span>
            </span>
          </div>

          <div v-else class="pt-4 sm:pt-5 border-t border-charcoal-100 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2 sm:gap-3">
            <div class="contents sm:flex sm:flex-wrap sm:items-center sm:gap-2">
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
              <button
                type="button"
                @click="openRoutingModal(dev)"
                class="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 px-3 sm:px-4 py-2.5 rounded-2xl sm:rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer"
                :class="dev.es_compartido
                  ? 'bg-[#18181B] hover:bg-black text-white'
                  : 'bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800'">
                <i class="ph ph-buildings text-base shrink-0"></i>
                <span>Empresas</span>
              </button>
            </div>

            <div class="col-span-2 sm:col-span-1 flex flex-wrap items-center justify-end gap-2">
              <button
                v-if="isOwner && getDeviceRecordsCount(dev) > 0"
                type="button"
                :disabled="busyDeviceId === dev.id"
                @click="openSecurityModal(dev, 'RESET_RECORDS')"
                class="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-3.5 py-2.5 rounded-2xl sm:rounded-full text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50">
                <i class="ph ph-clock-counter-clockwise text-base shrink-0"></i>
                <span>Reiniciar Historial</span>
              </button>
              <button
                type="button"
                :disabled="busyDeviceId === dev.id"
                @click="deleteClock(dev)"
                class="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 px-4 py-2.5 rounded-2xl sm:rounded-full text-rose-600 sm:text-charcoal-500 hover:text-rose-700 bg-rose-50/50 sm:bg-transparent hover:bg-rose-50 border border-rose-200/70 sm:border-0 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50">
                <i class="ph ph-trash text-base shrink-0"></i>
                <span>Eliminar Reloj</span>
              </button>
            </div>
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

      <!-- MODAL DE SEGURIDAD: REINICIAR HISTORIAL / ELIMINAR RELOJ CON HISTORIAL (SOLO OWNER + CONTRASEÑA + CÓDIGO CORREO ADMIN) -->
      <ModalBase
        v-if="isSecurityModalOpen && securityDevice"
        :title="securityMode === 'RESET_RECORDS' ? ('Reiniciar Historial — ' + securityDevice.nombre) : ('Eliminar Reloj con Historial — ' + securityDevice.nombre)"
        subtitle="Operación protegida exclusiva del administrador propietario de la empresa."
        :confirmLabel="securitySubmitting ? 'Procesando...' : (securityMode === 'RESET_RECORDS' ? 'Confirmar Reinicio' : 'Confirmar Eliminación')"
        :confirmDisabled="!canConfirmSecurityAction"
        size="lg"
        @close="closeSecurityModal"
        @confirm="confirmSecurityAction">
        <div class="space-y-4 text-xs">
          <!-- Banner de advertencia -->
          <div class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3">
            <i class="ph ph-warning-octagon text-xl text-rose-600 shrink-0 mt-0.5"></i>
            <div class="space-y-1">
              <p class="font-bold">
                Este reloj cuenta con <span class="mono-code">{{ getDeviceRecordsCount(securityDevice) }}</span> checadas registradas.
              </p>
              <p class="text-[11px] text-rose-700 leading-relaxed">
                {{ securityMode === 'RESET_RECORDS'
                  ? 'Las checadas eliminadas no se podrán recuperar. Para confirmar, ingresa tu contraseña de administrador y el código de 6 dígitos enviado a tu correo.'
                  : 'Esta acción desvinculará el reloj y liberará su licencia. Por contar con historial, requiere contraseña de administrador y código de verificación enviado únicamente al correo del administrador.' }}
              </p>
            </div>
          </div>

          <!-- Opciones para REINICIAR HISTORIAL -->
          <div v-if="securityMode === 'RESET_RECORDS'" class="space-y-3 p-3.5 rounded-2xl bg-offwhite border border-charcoal-200">
            <label class="block font-bold text-charcoal-800">Alcance de la limpieza</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                @click="securityForm.scope = 'all'"
                class="p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="securityForm.scope === 'all' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white text-charcoal-800 border-charcoal-200'">
                <div class="font-bold">Todo el historial</div>
                <div class="text-[10px]" :class="securityForm.scope === 'all' ? 'text-charcoal-300' : 'text-charcoal-500'">Deja este reloj en 0 checadas</div>
              </button>
              <button
                type="button"
                @click="securityForm.scope = 'range'"
                class="p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="securityForm.scope === 'range' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white text-charcoal-800 border-charcoal-200'">
                <div class="font-bold">Por rango de fechas</div>
                <div class="text-[10px]" :class="securityForm.scope === 'range' ? 'text-charcoal-300' : 'text-charcoal-500'">Limpia solo días de prueba</div>
              </button>
            </div>

            <div v-if="securityForm.scope === 'range'" class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label class="block font-semibold text-charcoal-700 mb-1">Desde (fecha)</label>
                <input v-model="securityForm.date_from" type="date" class="w-full h-10 px-3 rounded-xl border border-charcoal-200 bg-white">
              </div>
              <div>
                <label class="block font-semibold text-charcoal-700 mb-1">Hasta (fecha)</label>
                <input v-model="securityForm.date_to" type="date" class="w-full h-10 px-3 rounded-xl border border-charcoal-200 bg-white">
              </div>
            </div>

            <label class="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
              <input v-model="securityForm.delete_orphan_employees" type="checkbox" class="mt-0.5 rounded border-charcoal-300">
              <span class="text-charcoal-700 leading-snug">
                Eliminar también empleados de prueba que queden sin checadas en ningún otro reloj.
              </span>
            </label>
          </div>

          <!-- Opciones para ELIMINAR RELOJ CON HISTORIAL -->
          <div v-else class="space-y-3 p-3.5 rounded-2xl bg-offwhite border border-charcoal-200">
            <label class="block font-bold text-charcoal-800">¿Qué deseas hacer con las {{ getDeviceRecordsCount(securityDevice) }} checadas?</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                @click="securityForm.delete_records = true"
                class="p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="securityForm.delete_records ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-charcoal-800 border-charcoal-200'">
                <div class="font-bold">Eliminar reloj y checadas</div>
                <div class="text-[10px]" :class="securityForm.delete_records ? 'text-rose-100' : 'text-charcoal-500'">Ideal para retirar relojes de prueba</div>
              </button>
              <button
                type="button"
                @click="securityForm.delete_records = false; securityForm.delete_orphan_employees = false"
                class="p-3 rounded-xl border text-left transition-all cursor-pointer"
                :class="!securityForm.delete_records ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-white text-charcoal-800 border-charcoal-200'">
                <div class="font-bold">Solo desvincular reloj</div>
                <div class="text-[10px]" :class="!securityForm.delete_records ? 'text-charcoal-300' : 'text-charcoal-500'">Conserva el historial en reportes</div>
              </button>
            </div>

            <label v-if="securityForm.delete_records" class="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
              <input v-model="securityForm.delete_orphan_employees" type="checkbox" class="mt-0.5 rounded border-charcoal-300">
              <span class="text-charcoal-700 leading-snug">
                Eliminar también empleados de prueba que queden sin checadas en ningún otro reloj.
              </span>
            </label>
          </div>

          <!-- Paso 1: Solicitar código al correo del administrador -->
          <div class="p-3.5 rounded-2xl bg-white border border-charcoal-200 space-y-2.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <p class="font-bold text-charcoal-900">1. Código de verificación por correo</p>
                <p class="text-[11px] text-charcoal-500">
                  {{ securityCodeSentTo
                    ? ('Código de 6 dígitos enviado a ' + securityCodeSentTo)
                    : 'Se enviará un código de 6 dígitos únicamente al correo del administrador.' }}
                </p>
              </div>
              <button
                type="button"
                :disabled="securitySendingCode || securityCooldown > 0"
                @click="requestSecurityCode"
                class="min-h-[40px] px-4 py-2 rounded-xl bg-[#18181B] hover:bg-black text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 transition-all">
                {{ securitySendingCode
                  ? 'Enviando...'
                  : (securityCooldown > 0
                    ? ('Reenviar en ' + securityCooldown + 's')
                    : (securityCodeSentTo ? 'Reenviar Código' : 'Enviar Código al Admin')) }}
              </button>
            </div>
          </div>

          <!-- Paso 2: Contraseña + Código -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">2. Contraseña del administrador</label>
              <input
                v-model="securityForm.password"
                type="password"
                autocomplete="current-password"
                placeholder="Tu contraseña actual"
                class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
            <div>
              <label class="block font-bold text-charcoal-800 mb-1">3. Código de 6 dígitos</label>
              <input
                v-model="securityForm.code"
                type="text"
                inputmode="numeric"
                maxlength="6"
                placeholder="000000"
                class="w-full h-11 px-3.5 rounded-xl border border-charcoal-200 mono-code tracking-widest text-center font-bold focus:outline-none focus:ring-2 focus:ring-charcoal-900">
            </div>
          </div>
        </div>
      </ModalBase>

      <!-- MODAL: CONFIGURACIÓN MULTI-EMPRESA DEL RELOJ -->
      <ModalBase
        v-if="isRoutingModalOpen && routingDevice"
        :title="'Empresas del Reloj — ' + routingDevice.nombre"
        subtitle="Enruta IDs dados de alta en este reloj físico hacia otras empresas de tu cuenta sin conflictos con áreas."
        :confirmLabel="routingSaving ? 'Guardando...' : 'Guardar Configuración'"
        :confirmDisabled="!canSaveRouting"
        size="xl"
        @close="closeRoutingModal"
        @confirm="saveRoutingConfig">

        <div v-if="routingLoading" class="py-10 text-center text-xs text-charcoal-500">
          Cargando configuración de empresas...
        </div>

        <div v-else class="space-y-4 text-xs">
          <!-- Toggle principal: modo normal vs multi-empresa -->
          <div
            @click="toggleRoutingEnabled"
            class="p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-4 select-none"
            :class="routingForm.es_compartido ? 'bg-offwhite border-charcoal-900' : 'bg-offwhite border-charcoal-200 hover:border-charcoal-300'">
            <div class="space-y-0.5 min-w-0">
              <p class="font-bold text-charcoal-900 text-xs sm:text-sm">Este reloj checa para más de una empresa</p>
              <p class="text-[11px] text-charcoal-500 leading-relaxed">
                Por defecto todas las checadas se registran en <b>{{ routingOwnerCompanyName }}</b>. Al activarlo podrás asignar IDs del reloj que se enviarán únicamente a otras empresas de tu cuenta.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              :aria-checked="routingForm.es_compartido"
              class="w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer"
              :class="routingForm.es_compartido ? 'bg-[#18181B]' : 'bg-charcoal-300'">
              <span
                class="block w-5 h-5 rounded-full bg-white shadow-xs transition-transform absolute top-0.5 left-0.5"
                :class="routingForm.es_compartido ? 'translate-x-5' : 'translate-x-0'"></span>
            </button>
          </div>

          <template v-if="routingForm.es_compartido">
            <!-- Política para IDs no asignados -->
            <div class="space-y-2">
              <label class="block font-bold text-charcoal-800">¿Qué hacer con los IDs que no estén en ninguna lista?</label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  @click="routingForm.politica_no_asignados = 'EMPRESA_BASE'"
                  class="p-3 rounded-2xl border text-left transition-all cursor-pointer"
                  :class="routingForm.politica_no_asignados !== 'IGNORAR' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-offwhite text-charcoal-800 border-charcoal-200 hover:bg-white'">
                  <div class="font-bold text-xs">Enviar a {{ routingOwnerCompanyName }}</div>
                  <div class="text-[10px]" :class="routingForm.politica_no_asignados !== 'IGNORAR' ? 'text-charcoal-300' : 'text-charcoal-500'">Comportamiento recomendado por defecto</div>
                </button>
                <button
                  type="button"
                  @click="routingForm.politica_no_asignados = 'IGNORAR'"
                  class="p-3 rounded-2xl border text-left transition-all cursor-pointer"
                  :class="routingForm.politica_no_asignados === 'IGNORAR' ? 'bg-[#18181B] text-white border-[#18181B]' : 'bg-offwhite text-charcoal-800 border-charcoal-200 hover:bg-white'">
                  <div class="font-bold text-xs">Ignorar checada</div>
                  <div class="text-[10px]" :class="routingForm.politica_no_asignados === 'IGNORAR' ? 'text-charcoal-300' : 'text-charcoal-500'">Solo se aceptan IDs asignados explícitamente</div>
                </button>
              </div>
            </div>

            <!-- Sin otras empresas disponibles -->
            <div v-if="!routingAvailableCompanies.length" class="p-4 rounded-2xl bg-offwhite border border-charcoal-200 text-charcoal-600 flex items-start gap-3">
              <i class="ph ph-info text-lg text-charcoal-400 shrink-0 mt-0.5"></i>
              <p class="leading-relaxed">
                Aún no tienes otras empresas registradas bajo tu cuenta. Crea o administra otra empresa desde el selector superior para poder asignarle IDs de este reloj.
              </p>
            </div>

            <!-- Lista de reglas por empresa -->
            <div v-else class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <label class="font-bold text-charcoal-800">Empresas secundarias e IDs del reloj</label>
                <button
                  type="button"
                  @click="addRoutingRule"
                  class="px-3 py-1.5 rounded-full bg-charcoal-100 hover:bg-charcoal-200 text-charcoal-800 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                  <i class="ph ph-plus-circle text-sm"></i>
                  <span>Agregar Empresa</span>
                </button>
              </div>

              <!-- Alerta de IDs duplicados -->
              <div v-if="routingDuplicateConflicts.length" class="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5">
                <i class="ph ph-warning-circle text-base text-rose-600 shrink-0 mt-0.5"></i>
                <div class="space-y-0.5">
                  <p class="font-bold">Hay IDs asignados a más de una empresa:</p>
                  <p class="text-[11px]">{{ routingDuplicateConflicts.join(' · ') }}</p>
                </div>
              </div>

              <div v-if="!routingForm.routes.length" class="p-4 rounded-2xl bg-offwhite border border-dashed border-charcoal-300 text-center text-charcoal-500">
                Haz clic en <b>Agregar Empresa</b> para asignar IDs del reloj a otra empresa.
              </div>

              <div
                v-for="(rule, idx) in routingForm.routes"
                :key="idx"
                @click="routingActiveRuleIdx = idx"
                class="p-4 rounded-2xl border space-y-3 transition-colors"
                :class="routingActiveRuleIdx === idx ? 'bg-white border-charcoal-900 shadow-xs' : 'bg-offwhite border-charcoal-200'">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-bold text-charcoal-700 mb-1">Empresa Destino</label>
                    <select
                      v-model.number="rule.empresa_destino_id"
                      @change="onRoutingCompanyChange(rule)"
                      class="w-full h-10 px-3 rounded-xl border border-charcoal-200 bg-white">
                      <option v-for="c in routingAvailableCompanies" :key="c.id" :value="c.id">{{ c.nombre }}</option>
                    </select>
                  </div>
                  <div class="flex items-end gap-2">
                    <div class="flex-1 min-w-0">
                      <label class="block font-bold text-charcoal-700 mb-1">Sucursal Destino</label>
                      <select
                        v-model.number="rule.sucursal_destino_id"
                        class="w-full h-10 px-3 rounded-xl border border-charcoal-200 bg-white">
                        <option v-for="s in getCompanyBranchesForRouting(rule.empresa_destino_id)" :key="s.id" :value="s.id">{{ s.nombre }}</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      @click.stop="removeRoutingRule(idx)"
                      title="Quitar empresa"
                      class="h-10 w-10 rounded-xl bg-white hover:bg-rose-50 border border-charcoal-200 hover:border-rose-200 text-charcoal-500 hover:text-rose-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors">
                      <i class="ph ph-trash text-base"></i>
                    </button>
                  </div>
                </div>

                <div>
                  <div class="flex items-center justify-between gap-2 mb-1">
                    <label class="font-bold text-charcoal-700">IDs dados de alta en el reloj (separados por comas)</label>
                    <span class="mono-code text-[11px] font-semibold text-charcoal-500">
                      {{ parseRouteIdsPreview(rule.ids_text).length }} ID{{ parseRouteIdsPreview(rule.ids_text).length === 1 ? '' : 's' }}
                    </span>
                  </div>
                  <input
                    v-model="rule.ids_text"
                    type="text"
                    placeholder="Ej: 130, 140, 200-210"
                    class="w-full h-10 px-3.5 rounded-xl border border-charcoal-200 bg-white mono-code focus:outline-none focus:ring-2 focus:ring-charcoal-900">
                  <p class="text-[10px] text-charcoal-400 mt-1">
                    Puedes escribir IDs exactos separados por comas (ej. <span class="mono-code">130, 140</span>) o rangos (ej. <span class="mono-code">200-210</span>).
                  </p>
                </div>
              </div>
            </div>

            <!-- Lista rápida de IDs detectados en este reloj -->
            <div v-if="routingDetectedIds.length && routingAvailableCompanies.length" class="p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 space-y-2">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="font-bold text-charcoal-800 flex items-center gap-1.5">
                  <i class="ph ph-list-numbers text-sm text-charcoal-500"></i>
                  <span>IDs detectados en este reloj ({{ routingDetectedIds.length }})</span>
                </span>
                <span class="text-[11px] text-charcoal-500">
                  Haz clic en un ID para agregarlo o quitarlo de la empresa seleccionada arriba
                </span>
              </div>
              <div class="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-0.5">
                <button
                  v-for="item in routingDetectedIds"
                  :key="item.codigo_empleado"
                  type="button"
                  @click="toggleDetectedIdIntoActiveRule(item.codigo_empleado)"
                  class="px-2.5 py-1 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                  :class="routingAssignedIdMap.has(item.codigo_empleado)
                    ? 'bg-[#18181B] text-white border-[#18181B]'
                    : 'bg-white text-charcoal-700 border-charcoal-200 hover:border-charcoal-400'">
                  <span class="mono-code font-bold">#{{ item.codigo_empleado }}</span>
                  <span class="truncate max-w-[140px]" :class="routingAssignedIdMap.has(item.codigo_empleado) ? 'text-charcoal-200' : 'text-charcoal-500'">{{ item.nombre }}</span>
                  <span
                    v-if="routingAssignedIdMap.has(item.codigo_empleado)"
                    class="text-[10px] px-1.5 py-0.2 rounded-full bg-white/15 text-white">
                    {{ routingAssignedIdMap.get(item.codigo_empleado) }}
                  </span>
                </button>
              </div>
            </div>
          </template>

          <!-- Opción para sincronizar historial previo -->
          <label class="flex items-start gap-2.5 p-3.5 rounded-2xl bg-offwhite border border-charcoal-200 cursor-pointer select-none">
            <input v-model="routingForm.sync_history" type="checkbox" class="mt-0.5 rounded border-charcoal-300">
            <div class="space-y-0.5 leading-snug">
              <p class="font-bold text-charcoal-900">Sincronizar también el historial previo de este reloj</p>
              <p class="text-[11px] text-charcoal-500">
                Mueve automáticamente las checadas anteriores y fichas de los IDs asignados hacia su empresa destino, limpiando duplicados en la empresa origen.
              </p>
            </div>
          </label>
        </div>
      </ModalBase>

    </div>
  `
};
