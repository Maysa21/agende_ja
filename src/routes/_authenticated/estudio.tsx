import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState } from "react";
import { Plus, Trash2, Eye, Save, Clock3, Store, Sparkles, ImagePlus, Camera, ArrowLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { brl, WEEKDAYS } from "@/lib/slots";
import { cn } from "@/lib/utils";
import { BusinessPhoto } from "@/components/BusinessPhoto";
import { TimeBlocks } from "@/components/TimeBlocks";
import { removeBusinessPhoto, uploadBusinessPhoto, validateBusinessPhoto } from "@/lib/business-photos";
import { addressFieldValue, looksLikeMapsLink, parseMapsLink } from "@/lib/maps-link";
import { studioNavigation } from "@/lib/studio-navigation";

export const Route = createFileRoute("/_authenticated/estudio")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Meu espaço — Agende Já" },
      { name: "description", content: "Cadastre serviços e defina seus horários de atendimento." },
      { property: "og:title", content: "Meu espaço — Agende Já" },
      { property: "og:description", content: "Cadastre serviços e defina seus horários." },
    ],
  }),
  component: StudioPage,
});

const EMOJIS = ["✨", "💅", "💈", "🌿", "💆", "💇", "🧖", "💄"];
type Biz = {
  name: string;
  category: string;
  location: string;
  maps_url: string;
  bio: string;
  opens_at: string;
  closes_at: string;
  days: number[];
  slot_interval: number;
  emoji: string;
  published: boolean;
  photo_path: string | null;
};
const empty: Biz = {
  name: "",
  category: "Beleza e estética",
  location: "",
  maps_url: "",
  bio: "",
  opens_at: "09:00",
  closes_at: "18:00",
  days: [1, 2, 3, 4, 5, 6],
  slot_interval: 30,
  emoji: "✨",
  published: true,
  photo_path: null,
};

async function cropProfilePhoto(file: File, x: number, y: number, zoom: number): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 800;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível ajustar a foto.");
    ctx.drawImage(image, (image.naturalWidth - side) * x / 100, (image.naturalHeight - side) * y / 100, side, side, 0, 0, 800, 800);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
    if (!blob) throw new Error("Não foi possível ajustar a foto.");
    return new File([blob], "perfil.webp", { type: blob.type });
  } finally { URL.revokeObjectURL(url); }
}

