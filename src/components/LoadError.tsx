import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Mensagem de erro de carregamento, com botão para tentar de novo. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="mt-4 rounded-3xl border border-dashed border-border p-6 text-center">
      <AlertTriangle className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}