import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, Input, Pill, ProductObject } from '@ruan-diego/mini-design-system';
import type { FotoDoCarrinho } from '../api/checkout';
import { criarPedido, novaChaveDeIdempotencia } from '../api/pedidos';
import { ErroDeApi } from '../api/http';
import { pagar } from '../api/pagamentos';
import { LayoutCheckout } from '../components/LayoutCheckout';
import { useCheckout } from '../estado/CheckoutContext';
import { formatarPreco, totalDaCompra } from '../formato';
import { devolverAoCarrinho } from './devolverAoCarrinho';
import { formatarNumero, formatarValidade, soDigitos, validarCartao, type CamposCartao, type ErrosCartao } from './cartao';

type Metodo = 'CARTAO' | 'PIX';
const PARCELAS = [1, 2, 3] as const;
const VAZIO: CamposCartao = { numero: '', nome: '', validade: '', cvv: '' };

/** Etapa 3: pagar com cartão ou Pix. Sem endereço ou frete escolhidos, volta para a etapa que falta. */
export function Pagamento() {
  const { endereco, frete, basePath } = useCheckout();
  if (!endereco) return <Navigate to={`${basePath}/endereco`} replace />;
  if (!frete) return <Navigate to={`${basePath}/frete`} replace />;
  return (
    <LayoutCheckout etapa="Pagamento" titulo="Pagamento">
      {(foto) => <Formulario foto={foto} />}
    </LayoutCheckout>
  );
}

