import { useState, useMemo, useCallback, useRef } from 'react'
import ModalDetalleMesa from './ModalDetalleMesa'

const UMBRAL_ALERTA = 7 * 60
const CW = 1180, CH = 560
const VIEW_W = CW + 8
const VIEW_H = CH + 32

const MESAS_REDONDAS = new Set([1, 2, 9, 10])

const POSICIONES_INICIALES = {
  1: [130, 100], 2: [310, 100],
  3: [130, 460], 4: [310, 460],
  5: [500, 210], 6: [700, 210],
  7: [500, 340], 8: [700, 340],
  9: [900, 100], 10: [1050, 100],
  11: [900, 460], 12: [1050, 460],
}

const F_HEAD = '"Plus Jakarta Sans", sans-serif'
const F_BODY = '"Instrument Sans", sans-serif'
const F_MONO = '"Red Hat Mono", monospace'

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
  libre:      { borde: '#D6CBB9', dot: '#D6CBB9', label: 'Libre',      pillBg: '#F4EFE6', pillTexto: '#6B5849', silla: '#EAE2D6', sillaBorde: '#B8A994', pata: '#8C7B68' },
  esperando:  { borde: '#D97706', dot: '#D97706', label: 'Esperando',  pillBg: '#FEF0C7', pillTexto: '#92400E', silla: '#FEF0C7', sillaBorde: '#D97706', pata: '#B45309' },
  activa:     { borde: '#15803D', dot: '#15803D', label: 'Habilitada', pillBg: '#DCFCE7', pillTexto: '#14532D', silla: '#DCFCE7', sillaBorde: '#15803D', pata: '#14532D' },
  pendiente:  { borde: '#D96B00', dot: '#D96B00', label: 'Con pedido', pillBg: '#FFEDE4', pillTexto: '#7C3A00', silla: '#FFEDE4', sillaBorde: '#D96B00', pata: '#9A4C00' },
  preparando: { borde: '#B55600', dot: '#B55600', label: 'Preparando', pillBg: '#FFEDE4', pillTexto: '#7C3A00', silla: '#FFEDE4', sillaBorde: '#B55600', pata: '#8A3E00' },
  entregado:  { borde: '#15803D', dot: '#15803D', label: 'Listo',      pillBg: '#DCFCE7', pillTexto: '#14532D', silla: '#DCFCE7', sillaBorde: '#15803D', pata: '#14532D' },
  urgente:    { borde: '#B42318', dot: '#B42318', label: 'Urgente',    pillBg: '#FEF3F2', pillTexto: '#7A271A', silla: '#FEF3F2', sillaBorde: '#B42318', pata: '#7A271A' },
}

function Icono({ name, size = 16, style }) {
  return (
    <span
      className="material-symbols-outlined"
      style={{ fontSize: size, width: size, height: size, lineHeight: 1, ...style }}
      aria-hidden="true"
    >
      {name}
    </span>
  )
}

function SillaVertical({ x, y, scale = 1, mirror = false, fill, stroke, leg }) {
  return (
    <g transform={`translate(${x},${y}) scale(${scale})`} style={{ pointerEvents: 'none' }}>
      <g transform={mirror ? 'translate(28,0) scale(-1,1)' : undefined}>
        <rect x="6" y="6" width="20" height="36" rx="8" fill={fill} stroke={stroke} strokeWidth="1.5" />
        <path d="M5 9C2 14 2 34 5 39" stroke={leg} strokeWidth="4" strokeLinecap="round" fill="none" />
      </g>
    </g>
  )
}

