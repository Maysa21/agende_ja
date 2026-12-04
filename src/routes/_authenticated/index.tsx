import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Search, Star, MapPin, Sparkles, X, ArrowRight, Store } from "lucide-react";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/slots";
import { BusinessPhoto } from "@/components/BusinessPhoto";
import { LoadError } from "@/components/LoadError";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Agende Já — encontre e agende profissionais" },
      { name: "description", content: "Encontre profissionais de beleza, veja horários livres e agende em segundos." },
      { property: "og:title", content: "Agende Já — encontre e agende profissionais" },
      { property: "og:description", content: "Veja horários livres e agende em segundos." },
    ],
  }),
  component: Index,
});

function Index() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const { data: list = [], isPending, isError, fetchStatus, refetch } = useQuery({
    queryKey: ["businesses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("*, services(price, active)")
        .eq("published", true)
        .order("rating", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  // sem internet, a busca fica "pausada": tratamos como erro
  const offline = isPending && fetchStatus === "paused";
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const categories = [...new Set(list.map(b => b.category).filter(Boolean))].sort((a,b) => a.localeCompare(b, "pt-BR"));
  const filtered = list.filter(b =>
    (!category || b.category === category) &&
    normalize(`${b.name} ${b.category} ${b.location ?? ""}`).includes(normalize(q)),
  );

  return (
    <main className="space-y-5 px-4 pb-6 pt-4">
      <section className="rounded-3xl border border-primary/10 bg-gradient-hero p-5">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"><Sparkles className="size-4" /> Beleza e bem-estar</span>
        <h1 className="mt-3 text-3xl font-semibold leading-tight">Seu horário, <em className="text-primary">do seu jeito.</em></h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Encontre profissionais, escolha um serviço e agende seu próximo horário.</p>
        <div className="relative mt-5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar profissionais" placeholder="Busque por nome, categoria ou local" className="h-12 rounded-xl bg-card pl-11 pr-10 text-sm" />
          {q && <button type="button" aria-label="Limpar busca" onClick={() => setQ("")} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground"><X className="size-4" /></button>}
        </div>
      </section>
      {categories.length > 0 && <section aria-label="Categorias" className="space-y-2">
        <h2 className="text-lg font-semibold">Categorias</h2>
        <div className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["", ...categories].map(c => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-medium transition-colors ${category === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"}`}>{c || "Todos"}</button>)}
        </div>
      </section>}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-2">
          <div><h2 className="text-xl font-semibold">{q || category ? "Resultados da busca" : "Profissionais em destaque"}</h2><p className="mt-1 text-xs text-muted-foreground">{q || category ? "Encontre o profissional ideal" : "Explore os espaços disponíveis"}</p></div>
          {!isPending && !isError && <span className="shrink-0 text-xs text-muted-foreground">{filtered.length} {filtered.length === 1 ? "espaço" : "espaços"}</span>}
        </div>
        {isPending && !offline ? (
          <div aria-busy="true" aria-label="Carregando profissionais" className="space-y-3">{[0,1,2].map(i => <div key={i} className="h-32 animate-pulse rounded-2xl bg-muted" />)}</div>
        ) : isError || offline ? (
          <LoadError message="Não foi possível carregar os profissionais. Verifique a internet e tente de novo." onRetry={() => refetch()} />
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center"><Store className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">Nenhum profissional encontrado</p><p className="mt-1 text-sm text-muted-foreground">Tente buscar por outro nome ou categoria.</p>{(q || category) && <button type="button" onClick={() => { setQ(""); setCategory(""); }} className="mt-3 text-sm font-semibold text-primary">Limpar filtros</button>}</div>
        ) : (
          <div className="grid gap-3">
            {filtered.map(b => {
              const prices = b.services.filter(s => s.active).map(s => Number(s.price));
              return (
                <Link key={b.id} to="/p/$id" params={{ id: b.id }} className="block overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-soft transition-colors hover:border-primary/40">
                  <div className="flex items-start gap-3">
                    <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-accent">
                      {b.photo_path ? <BusinessPhoto path={b.photo_path} name={b.name} emoji={b.emoji} className="!h-full !w-full !aspect-square !rounded-xl" /> : <span className="grid size-full place-items-center text-3xl">{b.emoji}</span>}
                    </div>
                    <div className="min-w-0 flex-1"><h3 className="break-words text-lg font-semibold leading-tight">{b.name}</h3><p className="mt-1 text-xs text-muted-foreground">{b.category}</p>
                      {(b.location || b.maps_url) && <p className="mt-1.5 flex items-start gap-1 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" /><span className="break-words">{b.location || "Ver no mapa"}</span></p>}
                    </div>
                    <span className="flex shrink-0 items-center gap-1 text-xs font-semibold"><Star className="size-3.5 fill-primary text-primary" />{Number(b.rating).toFixed(1)}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <span className="text-xs text-muted-foreground">{prices.length ? <>A partir de <strong className="text-sm text-foreground">{brl(Math.min(...prices))}</strong></> : "Em breve"}</span>
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">Agendar <ArrowRight className="size-3.5" /></span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
