import type { Endereco } from './api/checkout';

/** "1 dia útil", "6 dias úteis". */
export const prazoEmDias = (dias: number) => (dias === 1 ? '1 dia útil' : `${dias} dias úteis`);

/** "Rua Chile, 120, ap. 302 · Salvador, BA": o endereço numa linha, para conferência. */
export const enderecoEmUmaLinha = (e: Endereco) =>
  `${e.logradouro}, ${e.numero}${e.complemento ? `, ${e.complemento}` : ''} · ${e.cidade}, ${e.uf}`;

export const formatarPreco = (valor: number) => valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Total do pedido: o cupom desconta dos produtos, nunca do frete (a mesma conta do pedido-service). */
export const totalDaCompra = (foto: { subtotal: number; desconto: number }, frete: { valor: number } | null) =>
  Math.round((foto.subtotal - foto.desconto + (frete?.valor ?? 0)) * 100) / 100;

export const textoItens = (quantidade: number) => `${quantidade} ${quantidade === 1 ? 'item' : 'itens'}`;