function SillaHorizontal({ x, y, scale = 1, flip = false, fill, stroke, leg }) {
  return (
    <g transform={`translate(${x},${y}) scale(${scale})`} style={{ pointerEvents: 'none' }}>
      <g transform={flip ? 'translate(0,24) scale(1,-1)' : undefined}>
        <rect x="6" y="6" width="36" height="16" rx="6" fill={fill} stroke={stroke} strokeWidth="1.5" />
        <path d="M9 4C14 1.5 34 1.5 39 4" stroke={leg} strokeWidth="3.5" strokeLinecap="round" fill="none" />
      </g>
    </g>
  )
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
  const esRedonda = MESAS_REDONDAS.has(numero)
  const maxT = pedidosMesa.length ? Math.max(...pedidosMesa.map((p) => tiemposTranscurridos[p.id] ?? 0)) : 0
  const totalItems = pedidosMesa.reduce((s, p) => s + p.productos.reduce((a, x) => a + x.cantidad, 0), 0)
  const hasOrders = pedidosMesa.length > 0
  const tieneContenido = hasOrders || mesaActiva || mesaEsperanda
  const pillW = Math.max(50, Math.round(cfg.label.length * 5.4 + 24))
  const mostrarBoton = Boolean(mesaActiva)
  const silla = { fill: cfg.silla, stroke: cfg.sillaBorde, leg: cfg.pata }

  const titleY = esRedonda
    ? (mostrarBoton ? -21 : -8)
    : (mostrarBoton ? -27 : -16)
  const pillTop = esRedonda
    ? (mostrarBoton ? -13 : 2)
    : (mostrarBoton ? -19 : -6)
  const itemsY = esRedonda
    ? (mostrarBoton ? 11 : 31)
    : (mostrarBoton ? 11 : 28)
  const timeY = esRedonda ? 42 : 39
  const pulso = hasOrders && !(mesaEsperanda || mesaActiva)

  const handleMouseDown = (e) => {
    e.stopPropagation()
    const svg = e.target.closest('svg')
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const svgP = pt.matrixTransform(svg.getScreenCTM().inverse())
    onDragStart(numero, svgP.x - x, svgP.y - y)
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
      <rect x={-75} y={-64} width={150} height={128} fill="transparent" />

      {esRedonda ? (
        <>
          <SillaVertical x={-64} y={-22} scale={0.9} {...silla} />
          <SillaVertical x={38} y={-22} scale={0.9} mirror {...silla} />
        </>
      ) : (
        <>
          <SillaVertical x={-67} y={-18} scale={0.75} {...silla} />
          <SillaVertical x={46} y={-18} scale={0.75} mirror {...silla} />
          <SillaHorizontal x={-18} y={-54} scale={0.75} {...silla} />
          <SillaHorizontal x={-18} y={36} scale={0.75} flip {...silla} />
        </>
      )}

      {esRedonda ? (
        <>
          <circle r={48} fill="url(#wood-grain)" filter="url(#mesa-shadow)" style={{ pointerEvents: 'none' }} />
          <circle r={48} fill="url(#wood-sheen)" stroke={cfg.borde} strokeWidth={2} style={{ pointerEvents: 'none' }} />
        </>
      ) : (
        <>
          <rect x={-54} y={-44} width={108} height={88} rx={10} fill="url(#wood-grain)" filter="url(#mesa-shadow)" style={{ pointerEvents: 'none' }} />
          <rect x={-54} y={-44} width={108} height={88} rx={10} fill="url(#wood-sheen)" stroke={cfg.borde} strokeWidth={2} style={{ pointerEvents: 'none' }} />
        </>
      )}

      {pulso && (
        <circle cx={esRedonda ? 33 : 43} cy={-34} r={5} fill={cfg.dot} style={{ pointerEvents: 'none' }}>
          <animate attributeName="opacity" values="1;0.3;1" dur="1.5s" repeatCount="indefinite" />
        </circle>
      )}

      <text
        x="0"
        y={titleY}
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill="#2C1E16"
        fontFamily={F_HEAD}
        style={{ pointerEvents: 'none' }}
      >
        Mesa {numero}
      </text>

      <rect x={-pillW / 2} y={pillTop} width={pillW} height="18" rx="9" fill={cfg.pillBg} style={{ pointerEvents: 'none' }} />
      <circle cx={-pillW / 2 + 9} cy={pillTop + 9} r="2.5" fill={cfg.dot} style={{ pointerEvents: 'none' }} />
      <text
        x={-pillW / 2 + 15}
        y={pillTop + 12.5}
        fontSize="9"
        fontWeight="600"
        fill={cfg.pillTexto}
        fontFamily={F_BODY}
        style={{ pointerEvents: 'none' }}
      >
        {cfg.label}
      </text>

      {hasOrders && (
        <text
          x="0"
          y={itemsY}
          textAnchor="middle"
          fontSize="9.5"
          fill="#6B5849"
          fontFamily={F_BODY}
          style={{ pointerEvents: 'none' }}
        >
          {totalItems} {totalItems === 1 ? 'ítem' : 'ítems'}
        </text>
      )}

      {hasOrders && maxT > 0 && !mostrarBoton && (
        <text
          x="0"
          y={timeY}
          textAnchor="middle"
          fontSize="9"
          fontWeight="500"
          fill={estado === 'urgente' ? '#B42318' : '#6B5849'}
          fontFamily={F_MONO}
          style={{ pointerEvents: 'none' }}
        >
          {formatearTiempo(maxT)}
        </text>
      )}

      {mostrarBoton && (
        <foreignObject
          x={esRedonda ? -38 : -46}
          y={esRedonda ? 16 : 18}
          width={esRedonda ? 76 : 92}
          height="22"
        >
          <div
            xmlns="http://www.w3.org/1999/xhtml"
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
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
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid rgba(44,30,22,0.18)',
                background: '#FFFFFF',
                color: '#2C1E16',
                fontFamily: F_HEAD,
                fontSize: 11,
                fontWeight: 600,
                lineHeight: 1.1,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Cerrar
            </button>
          </div>
        </foreignObject>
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
    <div className="flex min-h-0 w-full flex-1 flex-col gap-md overflow-hidden bg-light-surface-container-low p-lg font-body text-light-on-surface">
      <div className="flex w-full flex-wrap items-center justify-between gap-md">
        <div className="flex flex-wrap items-center gap-sm">
          <div className="flex items-center gap-sm rounded-full bg-light-surface-container px-md py-xs">
            <Icono name="chair_alt" size={16} style={{ color: '#B55600' }} />
            <span className="font-headline text-label-lg tabular-nums">{mesasOcupadas}/{totalMesas}</span>
            <span className="text-body-sm text-light-on-surface-variant">mesas ocupadas</span>
          </div>
          <div className="flex items-center gap-sm rounded-full bg-light-surface-container px-md py-xs">
            <Icono name="receipt_long" size={16} style={{ color: '#6B5849' }} />
            <span className="font-headline text-label-lg tabular-nums">{pedidos.length}</span>
            <span className="text-body-sm text-light-on-surface-variant">{pedidos.length === 1 ? 'pedido' : 'pedidos'}</span>
          </div>
          <div className="flex items-center gap-sm rounded-full bg-light-surface-container px-md py-xs">
            <Icono name="local_cafe" size={16} style={{ color: '#6B5849' }} />
            <span className="font-headline text-label-lg tabular-nums">{totalItems}</span>
            <span className="text-body-sm text-light-on-surface-variant">{totalItems === 1 ? 'ítem' : 'ítems'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-lg">
          <div className="hidden items-center gap-lg border-r border-light-outline-variant pr-md lg:flex">
            {[
              { color: '#D6CBB9', lbl: 'Libre' },
              { color: '#15803D', lbl: 'Habilitada' },
              { color: '#D96B00', lbl: 'Con pedido' },
            ].map((l) => (
              <div key={l.lbl} className="flex items-center gap-xs">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
                <span className="font-label text-label-md text-light-on-surface-variant">{l.lbl}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-sm">
            <button
              type="button"
              onClick={handleAgregarMesa}
              className="inline-flex cursor-pointer items-center gap-xs rounded-sala bg-light-secondary px-md py-xs font-headline text-label-lg text-light-on-secondary transition-colors hover:bg-light-primary"
            >
              <Icono name="add" size={16} />
              Mesa
            </button>

            <details className="relative font-label text-label-md text-light-on-surface-variant">
              <summary className="inline-flex cursor-pointer list-none items-center gap-xs rounded-sala border border-light-outline-variant bg-light-surface px-md py-xs font-headline text-label-lg text-light-on-surface transition-colors hover:bg-light-surface-container-high">
                <Icono name="tune" size={14} />
                Más
              </summary>
              <div className="absolute right-0 z-40 mt-2 flex w-52 flex-col gap-sm rounded-sala-md border border-light-outline-variant bg-light-surface p-md shadow-lg">
                <button
                  type="button"
                  onClick={handleReiniciar}
                  className="w-full cursor-pointer rounded-sala-sm border border-light-outline-variant bg-white px-md py-xs text-left text-label-md text-light-on-surface-variant transition-colors hover:bg-light-surface-container"
                >
                  Reiniciar posición
                </button>
                <strong className="text-label-sm uppercase tracking-wide">Estados</strong>
                {Object.entries(ESTADO_CONFIG).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-xs">
                    <span className="h-2 w-2 rounded-full" style={{ background: v.dot }} />
                    <span className="text-label-sm">{v.label}</span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </div>
      </div>

      {(mesasEsperando || []).length > 0 && (
        <section
          aria-label="Mesas esperando a ser aceptadas"
          className="flex w-full shrink-0 flex-col gap-sm rounded-sala-md border-2 border-[#D97706] bg-brand-yellow/60 px-md py-md"
        >
          {(mesasEsperando || []).map((solicitud) => (
            <div key={solicitud.id} className="flex flex-wrap items-center justify-between gap-md">
              <span className="min-w-0 flex-1 basis-[180px] font-headline text-body-md font-semibold text-light-on-surface">
                Mesa {solicitud.numero_mesa} esperando a ser aceptada
              </span>
              <div className="flex flex-wrap items-center justify-end gap-sm">
                <button
                  type="button"
                  title="Verificar presencia y aceptar mesa"
                  onClick={() => onAceptarMesa?.(solicitud.id)}
                  className="inline-flex cursor-pointer items-center gap-xs whitespace-nowrap rounded-sala border border-[#D97706] bg-[#D97706] px-md py-sm font-headline text-label-lg text-white transition-colors hover:bg-[#B45309]"
                >
                  <Icono name="check" size={14} />
                  Aceptar
                </button>
                <button
                  type="button"
                  title="Rechazar mesa"
                  onClick={() => onRechazarMesa?.(solicitud.id)}
                  className="inline-flex cursor-pointer items-center gap-xs whitespace-nowrap rounded-sala border border-light-outline bg-white px-md py-sm font-headline text-label-lg text-light-on-surface transition-colors hover:bg-light-surface-container"
                >
                  <Icono name="close" size={14} />
                  Rechazar
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="floor-grid-bg relative min-h-0 w-full flex-1 overflow-hidden rounded-sala-xl border border-light-outline">
        <svg
          ref={svgRef}
          viewBox={`-4 -4 ${VIEW_W} ${VIEW_H}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          className="block select-none"
          onMouseMove={handleMouseMove}
          onMouseUp={handleDragEnd}
          onMouseLeave={handleDragEnd}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleDragEnd}
          onTouchCancel={handleDragEnd}
        >
          <defs>
            <pattern id="wood-grain" width="160" height="106" patternUnits="userSpaceOnUse">
              <rect width="160" height="106" fill="#F5EAD6" />
              <g fill="none" stroke="#B89262" strokeOpacity="0.24" strokeWidth="1.1">
                <path d="M0 14 Q45 9 90 15 T180 13" />
                <path d="M0 28 Q50 33 100 26 T180 29" />
                <path d="M0 44 Q40 39 85 45 T180 42" />
                <path d="M0 60 Q55 66 110 58 T180 61" />
                <path d="M0 76 Q45 71 95 77 T180 75" />
                <path d="M0 92 Q60 97 115 90 T180 93" />
                <path d="M0 108 Q40 104 90 109 T180 107" />
              </g>
              <g fill="none" stroke="#8C653C" strokeOpacity="0.14" strokeWidth="0.8">
                <path d="M0 21 Q65 25 130 19 T180 22" />
                <path d="M0 52 Q70 47 135 53 T180 50" />
                <path d="M0 84 Q55 88 120 82 T180 85" />
                <ellipse cx="128" cy="60" rx="18" ry="4.5" />
              </g>
            </pattern>
            <radialGradient id="wood-sheen" cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#FFFDF9" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#E0C8A5" stopOpacity="0.28" />
            </radialGradient>
            <filter id="mesa-shadow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="#2C1E16" floodOpacity="0.14" />
            </filter>
          </defs>

          {Object.entries(posiciones).map(([num, [cx, cy]]) => {
            const numeroMesa = Number(num)
            const solicitud = mesasEsperandoPorNumero.get(numeroMesa)
            const sesion = sesionesPorNumero.get(numeroMesa)

            return (
              <MesaSVG
                key={num}
                numero={numeroMesa}
                x={cx}
                y={cy}
                pedidosMesa={pedidosPorMesa[numeroMesa]}
                tiemposTranscurridos={tiemposTranscurridos}
                mesaActiva={mesasActivasSet.has(numeroMesa)}
                mesaEsperanda={Boolean(solicitud)}
                mesaId={sesion?.mesa_id || solicitud?.mesa_id}
                onCerrarMesa={onCerrarMesa}
                onClick={setMesaSeleccionada}
                onDragStart={handleDragStart}
                dragging={dragInfo?.mesa === numeroMesa}
              />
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
