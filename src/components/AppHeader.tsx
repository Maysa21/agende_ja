import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarHeart, LogOut, MessageCircle, Store, Compass, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";

export function AppHeader() {
  const { user, role, profile } = useAuth();
  const navigate = useNavigate();
  const name = profile?.full_name || user?.email || "";
  const initial = name.charAt(0).toUpperCase() || "?";

  const avatar = typeof user?.user_metadata?.personal_avatar === "string" && user.user_metadata.personal_avatar.startsWith("data:image/jpeg;base64,") ? user.user_metadata.personal_avatar : null;

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <Link to="/" className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-warm text-primary-foreground shadow-glow">
            <CalendarHeart className="size-5" />
          </span>
          {user ? (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">Olá, {name.split(" ")[0]}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight text-muted-foreground">
                {role === "professional" ? <Store className="size-3 shrink-0 text-primary" /> : <UserRound className="size-3 shrink-0 text-primary" />}
                {role === "professional" ? "Profissional" : "Cliente"}
              </span>
            </span>
          ) : <span className="truncate font-display text-lg font-semibold">Agende Já</span>}
        </Link>
        {user ? (
          <div className="flex shrink-0 items-center gap-2">
            <Link to="/conta" aria-label="Gerenciar minha conta" title="Minha conta" className="grid size-9 overflow-hidden place-items-center rounded-full border border-primary/20 bg-accent text-sm font-semibold text-accent-foreground">
              {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : initial}
            </Link>
            <span className="h-6 w-px bg-border" aria-hidden="true" />
            <Button variant="ghost" size="icon" className="size-9 rounded-xl text-muted-foreground hover:text-primary" aria-label="Sair" title="Sair" onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }}>
              <LogOut className="size-4" />
            </Button>
          </div>
        ) : <Button asChild variant="hero" size="sm"><Link to="/auth">Entrar</Link></Button>}
      </div>
    </header>
  );
}

export function BottomNav() {
  const { user, role } = useAuth();
  const item =
    "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground transition-colors";
  const active = { className: "text-primary" };

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-border/60 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
      <div className="flex h-16 items-stretch">
        <Link to="/" className={item} activeProps={active} activeOptions={{ exact: true }}>
          <Compass className="size-6" />
          Início
        </Link>
        {user ? (
          <>
            <Link to="/agenda" className={item} activeProps={active}>
              <CalendarHeart className="size-6" />
              Agenda
            </Link>
            <Link to="/chat" className={item} activeProps={active}>
              <MessageCircle className="size-6" />
              Chat
            </Link>
            {role === "professional" && (
              <Link to="/estudio" className={item} activeProps={active}>
                <Store className="size-6" />
                Meu espaço
              </Link>
            )}
            <Link to="/conta" className={item} activeProps={active}>
              <UserRound className="size-6" />
              Conta
            </Link>
          </>
        ) : (
          <Link to="/auth" className={item} activeProps={active}>
            <UserRound className="size-6" />
            Entrar
          </Link>
        )}
      </div>
    </nav>
  );
}
