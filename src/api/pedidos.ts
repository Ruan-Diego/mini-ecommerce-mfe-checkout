import { chamar, type ObterToken } from './http';
import type { Endereco, FotoDoCarrinho } from './checkout';

export interface Pedido {
  id: string;
  /** Número que o cliente vê (#10482); o `id` é o que vai nas URLs. */
  numero: number;
  status: string;
  itens: { produtoId: string; nome: string; precoUnitario: number; quantidade: number; subtotal: number }[];
  endereco: Endereco;
  frete: { codigo: string; nome: string; valor: number; prazoDias: number };
  subtotal: number;
  cupom: string | null;
  desconto: number;
  total: number;
  criadoEm: string;
}

/** Chave que identifica UMA tentativa de compra, para o servidor reconhecer uma repetição do mesmo clique. */
export const novaChaveDeIdempotencia = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

/**
 * `POST /pedidos`: itens e desconto como o cliente os viu. O servidor confere nome e preço no catálogo e o cupom no
 * carrinho, e recusa (409) se algo mudou: nunca se cobra um valor diferente do que estava na tela.
 */
export const criarPedido = (
  obterToken: ObterToken,
  foto: FotoDoCarrinho,
  endereco: Endereco,
  freteCodigo: string,
  chaveDeIdempotencia: string,
) =>
  chamar<Pedido>('POST', '/pedidos/pedidos', obterToken, {
    corpo: {
      itens: foto.itens.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, precoVisto: i.precoUnitario })),
      endereco,
      freteCodigo,
      cupom: foto.cupom && foto.desconto > 0 ? { codigo: foto.cupom.codigo, descontoVisto: foto.desconto } : undefined,
    },
    cabecalhos: { 'Idempotency-Key': chaveDeIdempotencia },
  });

/** O servidor recusa (422) se o pedido já foi pago ou enviado; o motivo vem na mensagem do erro. */
export const cancelarPedido = (obterToken: ObterToken, id: string) =>
  chamar<Pedido>('POST', `/pedidos/pedidos/${encodeURIComponent(id)}/cancelar`, obterToken);

export const obterPedido = (obterToken: ObterToken, id: string) => chamar<Pedido>('GET', `/pedidos/pedidos/${encodeURIComponent(id)}`, obterToken);
