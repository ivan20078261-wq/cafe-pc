import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'

function formatHora(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('es-AR')
}

export default function MesasActivacion({ comercioId, compact = false }) {
  const [solicitudes, setSolicitudes] = useState([])
  const [sesiones, setSesiones] = useState([])
  const [working, setWorking] = useState(null)
  const [mensaje, setMensaje] = useState(null)
  const [staffAuthorized, setStaffAuthorized] = useState(null)
  const refreshingRef = useRef(false)

  const refresh = useCallback(async () => {
    if (!comercioId || refreshingRef.current) return
    refreshingRef.current = true

    try {
      const authorizedRes = await supabase.rpc('is_personal_comandera', {
        p_comercio_id: comercioId,
      })

      if (authorizedRes.error) {
        console.error('Error verificando permisos de mesa:', authorizedRes.error)
        setStaffAuthorized(false)
        setMensaje('No se pudo verificar el acceso.')
        return
      }

      const authorized = authorizedRes.data === true
      setStaffAuthorized(authorized)

      if (!authorized) {
        setSolicitudes([])
        setSesiones([])
        return
      }

      const [solicitudesRes, sesionesRes] = await Promise.all([
        supabase
          .from('solicitudes_mesa')
          .select('id, numero_mesa, requested_at')
          .eq('comercio_id', comercioId)
          .eq('estado', 'esperando')
          .order('requested_at', { ascending: true }),
        supabase
          .from('mesa_sesiones')
          .select('id, mesa_id, numero_mesa, opened_at')
          .eq('comercio_id', comercioId)
          .eq('estado', 'activa')
          .order('opened_at', { ascending: true }),
      ])

      let tuvoError = false

      if (solicitudesRes.error) {
        console.error('Error cargando solicitudes de mesa:', solicitudesRes.error)
        setMensaje('No se pudieron cargar las mesas esperando.')
        tuvoError = true
      } else {
        const nextSolicitudes = solicitudesRes.data || []
        setSolicitudes((prev) =>
          JSON.stringify(prev) === JSON.stringify(nextSolicitudes) ? prev : nextSolicitudes,
        )
      }

      if (sesionesRes.error) {
        console.error('Error cargando mesas activas:', sesionesRes.error)
        setMensaje('No se pudieron cargar las mesas activas.')
        tuvoError = true
      } else {
        const nextSesiones = sesionesRes.data || []
        setSesiones((prev) =>
          JSON.stringify(prev) === JSON.stringify(nextSesiones) ? prev : nextSesiones,
        )
      }

      if (!tuvoError) setMensaje(null)
    } catch (error) {
      console.error('Error actualizando mesas:', error)
      setMensaje('No se pudo actualizar mesas.')
    } finally {
      refreshingRef.current = false
    }
  }, [comercioId])

  useEffect(() => {
    let activo = true

    async function poll() {
      if (activo) await refresh()
    }

    void poll()
    const timer = setInterval(() => void poll(), 3000)
    return () => {
      activo = false
      clearInterval(timer)
    }
  }, [refresh])

  useEffect(() => {
    if (!comercioId) return

    const canal = supabase
      .channel(`mesas-activacion-${comercioId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'solicitudes_mesa',
          filter: `comercio_id=eq.${comercioId}`,
        },
        () => void refresh(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mesa_sesiones',
          filter: `comercio_id=eq.${comercioId}`,
        },
        () => void refresh(),
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(canal)
    }
  }, [comercioId, refresh])

  async function run(key, label, fn) {
    setWorking(key)
    setMensaje(null)

    const { error } = await fn()
    if (error) {
      console.error(error)
      setMensaje(`No se pudo ${label}.`)
    }

    setWorking(null)
    await refresh()
  }

  if (!comercioId) return null

  const hayContenido = solicitudes.length > 0 || sesiones.length > 0

  if (compact) {
    if (!hayContenido && !mensaje && staffAuthorized !== false) return null

    return (
      <div
        aria-live="polite"
        className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto text-[10px]"
      >
        {mensaje && (
          <span
            role="alert"
            title={mensaje}
            className="shrink-0 rounded-md bg-red-50 px-1.5 py-1 text-[10px] text-[#BA1A1A]"
          >
            No se pudo
          </span>
        )}

        {staffAuthorized === false && (
          <span
            title="No tenés `personal_comandera` activo para este comercio."
            className="shrink-0 rounded-md px-1.5 py-1 text-[10px] text-[#BA1A1A]"
          >
            Sin acceso
          </span>
        )}

        {solicitudes.map((solicitud) => (
          <span
            key={solicitud.id}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-marca bg-white px-1.5 py-1"
          >
            <strong className="whitespace-nowrap text-[#3D2B1F]">
              Mesa {solicitud.numero_mesa}
            </strong>

            <button
              type="button"
              disabled={working === solicitud.id}
              title="Verificar presencia y aceptar mesa"
              onClick={() =>
                run(solicitud.id, 'aceptar mesa', () =>
                  supabase.rpc('aceptar_mesa', {
                    p_solicitud_id: solicitud.id,
                  }),
                )
              }
              className="rounded-md bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
            >
              Aceptar
            </button>

            <button
              type="button"
              disabled={working === solicitud.id}
              title="Rechazar mesa"
              onClick={() =>
                run(solicitud.id, 'rechazar mesa', () =>
                  supabase.rpc('rechazar_mesa', {
                    p_solicitud_id: solicitud.id,
                    p_reason: null,
                  }),
                )
              }
              className="rounded-md px-1 py-0.5 text-[10px] text-[#8B7A6A] transition-colors hover:bg-[#F5F0EB] disabled:opacity-50"
            >
              Rechazar
            </button>
          </span>
        ))}

        {sesiones.map((sesion) => (
          <span
            key={sesion.id}
            title={`Mesa ${sesion.numero_mesa} habilitada y guardada`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-1.5 py-1 text-emerald-800"
          >
            <strong className="whitespace-nowrap">Mesa {sesion.numero_mesa}</strong>
            <span className="text-[9px]">activa</span>

            <button
              type="button"
              disabled={working === sesion.id}
              title="Cerrar mesa"
              onClick={() =>
                run(sesion.id, 'cerrar mesa', () =>
                  supabase.rpc('cerrar_mesa', {
                    p_mesa_id: sesion.mesa_id,
                  }),
                )
              }
              className="rounded px-1 text-[10px] leading-none hover:bg-emerald-100 disabled:opacity-50"
              aria-label={`Cerrar mesa ${sesion.numero_mesa}`}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    )
  }

  return (
    <section
      aria-live="polite"
      style={{
        margin: '8px 12px',
        padding: '12px',
        borderRadius: 12,
        border: '1px solid #D9C8B0',
        background: '#FFFBEB',
        color: '#3D2B1F',
        maxHeight: 260,
        overflowY: 'auto',
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <strong>Mesas habilitación</strong>
        <span style={{ fontSize: 12, color: '#8B7A6A' }}>
          {solicitudes.length} esperando · {sesiones.length} activas
        </span>
      </div>

      {mensaje && <p role="alert">{mensaje}</p>}
      {staffAuthorized === false && (
        <p style={{ fontSize: 12, color: '#BA1A1A' }}>
          Tu usuario no tiene `personal_comandera` activo para este comercio.
        </p>
      )}

      {!hayContenido && (
        <p style={{ fontSize: 12, color: '#8B7A6A', marginBottom: 0 }}>
          No hay mesas esperando ni activas.
        </p>
      )}

      {solicitudes.map((solicitud) => (
        <article
          key={solicitud.id}
          style={{ borderTop: '1px solid #E0D0BC', padding: '10px 0', marginTop: 8 }}
        >
          <strong>Mesa {solicitud.numero_mesa}</strong>
          <p style={{ fontSize: 12, margin: '4px 0', color: '#8B7A6A' }}>
            Cliente esperando · {formatHora(solicitud.requested_at)} · verificar presencia
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={working === solicitud.id}
              onClick={() =>
                run(solicitud.id, 'aceptar mesa', () =>
                  supabase.rpc('aceptar_mesa', {
                    p_solicitud_id: solicitud.id,
                  }),
                )
              }
              style={{ padding: '7px 10px', borderRadius: 8, fontWeight: 700 }}
            >
              Aceptar / Desbloquear mesa
            </button>

            <button
              type="button"
              disabled={working === solicitud.id}
              onClick={() =>
                run(solicitud.id, 'rechazar mesa', () =>
                  supabase.rpc('rechazar_mesa', {
                    p_solicitud_id: solicitud.id,
                    p_reason: null,
                  }),
                )
              }
              style={{ padding: '7px 10px', borderRadius: 8 }}
            >
              Rechazar
            </button>
          </div>
        </article>
      ))}

      {sesiones.map((sesion) => (
        <article
          key={sesion.id}
          style={{ borderTop: '1px solid #E0D0BC', padding: '10px 0', marginTop: 8 }}
        >
          <strong>Mesa {sesion.numero_mesa}</strong>
          <p style={{ fontSize: 12, margin: '4px 0', color: '#8B7A6A' }}>
            Habilitada · {formatHora(sesion.opened_at)}
          </p>

          <button
            type="button"
            disabled={working === sesion.id}
            onClick={() =>
              run(sesion.id, 'cerrar mesa', () =>
                supabase.rpc('cerrar_mesa', {
                  p_mesa_id: sesion.mesa_id,
                }),
              )
            }
            style={{ padding: '7px 10px', borderRadius: 8 }}
          >
            Cerrar mesa
          </button>
        </article>
      ))}
    </section>
  )
}
