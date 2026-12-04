export const dynamic = "force-static";

export default function DriverOfflinePage() {
  return <main className="min-h-screen bg-slate-50 p-6 text-slate-900"><div className="mx-auto max-w-lg space-y-5 rounded-2xl border bg-white p-6 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p><h1 className="text-2xl font-bold">Modo offline</h1><p className="text-sm text-slate-600">A conexão foi interrompida. O app não armazena HTML dinâmico nem respostas de API neste fallback.</p><div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Abra novamente a rota quando a conexão estiver disponível para carregar o pacote autorizado. Eventos já salvos no aparelho permanecem na fila.</div><a className="inline-block rounded-lg bg-teal-800 px-4 py-3 font-semibold text-white" href="/driver">Tentar novamente</a></div></main>;
}
