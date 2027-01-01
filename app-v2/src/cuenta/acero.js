// Lo que el despiece pasa al presupuesto: el peso de las piezas y cuánto más hay que
// pagar (chatarra sobre lo colocado, no sobre lo comprado). Los retazos útiles no cuentan.
export const aceroDe = (plan) => ({
  kg: Math.round(plan.kg * 10) / 10,
  desperdicio: Math.round(plan.diametros.reduce((s, x) => s + x.chatarraM * x.kgPorMetro, 0) / plan.kg * 1e4) / 100,
});
