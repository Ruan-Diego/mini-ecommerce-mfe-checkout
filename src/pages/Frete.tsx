import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '@ruan-diego/mini-design-system';
import { cotarFrete, itensDaCotacao } from '../api/frete';
import type { Endereco, FotoDoCarrinho } from '../api/checkout';
import { EsqueletoDoFrete, LayoutCheckout } from '../components/LayoutCheckout';
import { useCheckout, type OpcaoDeFrete } from '../estado/CheckoutContext';
import { enderecoEmUmaLinha, formatarPreco, prazoEmDias } from '../formato';

/** Etapa 2: escolher o frete. Sem endereço escolhido não há o que cotar: volta para a etapa 1. */
export function Frete() {
  const { endereco, basePath } = useCheckout();
  if (!endereco) return <Navigate to={`${basePath}/endereco`} replace />;
  return (
    <LayoutCheckout etapa="Frete" titulo="Opções de frete">
      {(foto) => <Opcoes foto={foto} endereco={endereco} />}
    </LayoutCheckout>
  );
}

type Cotacao = { situacao: 'carregando' } | { situacao: 'erro'; mensagem: string } | { situacao: 'pronta'; opcoes: OpcaoDeFrete[] };

function Opcoes({ foto, endereco }: { foto: FotoDoCarrinho; endereco: Endereco }) {
  const { cep } = endereco;
  const { basePath, getToken, frete, escolherFrete } = useCheckout();
  const navigate = useNavigate();
  const [cotacao, setCotacao] = useState<Cotacao>({ situacao: 'carregando' });
  const [tentativa, setTentativa] = useState(0);

  const itens = itensDaCotacao(foto);
  useEffect(() => {
    const controle = new AbortController();
    cotarFrete(getToken, cep, foto, controle.signal)
      .then((opcoes) => {
        setCotacao({ situacao: 'pronta', opcoes });
        // Mantém a escolha anterior se ela ainda existe; senão, pré-seleciona a mais barata.
        const anterior = opcoes.find((o) => o.codigo === frete?.codigo);
        const maisBarata = [...opcoes].sort((a, b) => a.valor - b.valor || a.prazoDias - b.prazoDias)[0];
        escolherFrete(anterior ?? maisBarata ?? null);
      })
      .catch((e: unknown) => {
        if (controle.signal.aborted) return;
        setCotacao({ situacao: 'erro', mensagem: e instanceof Error ? e.message : '' });
      });
    return () => controle.abort();
    // A cotação refaz só se o CEP, os itens, o subtotal ou a tentativa mudarem; `frete` é lido uma vez, na chegada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getToken, cep, itens, foto.subtotal, tentativa]);

  if (cotacao.situacao === 'carregando') return <div role="status" aria-label="Calculando o frete"><EsqueletoDoFrete /></div>;

  if (cotacao.situacao === 'erro') {
    return (
      <div className="chk-erro" role="alert">
        <p>Não foi possível calcular o frete. {cotacao.mensagem}</p>
        <Button
          variante="secundario"
          onClick={() => {
            setCotacao({ situacao: 'carregando' });
            setTentativa((t) => t + 1);
          }}
        >
          Tentar de novo
        </Button>
      </div>
    );
  }

  return (
    <form
      className="chk-principal"
      onSubmit={(e) => {
        e.preventDefault();
        if (frete) navigate(`${basePath}/pagamento`);
      }}
    >
      <div className="card chk-destino">
        <span>
          <span className="muted">Entregar em</span> {enderecoEmUmaLinha(endereco)}
        </span>
        <Button type="button" variante="ghost" pequeno aria-label="Alterar endereço" onClick={() => navigate(`${basePath}/endereco`)}>
          Alterar
        </Button>
      </div>
      <fieldset className="chk-lista" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr">Opções de entrega</legend>
        {cotacao.opcoes.map((o) => (
          <label key={o.codigo} className="chk-opcao chk-opcao-preco" htmlFor={`frete-${o.codigo}`}>
            <input
              id={`frete-${o.codigo}`}
              type="radio"
              name="frete"
              checked={frete?.codigo === o.codigo}
              onChange={() => escolherFrete(o)}
            />
            <strong className="h4">{o.nome}</strong>{' '}
            <span className="price">{o.valor === 0 ? 'Grátis' : formatarPreco(o.valor)}</span>{' '}
            <span className="muted">Entrega em {prazoEmDias(o.prazoDias)}</span>
          </label>
        ))}
      </fieldset>
      <div className="chk-acoes chk-acoes-etapa">
        <Button type="button" variante="secundario" onClick={() => navigate(`${basePath}/endereco`)}>
          <span aria-hidden="true">←</span> Voltar
        </Button>
        <Button type="submit" disabled={!frete}>
          Continuar
        </Button>
      </div>
    </form>
  );
}
