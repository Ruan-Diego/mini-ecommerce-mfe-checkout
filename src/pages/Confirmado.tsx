import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, ProductObject } from '@ruan-diego/mini-design-system';
import { obterPedido, type Pedido } from '../api/pedidos';
import { pagamentosDoPedido, type Pagamento } from '../api/pagamentos';
import { useCheckout } from '../estado/CheckoutContext';
import { formatarPreco, prazoEmDias } from '../formato';
import '../components/checkout.css';

/** Soma `dias` dias úteis (segunda a sexta) a partir de uma data. Feriados não entram: é uma estimativa. */
export function somarDiasUteis(inicio: Date, dias: number): Date {
  const data = new Date(inicio);
  let faltam = dias;
  while (faltam > 0) {
    data.setDate(data.getDate() + 1);
    const dia = data.getDay();
    if (dia !== 0 && dia !== 6) faltam--;
  }
  return data;
}

const dataLonga = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
/** "Pix", "Cartão final 1112 · 3× sem juros" ou "Cartão final 1112 · à vista". */
const descreverPagamento = (p: Pagamento) => {
  if (p.metodo === 'PIX') return 'Pix';
  return `Cartão${p.finalCartao ? ` final ${p.finalCartao}` : ''} · ${p.parcelas > 1 ? `${p.parcelas}× sem juros` : 'à vista'}`;
};
const formatarCep = (cep: string) => (cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);

type Carga = { situacao: 'carregando' } | { situacao: 'erro'; mensagem: string } | { situacao: 'pronto'; pedido: Pedido; pagamento: Pagamento | null };

/** Tela final: número do pedido, resumo, previsão de entrega. Ao chegar, avisa que o carrinho foi limpo. */
export function Confirmado() {
  const { pedidoId = '' } = useParams();
  const { getToken, eventBus } = useCheckout();
  const [carga, setCarga] = useState<Carga>({ situacao: 'carregando' });
  const [tentativa, setTentativa] = useState(0);

  // A compra terminou: o badge do carrinho zera. Emitido uma vez ao chegar, antes de qualquer consulta, para
  // não depender de o resumo carregar.
  useEffect(() => {
    eventBus.emit('carrinho:limpo', {});
  }, [eventBus]);

  useEffect(() => {
    let ativo = true;
    Promise.all([obterPedido(getToken, pedidoId), pagamentosDoPedido(getToken, pedidoId).catch(() => [] as Pagamento[])])
      .then(([pedido, pagamentos]) => {
        if (!ativo) return;
        const aprovado = pagamentos.find((p) => p.status === 'APROVADO') ?? null;
        setCarga({ situacao: 'pronto', pedido, pagamento: aprovado });
      })
      .catch((e: unknown) => ativo && setCarga({ situacao: 'erro', mensagem: e instanceof Error ? e.message : '' }));
    return () => {
      ativo = false;
    };
  }, [getToken, pedidoId, tentativa]);

  if (carga.situacao === 'carregando') {
    return (
      <section className="wrap chk">
        <div className="chk-skeleton" role="status" aria-label="Carregando o pedido" />
      </section>
    );
  }

  if (carga.situacao === 'erro') {
    return (
      <section className="wrap chk">
        <h1 className="h2">Pedido recebido</h1>
        <div className="chk-erro" role="alert">
          <p>Seu pagamento foi processado, mas não conseguimos carregar o resumo do pedido. {carga.mensagem}</p>
          <Button
            variante="secundario"
            onClick={() => {
              setCarga({ situacao: 'carregando' });
              setTentativa((t) => t + 1);
            }}
          >
            Tentar de novo
          </Button>
        </div>
      </section>
    );
  }

  const { pedido, pagamento } = carga;
  const previsao = somarDiasUteis(new Date(pedido.criadoEm), pedido.frete.prazoDias);
  const e = pedido.endereco;

  return (
    <div className="page dots">
      <div className="glow chk-brilho chk-brilho-alto" />
      <section className="wrap chk chk-centro">
        <div className="chk-selo" aria-hidden="true">
          <div className="orbit chk-selo-orbita" />
          <ProductObject material="lime" style={{ width: '52%' }} />
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#0c0d10" strokeWidth="2.6">
            <path d="m5 12 5 5 9-10" />
          </svg>
        </div>
        <h1 className="h1 chk-confirmado">
          Pedido <span className="ac">confirmado.</span>
        </h1>
        <p role="status" className="muted chk-chamada">
          Obrigado pela compra! Acompanhe cada mudança do pedido <strong className="chk-valor chk-numero">#{pedido.numero}</strong> em Meus pedidos.
        </p>
        <div className="chk-acoes">
          <Button onClick={() => eventBus.emit('navegar', { rota: `/conta/pedidos/${pedido.id}` })}>Acompanhar pedido</Button>
          <Button variante="secundario" onClick={() => eventBus.emit('navegar', { rota: '/' })}>
            Voltar para a loja
          </Button>
        </div>

        <section className="card chk-recibo" aria-label="Resumo do pedido">
          <div>
            <h2 className="eyebrow">Itens</h2>
            <ul className="chk-itens">
              {pedido.itens.map((item) => (
                <li key={item.produtoId}>
                  <span>
                    {item.quantidade}× {item.nome}
                  </span>
                  <span className="chk-valor">{formatarPreco(item.subtotal)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="eyebrow">Entrega</h2>
            <p>
              {e.destinatario}
              <br />
              {e.logradouro}, {e.numero}
              {e.complemento ? `, ${e.complemento}` : ''}
              <br />
              {e.bairro} · {e.cidade}, {e.uf} · CEP {formatarCep(e.cep)}
            </p>
            <p className="muted chk-nota">
              {pedido.frete.nome}, {prazoEmDias(pedido.frete.prazoDias)} · até {dataLonga(previsao)}
            </p>
          </div>
          <div>
            <h2 className="eyebrow">Pagamento</h2>
            {pagamento && <p>{descreverPagamento(pagamento)}</p>}
            <dl className="chk-totais">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatarPreco(pedido.subtotal)}</dd>
            </div>
            {pedido.desconto > 0 && (
              <div className="chk-desconto">
                <dt>Desconto{pedido.cupom ? ` (${pedido.cupom})` : ''}</dt>
                <dd>− {formatarPreco(pedido.desconto)}</dd>
              </div>
            )}
            <div>
              <dt>Frete</dt>
              <dd>{pedido.frete.valor === 0 ? 'Grátis' : formatarPreco(pedido.frete.valor)}</dd>
            </div>
            <div className="chk-total">
              <dt>Total</dt>
              <dd>{formatarPreco(pedido.total)}</dd>
            </div>
            </dl>
          </div>
        </section>
      </section>
    </div>
  );
}