function StudioPage() {
  const { user, role, loading } = useAuth();
  const qc = useQueryClient();
  const [view, dispatch] = useReducer(studioNavigation, "overview");
  const [form, setForm] = useState<Biz>(empty);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 50, y: 50, zoom: 1 });
  const [cropPreview, setCropPreview] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [imageSize, setImageSize] = useState({ w: 1, h: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const photoInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [svc, setSvc] = useState({ name: "", duration: "30", price: "" });
  const [tab, setTab] = useState<"perfil" | "horarios" | "servicos" | "bloqueios">("perfil");

  const { data: biz, isLoading } = useQuery({
    queryKey: ["my-business", user?.id],
    enabled: !!user && role === "professional",
    queryFn: async () => {
      if (!user) return null;
      const { data, error } = await supabase
        .from("businesses")
        .select("*, services(*)")
        .eq("owner_id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (biz)
      setForm({
        name: biz.name, category: biz.category, location: biz.location, maps_url: biz.maps_url ?? "", bio: biz.bio,
        opens_at: biz.opens_at.slice(0, 5), closes_at: biz.closes_at.slice(0, 5),
        days: biz.days, slot_interval: biz.slot_interval, emoji: biz.emoji,
        published: biz.published, photo_path: biz.photo_path,
      });
  }, [biz]);

  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    setCropPreview(null);
    if (!photo) return;
    let cancelled = false;
    let url: string | undefined;
    cropProfilePhoto(photo, crop.x, crop.y, crop.zoom).then((file) => {
      if (!cancelled) { url = URL.createObjectURL(file); setCropPreview(url); }
    }).catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [photo, crop]);

  if (loading) return <main className="p-5 text-muted-foreground">Carregando…</main>;
  if (role !== "professional")
    return (
      <main className="mx-auto max-w-xl px-4 py-6 text-center text-muted-foreground">
        Esta área é para contas de profissional.
      </main>
    );
  if (isLoading)
    return <main className="mx-auto max-w-4xl px-4 py-6 text-muted-foreground">Carregando…</main>;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.closes_at <= form.opens_at) {
      toast.error("O horário de fechamento deve ser depois da abertura.");
      return;
    }
    if (!user) return;
    let mapsUrl: string;
    try {
      mapsUrl = parseMapsLink(form.maps_url) ?? "";
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cole um link do Google Maps válido.");
      return;
    }
    setSaving(true);
    let uploaded: string | null = null;
    try {
      if (photo) uploaded = await uploadBusinessPhoto(user.id, await cropProfilePhoto(photo, crop.x, crop.y, crop.zoom));
      const payload = { ...form, maps_url: mapsUrl, photo_path: uploaded ?? form.photo_path, owner_id: user.id };
      const { error } = biz
        ? await supabase.from("businesses").update(payload).eq("id", biz.id).eq("owner_id", user.id).select("id").single()
        : await supabase.from("businesses").insert(payload).select("id").single();
      if (error) throw error;
      const oldPath = biz?.photo_path;
      setForm(payload);
      setPhoto(null);
      toast.success("Espaço salvo!");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["my-business"] }),
        qc.invalidateQueries({ queryKey: ["businesses"] }),
        qc.invalidateQueries({ queryKey: ["business"] }),
      ]);
      dispatch({ type: "saved", hasBusiness: true });
      if (oldPath && oldPath !== payload.photo_path) {
        await removeBusinessPhoto(oldPath).catch(() => {});
      }
    } catch (error) {
      if (uploaded) await removeBusinessPhoto(uploaded).catch(() => {});
      toast.error("Não foi possível salvar o espaço. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const addService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!biz) return;
    setAdding(true);
    const { error } = await supabase
      .from("services")
      .insert({
        business_id: biz.id,
        name: svc.name,
        duration: Number(svc.duration),
        price: Number(svc.price.replace(",", ".")),
      });
    if (error) {
      setAdding(false);
      toast.error(error.message);
      return;
    }
    setAdding(false);
    setSvc({ name: "", duration: "30", price: "" });
    toast.success("Serviço cadastrado");
    qc.invalidateQueries({ queryKey: ["my-business"] });
  };

  const toggleService = async (id: string, active: boolean) => {
    const { error } = await supabase.from("services").update({ active }).eq("id", id);
    if (error) {
      toast.error("Não foi possível alterar o serviço.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["my-business"] });
  };
  const removeService = async (id: string) => {
    if (!window.confirm("Excluir este serviço?")) return;
    const { error } = await supabase.from("services").delete().eq("id", id);
    if (error) {
      toast.error("Não foi possível excluir o serviço. Ele pode ter agendamentos vinculados.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["my-business"] });
  };

  if (view === "overview") {
    return (
      <main className="min-w-0 px-5 py-6">
        <h1 className="text-3xl font-semibold">Meu espaço</h1>
        {biz ? (
          <Button type="button" variant="outline" className="mt-6 h-auto w-full min-w-0 flex-col items-stretch gap-4 whitespace-normal rounded-lg p-4 text-left"
            onClick={() => dispatch({ type: "open", hasBusiness: true })} aria-label={`Abrir ${biz.name}`}>
            <BusinessPhoto path={biz.photo_path} name={biz.name} emoji={biz.emoji} />
            <span className="flex min-w-0 items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block break-words text-xl font-semibold">{biz.name}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{biz.category}</span>
              </span>
              <ChevronRight className="size-5 shrink-0" />
            </span>
          </Button>
        ) : (
          <Button type="button" className="mt-6 h-12 w-full" onClick={() => {
            setForm(empty); setPhoto(null);
            dispatch({ type: "create", hasBusiness: false });
          }}><Plus /> Criar espaço</Button>
        )}
      </main>
    );
  }

  return (
    <main className="min-w-0 px-5 py-6">
      <Button type="button" variant="ghost" size="sm" className="mb-4" disabled={saving || adding}
        onClick={() => { setPhoto(null); dispatch({ type: "back", hasBusiness: !!biz }); }}><ArrowLeft /> Voltar</Button>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="min-w-0 break-words text-3xl font-semibold">{view === "create" ? "Criar espaço" : biz?.name ?? "Meu espaço"}</h1>
        {biz && (
          <Button asChild variant="outline" size="icon" className="shrink-0">
            <Link
              to="/p/$id"
              params={{ id: biz.id }}
              aria-label="Ver como cliente"
              title="Ver como cliente"
            >
              <Eye />
            </Link>
          </Button>
        )}
      </div>

      {view === "details" && (
        <div role="tablist" aria-label="Seções do espaço" className="mt-4 grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1">
          {([["perfil", "Perfil"], ["horarios", "Horários"], ["servicos", "Serviços"], ["bloqueios", "Bloqueios"]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn("min-w-0 rounded-xl px-0.5 py-3 text-[11px] font-semibold transition-colors min-[380px]:text-xs", tab === k ? "bg-primary text-primary-foreground shadow-soft" : "text-muted-foreground hover:bg-card")}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {editingPhoto && preview && (
        <div role="dialog" aria-modal="true" aria-label="Ajustar foto" className="fixed inset-0 z-50 mx-auto flex max-w-md flex-col bg-neutral-950 text-white">
          <div className="flex items-center justify-between p-4 pt-[calc(1rem+env(safe-area-inset-top))]">
            <button type="button" onClick={() => { setEditingPhoto(false); setPhoto(null); pointers.current.clear(); }} className="p-2">Cancelar</button>
            <span className="font-semibold">Ajustar foto</span>
            <button type="button" onClick={() => { setEditingPhoto(false); pointers.current.clear(); }} className="p-2 font-semibold text-green-400">Concluir</button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-4">
            <div className="relative aspect-square w-full max-w-[320px] touch-none select-none overflow-hidden bg-black"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
              onPointerUp={(e) => pointers.current.delete(e.pointerId)}
              onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
              onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
              onPointerMove={(e) => {
                const previous = pointers.current.get(e.pointerId);
                if (!previous) return;
                const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
                pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
                const width = e.currentTarget.clientWidth;
                const dx = e.clientX - previous.x, dy = e.clientY - previous.y;
                setCrop((c) => {
                  const clamp = (v: number) => Math.max(0, Math.min(100, v));
                  if (other) {
                    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
                    const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
                    return { ...c, zoom: Math.max(1, Math.min(3, c.zoom * after / Math.max(1, before))) };
                  }
                  const base = Math.min(imageSize.w, imageSize.h);
                  const extraX = width * (imageSize.w / base * c.zoom - 1);
                  const extraY = width * (imageSize.h / base * c.zoom - 1);
                  return { ...c, x: extraX > 0 ? clamp(c.x - dx / extraX * 100) : c.x, y: extraY > 0 ? clamp(c.y - dy / extraY * 100) : c.y };
                });
              }}>
              <img src={preview} alt="Foto para enquadrar" draggable={false}
                onLoad={(e) => setImageSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                className="pointer-events-none absolute max-w-none"
                style={{ width: `${imageSize.w / Math.min(imageSize.w, imageSize.h) * crop.zoom * 100}%`, height: `${imageSize.h / Math.min(imageSize.w, imageSize.h) * crop.zoom * 100}%`, left: `${-(imageSize.w / Math.min(imageSize.w, imageSize.h) * crop.zoom - 1) * crop.x}%`, top: `${-(imageSize.h / Math.min(imageSize.w, imageSize.h) * crop.zoom - 1) * crop.y}%` }} />
              <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.65)]" />
            </div>
            <p className="text-center text-sm text-white/80">Arraste a foto e use dois dedos para aproximar ou afastar.</p>
            <div className="flex items-center gap-5">
              <button type="button" aria-label="Afastar" className="rounded-full border border-white/50 px-4 py-2" onClick={() => setCrop(c => ({ ...c, zoom: Math.max(1, c.zoom - .2) }))}>−</button>
              <button type="button" className="text-sm" onClick={() => setCrop({ x: 50, y: 50, zoom: 1 })}>Centralizar</button>
              <button type="button" aria-label="Aproximar" className="rounded-full border border-white/50 px-4 py-2" onClick={() => setCrop(c => ({ ...c, zoom: Math.min(3, c.zoom + .2) }))}>+</button>
            </div>
          </div>
        </div>
      )}
      <form onSubmit={save} className="min-w-0">
        <section className={cn("space-y-5 py-6", view === "details" && tab !== "perfil" && "hidden")}>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Store className="size-5 text-primary" />
            Perfil do espaço
          </h2>
          <div className="min-w-0 space-y-3">
            <Label htmlFor="biz-photo">Imagem do perfil do espaço</Label>
            <p className="text-sm text-muted-foreground">Escolha uma foto sua, do estabelecimento ou um ícone para representar seu espaço. A imagem será exibida aos clientes quando o espaço estiver publicado.</p>
            {!photo && !form.photo_path && form.emoji === "✨" ? (
              <button type="button" disabled={saving} onClick={() => photoInput.current?.click()} aria-label="Adicionar foto" className="mx-auto grid aspect-square w-full max-w-40 place-items-center rounded-full bg-accent text-primary">
                <span className="relative"><Camera className="size-12" /><Plus className="absolute -right-2 -top-2 size-6 rounded-full bg-accent" /></span>
              </button>
            ) : (
            <BusinessPhoto path={form.photo_path} preview={cropPreview ?? preview} name={form.name} emoji={form.emoji} className="mx-auto aspect-square max-w-40 rounded-full" />
            )}
            <input ref={photoInput} id="biz-photo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={saving}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try { validateBusinessPhoto(file); setCrop({ x: 50, y: 50, zoom: 1 }); setPhoto(file); setEditingPhoto(true); }
                catch (error) { toast.error(error instanceof Error ? error.message : "Foto inválida."); }
              }} />
            <p className="text-center text-xs text-muted-foreground">JPG, PNG ou WebP, até 5 MB.</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={saving} className="min-w-0 flex-1" onClick={() => photoInput.current?.click()}>
                <ImagePlus /> {photo || form.photo_path ? "Trocar foto" : "Adicionar foto"}
              </Button>
              {(photo || form.photo_path) && <Button type="button" variant="outline" size="icon" disabled={saving} aria-label="Remover foto" title="Remover foto"
                onClick={() => { setPhoto(null); setForm({ ...form, photo_path: null }); }}><Trash2 /></Button>}
            </div>
          </div>
          <fieldset className="min-w-0 space-y-3">
            <legend className="text-sm font-medium">Escolher ícone</legend>
            <div className="grid grid-cols-4 gap-2 min-[380px]:grid-cols-8">
              {EMOJIS.map((em) => (
                <Button
                  type="button"
                  disabled={saving}
                  key={em}
                  variant="ghost"
                  aria-label={em === "✨" ? "Ícone de câmera" : `Ícone ${em}`}
                  aria-pressed={!photo && !form.photo_path && form.emoji === em}
                  onClick={() => { setPhoto(null); setForm((f) => ({ ...f, emoji: em, photo_path: null })); }}
                  className={cn(
                    "h-11 w-full min-w-0 rounded-lg px-0 text-xl",
                    !photo && !form.photo_path && form.emoji === em ? "bg-accent ring-2 ring-primary" : "bg-muted",
                  )}
                >
                  {em === "✨" ? <span className="relative"><Camera className="size-5" /><Plus className="absolute -right-1.5 -top-1.5 size-3 rounded-full bg-background" /></span> : em}
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="biz-name">Nome do espaço</Label>
            <Input
              id="biz-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="biz-category">Categoria</Label>
            <Input
              id="biz-category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="biz-location">Endereço / bairro</Label>
            <Input
              id="biz-location"
              value={addressFieldValue(form.location, form.maps_url)}
              onChange={(e) => {
                const text = e.target.value;
                setForm(
                  looksLikeMapsLink(text)
                    ? { ...form, location: "", maps_url: text }
                    : { ...form, location: text, maps_url: "" },
                );
              }}
              placeholder="Rua das Flores, 10 — ou cole o link do Google Maps"
              className="h-11"
            />
            <p className="text-xs text-muted-foreground">
              Digite o endereço ou cole o link do Google Maps: busque seu espaço no Maps, toque em Compartilhar e cole aqui.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="biz-bio">Sobre o espaço</Label>
            <Textarea
              id="biz-bio"
              rows={3}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-secondary px-3 py-4">
            <Label htmlFor="biz-published" className="min-w-0 text-secondary-foreground">
              Visível para clientes
            </Label>
            <Switch
              id="biz-published"
              checked={form.published}
              onCheckedChange={(v) => setForm({ ...form, published: v })}
            />
          </div>
        </section>
        <section className={cn("space-y-5 py-6", view === "details" ? tab !== "horarios" && "hidden" : "border-t border-border")}>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Clock3 className="size-5 text-primary" />
            Horários de atendimento
          </h2>
          <fieldset className="min-w-0 space-y-3">
            <legend className="text-sm font-medium">Dias de atendimento</legend>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAYS.map((d, i) => {
                const on = form.days.includes(i);
                return (
                  <Button
                    type="button"
                    key={d}
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    onClick={() =>
                      setForm({
                        ...form,
                        days: on ? form.days.filter((x) => x !== i) : [...form.days, i].sort(),
                      })
                    }
                    className="h-11 min-w-0 rounded-lg px-0 text-xs"
                  >
                    {d}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="biz-open">Abre às</Label>
              <Input
                id="biz-open"
                required
                type="time"
                value={form.opens_at}
                onChange={(e) => setForm({ ...form, opens_at: e.target.value })}
                className="h-11 min-w-0 max-w-full"
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="biz-close">Fecha às</Label>
              <Input
                id="biz-close"
                required
                type="time"
                value={form.closes_at}
                onChange={(e) => setForm({ ...form, closes_at: e.target.value })}
                className="h-11 min-w-0 max-w-full"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="biz-interval">Intervalo entre horários</Label>
            <select
              id="biz-interval"
              className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base"
              value={form.slot_interval}
              onChange={(e) => setForm({ ...form, slot_interval: Number(e.target.value) })}
            >
              {[15, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m} minutos
                </option>
              ))}
            </select>
          </div>
        </section>
        <Button
          type="submit"
          disabled={saving}
          className={cn("mb-6 h-11 w-full", view === "details" && (tab === "servicos" || tab === "bloqueios") && "hidden")}
        >
          <Save />
          {saving ? "Salvando…" : biz ? "Salvar alterações" : "Criar meu espaço"}
        </Button>
      </form>

      {biz && view === "details" && tab === "servicos" && <section className="min-w-0 py-6">
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <Sparkles className="size-5 text-primary" />
          Serviços
        </h2>
          <>
            <form onSubmit={addService} className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="svc-name">Nome do serviço</Label>
                <Input
                  id="svc-name"
                  required
                  value={svc.name}
                  onChange={(e) => setSvc({ ...svc, name: e.target.value })}
                  className="h-11"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="svc-duration">Duração (min)</Label>
                  <Input
                    id="svc-duration"
                    required
                    type="number"
                    min={5}
                    step={5}
                    value={svc.duration}
                    onChange={(e) => setSvc({ ...svc, duration: e.target.value })}
                    className="h-11"
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="svc-price">Preço (R$)</Label>
                  <Input
                    id="svc-price"
                    required
                    inputMode="decimal"
                    value={svc.price}
                    onChange={(e) => setSvc({ ...svc, price: e.target.value })}
                    className="h-11"
                  />
                </div>
              </div>
              <Button type="submit" variant="outline" disabled={adding} className="h-11 w-full">
                <Plus />
                {adding ? "Adicionando…" : "Adicionar serviço"}
              </Button>
            </form>
            <ul className="mt-6 divide-y divide-border">
              {biz.services.map((s) => (
                <li
                  key={s.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4"
                >
                  <div className={cn("min-w-0", !s.active && "opacity-50")}>
                    <p className="break-words font-semibold">{s.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {s.duration} min · {brl(Number(s.price))}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      checked={s.active}
                      onCheckedChange={(v) => toggleService(s.id, v)}
                      aria-label={`Ativar ${s.name}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${s.name}`}
                      title="Excluir serviço"
                      onClick={() => removeService(s.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              ))}
              {biz.services.length === 0 && (
                <li className="py-4 text-sm text-muted-foreground">Nenhum serviço cadastrado.</li>
              )}
            </ul>
          </>
      </section>}
      {biz && view === "details" && tab === "bloqueios" && <TimeBlocks />}
    </main>
  );
}