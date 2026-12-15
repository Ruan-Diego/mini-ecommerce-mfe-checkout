export const formatarPreco = (valor: number) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Total do pedido: o cupom desconta dos produtos, nunca do frete (a mesma conta do pedido-service). */
export const totalDaCompra = (foto: { subtotal: number; desconto: number }, frete: { valor: number } | null) =>
  Math.round((foto.subtotal - foto.desconto + (frete?.valor ?? 0)) * 100) / 100;

export const textoItens = (quantidade: number) => `${quantidade} ${quantidade === 1 ? 'item' : 'itens'}`;