function Formulario({ foto }: { foto: FotoDoCarrinho }) {
  const { basePath, getToken, eventBus, endereco, frete, pedidoPendente, guardarPedido, guardarCompra } = useCheckout();
  const navigate = useNavigate();
  const [metodo, setMetodo] = useState<Metodo>('CARTAO');
  const [campos, setCampos] = useState<CamposCartao>(VAZIO);
  const [erros, setErros] = useState<ErrosCartao>({});
  const [parcelas, setParcelas] = useState(1);
  const [enviando, setEnviando] = useState(false);
  // 'recusa' e 'cancelado': o pedido foi cancelado no servidor. A próxima tentativa cria outro pedido com os mesmos
  // itens, endereço e frete; o cliente não precisa remontar nada.
  const [mensagem, setMensagem] = useState<{ tipo: 'recusa' | 'cancelado' | 'erro'; texto: string } | null>(null);

  // Trava contra clique duplo: o `enviando` do estado só vale no próximo render, e dois cliques podem chegar
  // antes dele. O ref muda na hora, então o segundo clique encontra a trava fechada.
  const emAndamento = useRef(false);
  // Chaves de idempotência: uma por pedido e uma por tentativa de pagamento. Só são trocadas quando o servidor
  // respondeu de fato; se a resposta se perdeu na rede, repetir com a mesma chave é seguro.
  const chavePedido = useRef<string | null>(null);
  const chavePagamento = useRef<string | null>(null);

  const total = totalDaCompra(foto, frete);
  const assinatura = JSON.stringify({ e: endereco, f: frete?.codigo, d: foto.desconto, i: foto.itens.map((i) => [i.produtoId, i.quantidade, i.precoUnitario]) });

  // "Voltar" do navegador na tela do Pix: o pedido desta compra já tem um Pix em aberto. Pagar de novo aqui daria
  // 409, então o cliente volta para o Pix, onde pode trocar a forma de pagamento.
  if (pedidoPendente?.aguardandoPix && pedidoPendente.assinatura === assinatura) {
    return <Navigate to={`${basePath}/pix/${pedidoPendente.id}`} replace />;
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (emAndamento.current || !endereco || !frete) return;

    if (metodo === 'CARTAO') {
      const encontrados = validarCartao(campos);
      setErros(encontrados);
      const primeiro = Object.keys(encontrados)[0];
      if (primeiro) {
        document.getElementById(`cartao-${primeiro}`)?.focus();
        return;
      }
    }

    emAndamento.current = true;
    setEnviando(true);
    setMensagem(null);
    // Em caso de sucesso a trava NÃO é solta: a tela só sai do ar no próximo render, e um clique nesse intervalo
    // pagaria o pedido outra vez. Recusa e erro soltam a trava para o cliente tentar de novo.
    let soltarTrava = true;
    try {
      // 1) Pedido: criado uma vez por tentativa. Se a resposta do pagamento se perdeu na rede, repetir paga o MESMO
      // pedido; depois de uma recusa (que cancela o pedido), a nova tentativa cria outro.
      let pedido = pedidoPendente?.assinatura === assinatura ? pedidoPendente : null;
      if (!pedido) {
        chavePedido.current ??= novaChaveDeIdempotencia();
        const criado = await criarPedido(getToken, foto, endereco, frete.codigo, chavePedido.current);
        pedido = { id: criado.id, total: criado.total, assinatura };
        guardarPedido(pedido);
        guardarCompra(foto);
        chavePedido.current = null;
      }

      // 2) Pagamento do valor que o servidor calculou para o pedido.
      chavePagamento.current ??= novaChaveDeIdempotencia();
      let pagamento;
      try {
        const cartao = metodo === 'CARTAO' ? { numero: soDigitos(campos.numero), parcelas } : undefined;
        pagamento = await pagar(getToken, pedido.id, pedido.total, metodo, chavePagamento.current, cartao);
      } catch (e) {
        if (e instanceof ErroDeApi && e.status === 409) {
          // O pedido já foi cancelado (pagamento recusado antes, estoque, prazo): não há o que pagar neste pedido.
          chavePagamento.current = null;
          guardarPedido(null);
          setMensagem({ tipo: 'cancelado', texto: e.message });
          return;
        }
        throw e;
      }
      chavePagamento.current = null;

      if (pagamento.status === 'RECUSADO') {
        // Pagamento recusado cancela o pedido (e libera o estoque): a nova tentativa cria um pedido novo.
        guardarPedido(null);
        setMensagem({ tipo: 'recusa', texto: pagamento.motivoRecusa ?? 'O pagamento foi recusado.' });
      } else if (metodo === 'PIX') {
        soltarTrava = false;
        guardarPedido({ ...pedido, aguardandoPix: true });
        navigate(`${basePath}/pix/${pedido.id}`);
      } else {
        soltarTrava = false;
        guardarCompra(null);
        navigate(`${basePath}/confirmado/${pedido.id}`);
      }
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível concluir o pagamento.' });
    } finally {
      if (soltarTrava) {
        emAndamento.current = false;
        setEnviando(false);
      }
    }
  }

  const campo = (nome: keyof CamposCartao, rotulo: string, extra: Record<string, unknown> = {}) => (
    <Input
      id={`cartao-${nome}`}
      label={rotulo}
      value={campos[nome]}
      erro={erros[nome]}
      onChange={(ev) => setCampos((c) => ({ ...c, [nome]: ev.target.value }))}
      {...extra}
    />
  );

  return (
    <form onSubmit={enviar} noValidate className="chk-principal" aria-busy={enviando}>
      <div role="tablist" aria-label="Forma de pagamento" className="chk-abas">
        {(['CARTAO', 'PIX'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            id={`aba-${m}`}
            aria-selected={metodo === m}
            aria-controls="painel-pagamento"
            className="chk-aba"
            disabled={enviando}
            onClick={() => {
              setMetodo(m);
              setMensagem(null);
            }}
          >
            {m === 'CARTAO' ? 'Cartão de crédito' : 'Pix'}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="painel-pagamento" aria-labelledby={`aba-${metodo}`} className="chk-painel">
        {metodo === 'CARTAO' ? (
          <div className="chk-cartao">
            <div className="chk-cartao-campos">
              {campo('numero', 'Número do cartão', {
                inputMode: 'numeric',
                autoComplete: 'cc-number',
                onChange: (ev: React.ChangeEvent<HTMLInputElement>) => setCampos((c) => ({ ...c, numero: formatarNumero(ev.target.value) })),
              })}
              {campo('nome', 'Nome impresso no cartão', { autoComplete: 'cc-name' })}
              <div className="chk-linha2">
                {campo('validade', 'Validade (MM/AA)', {
                  inputMode: 'numeric',
                  autoComplete: 'cc-exp',
                  placeholder: 'MM/AA',
                  onChange: (ev: React.ChangeEvent<HTMLInputElement>) => setCampos((c) => ({ ...c, validade: formatarValidade(ev.target.value) })),
                })}
                {campo('cvv', 'CVV', {
                  inputMode: 'numeric',
                  autoComplete: 'cc-csc',
                  maxLength: 4,
                  onChange: (ev: React.ChangeEvent<HTMLInputElement>) => setCampos((c) => ({ ...c, cvv: soDigitos(ev.target.value) })),
                })}
              </div>
              <div className="chk-campo">
                <label htmlFor="cartao-parcelas">Parcelas</label>
                <select id="cartao-parcelas" className="chk-select" value={parcelas} onChange={(ev) => setParcelas(Number(ev.target.value))}>
                  {PARCELAS.map((n) => (
                    <option key={n} value={n}>
                      {n}× de {formatarPreco(total / n)}
                      {n > 1 ? ' sem juros' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <CartaoDesenhado campos={campos} />
          </div>
        ) : (
          <div className="chk-pix-aviso">
            <ProductObject material="lime" style={{ width: 72 }} />
            <p>
              <span className="h4">Pagamento instantâneo</span>
              <span className="muted">Ao confirmar, geramos um QR code e um código copia e cola. Ele vale 30 minutos.</span>
            </p>
          </div>
        )}
      </div>

      {mensagem && (
        <div className="chk-recusa" role="alert">
          {mensagem.tipo === 'recusa' && <Pill tom="erro">Recusado</Pill>}
          <p>
            {mensagem.tipo === 'recusa' && `Pagamento recusado: ${mensagem.texto}. Nada foi cobrado. Confira os dados ou use outra forma de pagamento.`}
            {mensagem.tipo === 'cancelado' && `O pedido anterior foi cancelado: ${mensagem.texto}. Você pode tentar de novo com os mesmos itens.`}
            {mensagem.tipo === 'erro' && `Não foi possível concluir o pagamento. ${mensagem.texto}`}
          </p>
          {mensagem.tipo !== 'erro' && (
            <Button type="button" variante="ghost" pequeno onClick={() => devolverAoCarrinho(eventBus, foto.itens)}>
              Devolver os itens ao carrinho
            </Button>
          )}
        </div>
      )}

      <div className="chk-acoes chk-acoes-etapa">
        <Button type="button" variante="secundario" disabled={enviando} onClick={() => navigate(`${basePath}/frete`)}>
          <span aria-hidden="true">←</span> Voltar
        </Button>
        <Button type="submit" disabled={enviando}>
          {enviando ? (
            <>
              <span className="chk-spinner" aria-hidden="true" />
              Processando…
            </>
          ) : (
            `Pagar ${formatarPreco(total)}`
          )}
        </Button>
      </div>

      <p className="muted chk-nota">Os dados do cartão vão direto ao gateway de pagamento e não são salvos na loja.</p>
    </form>
  );
}

/** Cartão ao lado do formulário, que acompanha o que é digitado. Decorativo: os campos já dizem tudo isso. */
function CartaoDesenhado({ campos }: { campos: CamposCartao }) {
  return (
    <div className="chk-plastico" aria-hidden="true">
      <ProductObject className="chk-plastico-objeto" />
      <span className="logo">
        mini<span className="ac">.</span>
      </span>
      <span className="mono chk-plastico-numero">•••• •••• •••• {soDigitos(campos.numero).slice(12, 16).padEnd(4, '•')}</span>
      <span className="chk-plastico-rodape">
        <span>{campos.nome.trim().toUpperCase() || 'SEU NOME'}</span>
        <span>{campos.validade || 'MM/AA'}</span>
      </span>
    </div>
  );
}
