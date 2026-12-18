import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Pill } from '@ruan-diego/mini-design-system';
import { pagamentosDoPedido, simularPagamentoPix, type Pagamento } from '../api/pagamentos';
import { cancelarPedido, obterPedido } from '../api/pedidos';
import { QrCode } from '../components/QrCode';
import { useCheckout } from '../estado/CheckoutContext';
import { formatarPreco } from '../formato';
import { devolverAoCarrinho } from './devolverAoCarrinho';
import '../components/checkout.css';

/** Intervalo da consulta do status do pagamento. */
export const INTERVALO_DA_CONSULTA_MS = 5000;

/** O botão "Simular pagamento" só existe no ambiente fake (desenvolvimento ou VITE_SIMULAR_PIX=true). */
const SIMULAR = import.meta.env.DEV || import.meta.env.VITE_SIMULAR_PIX === 'true';
const SEGREDO_DO_WEBHOOK = import.meta.env.VITE_WEBHOOK_SEGREDO ?? 'dev-segredo-do-webhook';

export const formatarRestante = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** O pagamento Pix mais recente do pedido (a lista pode ter tentativas anteriores). */
const maisRecentePix = (lista: Pagamento[]) =>
  lista
    .filter((p) => p.metodo === 'PIX')
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''))
    .at(-1);

