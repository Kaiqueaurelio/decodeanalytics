import { useState, useRef, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Send,
  Loader2,
  LayoutDashboard,
  Zap,
  Wrench,
  ChevronDown,
  Paperclip,
  Mic,
  Square,
  X,
  FileText,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Volume2,
  VolumeX,
  Check,
  Undo2,
  ShieldCheck,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn, isRecord } from "@/lib/utils";
import { ellaAdminExecute, ellaAdminStatus, ellaChat } from "@/lib/api/ella.functions";
import { EllaAvatar } from "@/components/EllaAvatar";

export const Route = createFileRoute("/_authenticated/ella")({
  component: EllaPage,
});

type ToolActivity = { name: string; input: unknown; output: unknown };
type PendingAction = { action: string; input: Record<string, unknown>; summary: string };
type UndoInfo = { table: string; id: string; label: string };

// Web Speech API (gratuita, do navegador). Tipos mínimos locais.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === "function" ? (ctor as new () => SpeechRecognitionLike) : null;
}
function speakPtBr(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const clean = text
    .replace(/[*#_`>[\]()]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
  if (!clean) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = "pt-BR";
  const voices = window.speechSynthesis.getVoices();
  const femaleHints = [
    "maria",
    "francisca",
    "luciana",
    "camila",
    "vitoria",
    "vitória",
    "female",
    "feminina",
  ];
  utterance.voice =
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith("pt") &&
        femaleHints.some((h) => v.name.toLowerCase().includes(h)),
    ) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("pt-br")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("pt")) ??
    null;
  window.speechSynthesis.speak(utterance);
}
type Attachment = {
  name: string;
  mimeType: string;
  dataBase64: string;
  size: number;
  previewUrl?: string;
};
interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolActivity[];
  pending?: PendingAction[];
  pendingState?: "waiting" | "done" | "cancelled";
  undo?: UndoInfo | null;
  attachments?: { name: string; mimeType: string; previewUrl?: string }[];
}

