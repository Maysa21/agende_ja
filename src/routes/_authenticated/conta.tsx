import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { LockKeyhole, Save, UserRound, LoaderCircle, Store, Trash2, ChevronRight, Eye, EyeOff, Settings2, ArrowLeftRight, ArrowLeft, Pencil, Minus, Plus } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { changeAccountType, saveAccountProfile, type AccountType } from "@/lib/account";
import { deleteMyAccount } from "@/lib/delete-account.functions";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/conta")({
  head: () => ({
    meta: [
      { title: "Minha conta — Agende Já" },
      { name: "description", content: "Gerencie seus dados pessoais e sua senha no Agende Já." },
      { property: "og:title", content: "Minha conta — Agende Já" },
      { property: "og:description", content: "Gerencie seus dados pessoais e sua senha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AccountPage,
});

function AccountPage() {
  const { user, profile, role, loading, refresh } = useAuth();
  const [form, setForm] = useState({ name: "", phone: "" });
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changing, setChanging] = useState(false);
  const [switching, setSwitching] = useState<AccountType | null>(null);
  const [pendingType, setPendingType] = useState<AccountType | null>(null);
  const [page, setPage] = useState<"menu" | "personal" | "security" | "delete">("menu");
  const photoInput = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [editor, setEditor] = useState<{ src: string; width: number; height: number } | null>(null);
  const [crop, setCrop] = useState({ x: 50, y: 50, zoom: 1 });
  const [photoSaving, setPhotoSaving] = useState(false);
  const queryClient = useQueryClient();
  const deleteAccount = useServerFn(deleteMyAccount);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    if (profile) setForm({ name: profile.full_name, phone: profile.phone });
  }, [profile]);

  if (loading || !user)
    return (
      <main className="p-5 text-muted-foreground" aria-busy="true">
        Carregando sua conta…
      </main>
    );

  const avatar = typeof user.user_metadata?.personal_avatar === "string" && user.user_metadata.personal_avatar.startsWith("data:image/jpeg;base64,") ? user.user_metadata.personal_avatar : null;
  const choosePhoto = async (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) { toast.error("Escolha uma foto JPG, PNG ou WebP de até 10 MB."); return; }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error();
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setCrop({ x: 50, y: 50, zoom: 1 });
      setEditor({ src: canvas.toDataURL("image/jpeg", 0.9), width: canvas.width, height: canvas.height });
    } catch { toast.error("Não foi possível abrir a foto."); } finally { URL.revokeObjectURL(url); }
  };
  const savePhoto = async () => {
    if (!editor || photoSaving) return;
    setPhotoSaving(true);
    try {
      const img = new Image(); img.src = editor.src; await img.decode();
      const side = Math.min(editor.width, editor.height) / crop.zoom;
      const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 128;
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error();
      ctx.drawImage(img, (editor.width - side) * crop.x / 100, (editor.height - side) * crop.y / 100, side, side, 0, 0, 128, 128);
      const data = canvas.toDataURL("image/jpeg", 0.45);
      const { error } = await supabase.auth.updateUser({ data: { personal_avatar: data } });
      if (error) throw error;
      await refresh(); setEditor(null); toast.success("Foto de perfil atualizada!");
    } catch { toast.error("Não foi possível salvar a foto. Tente novamente."); } finally { setPhotoSaving(false); }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await saveAccountProfile(user.id, form.name, form.phone);
      await refresh();
      toast.success("Dados da conta salvos!");
    } catch {
      toast.error("Não foi possível salvar seus dados. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const switchType = async (nextType: AccountType) => {
    if (switching || nextType === role) return;
    setSwitching(nextType);
    try {
      await changeAccountType(nextType);
      await refresh();
      await queryClient.invalidateQueries();
      toast.success(nextType === "professional" ? "Conta alterada para profissional!" : "Conta alterada para cliente!");
    } catch {
      toast.error("Não foi possível alterar o tipo de conta. Tente novamente.");
    } finally {
      setSwitching(null);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirmation) {
      toast.error("As senhas não são iguais.");
      return;
    }
    setChanging(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirmation("");
      toast.success("Senha alterada!");
    } catch {
      toast.error("Não foi possível alterar a senha. Entre novamente e tente outra vez.");
    } finally {
      setChanging(false);
    }
  };

  const removeAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
    } catch {
      setDeleting(false);
      toast.error("Não foi possível excluir sua conta. Tente novamente.");
      return;
    }
    queryClient.clear();
    await supabase.auth.signOut({ scope: "local" });
    window.location.replace("/auth");
  };

  return (
    <main className="min-w-0 space-y-4 px-4 py-6">
      {page === "menu" ? <>
        <div><h1 className="text-3xl font-semibold">Minha conta</h1><p className="mt-1 text-sm text-muted-foreground">Gerencie seu perfil e suas preferências.</p></div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-soft">
        <div className="relative size-16 shrink-0"><span className="grid size-16 overflow-hidden place-items-center rounded-full bg-gradient-warm text-xl font-semibold text-primary-foreground">{avatar ? <img src={avatar} alt="Foto de perfil" className="size-full object-cover" /> : <>
          {(profile?.full_name || user.email || "?").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("") || "?"}</>}
        </span><button type="button" aria-label="Editar foto de perfil" onClick={() => photoInput.current?.click()} className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"><Pencil className="size-3.5" /></button><input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { void choosePhoto(e.target.files?.[0]); e.target.value = ""; }} /></div>
        <div className="min-w-0">
          <p className="break-words text-lg font-semibold">{profile?.full_name || "Minha conta"}</p>
          <p className="mt-1 break-all text-xs text-muted-foreground">{user.email}</p>
          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">{role === "professional" ? <Store className="size-3" /> : <UserRound className="size-3" />}{role === "professional" ? "Profissional" : "Cliente"}</span>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-labelledby="account-type-title">
        <h2 id="account-type-title" className="flex items-center gap-2 text-lg font-semibold"><ArrowLeftRight className="size-5 text-primary" /> Tipo de conta</h2><p className="text-xs text-muted-foreground">Alterne entre os modos cliente e profissional.</p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de conta">
          <Button
            type="button"
            variant={role === "client" ? "default" : "outline"}
            aria-pressed={role === "client"}
            disabled={switching !== null}
            className="h-12 min-w-0"
            onClick={() => { if (role !== "client") setPendingType("client"); }}
          >
            {switching === "client" ? <LoaderCircle className="animate-spin" /> : <UserRound />}
            Cliente
          </Button>
          <Button
            type="button"
            variant={role === "professional" ? "default" : "outline"}
            aria-pressed={role === "professional"}
            disabled={switching !== null}
            className="h-12 min-w-0"
            onClick={() => { if (role !== "professional") setPendingType("professional"); }}
          >
            {switching === "professional" ? <LoaderCircle className="animate-spin" /> : <Store />}
            Profissional
          </Button>
        </div>
      </section>

        <div className="overflow-hidden rounded-2xl border border-border bg-card divide-y divide-border">
          {([
            ["personal", "Dados pessoais", "Nome, telefone e e-mail", UserRound],
            ["security", "Segurança", "Alterar sua senha", LockKeyhole],
            ["delete", "Excluir conta", "Gerenciar exclusão permanente", Trash2],
          ] as const).map(([key, title, description, Icon]) => (
            <button key={key} type="button" onClick={() => setPage(key)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-muted/50">
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${key === "delete" ? "bg-destructive/10 text-destructive" : "bg-accent text-primary"}`}><Icon className="size-5" /></span>
              <span className="min-w-0 flex-1"><span className={`block font-semibold ${key === "delete" ? "text-destructive" : ""}`}>{title}</span><span className="block text-xs text-muted-foreground">{description}</span></span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>

      {role === "professional" && <Link to="/estudio" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"><Store className="size-6 shrink-0 text-primary" /><span className="min-w-0 flex-1"><span className="block font-semibold">Meu espaço</span><span className="block text-xs text-muted-foreground">Gerencie seu perfil, serviços e horários.</span></span><ChevronRight className="size-5 shrink-0 text-muted-foreground" /></Link>}

      </> : <>
        <Button type="button" variant="ghost" size="sm" disabled={saving || changing || switching !== null || deleting} onClick={() => { setPage("menu"); setPassword(""); setConfirmation(""); setShowPassword(false); setShowConfirmation(false); if (profile) setForm({ name: profile.full_name, phone: profile.phone }); }}><ArrowLeft /> Voltar</Button>
        <h1 className="text-2xl font-semibold">{({ personal: "Dados pessoais", security: "Segurança", delete: "Excluir conta" })[page]}</h1>
        {page === "personal" && (
      <form onSubmit={save} className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Settings2 className="size-5 text-primary" /> Dados pessoais</h2>
        <div className="space-y-2">
          <Label htmlFor="account-name">Nome completo</Label>
          <Input
            id="account-name"
            autoComplete="name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="h-11"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-phone">Telefone</Label>
          <Input
            id="account-phone"
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="h-11"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-email">E-mail de acesso</Label>
          <Input
            id="account-email"
            type="email"
            readOnly
            value={user.email || ""}
            className="h-11 bg-muted text-muted-foreground"
          />
        </div>
        <Button type="submit" disabled={saving} className="h-11 w-full">
          {saving ? <LoaderCircle className="animate-spin" /> : <Save />}
          {saving ? "Salvando…" : "Salvar dados"}
        </Button>
      </form>
        )}
        {page === "security" && (
      <form onSubmit={changePassword} className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <LockKeyhole className="size-5 text-primary" />
          Segurança
        </h2>
        <div className="space-y-2">
          <Label htmlFor="new-password">Nova senha</Label>
          <div className="relative">
          <Input
            id="new-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 pr-12"
          />
            <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirmar nova senha</Label>
          <div className="relative">
          <Input
            id="confirm-password"
            type={showConfirmation ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={6}
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            className="h-11 pr-12"
          />
            <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground" aria-label={showConfirmation ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowConfirmation(v => !v)}>{showConfirmation ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
        </div>
        <Button type="submit" variant="outline" disabled={changing} className="h-11 w-full">
          {changing ? "Alterando…" : "Alterar senha"}
        </Button>
      </form>
        )}
        {page === "delete" && (
      <section className="space-y-3 rounded-2xl border border-destructive/20 bg-card p-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-destructive"><Trash2 className="size-4" /> Excluir conta</h2>
        <p className="text-sm text-muted-foreground">A exclusão é permanente e remove seu espaço, serviços, agendamentos e conversas associados.</p>
        <Button type="button" variant="outline" className="h-11 w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={saving || changing || switching !== null} onClick={() => setDeleteOpen(true)}><Trash2 /> Excluir minha conta</Button>
      </section>
        )}
      </>}
      <AlertDialog open={editor !== null} onOpenChange={open => { if (!open && !photoSaving) setEditor(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-2xl sm:max-w-md">
          <AlertDialogHeader><AlertDialogTitle>Ajustar foto</AlertDialogTitle><AlertDialogDescription>Arraste a imagem e ajuste o zoom para enquadrar seu rosto.</AlertDialogDescription></AlertDialogHeader>
          {editor && <div className="relative mx-auto aspect-square w-full max-w-[260px] touch-none overflow-hidden rounded-full bg-black select-none"
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, left: crop.x, top: crop.y }; }}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
            onPointerMove={e => { if (!drag.current) return; const d = drag.current; const side = Math.min(editor.width, editor.height) / crop.zoom; const size = e.currentTarget.clientWidth; const dx = (editor.width / side - 1) * size; const dy = (editor.height / side - 1) * size; setCrop(c => ({ ...c, x: dx > 0 ? Math.max(0, Math.min(100, d.left - (e.clientX - d.x) / dx * 100)) : 50, y: dy > 0 ? Math.max(0, Math.min(100, d.top - (e.clientY - d.y) / dy * 100)) : 50 })); }}>
            <img draggable={false} src={editor.src} alt="Prévia do enquadramento" className="pointer-events-none absolute max-w-none" style={{ width: (editor.width / Math.min(editor.width, editor.height)) * crop.zoom * 100 + "%", height: (editor.height / Math.min(editor.width, editor.height)) * crop.zoom * 100 + "%", left: -(editor.width / Math.min(editor.width, editor.height) * crop.zoom - 1) * crop.x + "%", top: -(editor.height / Math.min(editor.width, editor.height) * crop.zoom - 1) * crop.y + "%" }} />
          </div>}
          <div className="flex items-center justify-center gap-4"><Button type="button" variant="outline" size="icon" aria-label="Diminuir zoom" onClick={() => setCrop(c => ({ ...c, zoom: Math.max(1, c.zoom - .25) }))}><Minus /></Button><span className="text-sm">Zoom</span><Button type="button" variant="outline" size="icon" aria-label="Aumentar zoom" onClick={() => setCrop(c => ({ ...c, zoom: Math.min(3, c.zoom + .25) }))}><Plus /></Button></div>
          <AlertDialogFooter><Button variant="outline" disabled={photoSaving} onClick={() => setEditor(null)}>Cancelar</Button><Button disabled={photoSaving} onClick={savePhoto}>{photoSaving ? "Salvando…" : "Concluir"}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={pendingType !== null} onOpenChange={(open) => { if (!open) setPendingType(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Alterar tipo de conta?</AlertDialogTitle>
            <AlertDialogDescription>Você deseja mudar sua conta para {pendingType === "professional" ? "profissional" : "cliente"}?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setPendingType(null)}>Não</Button>
            <Button type="button" onClick={() => { const next = pendingType; setPendingType(null); if (next) void switchType(next); }}>Sim</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deleteOpen} onOpenChange={(open) => { if (!deleting) setDeleteOpen(open); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir sua conta definitivamente?</AlertDialogTitle>
            <AlertDialogDescription>Seu espaço e os registros associados serão excluídos. Não será possível recuperar esses dados.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={deleting} onClick={removeAccount}>{deleting ? <LoaderCircle className="animate-spin" /> : <Trash2 />}{deleting ? "Excluindo…" : "Excluir definitivamente"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
