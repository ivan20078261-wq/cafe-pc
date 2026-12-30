export const colors = {
  // Fondos y superficies
  background: {
    base: '#FFFDF9',      // Blanco hueso / crema base (header)
    surface: '#F4EFE6',   // Crema cálido (barra de pestañas y badges)
    border: '#EAE2D6',    // Divisor y borde sutil
  },

  // Acentos y marca
  brand: {
    primary: '#D96B00',     // Naranja terracota principal (pestaña activa e ícono de marca)
    primaryDark: '#BD5B00', // Terracota oscuro (texto del avatar)
    softYellow: '#FEF0C7',  // Amarillo crema suave (círculo del logo y avatar)
  },

  // Textos y acción primaria
  text: {
    espresso: '#2C1E16',  // Marrón espresso (títulos y botón + Nuevo pedido)
    medium: '#6B5849',    // Marrón medio (íconos, pestañas inactivas y reloj)
    subtle: '#847163',    // Marrón sutil (subtítulo y etiquetas secundarias)
  },

  // Estado destructivo
  status: {
    danger: '#B42318',    // Rojo cálido (cerrar sesión en el menú)
  },
} as const;

export type AppColors = typeof colors;