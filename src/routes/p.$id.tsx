import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useRef } from "react";
import { Check, Clock, MapPin, MessageCircle, Star, ArrowLeft, CalendarDays, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { availableSlots, brl, isoDate, WEEKDAYS } from "@/lib/slots";
import { cn } from "@/lib/utils";
import { BusinessPhoto } from "@/components/BusinessPhoto";
import { LoadError } from "@/components/LoadError";
import { safeMapsHref } from "@/lib/maps-link";

export const Route = createFileRoute("/p/$id")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Agendar horário — Agende Já" },
      { name: "description", content: "Escolha o serviço, o dia e um horário livre." },
      { property: "og:title", content: "Agendar horário — Agende Já" },
      { property: "og:description", content: "Escolha o serviço, o dia e um horário livre." },
    ],
  }),
  component: BusinessPage,
});

function BusinessPage() {
  const { id } = Route.useParams();
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const dayRef = useRef<HTMLElement>(null);
  const timeRef = useRef<HTMLElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const target = time ? summaryRef.current : date ? timeRef.current : serviceId ? dayRef.current : null;
    if (!target) return;
    const frame = requestAnimationFrame(() => target.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    }));
    return () => cancelAnimationFrame(frame);
  }, [serviceId, date, time]);


  const { data: biz, isError: bizError, isPending: bizPending, fetchStatus: bizFetch, refetch: refetchBiz } = useQuery({
    queryKey: ["business", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("businesses").select("*, services(*)").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });
  const services = (biz?.services ?? []).filter((s) => s.active);
  const service = services.find((s) => s.id === serviceId) ?? null;
  const mapHref = safeMapsHref(biz?.maps_url);

  const days = useMemo(() => {
    const out: Date[] = [];
    const d = new Date();
    for (let i = 0; i < 14; i++) {
      out.push(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
    }
    return out;
  }, []);

  const { data: busy = [], refetch, isPending: busyPending, isError: busyIsError, fetchStatus: busyFetch } = useQuery({
    queryKey: ["busy", id, date],
    enabled: !!service && !!date,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_busy_slots", { _business_id: id, _date: date });
      if (error) throw error;
      return data;
    },
  });

  // sem internet, a busca fica "pausada": tratamos como erro, para não mostrar todos os horários como livres
  const busyError = busyIsError || (busyPending && busyFetch === "paused");
  const busyLoading = busyPending && !busyError;

  const dayOpen = biz && date ? biz.days.includes(new Date(date + "T12:00").getDay()) : false;
  const now = new Date();
  const slots =
    biz && service && dayOpen
      ? availableSlots({
          opensAt: biz.opens_at.slice(0, 5),
          closesAt: biz.closes_at.slice(0, 5),
          interval: biz.slot_interval,
          duration: service.duration,
          busy,
          nowMinutes: date === isoDate(now) ? now.getHours() * 60 + now.getMinutes() : null,
        })
      : [];

  const canBook = !!service && !!time && slots.includes(time) && !busyLoading && !busyError && dayOpen;
  const book = async () => {
    if (!user || role !== "client" || !service || !time || !biz || !canBook || saving) return;
    setSaving(true);
    const { error } = await supabase.from("bookings").insert({
      business_id: biz.id,
      service_id: service.id,
      client_id: user.id,
      service_name: service.name,
      duration: service.duration,
      price: service.price,
      date,
      time,
      notes,
    });
    setSaving(false);
    if (error) {
      toast.error(
        error.code === "23P01"
        ? "Este horário acabou de ser reservado. Escolha outro."
        : /failed to fetch|network/i.test(error.message)
        ? "Sem conexão. Verifique a internet e tente de novo."
        : "Não foi possível confirmar o agendamento. Tente novamente.",
      );
    refetch();
    setTime(null);
    return;
    }
    toast.success("Agendamento confirmado!");
    navigate({ to: "/agenda" });
  };

  if (bizError || (bizPending && bizFetch === "paused")) {
    return (
      <main className="mx-auto px-4 py-6">
        <LoadError message="Não foi possível carregar este profissional. Verifique a internet e tente de novo." onRetry={() => refetchBiz()} />
      </main>
    );
  }
  if (!biz) return <main className="mx-auto  px-4 py-6 text-muted-foreground">Carregando…</main>;

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-6 pt-4">
      <div className="min-w-0 space-y-4">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground"><ArrowLeft className="size-4" /> Voltar</Link>
        <header className="overflow-hidden rounded-3xl border border-border bg-card shadow-soft">
          <div className="flex items-center gap-3 bg-gradient-hero p-4">
            <div className="size-16 shrink-0 overflow-hidden rounded-2xl border border-border/50 bg-card">
              {biz.photo_path ? <BusinessPhoto path={biz.photo_path} name={biz.name} emoji={biz.emoji} className="!h-full !w-full !aspect-square" /> : <span className="grid size-full place-items-center text-3xl">{biz.emoji}</span>}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-xl font-semibold leading-tight">{biz.name}</h1>
              <p className="mt-1 text-xs text-muted-foreground">{biz.category}</p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-card px-2 py-1 text-xs font-semibold"><Star className="size-3.5 fill-primary text-primary" /> {Number(biz.rating).toFixed(1)}</span>
            </div>
          </div>
          <div className="space-y-3 p-4">
            {biz.bio && <p className="break-words text-sm leading-relaxed">{biz.bio}</p>}
            <div className="flex items-start gap-3 rounded-xl bg-muted/50 p-3">
              <Clock className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Horário de funcionamento</p>
                <p className="mt-0.5 text-sm font-semibold">{biz.opens_at.slice(0, 5)} às {biz.closes_at.slice(0, 5)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{biz.days.map(d => WEEKDAYS[d]).join(" · ")}</p>
              </div>
            </div>
            {biz.location && <div className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" /><span className="break-words">{biz.location}</span></div>}
            {(mapHref || (user && role === "client" && biz.owner_id)) && <div className="flex gap-2">
              {mapHref && <Button asChild variant="outline" size="sm" className="flex-1 rounded-xl"><a href={mapHref} target="_blank" rel="noopener noreferrer"><MapPin /> Ver no mapa</a></Button>}
              {user && role === "client" && biz.owner_id && <Button asChild variant="outline" size="sm" className="flex-1 rounded-xl"><Link to="/chat" search={{ b: biz.id }}><MessageCircle /> Conversar</Link></Button>}
            </div>}
          </div>
        </header>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-2 text-center text-xs font-medium">{["Serviço", "Data", "Horário"].map((label, i) => <div key={label} className={cn("flex items-center justify-center gap-1 rounded-lg py-2", (i === 0 && !service || i === 1 && service && !date || i === 2 && date) ? "bg-card text-primary" : "text-muted-foreground")}><span>{i === 0 && service || i === 1 && date || i === 2 && time ? "✓" : i + 1}</span>{label}</div>)}</div>
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="text-lg font-semibold">1. Escolha o serviço</h2>
          <p className="mt-1 text-xs text-muted-foreground">Selecione o atendimento desejado.</p>
          <div className="mt-4 grid gap-3">
            {services.map((s) => (
              <button
                key={s.id}
                type="button" aria-pressed={serviceId === s.id} disabled={saving} onClick={() => { if (serviceId !== s.id) { setServiceId(s.id); setDate(""); setTime(null); } }}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border bg-card p-3 text-left transition-all",
                  serviceId === s.id ? "border-primary bg-accent/40" : "border-border hover:border-primary/40",
                )}
              >
                <div>
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-sm text-muted-foreground">{s.duration} min</p>
                </div>
                <span className="flex shrink-0 items-center gap-2 text-sm font-semibold">{brl(Number(s.price))}{serviceId === s.id ? <Check className="size-4 text-primary" /> : <ChevronRight className="size-4 text-muted-foreground" />}</span>
              </button>
            ))}
            {services.length === 0 && <p className="text-muted-foreground">Nenhum serviço cadastrado ainda.</p>}
          </div>
        </section>

        {service && <section ref={dayRef} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarDays className="size-5 text-primary" /> 2. Escolha o dia</h2>
          <p className="mt-1 text-xs text-muted-foreground">Deslize para ver mais datas.</p>
          <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
            {days.map((d) => {
              const iso = isoDate(d);
              const open = biz.days.includes(d.getDay());
              return (
                <button
                  key={iso}
                  disabled={!open || saving} aria-pressed={date === iso}
                  onClick={() => { if (date !== iso) { setDate(iso); setTime(null); } }}
                  className={cn(
                    "flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 transition-all disabled:opacity-35",
                    date === iso ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/40",
                  )}
                >
                  <span className="text-xs uppercase">{WEEKDAYS[d.getDay()]}</span>
                  <span className="font-display text-2xl font-semibold">{d.getDate()}</span>
                  <span className="text-[10px] uppercase">{d.toLocaleDateString("pt-BR", {month:"short"})}</span>
                </button>
              );
            })}
          </div>
        </section>}

        {service && date && <section ref={timeRef} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Clock className="size-5 text-primary" /> 3. Horários disponíveis</h2>
          {!service ? (
            <p className="mt-3 text-muted-foreground">Escolha um serviço para ver os horários.</p>
          ) : !dayOpen ? (
            <p className="mt-3 text-muted-foreground">Fechado neste dia.</p>
          ) : busyLoading ? (
            <p className="mt-3 text-muted-foreground">Carregando horários…</p>
          ) : busyError ? (
            <LoadError message="Não foi possível carregar os horários. Verifique a internet e tente de novo." onRetry={() => refetch()} />
          ) : slots.length === 0 ? (
            <p className="mt-3 text-muted-foreground">Sem horários livres neste dia. Tente outro.</p>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2">
              {slots.map((t) => (
                <button
                  key={t}
                  type="button" disabled={saving} aria-pressed={time === t} onClick={() => setTime(t)}
                  className={cn(
                    "rounded-xl border py-2.5 text-sm font-semibold transition-all",
                    time === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary/40",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </section>}
      </div>

      {service && date && time && <aside ref={summaryRef} className="scroll-mt-24 rounded-2xl border border-primary/20 bg-card p-4 shadow-soft">
        <h3 className="text-xl font-semibold">Resumo do agendamento</h3>
        <p className="mt-1 text-xs text-muted-foreground">Confira os dados antes de confirmar.</p>
        <dl className="mt-4 space-y-3 text-sm">
          <Row k="Serviço" v={service?.name ?? "—"} />
          <Row k="Dia" v={new Date(date + "T12:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} />
          <Row k="Horário" v={time ?? "—"} />
          <Row k="Duração" v={service ? `${service.duration} min` : "—"} />
        </dl>
        <div className="my-5 border-t border-dashed border-border" />
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Total</span>
          <span className="font-display text-2xl font-semibold">{service ? brl(Number(service.price)) : "—"}</span>
        </div>
        <label htmlFor="booking-notes" className="mt-4 block text-xs font-medium">Observações (opcional)</label>
        <Textarea id="booking-notes" disabled={saving} className="mt-2" placeholder="Algo que o profissional precisa saber?" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {!user ? (
          <Button asChild variant="hero" size="lg" className="mt-4 w-full">
            <Link to="/auth">Entre para agendar</Link>
          </Button>
        ) : role === "professional" ? (
          <p className="mt-4 text-center text-sm text-muted-foreground">Agendamentos são feitos por contas de cliente.</p>
        ) : (
          <Button variant="hero" size="lg" className="mt-4 w-full" disabled={!canBook || saving} onClick={book}>
            <Check /> {saving ? "Confirmando…" : "Confirmar agendamento"}
          </Button>
        )}
      </aside>}
    </main>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3">
    <dt className="text-muted-foreground">{k}</dt>
    <dd className="text-right font-medium capitalize">{v}</dd>
  </div>
);