import type { Endereco, FotoDoCarrinho } from '../api/checkout';
import { enderecoEmUmaLinha, formatarPreco, prazoEmDias, textoItens, totalDaCompra } from '../formato';
import type { OpcaoDeFrete } from '../estado/CheckoutContext';

interface Props {
  foto: FotoDoCarrinho;
  frete: OpcaoDeFrete | null;
  /** Na última etapa, o resumo também mostra para onde vai, para conferir antes de pagar. */
  entregaEm?: Endereco | null;
}

/** Resumo do pedido, fixo ao lado de todas as etapas. O frete só entra no total depois de escolhido. */
export function Resumo({ foto, frete, entregaEm }: Props) {
  const total = totalDaCompra(foto, frete);
  return (
    <aside className="chk-resumo" aria-label="Resumo do pedido">
      <h2 className="h3">Seu pedido</h2>
      <p className="muted" style={{ margin: 0 }}>
        {textoItens(foto.quantidadeTotal)}
      </p>
      <ul className="chk-itens">
        {foto.itens.map((item) => (
          <li key={item.produtoId}>
            <span>
              {item.quantidade}× {item.nome}
            </span>
            <span className="chk-valor">{formatarPreco(item.subtotal)}</span>
          </li>
        ))}
      </ul>
      <dl className="chk-totais">
        <div>
          <dt>Subtotal</dt>
          <dd>{formatarPreco(foto.subtotal)}</dd>
        </div>
        {foto.desconto > 0 && (
          <div className="chk-desconto">
            <dt>Desconto{foto.cupom ? ` (${foto.cupom.codigo})` : ''}</dt>
            <dd>− {formatarPreco(foto.desconto)}</dd>
          </div>
        )}
        <div>
          <dt>Frete{frete ? ` · ${frete.nome}` : ''}</dt>
          <dd>{frete ? (frete.valor === 0 ? 'Grátis' : formatarPreco(frete.valor)) : 'a escolher'}</dd>
        </div>
        <div className="chk-total">
          <dt>Total</dt>
          <dd aria-live="polite">{formatarPreco(total)}</dd>
        </div>
      </dl>
      {entregaEm && frete && (
        <div className="chk-entrega">
          <span className="lbl">Entrega</span>
          <span>{enderecoEmUmaLinha(entregaEm)}</span>
          <span className="muted">
            {frete.nome} · {prazoEmDias(frete.prazoDias)}
          </span>
        </div>
      )}
    </aside>
  );
}