const QUICK_ACTION_GROUPS = [
  {
    id: "visao-geral",
    label: "Visão geral",
    actions: [
      "Panorama do dia: OS ativas, cobranças pendentes e faturamento do mês",
      "Resuma os indicadores do mês e destaque o que exige minha atenção",
      "Liste as tarefas e lembretes pendentes",
    ],
  },
  {
    id: "clientes",
    label: "Clientes",
    actions: [
      "Liste os clientes cadastrados mais recentemente",
      "Procure um cliente pelo nome ou telefone",
      "Cadastre um novo cliente e me pergunte os dados que faltarem",
    ],
  },
  {
    id: "producao",
    label: "OS e produção",
    actions: [
      "Liste as OS em produção e seus prazos",
      "Mostre as OS atrasadas ou próximas do prazo",
      "Crie uma nova OS e confirme comigo os dados que faltarem",
      "Consulte o andamento de uma OS pelo número",
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    actions: [
      "Quais cobranças estão pendentes e quais estão vencidas?",
      "Resuma o faturamento e os recebimentos deste mês",
      "Gere uma cobrança para um cliente e confirme valor e vencimento",
      "Mostre a situação do caixa de hoje",
    ],
  },
  {
    id: "catalogo",
    label: "Catálogo e estoque",
    actions: [
      "Liste os produtos e serviços ativos no catálogo",
      "Procure um produto no catálogo e mostre o preço atual",
      "Consulte os itens de estoque com quantidade baixa",
      "Ajude-me a atualizar o preço de um serviço",
    ],
  },
  {
    id: "rotina",
    label: "Rotina e lembretes",
    actions: [
      "Crie um lembrete para mim com data e horário que eu informar",
      "Liste meus próximos lembretes",
      "Mostre os lembretes atrasados e pendentes",
    ],
  },
  {
    id: "treinamento",
    label: "Treinamento da Ella",
    actions: [
      "Mostre como posso ensinar uma nova regra interna à Ella",
      "Procure na base de conhecimento uma política ou informação da empresa",
      "Quero registrar um aprendizado apenas para a equipe administrativa",
      "Explique como diferenciar um conhecimento interno de um conhecimento público",
    ],
  },
];

const TOOL_LABELS: Record<string, string> = {
  list_clients: "Buscando clientes",
  create_client: "Criando cliente",
  list_services: "Consultando catálogo",
  update_service_price: "Atualizando preço",
  list_orders: "Listando OS",
  get_order: "Buscando OS",
  create_order: "Criando OS",
  update_order_status: "Atualizando status da OS",
  create_receivable: "Gerando cobrança",
  list_receivables: "Listando cobranças",
  mark_receivable_paid: "Baixando cobrança",
  create_reminder: "Salvando lembrete",
  list_reminders: "Listando lembretes",
  complete_reminder: "Concluindo lembrete",
  dashboard_summary: "Compilando panorama",
  create_service: "Criando produto/serviço",
  update_service: "Atualizando produto/serviço",
  delete_service: "Removendo produto/serviço",
  create_inventory_item: "Criando item no estoque",
  update_inventory_quantity: "Atualizando estoque",
  create_quote: "Preparando orçamento",
  list_quotes: "Listando orçamentos",
  sales_today: "Consultando vendas de hoje",
  add_cash_entry: "Preparando lançamento de caixa",
  create_pdv_sale: "Preparando venda no PDV",
  close_cash: "Preparando fechamento de caixa",
  cash_status: "Consultando caixa",
};

function ToolChip({ t }: { t: ToolActivity }) {
  const [open, setOpen] = useState(false);
  const isErr = isRecord(t.output) && Boolean(t.output.error);
  return (
    <div
      className={cn(
        "rounded-lg border text-xs",
        isErr ? "border-red-300 bg-red-50" : "border-border bg-background/60",
      )}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left"
      >
        <LayoutDashboard className="h-3.5 w-3.5 text-brand-orange" />
        <span className="font-medium">{TOOL_LABELS[t.name] ?? t.name}</span>
        <ChevronDown
          className={cn("ml-auto h-3.5 w-3.5 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <pre className="max-h-52 overflow-auto border-t bg-muted/50 px-2 py-1.5 text-[11px] leading-snug">
          {JSON.stringify({ input: t.input, output: t.output }, null, 2)}
        </pre>
      )}
    </div>
  );
}

function EllaPage() {
  const chat = useServerFn(ellaChat);
  const executeAdmin = useServerFn(ellaAdminExecute);
  const adminStatus = useServerFn(ellaAdminStatus);
  const [isAdmin, setIsAdmin] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [executing, setExecuting] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceOnRef = useRef(false);
  const isAdminRef = useRef(false);

  useEffect(() => {
    adminStatus()
      .then((status) => {
        setIsAdmin(status.isAdmin);
        isAdminRef.current = status.isAdmin;
      })
      .catch(() => undefined);
    const saved = window.localStorage.getItem("ella-admin-voice");
    if (saved === "on") {
      setVoiceOn(true);
      voiceOnRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    voiceOnRef.current = next;
    window.localStorage.setItem("ella-admin-voice", next ? "on" : "off");
    if (next) speakPtBr("Voz ligada. Pode falar comigo.");
    else window.speechSynthesis?.cancel();
  };

  const startListening = () => {
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      toast.error(
        "Este navegador não reconhece voz aqui (no iPhone/Safari é limitado). Use o microfone de gravar áudio ou escreva o comando.",
      );
      return;
    }
    const recognition = new Ctor();
    recognition.lang = "pt-BR";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) void send(transcript);
    };
    recognition.onerror = () => {
      setListening(false);
      toast.error("Não consegui ouvir. Tente de novo ou escreva o comando.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Olá! Posso apoiar a equipe em ordens de serviço, clientes, cobranças, lembretes e consultas. Você pode falar por **áudio** ou anexar **arquivos** para análise.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(true);
  const [quickActionGroup, setQuickActionGroup] = useState("visao-geral");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const blobToBase64 = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        const idx = result.indexOf(",");
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    const MAX = 18 * 1024 * 1024;
    for (const f of list) {
      if (f.size > MAX) {
        toast.error(`"${f.name}" passou de 18MB e foi ignorado.`);
        continue;
      }
      try {
        const dataBase64 = await blobToBase64(f);
        const previewUrl = f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined;
        setAttachments((prev) => [
          ...prev,
          {
            name: f.name,
            mimeType: f.type || "application/octet-stream",
            dataBase64,
            size: f.size,
            previewUrl,
          },
        ]);
      } catch {
        toast.error(`Falha ao ler "${f.name}"`);
      }
    }
  };

  const removeAttachment = (idx: number) => {
    setAttachments((prev) => {
      const copy = [...prev];
      const [rem] = copy.splice(idx, 1);
      if (rem?.previewUrl) URL.revokeObjectURL(rem.previewUrl);
      return copy;
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size > 0 && recordChunksRef.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(recordChunksRef.current, { type });
        if (blob.size < 1024) {
          toast.error("Gravação muito curta.");
          return;
        }
        const dataBase64 = await blobToBase64(blob);
        const ext = type.includes("mp4") ? "m4a" : "webm";
        setAttachments((prev) => [
          ...prev,
          {
            name: `gravacao-${Date.now()}.${ext}`,
            mimeType: type,
            dataBase64,
            size: blob.size,
          },
        ]);
        toast.success("Áudio pronto — envie a mensagem para eu ouvir.");
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (e) {
      console.error(e);
      toast.error("Não consegui acessar o microfone.");
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;
    setRecording(false);
  };

  const iconFor = (mt: string) => {
    if (mt.startsWith("image/")) return <ImageIcon className="h-3.5 w-3.5" />;
    if (mt.startsWith("audio/")) return <FileAudio className="h-3.5 w-3.5" />;
    if (mt.startsWith("video/")) return <FileVideo className="h-3.5 w-3.5" />;
    return <FileText className="h-3.5 w-3.5" />;
  };

  const send = async (text: string) => {
    const content = text.trim();
    if (loading) return;
    if (!content && attachments.length === 0) return;
    const currentAtts = attachments;
    const userMsg: Message = {
      id: `u-${Date.now()}`,
      role: "user",
      content: content || "(arquivo enviado)",
      attachments: currentAtts.map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        previewUrl: a.previewUrl,
      })),
    };
    const history = messages
      .filter((m) => m.id !== "welcome")
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setQuickActionsOpen(false);
    setInput("");
    setAttachments([]);
    setLoading(true);
    try {
      const data = (await chat({
        data: {
          message: content || "Realize a análise técnica dos arquivos anexados.",
          conversationHistory: history,
          attachments: currentAtts.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64,
          })),
        },
      })) as {
        response: string;
        toolActivity: ToolActivity[];
        pendingActions?: PendingAction[];
        isAdmin?: boolean;
      };
      if (typeof data.isAdmin === "boolean") {
        setIsAdmin(data.isAdmin);
        isAdminRef.current = data.isAdmin;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.response,
          tools: data.toolActivity,
          pending: data.pendingActions ?? [],
          pendingState: data.pendingActions?.length ? "waiting" : undefined,
        },
      ]);
      if (voiceOnRef.current && isAdminRef.current) speakPtBr(data.response);
    } catch (err) {
      console.error(err);
      toast.error("Não consegui falar com o assistente agora.");
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const confirmPending = async (messageId: string, pending: PendingAction) => {
    if (executing) return;
    setExecuting(true);
    try {
      const result = await executeAdmin({
        data: { action: pending.action, input: pending.input },
      });
      setMessages((prev) => [
        ...prev.map((m) => (m.id === messageId ? { ...m, pendingState: "done" as const } : m)),
        {
          id: `a-${Date.now()}`,
          role: "assistant" as const,
          content: `Pronto, executei: ${result.summary}`,
          undo: result.undo,
        },
      ]);
      if (voiceOnRef.current) speakPtBr(`Pronto, executei: ${result.summary}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui executar.");
    } finally {
      setExecuting(false);
    }
  };

  const cancelPending = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pendingState: "cancelled" as const } : m)),
    );
  };

  const undoAction = async (messageId: string, undo: UndoInfo) => {
    if (executing) return;
    setExecuting(true);
    try {
      await executeAdmin({
        data: { action: "undo_delete", input: { table: undo.table, id: undo.id } },
      });
      setMessages((prev) => [
        ...prev.map((m) => (m.id === messageId ? { ...m, undo: null } : m)),
        {
          id: `a-${Date.now()}`,
          role: "assistant" as const,
          content: "Desfeito: apaguei o registro que tinha sido criado.",
        },
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui desfazer.");
    } finally {
      setExecuting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(input);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-10.5rem)] sm:h-[calc(100dvh-10.5rem)] lg:h-[calc(100dvh-7.5rem)] max-w-3xl mx-auto w-full px-3 sm:px-6 py-3 sm:py-6">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b pb-3 sm:pb-4">
        <EllaAvatar
          size={48}
          alt="Assistente"
          loading="eager"
          ringClassName="ring-2 ring-primary/30"
        />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-black tracking-tight sm:text-xl">Assistente</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Assistente administrativa · gestão, análises e operações internas
          </p>
          {isAdmin && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <ShieldCheck className="h-3 w-3" /> Ella Admin Plus — você pede, ela executa com sua
              confirmação
            </span>
          )}
        </div>
        {isAdmin && (
          <Button
            type="button"
            variant={voiceOn ? "default" : "outline"}
            size="sm"
            className="shrink-0 gap-1.5 px-2 sm:px-3"
            onClick={toggleVoice}
            aria-pressed={voiceOn}
            title="Ligar/desligar a voz da Ella (voz do aparelho, sem custo)"
          >
            {voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span className="hidden sm:inline">{voiceOn ? "Voz ligada" : "Voz"}</span>
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 gap-1.5 px-2 sm:px-3"
          onClick={() => setQuickActionsOpen((open) => !open)}
          aria-expanded={quickActionsOpen}
          aria-controls="ella-admin-quick-actions"
        >
          <Wrench className="h-4 w-4" />
          <span className="hidden sm:inline">Ações rápidas</span>
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", quickActionsOpen && "rotate-180")}
          />
        </Button>
      </header>

      {quickActionsOpen && (
        <section
          id="ella-admin-quick-actions"
          className="shrink-0 space-y-3 rounded-xl border bg-muted/20 p-3 sm:p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Central de ações da administradora</h2>
              <p className="text-xs text-muted-foreground">
                Escolha uma área ou envie uma sugestão pronta para a Ella.
              </p>
            </div>
            <span className="rounded-full bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary">
              Uso interno
            </span>
          </div>
          <div
            className="flex gap-1.5 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Categorias de ações da Ella"
          >
            {QUICK_ACTION_GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={quickActionGroup === group.id}
                onClick={() => setQuickActionGroup(group.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  quickActionGroup === group.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-muted",
                )}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="tabpanel">
            {(
              QUICK_ACTION_GROUPS.find((group) => group.id === quickActionGroup) ??
              QUICK_ACTION_GROUPS[0]
            ).actions.map((action) => (
              <button
                key={action}
                type="button"
                disabled={loading}
                onClick={() => void send(action)}
                className="flex min-h-10 items-start gap-2 rounded-lg border bg-background p-2.5 text-left text-xs leading-relaxed transition-colors hover:border-primary/50 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-orange" />
                <span>{action}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="flex-1 overflow-y-auto py-4 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "flex items-end gap-2",
              m.role === "user" ? "justify-end" : "justify-start",
            )}
          >
            {m.role === "assistant" && (
              <EllaAvatar size={30} alt="" ringClassName="ring-1 ring-border" />
            )}
            <div
              className={cn(
                "max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                m.role === "user"
                  ? "bg-brand-blue text-white rounded-br-sm whitespace-pre-wrap break-words"
                  : "bg-muted text-foreground rounded-bl-sm",
              )}
            >
              {m.role === "assistant" ? (
                <>
                  <div className="prose prose-sm max-w-none prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 prose-headings:mt-2 prose-headings:mb-1 prose-table:my-2">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </div>
                  {m.tools && m.tools.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {m.tools.map((t, i) => (
                        <ToolChip key={i} t={t} />
                      ))}
                    </div>
                  )}
                  {m.pending && m.pending.length > 0 && (
                    <div className="mt-2 space-y-2">
                      {m.pending.map((pending, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-primary/40 bg-background/70 p-2.5 text-xs"
                        >
                          <p className="font-semibold">Confirmar execução (Admin Plus)</p>
                          <p className="mt-0.5">{pending.summary}</p>
                          {m.pendingState === "waiting" ? (
                            <div className="mt-2 flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={executing}
                                onClick={() => void confirmPending(m.id, pending)}
                                className="gap-1"
                              >
                                <Check className="h-3.5 w-3.5" /> Confirmar e executar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={executing}
                                onClick={() => cancelPending(m.id)}
                              >
                                Cancelar
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-1 text-muted-foreground">
                              {m.pendingState === "done"
                                ? "Executado."
                                : "Cancelado — nada foi salvo."}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {m.undo && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={executing}
                      onClick={() => void undoAction(m.id, m.undo!)}
                      className="mt-2 gap-1"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> {m.undo.label}
                    </Button>
                  )}
                </>
              ) : (
                <>
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {m.attachments.map((a, i) =>
                        a.previewUrl ? (
                          <img
                            key={i}
                            src={a.previewUrl}
                            alt={a.name}
                            className="h-16 w-16 rounded-md object-cover ring-1 ring-white/40"
                          />
                        ) : (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-1 text-xs"
                          >
                            {iconFor(a.mimeType)}
                            <span className="max-w-[10rem] truncate">{a.name}</span>
                          </span>
                        ),
                      )}
                    </div>
                  )}
                  {m.content}
                </>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-muted rounded-2xl rounded-bl-sm px-4 py-2.5 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Trabalhando…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2 pt-2 border-t">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((a, i) => (
              <div
                key={i}
                className="group relative flex items-center gap-1.5 rounded-lg border bg-muted/50 px-2 py-1 text-xs"
              >
                {a.previewUrl ? (
                  <img src={a.previewUrl} alt={a.name} className="h-8 w-8 rounded object-cover" />
                ) : (
                  iconFor(a.mimeType)
                )}
                <span className="max-w-[10rem] truncate">{a.name}</span>
                <button
                  type="button"
                  onClick={() => removeAttachment(i)}
                  className="ml-1 rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  aria-label="Remover"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,audio/*,video/*,application/pdf,.pdf,.mp3,.mp4,.wav,.webm,.png,.jpg,.jpeg"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            size="icon"
            variant="outline"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            className="h-11 w-11 shrink-0"
            aria-label="Anexar arquivo"
            title="Anexar arquivo"
          >
            <Paperclip className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={recording ? "destructive" : "outline"}
            disabled={loading}
            onClick={recording ? stopRecording : startRecording}
            className="h-11 w-11 shrink-0"
            aria-label={recording ? "Parar gravação" : "Gravar áudio"}
            title={recording ? "Parar gravação" : "Gravar áudio"}
          >
            {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </Button>
          {isAdmin && (
            <Button
              type="button"
              size="icon"
              variant={listening ? "destructive" : "outline"}
              disabled={loading}
              onClick={listening ? () => recognitionRef.current?.stop() : startListening}
              className="h-11 w-11 shrink-0"
              aria-label="Falar comando por voz"
              title="Falar comando por voz (reconhecimento do navegador, pt-BR)"
            >
              {listening ? <Square className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
          )}
          <Textarea
            ref={inputRef}
            aria-label="Mensagem para o assistente"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder={
              recording
                ? "Gravando… toque no quadrado para parar."
                : "Fale, escreva ou anexe arquivos…"
            }
            rows={1}
            disabled={loading}
            className="order-first min-h-[44px] max-h-40 w-full min-w-0 flex-1 resize-none basis-full text-base sm:order-none sm:basis-auto"
          />
          <Button
            type="submit"
            size="icon"
            disabled={loading || (!input.trim() && attachments.length === 0)}
            className="h-11 w-11 shrink-0 bg-brand-yellow hover:bg-brand-yellow/90 text-brand-blue"
            aria-label="Enviar mensagem para o assistente"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
      </form>
    </div>
  );
}
