import type { EventBus } from '@ruan-diego/mini-event-contracts';

/**
 * Põe de volta no carrinho os itens de um pedido cancelado (pagamento recusado ou Pix expirado). O carrinho é de
 * outro MFE, então o checkout só pede, pelo mesmo evento que o catálogo usa; o mini-carrinho adiciona e abre.
 * O cupom não volta: não há evento para ele, e o cliente pode aplicá-lo de novo no carrinho.
 */
export function devolverAoCarrinho(eventBus: EventBus, itens: { produtoId: string; quantidade: number }[]) {
  for (const { produtoId, quantidade } of itens) eventBus.emit('carrinho:adicionar-item', { produtoId, quantidade });
}
