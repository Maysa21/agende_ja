import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Send, MessageCircle, ArrowLeft, ChevronRight, Search as SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

type Search = { b?: string | undefined; c?: string | undefined };

export const Route = createFileRoute("/_authenticated/chat")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    b: typeof s["b"] === "string" ? s["b"] : undefined,
    c: typeof s["c"] === "string" ? s["c"] : undefined,
  }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Chat — Agende Já" },
      { name: "description", content: "Converse com o profissional ou cliente, inclusive em emergências." },
      { property: "og:title", content: "Chat — Agende Já" },
      { property: "og:description", content: "Converse com o profissional, inclusive em emergências." },
    ],
  }),
  component: ChatPage,
});

type Conv = { business_id: string; client_id: string; title: string; emoji: string; urgent: boolean; last: string };

function ChatPage() {
  const { user, role } = useAuth();
  const { b, c } = Route.useSearch();
  const isPro = role === "professional";
  const qc = useQueryClient();

  const { data: myBiz } = useQuery({
    queryKey: ["my-business-id", user?.id],
    enabled: !!user && isPro,
    queryFn: async () => (await supabase.from("businesses").select("id").eq("owner_id", user!.id).maybeSingle()).data,
  });

  const activeBiz = isPro ? myBiz?.id : b;
  const activeClient = isPro ? c : user?.id;

  const { data: convs = [], isLoading: convsLoading } = useQuery({
    queryKey: ["convs", user?.id, role, myBiz?.id],
    enabled: !!user && !!role && (!isPro || !!myBiz),
    queryFn: async () => {
      const [{ data: msgs }, { data: bks }] = await Promise.all([
        supabase.from("messages").select("business_id, client_id, body, urgent, created_at").order("created_at", { ascending: false }),
        supabase.from("bookings").select("business_id, client_id"),
      ]);
      const map = new Map<string, Conv>();
      for (const m of msgs ?? []) {
        const k = `${m.business_id}|${m.client_id}`;
        const prev = map.get(k);
        if (!prev) map.set(k, { business_id: m.business_id, client_id: m.client_id, title: "", emoji: "", urgent: m.urgent, last: m.body });
        else if (m.urgent) prev.urgent = true;
      }
      for (const x of bks ?? []) {
        const k = `${x.business_id}|${x.client_id}`;
        if (!map.has(k)) map.set(k, { ...x, title: "", emoji: "", urgent: false, last: "" });
      }
      const list = [...map.values()];
      if (isPro) {
        const ids = list.map((l) => l.client_id);
        const { data: p } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
        list.forEach((l) => { l.title = p?.find((x) => x.id === l.client_id)?.full_name || "Cliente"; l.emoji = "👤"; });
      } else {
        const ids = list.map((l) => l.business_id);
        const { data: bz } = ids.length ? await supabase.from("businesses").select("id, name, emoji, owner_id").in("id", ids) : { data: [] };
        list.forEach((l) => { const z = bz?.find((x) => x.id === l.business_id); l.title = z?.name ?? "Profissional"; l.emoji = z?.emoji ?? "✨"; });
      }
      return list;
    },
  });

  const { data: bizInfo } = useQuery({
    queryKey: ["chat-biz", b],
    enabled: !!b && !isPro,
    queryFn: async () => (await supabase.from("businesses").select("id, name, emoji, owner_id").eq("id", b!).maybeSingle()).data,
  });

  const ready = !!activeBiz && !!activeClient;
  const { data: messages = [] } = useQuery({
    queryKey: ["messages", activeBiz, activeClient],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase.from("messages").select("*").eq("business_id", activeBiz!).eq("client_id", activeClient!).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`messages-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as { sender_id: string; urgent: boolean };
        qc.invalidateQueries({ queryKey: ["messages"] });
        qc.invalidateQueries({ queryKey: ["convs"] });
        if (m.sender_id !== user.id && m.urgent) toast.error("🚨 Nova mensagem urgente!");
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, qc]);

  const [filter, setFilter] = useState("");
  const [text, setText] = useState("");
  const [urgent, setUrgent] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeBiz, activeClient, messages.length]);

  const send = async (body: string, isUrgent: boolean) => {
    if (!ready || !body.trim()) return;
    const { error } = await supabase.from("messages").insert({ business_id: activeBiz!, client_id: activeClient!, sender_id: user!.id, body: body.trim(), urgent: isUrgent });
    if (error) { toast.error(error.message); return; }
    toast.success(isUrgent ? `Mensagem urgente enviada para ${current?.title || "o profissional"}. Aguarde a resposta.` : "Mensagem enviada");
    setText("");
    setUrgent(false);
    qc.invalidateQueries({ queryKey: ["messages", activeBiz, activeClient] });
    qc.invalidateQueries({ queryKey: ["convs"] });
  };

  const current = convs.find((x) => x.business_id === activeBiz && x.client_id === activeClient);
  const title = current?.title ?? bizInfo?.name ?? "Conversa";
  const noOwner = !isPro && bizInfo && !bizInfo.owner_id;

  const visibleConvs = convs.filter((cv) => `${cv.title} ${cv.last}`.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR")));

  return (
    <main className="fixed inset-x-0 top-[calc(3.5rem+1px+env(safe-area-inset-top))] bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] mx-auto flex w-full max-w-md flex-col overflow-hidden p-2">
      <aside className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft", ready && "hidden")}>
        <div className="border-b border-border px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><MessageCircle className="size-5" /></span>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight">Conversas</h1>
              <p className="text-sm text-muted-foreground">Suas mensagens em um só lugar</p>
            </div>
          </div>
          <div className="relative mt-5">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Buscar conversas" placeholder="Buscar conversas..." className="h-11 rounded-xl bg-muted/50 pl-10" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
          {convsLoading ? <p className="p-4 text-center text-sm text-muted-foreground">Carregando conversas...</p> : visibleConvs.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-12 text-center">
              <span className="mb-4 grid size-16 place-items-center rounded-full bg-muted text-muted-foreground"><MessageCircle className="size-7" /></span>
              <p className="font-semibold">{filter.trim() ? "Nenhum resultado" : "Nenhuma conversa ainda"}</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">{filter.trim() ? "Tente buscar por outro nome ou mensagem." : "Suas conversas aparecem quando há um agendamento."}</p>
            </div>
          ) : (
            <div className="space-y-1">
              {visibleConvs.map((cv) => (
                <Link key={cv.business_id + cv.client_id} to="/chat" search={isPro ? { c: cv.client_id } : { b: cv.business_id }}
                  className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-xl">{cv.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold sm:text-base">{cv.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground sm:text-sm">{cv.last.replace(/^🚨\s*URGENTE:\s*/i, "") || "Iniciar conversa"}</p>
                    {cv.urgent && <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-urgent"><AlertTriangle className="size-3" /> Histórico de urgência</span>}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </aside>

      <section className={cn("flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft", !ready && "hidden")}>
        {!ready ? (
          <div className="grid flex-1 place-items-center text-center text-muted-foreground">
            <div><MessageCircle className="mx-auto size-10" /><p className="mt-2">Escolha uma conversa</p></div>
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Link to="/chat" search={{}} aria-label="Voltar para conversas" className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /></Link>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10">{current?.emoji ?? bizInfo?.emoji ?? "💬"}</span>
                <h1 className="min-w-0 truncate text-base font-semibold sm:text-lg" title={title}>{title}</h1>
              </div>
              {!isPro && !noOwner && (
                <Button variant="urgent" size="sm" className="shrink-0 gap-1" onClick={() => {
                  if (!window.confirm(`Enviar uma mensagem urgente para ${title}? Ela avisa que você precisa de resposta rápida, mas não garante atendimento imediato.`)) return;
                  send("🚨 URGENTE: preciso falar com você assim que possível, por favor!", true);
                }}>
                  <AlertTriangle /> Urgente
                </Button>
              )}
            </header>
            <p className="shrink-0 border-b border-border bg-muted px-4 py-1.5 text-[11px] leading-snug text-muted-foreground">
              Urgente <strong>não garante atendimento imediato</strong>.
            </p>
            <div ref={messagesRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
              {noOwner && <p className="rounded-2xl bg-muted p-3 text-center text-sm text-muted-foreground">Este espaço de demonstração ainda não tem um profissional conectado ao chat.</p>}
              {messages.length === 0 && !noOwner && <p className="text-center text-sm text-muted-foreground">Envie a primeira mensagem.</p>}
              {messages.map((m) => {
                const mine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                    <div className={cn(
                      "max-w-[85%] min-w-0 break-words rounded-2xl px-3 py-2 text-sm",
                      m.urgent ? "border border-urgent/30 bg-urgent/10 text-foreground" : mine ? "bg-primary text-primary-foreground" : "bg-muted",
                      mine ? "rounded-br-sm" : "rounded-bl-sm",
                    )}>
                      {m.urgent && <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-urgent"><AlertTriangle className="size-3" /> Urgente</p>}
                      <p className="whitespace-pre-wrap">{m.urgent ? m.body.replace(/^🚨\s*URGENTE:\s*/i, "") : m.body}</p>
                      <p className="mt-1 text-right text-[10px] opacity-70">{new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); send(text, urgent); }} className="flex shrink-0 items-center gap-2 border-t border-border bg-card p-3">
              <button type="button" onClick={() => setUrgent(!urgent)} aria-label="Marcar como urgente" aria-pressed={urgent}
                className={cn("grid size-10 shrink-0 place-items-center rounded-full border-2", urgent ? "border-urgent bg-urgent text-urgent-foreground" : "border-border text-muted-foreground")}>
                <AlertTriangle className="size-4" />
              </button>
              <Input disabled={!!noOwner} value={text} onChange={(e) => setText(e.target.value)} placeholder={urgent ? "Mensagem urgente…" : "Escreva uma mensagem…"} className="h-10 rounded-full" />
              <Button type="submit" size="icon" className="size-10" disabled={!text.trim() || !!noOwner} aria-label="Enviar"><Send /></Button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}