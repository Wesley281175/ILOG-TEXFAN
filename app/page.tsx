"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, CloudOff, Route, ShieldCheck, Truck, Wifi } from "lucide-react";
import { useSupabaseAuth } from "./sesssionProviders";

const capabilities = [
  {
    icon: Route,
    title: "Plano operacional vivo",
    text: "Visualize OFs, coletas, entregas e prioridades em uma única rotina de campo.",
  },
  {
    icon: CloudOff,
    title: "Continuidade offline",
    text: "Registre eventos mesmo sem sinal. A fila durável sincroniza depois com idempotência.",
  },
  {
    icon: ShieldCheck,
    title: "Controle por perfil",
    text: "Motoristas alteram apenas eventos permitidos; gestão preserva rota, OF e auditoria.",
  },
];

const indicators = ["30 OFs/dia", "30 coletas/dia", "30 entregas/dia", "SC + raio de 200 km"];

export default function Home() {
  const { user } = useSupabaseAuth();

  return (
    <main className="min-h-screen overflow-hidden bg-[#f7f8f5] text-slate-950">
      <header className="border-b border-slate-200/80 bg-[#f7f8f5]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3" aria-label="ILOG TEXFAN início">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#123c35] text-white shadow-sm">
              <Truck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold tracking-[0.18em] text-[#123c35]">ILOG</span>
              <span className="block text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">TEXFAN · logística integrada</span>
            </span>
          </Link>
          <nav className="flex items-center gap-3" aria-label="Navegação principal">
            <a href="#como-funciona" className="hidden text-sm font-medium text-slate-600 hover:text-[#123c35] sm:inline">Como funciona</a>
            <Link href={user ? "/dashboard" : "/login"} className="rounded-full bg-[#123c35] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0c2d28]">
              {user ? "Abrir painel" : "Entrar"}
            </Link>
          </nav>
        </div>
      </header>

      <section className="relative mx-auto max-w-7xl px-5 pb-20 pt-16 lg:px-8 lg:pb-28 lg:pt-24">
        <div className="absolute -right-32 -top-20 h-80 w-80 rounded-full bg-[#dbe9d7] blur-3xl" aria-hidden="true" />
        <div className="relative grid items-center gap-14 lg:grid-cols-[1.08fr_0.92fr]">
          <div>
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#b9d2c2] bg-white/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#256052]">
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> Operação conectada ao chão de fábrica
            </p>
            <h1 className="max-w-3xl text-5xl font-semibold leading-[1.02] tracking-[-0.045em] text-[#123c35] sm:text-6xl lg:text-7xl">
              Logística que não para quando o sinal cai.
            </h1>
            <p className="mt-7 max-w-2xl text-lg leading-8 text-slate-600 sm:text-xl">
              O ILOG organiza a operação de coletas e entregas da TEXFAN com clareza para a gestão e simplicidade para quem está na rua.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link href={user ? "/dashboard" : "/login"} className="inline-flex items-center justify-center gap-2 rounded-full bg-[#e0ad2d] px-6 py-3.5 text-sm font-bold text-[#17251e] shadow-sm transition hover:bg-[#efbf42]">
                Acessar operação <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#como-funciona" className="inline-flex items-center justify-center rounded-full border border-slate-300 bg-white/60 px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:border-[#123c35] hover:text-[#123c35]">
                Conhecer a solução
              </a>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-slate-200 pt-6">
              {indicators.map((indicator) => (
                <span key={indicator} className="flex items-center gap-2 text-sm font-medium text-slate-600">
                  <CheckCircle2 className="h-4 w-4 text-[#2d7a60]" aria-hidden="true" /> {indicator}
                </span>
              ))}
            </div>
          </div>

          <div className="relative rounded-[2rem] bg-[#123c35] p-4 shadow-2xl shadow-[#123c35]/20 sm:p-6">
            <div className="rounded-[1.5rem] border border-white/10 bg-[#17483f] p-5 text-white sm:p-7">
              <div className="flex items-start justify-between border-b border-white/10 pb-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#a9d0b8]">Visão de hoje</p>
                  <h2 className="mt-2 text-2xl font-semibold">Roteiro operacional</h2>
                </div>
                <span className="rounded-full bg-[#d5efdc] px-3 py-1 text-xs font-bold text-[#1f674c]">Sincronizado</span>
              </div>
              <div className="grid grid-cols-3 gap-3 py-6">
                {[['30', 'OFs'], ['24', 'coletas'], ['18', 'entregas']].map(([value, label]) => (
                  <div key={label} className="rounded-2xl bg-white/10 p-3">
                    <p className="text-2xl font-semibold">{value}</p>
                    <p className="mt-1 text-xs text-[#b8d1c5]">{label}</p>
                  </div>
                ))}
              </div>
              <div className="space-y-3">
                {[['08:20', 'Coleta · Blumenau', 'Em andamento'], ['10:45', 'Entrega · Gaspar', 'Próxima parada'], ['13:30', 'Coleta · Brusque', 'Planejada']].map(([time, place, status], index) => (
                  <div key={place} className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3">
                    <span className="w-12 text-xs font-semibold text-[#a9d0b8]">{time}</span>
                    <span className="h-2.5 w-2.5 rounded-full bg-[#e0ad2d]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{place}</p>
                      <p className="text-xs text-[#b8d1c5]">{status}</p>
                    </div>
                    {index === 0 && <span className="text-xs text-[#d5efdc]">●</span>}
                  </div>
                ))}
              </div>
              <p className="mt-5 flex items-center gap-2 text-xs text-[#b8d1c5]"><CloudOff className="h-4 w-4" /> Eventos ficam protegidos no aparelho até a reconexão.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="como-funciona" className="border-y border-slate-200 bg-white px-5 py-20 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2d7a60]">Da programação à comprovação</p>
            <h2 className="mt-4 text-4xl font-semibold tracking-[-0.03em] text-[#123c35] sm:text-5xl">Uma camada operacional feita para a realidade da TEXFAN.</h2>
            <p className="mt-5 text-lg leading-8 text-slate-600">O planejamento continua no SISPLAN em modo somente leitura. O ILOG transforma a informação em execução acompanhável, com permissões e evidências no lugar certo.</p>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {capabilities.map(({ icon: Icon, title, text }, index) => (
              <article key={title} className="rounded-3xl border border-slate-200 bg-[#f7f8f5] p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#dcebdc] text-[#1f674c]"><Icon className="h-5 w-5" aria-hidden="true" /></div>
                <p className="mt-8 text-xs font-bold text-[#2d7a60]">0{index + 1}</p>
                <h3 className="mt-2 text-xl font-semibold text-[#123c35]">{title}</h3>
                <p className="mt-3 leading-7 text-slate-600">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="bg-[#123c35] px-5 py-10 text-[#d5efdc] lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-semibold text-white">ILOG | TEXFAN</p><p className="mt-1 text-sm text-[#a9d0b8]">Inteligência de logística integrada para a operação real.</p></div>
          <div className="flex gap-5 text-sm"><Link href="/login" className="hover:text-white">Entrar</Link><Link href="/register" className="hover:text-white">Criar acesso</Link></div>
        </div>
      </footer>
    </main>
  );
}
