import { useState, useMemo, useCallback, useRef } from 'react'
import { ClipboardList, Coffee, Armchair } from 'lucide-react'
import ModalDetalleMesa from './ModalDetalleMesa'

const UMBRAL_ALERTA = 7 * 60
const CW = 1180, CH = 560
const VIEW_W = CW + 8
const VIEW_H = CH + 32

const POSICIONES_INICIALES = {
  1: [130, 100], 2: [310, 100],
  3: [130, 460], 4: [310, 460],
  5: [500, 210], 6: [700, 210],
  7: [500, 340], 8: [700, 340],
  9: [900, 100], 10: [1050, 100],
  11: [900, 460], 12: [1050, 460],
}

function formatearTiempo(segundos) {
  if (segundos < 60) return `${segundos}s`
  const mins = Math.floor(segundos / 60)
  const segs = segundos % 60
  return `${mins}m ${segs < 10 ? '0' : ''}${segs}s`
}

function estadoMesa(lista, tiemposTranscurridos, mesaActiva, mesaEsperanda) {
  if (!lista.length) {
    if (mesaEsperanda) return 'esperando'
    if (mesaActiva) return 'activa'
    return 'libre'
  }
  const maxT = Math.max(...lista.map((p) => tiemposTranscurridos[p.id] ?? 0))
  if (lista.every((p) => p.estado === 'entregado')) return 'entregado'
  if (lista.some((p) => p.estado === 'pendiente') && maxT >= UMBRAL_ALERTA) return 'urgente'
  if (lista.some((p) => p.estado === 'preparando')) return 'preparando'
  return 'pendiente'
}

const ESTADO_CONFIG = {
  libre:      { mesa: '#FFFFFF', borde: '#E5E7EB', dot: '#9CA3AF', label: 'Libre' },
  esperando:  { mesa: '#FFFBEB', borde: '#F59E0B', dot: '#F59E0B', label: 'Esperando aceptar' },
  activa:     { mesa: '#ECFDF5', borde: '#10B981', dot: '#10B981', label: 'Mesa habilitada' },
  pendiente:  { mesa: '#FFFBEB', borde: '#F59E0B', dot: '#F59E0B', label: 'Pedido pendiente' },
  preparando: { mesa: '#FFF7ED', borde: '#F97316', dot: '#F97316', label: 'Preparando' },
  entregado:  { mesa: '#ECFDF5', borde: '#10B981', dot: '#10B981', label: 'Listo' },
  urgente:    { mesa: '#FEF2F2', borde: '#EF4444', dot: '#EF4444', label: 'URGENTE' },
  cancelado:  { mesa: '#FEF2F2', borde: '#FCA5A5', dot: '#EF4444', label: 'Cancelado' },
}