/** Tela Aguardando Pix: QR code, copia e cola, contagem de 30 minutos e consulta do status a cada 5 s. */
export function Pix() {
  const { pedidoId = '' } = useParams();
  const { basePath, getToken, eventBus, endereco, frete, compra, guardarPedido } = useCheckout();
  const navigate = useNavigate();
  const [pagamento, setPagamento] = useState<Pagamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const consultando = useRef(false);

  const consultar = useCallback(async () => {
    if (consultando.current) return;
    consultando.current = true;
    try {
      const atual = maisRecentePix(await pagamentosDoPedido(getToken, pedidoId));
      if (!atual) {
        setErro('Não encontramos um pagamento Pix para este pedido.');
        return;
      }
      setErro(null);
      setPagamento(atual);
    } catch (e) {
      // Falha de rede numa consulta não derruba a tela: a próxima rodada tenta de novo.
      setErro(e instanceof Error ? e.message : 'Não foi possível consultar o pagamento.');
    } finally {
      consultando.current = false;
    }
  }, [getToken, pedidoId]);

  const status = pagamento?.status;
  const emEspera = !status || status === 'PENDENTE';

  // Consulta na entrada e depois a cada 5 s, enquanto o pagamento estiver pendente.
  useEffect(() => {
    const id = setTimeout(() => void consultar(), 0);
    return () => clearTimeout(id);
  }, [consultar]);
  useEffect(() => {
    if (!emEspera) return;
    const id = setInterval(() => void consultar(), INTERVALO_DA_CONSULTA_MS);
    return () => clearInterval(id);
  }, [consultar, emEspera]);

  // Contador regressivo (1 s). Só para o relógio de tela: quem decide se expirou é o servidor.
  useEffect(() => {
    if (!emEspera) return;
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [emEspera]);

  useEffect(() => {
    if (status === 'APROVADO') navigate(`${basePath}/confirmado/${pedidoId}`, { replace: true });
  }, [status, navigate, basePath, pedidoId]);

  const restante = pagamento?.pixExpiraEm ? new Date(pagamento.pixExpiraEm).getTime() - agora : null;
  const expirado = status === 'EXPIRADO' || status === 'RECUSADO' || (emEspera && restante !== null && restante <= 0);

  async function copiar() {
    if (!pagamento?.pixCodigo) return;
    try {
      await navigator.clipboard.writeText(pagamento.pixCodigo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setErro('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  }

  /**
   * Recomeça a compra de um pedido cancelado. Com endereço, frete e itens ainda na memória, volta direto para o
   * pagamento, que cria outro pedido. Se a página foi recarregada, os itens saem do pedido e voltam ao carrinho.
   */
  async function recomecar() {
    guardarPedido(null);
    if (endereco && frete && compra) {
      navigate(`${basePath}/pagamento`);
      return;
    }
    devolverAoCarrinho(eventBus, (await obterPedido(getToken, pedidoId)).itens);
  }

  /**
   * O pagamento-service só aceita um pagamento em andamento por pedido. Trocar a forma de pagamento é cancelar este
   * pedido (o código Pix deixa de valer e o estoque é liberado) e pagar um pedido novo.
   */
  async function trocarFormaDePagamento() {
    await cancelarPedido(getToken, pedidoId);
    await recomecar();
  }

  async function executar(acao: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível continuar. Tente de novo.');
    } finally {
      setOcupado(false);
    }
  }

  async function simular() {
    if (!pagamento || ocupado) return;
    setOcupado(true);
    try {
      await simularPagamentoPix(pagamento.transacaoId, SEGREDO_DO_WEBHOOK);
      await consultar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível simular o pagamento.');
    } finally {
      setOcupado(false);
    }
  }

  if (!pagamento) {
    return (
      <section className="wrap chk">
        <h1 className="h2">Pague com Pix</h1>
        {erro ? (
          <div className="chk-erro" role="alert">
            <p>{erro}</p>
            <Button variante="secundario" onClick={() => void consultar()}>
              Tentar de novo
            </Button>
          </div>
        ) : (
          <div className="chk-skeleton" role="status" aria-label="Carregando o pagamento" />
        )}
      </section>
    );
  }

  return (
    <div className="page dots">
      <div className="glow chk-brilho" />
      <section className="wrap chk chk-centro">
        {!expirado && (
          <div role="status">
            <Pill tom="aviso">
              <span className="chk-ponto" aria-hidden="true" />
              Aguardando pagamento
            </Pill>
          </div>
        )}
        <h1 className="h2 chk-titulo-grande">{expirado ? 'Pix expirado' : 'Pague com Pix'}</h1>
        {expirado ? (
          <>
            <p role="alert" className="muted chk-chamada">
              O prazo de 30 minutos acabou e o pedido foi cancelado. Nada foi cobrado.
            </p>
            <div className="chk-acoes">
              <Button onClick={() => void executar(recomecar)} disabled={ocupado}>
                Refazer a compra
              </Button>
              <Button variante="secundario" onClick={() => eventBus.emit('navegar', { rota: '/' })}>
                Voltar à loja
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="muted chk-chamada">Abra o app do seu banco, escolha Pix e escaneie o código. A confirmação aparece aqui sozinha.</p>
            <div className="card chk-pix">
              {pagamento.pixCodigo && <QrCode texto={pagamento.pixCodigo} rotulo="QR code do Pix" />}
              <div className="chk-pix-dados">
                <p>
                  <span className="lbl">Valor</span>
                  <span className="price chk-pix-valor">{formatarPreco(pagamento.valor)}</span>
                </p>
                {restante !== null && (
                  <p>
                    <span className="lbl">Expira em</span>
                    <span className="mono chk-pix-tempo" role="timer" aria-label="Expira em" aria-live="off">
                      {formatarRestante(restante)}
                    </span>
                  </p>
                )}
                <div className="field">
                  <label htmlFor="pix-codigo">Pix copia e cola</label>
                  <div className="chk-pix-codigo">
                    <input id="pix-codigo" className="input mono" readOnly value={pagamento.pixCodigo ?? ''} onFocus={(ev) => ev.target.select()} />
                    <Button variante="secundario" onClick={() => void copiar()}>
                      {copiado ? 'Copiado' : 'Copiar'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            <p aria-live="polite" className="sr">
              {copiado ? 'Código copiado.' : ''}
            </p>
            <div className="chk-acoes">
              {SIMULAR && (
                <Button onClick={() => void simular()} disabled={ocupado}>
                  Simular pagamento
                </Button>
              )}
              <Button variante="secundario" onClick={() => void executar(trocarFormaDePagamento)} disabled={ocupado}>
                Trocar forma de pagamento
              </Button>
            </div>
            <p className="muted mono chk-nota">Consultando o status a cada {INTERVALO_DA_CONSULTA_MS / 1000} segundos</p>
          </>
        )}
        {erro && (
          <p className="chk-aviso" role="alert" style={{ margin: 0 }}>
            {erro}
          </p>
        )}
      </section>
    </div>
  );
}
