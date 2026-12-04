import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { CalendarX, Clock, MessageCircle, CheckCircle2, CalendarDays, CalendarCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { brl, isoDate } from "@/lib/slots";
import { cn } from "@/lib/utils";
import { LoadError } from "@/components/LoadError";

export const Route = createFileRoute("/_authenticated/agenda")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Minha agenda — Agende Já" },
      { name: "description", content: "Seus próximos agendamentos." },
      { property: "og:title", content: "Minha agenda — Agende Já" },
      { property: "og:description", content: "Seus próximos agendamentos." },
    ],
  }),
  component: AgendaPage,
});

function AgendaPage() {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"next" | "past">("next");
  const isPro = role === "professional";
  const [dayFilter, setDayFilter] = useState<"all" | "today">("all");
  const [busy, setBusy] = useState(false);

  const { data = [], isPending, isError, fetchStatus, refetch } = useQuery({
    queryKey: ["bookings", user?.id, role],
    enabled: !!user && !!role,
    queryFn: async () => {
      let q = supabase.from("bookings").select("*, businesses(id, name, emoji, owner_id)").order("date").order("time");
      if (!isPro) q = q.eq("client_id", user!.id);
      const { data, error } = await q;
      if (error) throw error;
      const ids = [...new Set(data.map((b) => b.client_id))];
      const { data: profs } = ids.length
        ? await supabase.from("profiles").select("id, full_name, phone").in("id", ids)
        : { data: [] };
      return data.map((b) => ({ ...b, client: profs?.find((p) => p.id === b.client_id) }));
    },
  });

  // sem internet, a busca fica "pausada": tratamos como erro
  const failed = isError || (isPending && fetchStatus === "paused");
  const loading = isPending && !failed;

  const today = isoDate(new Date());
  const upcoming = data.filter(b => b.date >= today && b.status === "confirmed");
  const history = data.filter(b => b.date < today || b.status !== "confirmed");
  const list = tab === "next" ? upcoming.filter(b => dayFilter === "all" || b.date === today) : [...history].reverse();
  const revenue = data.filter((b) => b.status === "done").reduce((s, b) => s + Number(b.price), 0);

  const setStatus = async (id: string, status: "cancelled" | "done") => {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
      if (error) throw error;
      toast.success(status === "cancelled" ? "Agendamento cancelado" : "Marcado como concluído");
      await qc.invalidateQueries({ queryKey: ["bookings"] });
    } catch {
      toast.error("Não foi possível atualizar o agendamento. Tente novamente.");
    } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-6 pt-4">
      <section className="rounded-3xl border border-primary/10 bg-gradient-hero p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-primary"><CalendarDays className="size-6" /></span>
          <div><h1 className="text-2xl font-semibold">{isPro ? "Agenda do espaço" : "Meus agendamentos"}</h1><p className="mt-1 text-xs text-muted-foreground">{isPro ? "Organize seus atendimentos" : "Acompanhe seus horários e serviços"}</p></div>
        </div>
        <p className="mt-4 text-sm capitalize text-muted-foreground">{new Date().toLocaleDateString("pt-BR", {weekday:"long", day:"numeric", month:"long"})}</p>
      </section>
      {!loading && !failed && <div className="grid grid-cols-2 gap-2">
        <Stat label="Hoje" value={String(upcoming.filter(b => b.date === today).length)} icon={<CalendarDays className="size-4" />} />
        <Stat label="Próximos" value={String(upcoming.length)} icon={<CalendarCheck className="size-4" />} />
        {isPro && <div className="col-span-2"><Stat label="Faturamento de atendimentos concluídos" value={brl(revenue)} icon={<Wallet className="size-4" />} /></div>}
      </div>}
      <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
        {(["next", "past"] as const).map(t => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn("rounded-lg px-2 py-2.5 text-sm font-semibold", tab === t ? "bg-card text-primary shadow-soft" : "text-muted-foreground")}>
            {t === "next" ? "Próximos" : "Histórico"}
          </button>
        ))}
      </div>
      {tab === "next" && <div className="flex gap-2">
        {(["all","today"] as const).map(f => <button key={f} type="button" aria-pressed={dayFilter === f} onClick={() => setDayFilter(f)} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", dayFilter === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>{f === "all" ? "Todos os dias" : "Hoje"}</button>)}
      </div>}
      <div className="space-y-3">
        {loading && <div aria-busy="true" aria-label="Carregando agenda" className="space-y-3">{[0,1].map(i => <div key={i} className="h-36 animate-pulse rounded-2xl bg-muted" />)}</div>}
        {failed && <LoadError message="Não foi possível carregar sua agenda. Verifique a internet e tente de novo." onRetry={() => refetch()} />}
        {!loading && !failed && list.length === 0 && (
          <div className="rounded-3xl border border-dashed border-border p-10 text-center">
            <CalendarX className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-3 text-muted-foreground">{tab === "past" ? "Nenhum agendamento no histórico." : dayFilter === "today" ? "Nenhum agendamento para hoje." : "Nenhum agendamento próximo."}</p>
            {!isPro && <Button asChild variant="hero" className="mt-4"><Link to="/">Agendar agora</Link></Button>}
          </div>
        )}
        {!loading && !failed && list.map((b, index) => {
          const d = new Date(b.date + "T12:00");
          const started = new Date(`${b.date}T${b.time}`) <= new Date();
          const who = isPro ? b.client?.full_name || "Cliente" : `${b.businesses?.emoji ?? ""} ${b.businesses?.name ?? ""}`.trim();
          const status =
            b.status === "done"
              ? { label: "Concluído", cls: "bg-secondary text-secondary-foreground" }
              : b.status === "cancelled"
                ? { label: "Cancelado", cls: "bg-muted text-muted-foreground" }
                : { label: "Confirmado", cls: "bg-accent text-accent-foreground" };
          return (
            <div key={b.id} className="space-y-2">
            {(index === 0 || list[index - 1]?.date !== b.date) && <h2 className="px-1 text-xs font-semibold capitalize text-muted-foreground">{b.date === today ? "Hoje · " : ""}{d.toLocaleDateString("pt-BR", {weekday:"long", day:"numeric", month:"long"})}</h2>}
            <article className="rounded-2xl border border-border bg-card p-3 shadow-soft">
              <div className="flex items-start gap-3">
                <div className="grid w-12 shrink-0 place-items-center rounded-2xl bg-accent py-2 text-accent-foreground">
                  <span className="text-xs uppercase">{d.toLocaleDateString("pt-BR", { weekday: "short" })}</span>
                  <span className="font-display text-2xl font-semibold leading-none">{d.getDate()}</span>
                  <span className="text-xs uppercase">{d.toLocaleDateString("pt-BR", { month: "short" })}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-1">
                    <p className="font-semibold">{b.service_name}</p>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", status.cls)}>{status.label}</span>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                    <Clock className="size-3.5" aria-hidden="true" /> {b.time.slice(0, 5)} · {b.duration} min
                  </p>
                  <p className="mt-2 break-words text-sm font-medium">{who}</p>
                  {isPro && b.client?.phone && <p className="text-sm text-muted-foreground">{b.client.phone}</p>}
                  {b.notes && <p className="mt-1 break-words text-sm italic text-muted-foreground">“{b.notes}”</p>}
                  <p className="mt-2 font-display text-lg font-semibold">{brl(Number(b.price))}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                <Button asChild size="sm" variant="outline">
                  <Link to="/chat" search={isPro ? { b: b.business_id, c: b.client_id } : { b: b.business_id }}><MessageCircle /> Chat</Link>
                </Button>
                {b.status === "confirmed" && isPro && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!started || busy}
                    title={started ? undefined : "Disponível depois do horário do atendimento"}
                    onClick={() => setStatus(b.id, "done")}
                  >
                    <CheckCircle2 /> Concluir
                  </Button>
                )}
                {b.status === "confirmed" && (
                  <Button size="sm" variant="ghost" disabled={busy} className="text-destructive" onClick={() => { if (window.confirm("Cancelar este agendamento? Essa ação não pode ser desfeita.")) setStatus(b.id, "cancelled"); }}>Cancelar</Button>
                )}
              </div>
            </article>
            </div>
          );
        })}
      </div>
    </main>
  );
}

const Stat = ({ label, value, icon }: { label: string; value: string; icon: ReactNode }) => (
  <div className="rounded-2xl border border-border bg-card p-3 shadow-soft">
    <div className="flex items-center gap-1.5 text-primary">{icon}<p className="text-xs text-muted-foreground">{label}</p></div>
    <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
  </div>
);
