import { chamar, type ObterToken } from './http';
import type { FotoDoCarrinho } from './checkout';
import type { OpcaoDeFrete } from '../estado/CheckoutContext';

/**
 * Cotação do pedido-service: `GET /fretes/cotacao?cep=&subtotal=&itens=` (a issue e o documento falam em POST,
 * mas o contrato implementado é GET, e é ele que vale). Os itens (`produto:quantidade`) são necessários para o
 * frete por peso e medidas: sem eles, o valor cotado aqui poderia ser diferente do cobrado no pedido.
 */
export const cotarFrete = (obterToken: ObterToken, cep: string, foto: Pick<FotoDoCarrinho, 'itens' | 'subtotal'>, sinal?: AbortSignal) => {
  const parametros = [
    `cep=${encodeURIComponent(cep)}`,
    `subtotal=${foto.subtotal.toFixed(2)}`,
    `itens=${itensDaCotacao(foto)}`,
  ];
  return chamar<OpcaoDeFrete[]>('GET', `/pedidos/fretes/cotacao?${parametros.join('&')}`, obterToken, { sinal });
};

/** `produto:quantidade,produto:quantidade`, o formato do parâmetro `itens`. */
export const itensDaCotacao = (foto: Pick<FotoDoCarrinho, 'itens'>) =>
  foto.itens.map((i) => `${encodeURIComponent(i.produtoId)}:${i.quantidade}`).join(',');
