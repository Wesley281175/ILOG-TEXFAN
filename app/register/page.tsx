import Link from "next/link";

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-teal-800">ILOG · TEXFAN</p>
        <h1 className="mt-3 text-2xl font-bold">Novos cadastros desativados</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Durante a demonstração, o acesso é liberado somente para contas previamente cadastradas pela equipe responsável.</p>
        <Link href="/login" className="mt-6 inline-flex rounded-lg bg-teal-800 px-5 py-3 text-sm font-semibold text-white">Voltar para entrar</Link>
      </section>
    </main>
  );
}
