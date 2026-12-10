import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import PantallaCocina from './PantallaCocina'
import VistaSala from './VistaSala'
import Dashboard from './Dashboard'
import Encabezado from './Encabezado'
import ModalNuevoPedido from './ModalNuevoPedido'

import ModalGestionarProductos from './ModalGestionarProductos'

import { supabase } from '../supabase'
import { predecirTiempo } from '../services/mistral'
import { puede } from '../services/permisos'
import useNotificacionSonido from '../hooks/useNotificacionSonido'
import ModalConfigurarMesas from './ModalConfigurarMesas'
import ModalGestionarCategorias from './ModalGestionarCategorias'
import ModalEquipo from './ModalEquipo'
import ModalConfiguracionComercio from './ModalConfiguracionComercio'
import ModalLlamadas from './ModalLlamadas'
const DELAY_ENTREGADO_MS = 8000
const AI_TIME_PREDICTION_ENABLED = import.meta.env.VITE_ENABLE_AI_TIME_PREDICTION === 'true'

export default function AdminPanel() {
  const { comercio_slug } = useParams()
  const { usuario, logout } = useAuth()
  const [vista, setVista] = useState('cocina')
  const [pedidos, setPedidos] = useState([])
  const [ahora, setAhora] = useState(Date.now())
  const [modalAbierto, setModalAbierto] = useState(false)
  const [modalProductosAbierto, setModalProductosAbierto] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [comercioId, setComercioId] = useState(null)
  const [tiemposEstimados, setTiemposEstimados] = useState({})
  const [modalQRAbierto, setModalQRAbierto] = useState(false)
  const [modalCategoriasAbierto, setModalCategoriasAbierto] = useState(false)
  const [modalEquipoAbierto, setModalEquipoAbierto] = useState(false)
  const [modalConfiguracionAbierto, setModalConfiguracionAbierto] = useState(false)
  const [modalLlamadasAbierto, setModalLlamadasAbierto] = useState(false)
  const [llamadas, setLlamadas] = useState([])
  const [mesasActivas, setMesasActivas] = useState([])
  const [solicitudesMesa, setSolicitudesMesa] = useState([])
  const prediccionesEnVueloRef = useRef(new Set())

  useNotificacionSonido(pedidos)

  const slugAUsar = comercio_slug || 'cafe-central'
  const rol = usuario?.rol

  useEffect(() => {
    if (!puede(rol, 'verSala') && vista === 'sala') setVista('cocina')
    if (!puede(rol, 'verDashboard') && vista === 'dashboard') setVista('cocina')
  }, [rol, vista])

  const calcularPrediccion = useCallback(async (pedido) => {
    if (pedido.estado !== 'pendiente') return
    if (tiemposEstimados[pedido.id]) return
    if (prediccionesEnVueloRef.current.has(pedido.id)) return

    if (!AI_TIME_PREDICTION_ENABLED) {
      setTiemposEstimados((prev) => ({ ...prev, [pedido.id]: 5 }))
      return
    }

    prediccionesEnVueloRef.current.add(pedido.id)

    try {
      const productos = pedido.productos || []
      const totalItems = productos.reduce((sum, p) => sum + (p.cantidad ?? 1), 0)
      const hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
      const activos = pedidos.filter((p) => p.estado === 'pendiente' || p.estado === 'preparando').length

      const estimado = await predecirTiempo(productos, totalItems, hora, activos)
      if (estimado) {
        setTiemposEstimados((prev) => ({ ...prev, [pedido.id]: estimado }))
      }
    } catch (error) {
      console.error('Error prediciendo tiempo:', error)
    } finally {
      prediccionesEnVueloRef.current.delete(pedido.id)
    }
  }, [pedidos, tiemposEstimados])

  useEffect(() => {
    let activo = true
    let canalLlamadas = null

    async function init() {
      const { data: comercio } = await supabase
        .from('comercios')
        .select('id')
        .eq('slug', slugAUsar)
        .single()

      if (!activo) return

      if (!comercio) {
        console.error('No se encontró el comercio:', slugAUsar)
        setCargando(false)
        return
      }
      setComercioId(comercio.id)

      // Cargar llamadas pendientes
      const { data: llamadasData } = await supabase
        .from('llamadas_mozo')
        .select('*')
        .eq('comercio_id', comercio.id)
        .eq('estado', 'pendiente')
        .order('creado_at', { ascending: false })

      if (!activo) return
      if (llamadasData) setLlamadas(llamadasData)

      // Realtime · nombre único por instancia evita `.on()` after `.subscribe()`.
      canalLlamadas = supabase
        .channel(`llamadas-${comercio.id}-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'llamadas_mozo', filter: `comercio_id=eq.${comercio.id}` }, (payload) => {
          if (payload.eventType === 'INSERT') {
            setLlamadas((prev) => [payload.new, ...prev])
          } else if (payload.eventType === 'UPDATE') {
            setLlamadas((prev) => prev.filter((l) => l.id !== payload.new.id || payload.new.estado === 'pendiente').map((l) => l.id === payload.new.id ? payload.new : l).filter((l) => l.estado === 'pendiente'))
          } else if (payload.eventType === 'DELETE') {
            setLlamadas((prev) => prev.filter((l) => l.id !== payload.old.id))
          }
        })
        .subscribe()

      const { data, error } = await supabase
        .from('pedidos')
        .select('*, mesas(numero_mesa)')
        .eq('comercio_id', comercio.id)
        .neq('estado', 'archivado')
        .neq('estado', 'cancelado')
        .order('creado_at', { ascending: false })

      if (!activo) return

      if (error) {
        console.error('Error cargando pedidos:', error)
      } else {
        const pedidosCargados = (data || []).map((p) => ({
          id: p.id,
          mesa: p.mesas?.numero_mesa ?? '?',
          productos: p.items,
          notas: p.notas || '',
          motivoCancelacion: p.motivo_cancelacion || '',
          estado: p.estado,
          esAdicional: p.es_adicional === true,
          ronda: p.ronda ?? 1,
          mesaSesionId: p.mesa_sesion_id || null,
          creadoEn: new Date(p.creado_at).getTime(),
        }))
        setPedidos(pedidosCargados)

        for (const pedido of pedidosCargados) {
          if (pedido.estado === 'pendiente') {
            calcularPrediccion(pedido)
          }
        }
      }
      setCargando(false)
    }
    init()
    return () => {
      activo = false
      if (canalLlamadas) void supabase.removeChannel(canalLlamadas)
    }
  }, [slugAUsar])

  const abrirModalProductos = useCallback(() => {
    if (comercioId && puede(rol, 'gestionar')) {
      setModalProductosAbierto(true)
    }
  }, [comercioId, rol])

  const abrirModalQR = useCallback(() => {
    if (puede(rol, 'gestionar')) {
      setModalQRAbierto(true)
    }
  }, [rol])

  const atenderLlamada = useCallback(async (id) => {
    await supabase.from('llamadas_mozo').update({ estado: 'atendido' }).eq('id', id)
    setLlamadas((prev) => prev.filter((l) => l.id !== id))
  }, [])

  const abrirModalLlamadas = useCallback(() => {
    setModalLlamadasAbierto(true)
  }, [])

  const cerrarModalLlamadas = useCallback(() => {
    setModalLlamadasAbierto(false)
  }, [])

  const cargarMesasActivas = useCallback(async () => {
    if (!comercioId) {
      setMesasActivas([])
      setSolicitudesMesa([])
      return
    }

    const [solicitudesRes, sesionesRes] = await Promise.all([
      supabase
        .from('solicitudes_mesa')
        .select('id, mesa_id, numero_mesa, requested_at')
        .eq('comercio_id', comercioId)
        .eq('estado', 'esperando')
        .order('requested_at', { ascending: true }),
      supabase
        .from('mesa_sesiones')
        .select('id, mesa_id, numero_mesa, expires_at, closed_at, revoked_at')
        .eq('comercio_id', comercioId)
        .eq('estado', 'activa')
        .order('opened_at', { ascending: true }),
    ])

    if (solicitudesRes.error) {
      console.error('Error cargando mesas esperando:', solicitudesRes.error)
    } else {
      const nextSolicitudes = solicitudesRes.data || []
      setSolicitudesMesa((prev) =>
        JSON.stringify(prev) === JSON.stringify(nextSolicitudes) ? prev : nextSolicitudes,
      )
    }

    if (sesionesRes.error) {
      console.error('Error cargando mesas activas:', sesionesRes.error)
      return
    }

    const ahora = Date.now()
    const sesionesValidas = (sesionesRes.data || []).filter(
      (s) =>
        !s.closed_at &&
        !s.revoked_at &&
        (!s.expires_at || new Date(s.expires_at).getTime() > ahora),
    )

    setMesasActivas((prev) =>
      JSON.stringify(prev) === JSON.stringify(sesionesValidas) ? prev : sesionesValidas,
    )
  }, [comercioId])

  useEffect(() => {
    if (!comercioId) return

    const canal = supabase
      .channel(`solicitudes-mesa-${comercioId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'solicitudes_mesa',
          filter: `comercio_id=eq.${comercioId}`,
        },
        () => void cargarMesasActivas(),
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [comercioId, cargarMesasActivas])

  useEffect(() => {
    let activo = true

    async function pollMesasActivas() {
      if (activo) await cargarMesasActivas()
    }

    void pollMesasActivas()
    const timer = setInterval(() => void pollMesasActivas(), 3000)
    return () => {
      activo = false
      clearInterval(timer)
    }
  }, [cargarMesasActivas])

  useEffect(() => {
    if (!comercioId) return

    const canal = supabase
      .channel(`pedidos-realtime-${comercioId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos', filter: `comercio_id=eq.${comercioId}` },
        async (payload) => {
          if (payload.eventType === 'INSERT') {
            const { data: mesa } = await supabase
              .from('mesas')
              .select('numero_mesa')
              .eq('id', payload.new.mesa_id)
              .single()

            const nuevoPedido = {
              id: payload.new.id,
              mesa: mesa?.numero_mesa ?? '?',
              productos: payload.new.items,
              notas: payload.new.notas || '',
              estado: payload.new.estado,
              esAdicional: payload.new.es_adicional === true,
              ronda: payload.new.ronda ?? 1,
              mesaSesionId: payload.new.mesa_sesion_id || null,
              creadoEn: new Date(payload.new.creado_at).getTime(),
            }

            setPedidos((prev) => [nuevoPedido, ...prev])

            if (payload.new.estado === 'pendiente') {
              calcularPrediccion(nuevoPedido)
            }
          } else if (payload.eventType === 'UPDATE') {
            if (payload.new.estado === 'archivado' || payload.new.estado === 'cancelado') {
              setPedidos((prev) => prev.filter((ped) => ped.id !== payload.new.id))
              setTiemposEstimados((prev) => {
                const next = { ...prev }
                delete next[payload.new.id]
                return next
              })
            } else {
              setPedidos((prev) =>
                prev.map((ped) =>
                  ped.id === payload.new.id
                    ? { ...ped, estado: payload.new.estado, motivoCancelacion: payload.new.motivo_cancelacion || ped.motivoCancelacion }
                    : ped
                )
              )
            }
          } else if (payload.eventType === 'DELETE') {
            setPedidos((prev) => prev.filter((ped) => ped.id !== payload.old.id))
          }
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [comercioId])

  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const timers = new Map()
    for (const pedido of pedidos) {
      if (pedido.estado !== 'entregado') continue
      const idPedido = pedido.id
      timers.set(
        idPedido,
        setTimeout(() => {
          setPedidos((prev) => prev.filter((p) => p.id !== idPedido))
          setTiemposEstimados((prev) => {
            const next = { ...prev }
            delete next[idPedido]
            return next
          })
          supabase.from('pedidos').update({ estado: 'archivado' }).eq('id', idPedido)
        }, DELAY_ENTREGADO_MS),
      )
    }
    return () => {
      timers.forEach((t) => clearTimeout(t))
    }
  }, [pedidos])

  const tiemposTranscurridos = useMemo(() => {
    const m = {}
    for (const pedido of pedidos) {
      m[pedido.id] = Math.floor((ahora - pedido.creadoEn) / 1000)
    }
    return m
  }, [pedidos, ahora])

  const handlePreparar = useCallback(async (idPedido) => {
    setPedidos((prev) =>
      prev.map((p) => (p.id === idPedido ? { ...p, estado: 'preparando' } : p))
    )
    await supabase.from('pedidos').update({ estado: 'preparando' }).eq('id', idPedido)
  }, [])

  const handleEntregar = useCallback(async (idPedido) => {
    setPedidos((prev) =>
      prev.map((p) => (p.id === idPedido ? { ...p, estado: 'entregado' } : p))
    )
    await supabase.from('pedidos').update({ estado: 'entregado' }).eq('id', idPedido)
  }, [])

  const handleEliminar = useCallback(async (idPedido) => {
    setPedidos((prev) => prev.filter((p) => p.id !== idPedido))
    setTiemposEstimados((prev) => {
      const next = { ...prev }
      delete next[idPedido]
      return next
    })
    await supabase.from('pedidos').update({ estado: 'archivado' }).eq('id', idPedido)
  }, [])

  const handleCancelar = useCallback(async (idPedido, motivo = '') => {
    try {
      const { error } = await supabase
        .from('pedidos')
        .update({ estado: 'cancelado', motivo_cancelacion: motivo || null })
        .eq('id', idPedido)
        .select('id')
        .single()

      if (error) throw error

      setPedidos((prev) => prev.filter((p) => p.id !== idPedido))
      setTiemposEstimados((prev) => {
        const next = { ...prev }
        delete next[idPedido]
        return next
      })
    } catch (error) {
      console.error('Error al cancelar pedido:', error)
      window.alert(error?.message || 'No se pudo cancelar el pedido.')
    }
  }, [])

  const handleCrearPedido = useCallback(async (pedido) => {
    if (!comercioId) return

    try {
      const mesaNumero = Number(pedido.mesa)
      const productos = pedido.productos || []
      const total = productos.reduce(
        (sum, p) => sum + (Number(p.precio) || 0) * (Number(p.cantidad) || 1),
        0,
      )

      const solicitudRes = await supabase.rpc('solicitar_mesa', {
        p_comercio_slug: slugAUsar,
        p_numero_mesa: mesaNumero,
      })
      if (solicitudRes.error) throw solicitudRes.error

      const solicitud = solicitudRes.data || {}
      let sessionId = null

      if (solicitud.status === 'active') {
        sessionId = solicitud.session_id
      } else if (solicitud.status === 'waiting') {
        const aceptarRes = await supabase.rpc('aceptar_mesa', {
          p_solicitud_id: solicitud.request_id,
        })
        if (aceptarRes.error) throw aceptarRes.error
        sessionId = aceptarRes.data
      } else {
        throw new Error(solicitud.reason || `Mesa no encontrada: ${pedido.mesa}`)
      }

      if (!sessionId) throw new Error('No se pudo obtener sesión de mesa')

      const { error } = await supabase.rpc('crear_pedido_mesa', {
        p_session_id: sessionId,
        p_items: productos,
        p_total: total,
        p_client_request_id: crypto.randomUUID(),
        p_notas: pedido.notas || '',
      })

      if (error) throw error
    } catch (error) {
      console.error('Error al crear pedido:', error)
      window.alert(error.message || 'Error al crear pedido')
    }
  }, [comercioId, slugAUsar])

  const handleAceptarMesa = useCallback(async (solicitudId) => {
    if (!solicitudId) return

    const { error } = await supabase.rpc('aceptar_mesa', {
      p_solicitud_id: solicitudId,
    })

    if (error) {
      console.error('Error al aceptar mesa:', error)
      window.alert(error.message || 'No se pudo aceptar la mesa.')
      return
    }

    await cargarMesasActivas()
  }, [cargarMesasActivas])

  const handleRechazarMesa = useCallback(async (solicitudId) => {
    if (!solicitudId) return

    const { error } = await supabase.rpc('rechazar_mesa', {
      p_solicitud_id: solicitudId,
      p_reason: null,
    })

    if (error) {
      console.error('Error al rechazar mesa:', error)
      window.alert(error.message || 'No se pudo rechazar la mesa.')
      return
    }

    await cargarMesasActivas()
  }, [cargarMesasActivas])

  const handleCerrarMesa = useCallback(async (mesaId) => {
    if (!mesaId) return

    const { error } = await supabase.rpc('cerrar_mesa', {
      p_mesa_id: mesaId,
    })

    if (error) {
      console.error('Error al cerrar mesa:', error)
      window.alert(error.message || 'No se pudo cerrar la mesa.')
      return
    }

    await cargarMesasActivas()
  }, [cargarMesasActivas])

  return (
    <div className="h-screen w-full max-w-none flex flex-col bg-gradient-to-br from-[#FAF7F2] via-[#F5F0EB] to-[#F0EAE3] text-[#3D2B1F] overflow-hidden relative">
      <div className="absolute inset-0 opacity-[0.15] pointer-events-none" style={{
        backgroundImage: `radial-gradient(circle at 20% 30%, #C4A882 1px, transparent 1px),
                          radial-gradient(circle at 80% 70%, #C4A882 1px, transparent 1px)`,
        backgroundSize: '50px 50px'
      }} />
      <Encabezado
      onAbrirQR={abrirModalQR}
        vista={vista}
        onChangeVista={setVista}
        pedidosActivos={pedidos.filter((p) => p.estado !== 'cancelado' && p.estado !== 'archivado').length}
        enPreparacion={pedidos.filter(p => p.estado === 'preparando').length}
        entregados={pedidos.filter(p => p.estado === 'entregado').length}
        onNuevoPedido={() => setModalAbierto(true)}
        onGestionarProductos={abrirModalProductos}
        onAbrirCategorias={() => setModalCategoriasAbierto(true)}
        onAbrirEquipo={() => setModalEquipoAbierto(true)}
        onAbrirConfiguracion={() => setModalConfiguracionAbierto(true)}
        onAbrirLlamadas={abrirModalLlamadas}
        llamadasPendientes={llamadas.length}
        mesasEsperando={solicitudesMesa.length}
        comercioNombre={usuario?.comercios?.nombre}
        usuario={usuario}
        rol={rol}
        onLogout={logout}
      />

      {solicitudesMesa.length > 0 && (
        <section
          aria-live="polite"
          aria-label="Mesas esperando a ser aceptadas"
          className="mx-4 mt-3 flex shrink-0 items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2"
        >
          <p className="min-w-0 truncate text-xs font-semibold text-[#3D2B1F]">
            Mesa {solicitudesMesa[0].numero_mesa} esperando a ser aceptada
            {solicitudesMesa.length > 1 && (
              <span className="ml-1 font-medium text-[#8B7A6A]">
                +{solicitudesMesa.length - 1} más
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={() => setVista('sala')}
            className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-[#3D2B1F] transition-colors hover:bg-amber-100"
          >
            Ir a Sala
          </button>
        </section>
      )}

      {cargando ? (
        <div className="flex-1 flex items-center justify-center text-[#8B7A6A]">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-medium">Cargando pedidos...</span>
          </div>
        </div>
      ) : vista === 'cocina' ? (
        <PantallaCocina
          pedidos={pedidos}
          tiemposTranscurridos={tiemposTranscurridos}
          tiemposEstimados={tiemposEstimados}
          onPreparar={handlePreparar}
          onEntregar={handleEntregar}
          onEliminar={handleEliminar}
          onCancelar={handleCancelar}
          puedeCancelar={puede(rol, 'cancelarPedido')}
        />
      ) : vista === 'sala' && puede(rol, 'verSala') ? (
        <VistaSala
          pedidos={pedidos}
          tiemposTranscurridos={tiemposTranscurridos}
          onPreparar={handlePreparar}
          onEntregar={handleEntregar}
          onEliminar={handleEliminar}
          onCancelar={handleCancelar}
          puedeCancelar={puede(rol, 'cancelarPedido')}
          mesasActivas={mesasActivas}
          mesasEsperando={solicitudesMesa}
          onAceptarMesa={handleAceptarMesa}
          onRechazarMesa={handleRechazarMesa}
          onCerrarMesa={handleCerrarMesa}
          comercioNombre={usuario?.comercios?.nombre}
        />
      ) : vista === 'dashboard' && puede(rol, 'verDashboard') ? (
        <Dashboard comercioId={comercioId} />
      ) : null}
      <ModalNuevoPedido
        abierto={modalAbierto}
        comercioId={comercioId}
        onCerrar={() => setModalAbierto(false)}
        onCrear={handleCrearPedido}
      />
      {comercioId && (
        <ModalGestionarProductos
          abierto={modalProductosAbierto}
          comercioId={comercioId}
          onCerrar={() => setModalProductosAbierto(false)}
        />
      )}
      {comercioId && (
        <ModalConfigurarMesas
          abierto={modalQRAbierto}
          onCerrar={() => setModalQRAbierto(false)}
          comercioId={comercioId}
          slug={slugAUsar}
        />
      )}
      {comercioId && (
        <ModalGestionarCategorias
          abierto={modalCategoriasAbierto}
          onCerrar={() => setModalCategoriasAbierto(false)}
          comercioId={comercioId}
        />
      )}
      {comercioId && (
        <ModalEquipo
          abierto={modalEquipoAbierto}
          onCerrar={() => setModalEquipoAbierto(false)}
          comercioId={comercioId}
        />
      )}
      {comercioId && (
        <ModalConfiguracionComercio
          abierto={modalConfiguracionAbierto}
          onCerrar={() => setModalConfiguracionAbierto(false)}
          comercioId={comercioId}
        />
      )}
      <ModalLlamadas
        abierto={modalLlamadasAbierto}
        onCerrar={cerrarModalLlamadas}
        llamadas={llamadas}
        onAtender={atenderLlamada}
      />
    </div>
  )
}
