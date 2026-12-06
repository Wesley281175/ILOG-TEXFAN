const failures = [
  ["O que é MRP?", "Sistema que calcula quais matérias-primas, insumos e componentes são necessários e em qual prazo para cumprir as Ordens de Fabricação."],
  ["Ruptura ou falta de insumo em estoque", "O saldo disponível não cobre a necessidade da OF e o material pode parar a produção."],
  ["Divergência de saldo físico versus sistema", "A quantidade contada no estoque é diferente do saldo registrado; o cálculo do MRP fica distorcido."],
  ["Atraso de entrega de fornecedor", "O material chega depois da data necessária e a OF precisa ser reprogramada."],
  ["Cadastro incompleto de ficha técnica/BOM", "Faltam componentes ou quantidades na estrutura do produto, então a necessidade calculada fica incompleta."],
  ["Prazo de lead time desatualizado", "O tempo cadastrado para comprar ou produzir o item não corresponde ao prazo real."],
] as const;

export default function MrpFailuresTable() {
  return (
    <section className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50 shadow-sm" aria-labelledby="mrp-failures-heading">
      <div className="border-b border-amber-200 bg-amber-100/70 p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-amber-900">MPS · apoio didático</p>
        <h2 id="mrp-failures-heading" className="mt-1 text-xl font-bold text-slate-950">Falhas de MRP — Planejamento das Necessidades de Materiais (Material Requirements Planning)</h2>
        <p className="mt-1 text-sm text-slate-800">Leitura rápida para a demonstração: o MRP calcula quais materiais são necessários e em qual prazo para cumprir cada Ordem de Fabricação.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <caption className="sr-only">Principais falhas que afetam o cálculo de necessidades de materiais</caption>
          <thead className="bg-white/70 text-xs uppercase tracking-wide text-slate-700">
            <tr><th scope="col" className="px-5 py-3 font-bold">Falha ou conceito</th><th scope="col" className="px-5 py-3 font-bold">Explicação simples</th></tr>
          </thead>
          <tbody className="divide-y divide-amber-200/80">
            {failures.map(([name, explanation]) => <tr key={name} className="align-top hover:bg-white/50"><th scope="row" className="px-5 py-3 font-semibold text-slate-900">{name}</th><td className="px-5 py-3 text-slate-800">{explanation}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