function MesaSVG({
  numero,
  x,
  y,
  pedidosMesa,
  tiemposTranscurridos,
  mesaActiva,
  mesaEsperanda,
  mesaId,
  onCerrarMesa,
  onClick,
  onDragStart,
  dragging,
}) {
  const estado = estadoMesa(pedidosMesa, tiemposTranscurridos, mesaActiva, mesaEsperanda)
  const cfg = ESTADO_CONFIG[estado]
  const maxT = pedidosMesa.length ? Math.max(...pedidosMesa.map((p) => tiemposTranscurridos[p.id] ?? 0)) : 0
  const totalItems = pedidosMesa.reduce((s, p) => s + p.productos.reduce((a, x) => a + x.cantidad, 0), 0)
  const hasOrders = pedidosMesa.length > 0
  const tieneContenido = hasOrders || mesaActiva || mesaEsperanda
  const mesaGrande = hasOrders || mesaActiva || mesaEsperanda
  const W = 144
  const H = 112

  const handleMouseDown = (e) => {
    e.stopPropagation()
    const svg = e.target.closest('svg')
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())
    onDragStart(numero, svgP.x - x, svgP.y - y)
  }

  const buttonStyle = {
    border: '1px solid rgba(61,43,31,0.18)',
    borderRadius: 8,
    background: '#FFFFFF',
    color: '#3D2B1F',
    fontSize: 18,
    lineHeight: 1.1,
    padding: '8px 10px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  }

  return (
    <g
      transform={`translate(${x},${y})`}
      onMouseDown={handleMouseDown}
      onTouchStart={(e) => {
        e.stopPropagation()
        const touch = e.touches[0]
        const svg = e.target.closest('svg')
        const pt = svg.createSVGPoint()
        pt.x = touch.clientX
        pt.y = touch.clientY
        const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())
        onDragStart(numero, svgP.x - x, svgP.y - y)
      }}
      onClick={() => !dragging && tieneContenido && onClick(numero)}
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
    >
      <rect x={-W / 2} y={-H / 2} width={W} height={H} rx="10"
        fill={cfg.mesa} stroke={cfg.borde}
        strokeWidth={tieneContenido ? 2 : 1}
        style={{ filter: dragging ? 'drop-shadow(0 4px 8px rgba(0,0,0,0.2))' : 'none' }}
      />

      <text
        x="0"
        y={mesaGrande ? -24 : -12}
        textAnchor="middle"
        fontSize={mesaGrande ? 24 : 12}
        fontWeight="600"
        fill={estado === 'libre' ? '#8B7A6A' : '#1F2937'}
        fontFamily="sans-serif"
        style={{ pointerEvents: 'none' }}
      >
        Mesa {numero}
      </text>

      {!hasOrders ? (
        <text
          x="0"
          y="3"
          textAnchor="middle"
          fontSize={mesaGrande ? 16 : 8}
          fill={mesaEsperanda || mesaActiva ? cfg.dot : '#9CA3AF'}
          fontFamily="sans-serif"
          style={{ pointerEvents: 'none' }}
        >
          {cfg.label}
        </text>
      ) : (
        <>
          <text x="0" y="3" textAnchor="middle" fontSize={mesaGrande ? 16 : 8} fontWeight="500" fill={cfg.dot} fontFamily="sans-serif" style={{ pointerEvents: 'none' }}>
            {totalItems} item{totalItems !== 1 ? 's' : ''}
          </text>
          {maxT > 0 && !mesaEsperanda && !mesaActiva && (
            <text x="0" y="14" textAnchor="middle" fontSize="7" fill={estado === 'urgente' ? '#EF4444' : '#6B7280'} fontFamily="monospace" style={{ pointerEvents: 'none' }}>
              {formatearTiempo(maxT)}
            </text>
          )}
        </>
      )}

      {mesaActiva && (
        <foreignObject
          x={-W / 2 + 10}
          y={H / 2 - 62}
          width={W - 20}
          height={52}
        >
          <div
            xmlns="http://www.w3.org/1999/xhtml"
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              title="Cerrar mesa"
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onCerrarMesa?.(mesaId)
              }}
              style={buttonStyle}
            >
              Cerrar
            </button>
          </div>
        </foreignObject>
      )}

      {hasOrders && !(mesaEsperanda || mesaActiva) && (
        <circle cx={W / 2 - 8} cy={-H / 2 + 8} r="5" fill={cfg.dot} style={{ pointerEvents: 'none' }}>
          <animate attributeName="opacity" values="1;0.3;1" dur="1.5s" repeatCount="indefinite" />
        </circle>
      )}
    </g>
  )
}

