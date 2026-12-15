const ETAPAS = ['Endereço', 'Frete', 'Pagamento'] as const;
export type Etapa = (typeof ETAPAS)[number];

/** Indicador de etapas: lista ordenada; a etapa atual leva aria-current="step" (não depende só de cor). */
export function Etapas({ atual }: { atual: Etapa }) {
  const indice = ETAPAS.indexOf(atual);
  return (
    <nav aria-label="Etapas do checkout">
      <ol className="steps chk-etapas">
        {ETAPAS.map((nome, i) => (
          <li key={nome} className={`step${i < indice ? ' done' : i === indice ? ' on' : ''}`} aria-current={i === indice ? 'step' : undefined}>
            <span className="bar" />
            <span>
              <span className="mono" aria-hidden="true">
                0{i + 1}
              </span>{' '}
              {nome}
              {i < indice && (
                <>
                  {' '}
                  <span className="sr">(concluída)</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
