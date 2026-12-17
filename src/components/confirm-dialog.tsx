import { useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Diálogos próprios no lugar de confirm()/prompt() nativos: os nativos
// falham em silêncio em alguns navegadores/webviews (provado em 17/12/2026
// no botão Cancelar de Pagamentos). Uso:
//   if (!(await confirmAction("Excluir?"))) return;
//   const values = await promptFields({ title, fields: [...] });

type ConfirmRequest = {
  message: string;
  confirmLabel: string;
  resolve: (ok: boolean) => void;
};

export type PromptField = {
  name: string;
  label: string;
  initial?: string;
  inputMode?: "decimal" | "text";
};

type PromptRequest = {
  title: string;
  fields: PromptField[];
  resolve: (values: Record<string, string> | null) => void;
};

let confirmListener: ((req: ConfirmRequest) => void) | null = null;
let promptListener: ((req: PromptRequest) => void) | null = null;

export function confirmAction(
  message: string,
  confirmLabel = "Confirmar",
): Promise<boolean> {
  return new Promise((resolve) => {
    if (!confirmListener) return resolve(false);
    confirmListener({ message, confirmLabel, resolve });
  });
}

export function promptFields(opts: {
  title: string;
  fields: PromptField[];
}): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    if (!promptListener) return resolve(null);
    promptListener({ ...opts, resolve });
  });
}

export function ConfirmDialogHost() {
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [promptReq, setPromptReq] = useState<PromptRequest | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    confirmListener = (req) => setConfirmReq(req);
    promptListener = (req) => {
      setValues(
        Object.fromEntries(req.fields.map((f) => [f.name, f.initial ?? ""])),
      );
      setPromptReq(req);
    };
    return () => {
      confirmListener = null;
      promptListener = null;
    };
  }, []);

  return (
    <>
      <AlertDialog
        open={!!confirmReq}
        onOpenChange={(open) => {
          if (!open && confirmReq) {
            confirmReq.resolve(false);
            setConfirmReq(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar</AlertDialogTitle>
            <AlertDialogDescription>{confirmReq?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              onClick={() => {
                confirmReq?.resolve(true);
                setConfirmReq(null);
              }}
            >
              {confirmReq?.confirmLabel ?? "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={!!promptReq}
        onOpenChange={(open) => {
          if (!open && promptReq) {
            promptReq.resolve(null);
            setPromptReq(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{promptReq?.title}</DialogTitle>
            <DialogDescription className="sr-only">
              Preencha os campos e salve.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {promptReq?.fields.map((field) => (
              <div key={field.name} className="space-y-1.5">
                <Label htmlFor={`prompt-${field.name}`}>{field.label}</Label>
                <Input
                  id={`prompt-${field.name}`}
                  className="min-h-11 text-base"
                  inputMode={field.inputMode}
                  value={values[field.name] ?? ""}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [field.name]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                promptReq?.resolve(null);
                setPromptReq(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              className="min-h-11"
              onClick={() => {
                promptReq?.resolve(values);
                setPromptReq(null);
              }}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