function VistaSala({
  pedidos,
  tiemposTranscurridos,
  onPreparar,
  onEntregar,
  onEliminar,
  onCancelar,
  puedeCancelar,
  comercioNombre,
  mesasActivas = [],
  mesasEsperando = [],
  onAceptarMesa,
  onRechazarMesa,
  onCerrarMesa,
}) {
  const [mesaSeleccionada, setMesaSeleccionada] = useState(null)
  const [posiciones, setPosiciones] = useState(POSICIONES_INICIALES)
  const [dragInfo, setDragInfo] = useState(null)
  const svgRef = useRef(null)

  const pedidosPorMesa = useMemo(() => {
    const m = {}
    for (const num of Object.keys(posiciones).map(Number)) {
      m[num] = pedidos.filter((p) => p.mesa === num && p.estado !== 'cancelado')
    }
    return m
  }, [pedidos, posiciones])

  const mesasActivasSet = useMemo(
    () => new Set((mesasActivas || []).map((m) => Number(m.numero_mesa))),
    [mesasActivas],
  )

  const mesasEsperandoPorNumero = useMemo(() => {
    const mapa = new Map()
    for (const solicitud of mesasEsperando || []) {
      mapa.set(Number(solicitud.numero_mesa), solicitud)
    }
    return mapa
  }, [mesasEsperando])

  const sesionesPorNumero = useMemo(() => {
    const mapa = new Map()
    for (const sesion of mesasActivas || []) {
      mapa.set(Number(sesion.numero_mesa), sesion)
    }
    return mapa
  }, [mesasActivas])

  const mesasOcupadas = Object.entries(pedidosPorMesa).filter(
    ([numero, lista]) =>
      lista.length > 0 ||
      mesasActivasSet.has(Number(numero)) ||
      mesasEsperandoPorNumero.has(Number(numero)),
  ).length
  const totalItems = pedidos.reduce((s, p) => s + p.productos.reduce((a, x) => a + x.cantidad, 0), 0)

  const handleDragStart = useCallback((mesa, offsetX, offsetY) => {
    setDragInfo({ mesa, offsetX, offsetY })
  }, [])

  const handleMouseMove = useCallback((e) => {
    if (!dragInfo) return
    const svg = svgRef.current
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())

    let nx = svgP.x - dragInfo.offsetX
    let ny = svgP.y - dragInfo.offsetY
    nx = Math.max(40, Math.min(CW - 40, nx))
    ny = Math.max(40, Math.min(CH - 40, ny))

    setPosiciones((prev) => ({ ...prev, [dragInfo.mesa]: [nx, ny] }))
  }, [dragInfo])

  const handleTouchMove = useCallback((e) => {
    if (!dragInfo) return
    e.preventDefault()
    const touch = e.touches[0]
    const svg = svgRef.current
    const pt = svg.createSVGPoint()
    pt.x = touch.clientX
    pt.y = touch.clientY
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())

    let nx = svgP.x - dragInfo.offsetX
    let ny = svgP.y - dragInfo.offsetY
    nx = Math.max(40, Math.min(CW - 40, nx))
    ny = Math.max(40, Math.min(CH - 40, ny))

    setPosiciones((prev) => ({ ...prev, [dragInfo.mesa]: [nx, ny] }))
  }, [dragInfo])

  const handleDragEnd = useCallback(() => {
    setDragInfo(null)
  }, [])

  const handleReiniciar = useCallback(() => {
    setPosiciones(POSICIONES_INICIALES)
  }, [])

  const totalMesas = Object.keys(posiciones).length

  const handleAgregarMesa = useCallback(() => {
    const siguienteNum = Math.max(...Object.keys(posiciones).map(Number)) + 1

    const occupy = (x, y) => Object.values(posiciones).some(([px, py]) => Math.abs(px - x) < 120 && Math.abs(py - y) < 100)

    const candidatos = []
    for (let x = 130; x < CW - 40; x += 120) {
      for (let y = 100; y < CH - 40; y += 100) {
        if (!occupy(x, y)) candidatos.push([x, y])
      }
    }

    if (candidatos.length === 0) {
      const cx = CW / 2 + (Math.random() - 0.5) * 200
      const cy = CH / 2 + (Math.random() - 0.5) * 150
      candidatos.push([cx, cy])
    }

    const pos = candidatos[Math.floor(Math.random() * candidatos.length)]
    setPosiciones((prev) => ({ ...prev, [siguienteNum]: pos }))
  }, [posiciones])


  return (
    <div style={{ width: '100%', maxWidth: 'none', height: '100%', display: 'flex', flexDirection: 'column', padding: '8px', background: '#F5EDE0', overflow: 'hidden' }}>
      <div style={{ width: '100%', display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {[
          { icon: Armchair, val: `${mesasOcupadas}/${totalMesas}`, lbl: 'mesas ocupadas' },
          { icon: ClipboardList, val: pedidos.length, lbl: pedidos.length === 1 ? 'pedido' : 'pedidos' },
          { icon: Coffee, val: totalItems, lbl: totalItems === 1 ? 'item' : 'items' },
        ].map((s) => (
          <div key={s.lbl} style={{ background: 'rgba(255,255,255,0.7)', border: '1px solid #E0D0BC', borderRadius: 12, padding: '6px 14px', display: 'flex', alignItems: 'center', gap: 8, backdropFilter: 'blur(4px)' }}>
            <s.icon size={16} style={{ color: '#8B7A6A' }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: '#3D2B1F' }}>{s.val}</span>
            <span style={{ fontSize: 11, color: '#8B7A6A' }}>{s.lbl}</span>
          </div>
        ))}

        <button onClick={handleAgregarMesa} style={{ background: '#F59E0B', border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 600, color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 14, lineHeight: 1 }}>+</span> Mesa
        </button>

        <details style={{ marginLeft: 'auto', fontSize: 11, color: '#8B7A6A' }}>
          <summary style={{ cursor: 'pointer', userSelect: 'none' }}>Más</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, padding: 10, background: '#FFFFFF', borderRadius: 10, border: '1px solid #E0D0BC' }}>
            <button onClick={handleReiniciar} style={{ background: '#FFFFFF', border: '1px solid #E0D0BC', borderRadius: 8, padding: '4px 10px', fontSize: 10, color: '#8B7A6A', cursor: 'pointer' }}>
              Reiniciar posición
            </button>
            <strong style={{ fontSize: 10 }}>Estados</strong>
            {Object.entries(ESTADO_CONFIG)
              .filter(([k]) => k !== 'cancelado')
              .map(([k, v]) => (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: v.dot }} />
                  <span style={{ fontSize: 10, color: '#8B7A6A' }}>{v.label}</span>
                </div>
              ))}
          </div>
        </details>
      </div>

      {(mesasEsperando || []).length > 0 && (
        <section
          aria-label="Mesas esperando a ser aceptadas"
          style={{
            width: '100%',
            flexShrink: 0,
            marginBottom: 8,
            padding: '10px 12px',
            background: '#FFFBEB',
            border: '1.5px solid #F59E0B',
            borderRadius: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {(mesasEsperando || []).map((solicitud) => (
            <div
              key={solicitud.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  flex: '1 1 180px',
                  minWidth: 0,
                  color: '#1F2937',
                  fontSize: 14,
                  fontWeight: 600,
                  lineHeight: 1.3,
                  overflowWrap: 'break-word',
                }}
              >
                Mesa {solicitud.numero_mesa} esperando a ser aceptada
              </span>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 8,
                  flexWrap: 'wrap',
                  flexShrink: 0,
                }}
              >
                <button
                  type="button"
                  title="Verificar presencia y aceptar mesa"
                  onClick={() => onAceptarMesa?.(solicitud.id)}
                  style={{
                    minHeight: 34,
                    padding: '7px 14px',
                    border: '1px solid #D97706',
                    borderRadius: 8,
                    background: '#D97706',
                    color: '#FFFFFF',
                    cursor: 'pointer',
                    fontSize: 14,
                    fontWeight: 600,
                    lineHeight: 1.1,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Aceptar
                </button>
                <button
                  type="button"
                  title="Rechazar mesa"
                  onClick={() => onRechazarMesa?.(solicitud.id)}
                  style={{
                    minHeight: 34,
                    padding: '7px 14px',
                    border: '1px solid rgba(61,43,31,0.18)',
                    borderRadius: 8,
                    background: '#FFFFFF',
                    color: '#3D2B1F',
                    cursor: 'pointer',
                    fontSize: 14,
                    fontWeight: 600,
                    lineHeight: 1.1,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Rechazar
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div style={{ width: '100%', aspectRatio: `${VIEW_W} / ${VIEW_H}`, minHeight: 0, background: '#FDF6EC', borderRadius: 20, border: '1.5px solid #D9C8B0', overflow: 'hidden', position: 'relative' }}>
        <svg ref={svgRef} viewBox={`-4 -4 ${VIEW_W} ${VIEW_H}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ display: 'block' }}
          onMouseMove={handleMouseMove}
          onMouseUp={handleDragEnd}
          onMouseLeave={handleDragEnd}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleDragEnd}
          onTouchCancel={handleDragEnd}
        >
          <rect width="100%" height="100%" fill="#F7F4EF" />

          {/* Mesas */}
          {Object.entries(posiciones).map(([num, [cx, cy]]) => {
            const numeroMesa = Number(num)
            const solicitud = mesasEsperandoPorNumero.get(numeroMesa)
            const sesion = sesionesPorNumero.get(numeroMesa)

            return (
              <MesaSVG key={num} numero={numeroMesa} x={cx} y={cy}
                pedidosMesa={pedidosPorMesa[numeroMesa]}
                tiemposTranscurridos={tiemposTranscurridos}
                mesaActiva={mesasActivasSet.has(numeroMesa)}
                mesaEsperanda={Boolean(solicitud)}
                mesaId={sesion?.mesa_id || solicitud?.mesa_id}
                onCerrarMesa={onCerrarMesa}
                onClick={setMesaSeleccionada}
                onDragStart={handleDragStart}
                dragging={dragInfo?.mesa === numeroMesa} />
            )
          })}


        </svg>

      </div>

      <ModalDetalleMesa
        mesa={mesaSeleccionada}
        pedidos={mesaSeleccionada ? pedidosPorMesa[mesaSeleccionada] : []}
        tiemposTranscurridos={tiemposTranscurridos}
        comercioNombre={comercioNombre}
        onPreparar={onPreparar}
        onEntregar={(id) => {
          onEntregar(id)
        }}
        onEliminar={(id) => {
          onEliminar(id)
          const quedan = pedidosPorMesa[mesaSeleccionada]?.filter((p) => p.id !== id) ?? []
          if (quedan.length === 0) setMesaSeleccionada(null)
        }}
        onCancelar={onCancelar}
        puedeCancelar={puedeCancelar}
        onCerrar={() => setMesaSeleccionada(null)}
      />
    </div>
  )
}

export default VistaSala
