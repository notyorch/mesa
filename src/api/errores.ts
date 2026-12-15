// Error de negocio con su código HTTP y su `codigo` estable (ver docs/api.md).
export class ErrorApi extends Error {
  status: number;
  codigo: string;
  extra: Record<string, unknown>;
  constructor(status: number, codigo: string, mensaje: string, extra: Record<string, unknown> = {}) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
    this.extra = extra;
  }
}

export const noEncontrado = (que: string) => new ErrorApi(404, "no_encontrado", `No encontramos ${que}.`);
export const peticionInvalida = (mensaje: string) => new ErrorApi(400, "peticion_invalida", mensaje);
