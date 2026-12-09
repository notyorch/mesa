// Mesa — tipos de las utilidades de components/bundle.js (documentación; no se compila).
// Los componentes de Mesa son HTML + clases CSS (components/bundle.css): no hay componentes de framework.

export type NombreIcono =
  | 'reloj' | 'check' | 'pagado' | 'alerta' | 'cancelado' | 'error' | 'sin-red' | 'candado' | 'grupo' | 'persona'
  | 'copiar' | 'enlace' | 'qr' | 'banco' | 'efectivo' | 'tarjeta' | 'mas' | 'atras' | 'cerrar' | 'mesa' | 'sol' | 'luna';

export type EstadoPago = 'eligiendo' | 'pendiente' | 'pagado' | 'faltante' | 'cancelado' | 'error';

export interface OpcionesDinero { /** Agrega " MXN" al final. */ moneda?: boolean }

export interface OpcionesCuenta {
  /** Duración total del cobro en ms (para la barra). */ total?: number;
  /** Elemento cuya anchura (%) refleja el tiempo restante. */ barra?: HTMLElement;
  /** Elemento que recibe data-urgente="true" en los últimos minutos. */ contenedor?: HTMLElement;
  /** Umbral de urgencia en ms. Por omisión 120000 (2 min). */ urgenteDesde?: number;
  /** Se llama una vez al llegar a 0. */ alVencer?: () => void;
}

export interface MesaUtilidades {
  icono(nombre: NombreIcono, etiqueta?: string): string;
  iconos: NombreIcono[];
  pintarIconos(raiz?: ParentNode): void;
  dinero(pesos: number, opciones?: OpcionesDinero): string;
  dineroDeCentavos(centavos: number, opciones?: OpcionesDinero): string;
  iniciales(nombre: string): string;
  colorAvatar(ordenDeLlegada: number): 1 | 2 | 3 | 4 | 5 | 6;
  cuentaRegresiva(el: HTMLElement, venceEnMs: number, opciones?: OpcionesCuenta): () => void;
  tema(nombre: 'dia' | 'noche' | 'auto'): 'dia' | 'noche';
  /** Solo para maquetas: no es un QR válido. */
  maquetaQR(semilla?: string, modulos?: number): string;
}

declare global { interface Window { Mesa: MesaUtilidades } }
