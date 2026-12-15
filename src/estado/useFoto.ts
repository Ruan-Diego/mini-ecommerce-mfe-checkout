import { useCallback, useEffect, useState } from 'react';
import { obterFotoDoCarrinho, type FotoDoCarrinho } from '../api/checkout';
import { useCheckout } from './CheckoutContext';

export type EstadoFoto =
  | { situacao: 'carregando' }
  | { situacao: 'erro'; mensagem: string; recarregar: () => void }
  | { situacao: 'pronto'; foto: FotoDoCarrinho };

/** Carrega a foto final do carrinho ao entrar numa etapa. Erro e "tentar de novo" ficam por conta da tela. */
export function useFoto(): EstadoFoto {
  const { getToken, eventBus, compra } = useCheckout();
  const [estado, setEstado] = useState<EstadoFoto>({ situacao: 'carregando' });
  const [tentativa, setTentativa] = useState(0);

  const recarregar = useCallback(() => {
    setEstado({ situacao: 'carregando' });
    setTentativa((t) => t + 1);
  }, []);

  // O carrinho avisa quando muda. Logo depois do login, por exemplo, o drawer une o carrinho de visitante ao do
  // cliente e emite este evento: se o checkout chegou antes dessa união, a primeira consulta veio 'vazia' (ou
  // desatualizada). Consultar de novo, sem piscar o esqueleto, deixa o resumo sempre igual ao carrinho.
  useEffect(() => eventBus.on('carrinho:atualizado', () => setTentativa((t) => t + 1)), [eventBus]);

  useEffect(() => {
    let ativo = true;
    obterFotoDoCarrinho(getToken)
      .then((foto) => ativo && setEstado({ situacao: 'pronto', foto }))
      .catch((e: unknown) => {
        if (!ativo) return;
        const mensagem = e instanceof Error ? e.message : 'Tente de novo em instantes.';
        setEstado({ situacao: 'erro', mensagem, recarregar });
      });
    return () => {
      ativo = false;
    };
  }, [getToken, tentativa, recarregar]);

  // Depois que o pedido é criado, o carrinho-service esvazia o carrinho. Enquanto o cliente não pagou, a compra
  // continua sendo aquela: o carrinho vazio não derruba a tela. Se ele montou outro carrinho, vale o novo.
  if (estado.situacao === 'pronto' && estado.foto.itens.length === 0 && compra) return { situacao: 'pronto', foto: compra };
  return estado;
}
