import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Ban, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { isoDate } from "@/lib/slots";

const field = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";

/** Bloqueio de horários: o profissional marca intervalos em que não atende. */
export function TimeBlocks() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const today = isoDate(new Date());
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: business } = useQuery({
    queryKey: ["my-business-id", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("businesses").select("id").eq("owner_id", user!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: blocks = [], isLoading } = useQuery({
    queryKey: ["time-blocks", business?.id],
    enabled: !!business?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("time_blocks")
        .select("*")
        .eq("business_id", business!.id)
        .gte("date", today)
        .order("date")
        .order("start_time");
      if (error) throw error;
      return data;
    },
  });

  if (!business) return null;

  const add = async () => {
    if (end <= start) { toast.error("O horário final precisa ser depois do inicial."); return; }
    setSaving(true);
    const { error } = await supabase.from("time_blocks").insert({
      business_id: business.id,
      date,
      start_time: start,
      end_time: end,
      reason: reason.trim() || null,
    });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Horário bloqueado");
    setReason("");
    qc.invalidateQueries({ queryKey: ["time-blocks"] });
  };

  const remove = async (id: string) => {
    const { error } = await supabase.from("time_blocks").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Bloqueio removido");
    qc.invalidateQueries({ queryKey: ["time-blocks"] });
  };

  return (
    <section className="mt-8 rounded-3xl border border-border bg-card p-5 shadow-soft" aria-labelledby="bloqueios-titulo">
      <h2 id="bloqueios-titulo" className="flex items-center gap-2 text-lg font-semibold">
        <Ban className="size-5" /> Bloquear horários
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Marque folgas, almoço ou compromissos. Nesses horários, os clientes não conseguem reservar.
      </p>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <label className="col-span-3 text-sm sm:col-span-1">
          Dia
          <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </label>
        <label className="text-sm">
          De
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
        </label>
        <label className="text-sm">
          Até
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={field} />
        </label>
        <label className="col-span-3 text-sm">
          Motivo (opcional)
          <input type="text" maxLength={80} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: almoço" className={field} />
        </label>
      </div>
      <Button className="mt-4" onClick={add} disabled={saving}>
        {saving ? "Salvando…" : "Bloquear"}
      </Button>

      <div className="mt-5 space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {!isLoading && blocks.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum horário bloqueado.</p>
        )}
        {blocks.map((b) => (
          <div key={b.id} className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-3 text-sm">
            <span>
              {new Date(b.date + "T12:00").toLocaleDateString("pt-BR")} · {b.start_time.slice(0, 5)} às {b.end_time.slice(0, 5)}
              {b.reason ? ` · ${b.reason}` : ""}
            </span>
            <Button size="sm" variant="ghost" onClick={() => remove(b.id)} aria-label="Remover bloqueio">
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}