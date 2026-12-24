// 7.4-B2.4: dobles deterministas del respondedor de preguntas (sin IA).
// Un doble representa la capacidad HABILITADA, salvo que se indique lo
// contrario. Registra las entradas recibidas (qué saldría al modelo).
export function respondedorDoble(valorOFn, { habilitado = true } = {}) {
  const llamadas = [];
  const respondedor = async (entrada) => {
    llamadas.push(JSON.parse(JSON.stringify(entrada)));
    return { ok: true, valor: typeof valorOFn === "function" ? valorOFn(entrada) : valorOFn, registro: null };
  };
  respondedor.habilitado = habilitado;
  return { respondedor, llamadas };
}

export function respondedorConFalla(codigo) {
  const respondedor = async () => {
    if (!codigo) throw new Error("falla simulada");
    return { ok: false, codigo, registro: null };
  };
  respondedor.habilitado = true;
  return respondedor;
}

export const general = (t) => ({ v: 1, a: "general", t });
export const GUARDA = "Un vino de guarda es el que suele mejorar con los años en botella: su acidez y sus taninos le permiten evolucionar.";
