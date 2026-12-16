import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { errorMessage } from "@/lib/utils";

// `delete_user_account` is not present in the generated Supabase types
// (Database["public"]["Functions"]), so its RPC signature is declared locally.
type DeleteUserAccountRpc = (
  fn: "delete_user_account",
  args: { p_user_id: string },
) => Promise<{ data: unknown; error: { message: string } | null }>;

// Columns used below that are missing from the generated Supabase types:
// production_updates.assigned_to and quotes.attendant_id.
type ProductionUpdateUnlink = TablesUpdate<"production_updates"> & {
  assigned_to?: string | null;
};
type QuoteUnlink = TablesUpdate<"quotes"> & { attendant_id?: string | null };

// Minimal update-builder shape for tables whose unlink columns above are
// missing from the generated types (the runtime builder is unchanged).
interface UnlinkTable<Update, Column extends string> {
  update: (values: Update) => {
    eq: (column: Column, value: string) => PromiseLike<{ error: unknown }>;
  };
}

const DeleteUsersSchema = z.object({
  userIds: z
    .array(z.string().uuid("ID de usuário inválido"))
    .min(1, "Selecione ao menos um usuário"),
});

async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const adminDeleteUsersAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((value: unknown) => DeleteUsersSchema.parse(value))
  .handler(async ({ data, context }) => {
    // 1. Verificar se quem chama tem permissão de administrador
    const { data: roles, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);

    const isAdmin = (roles ?? []).some((r) =>
      ["administrador", "admin", "super_admin"].includes(r.role),
    );

    if (roleError || !isAdmin) {
      throw new Error("Apenas administradores podem excluir usuários.");
    }

    // Filtrar para nunca excluir a si próprio
    const targetIds = data.userIds.filter((id) => id !== context.userId);
    if (targetIds.length === 0) {
      throw new Error("Por segurança, você não pode excluir a sua própria conta.");
    }

    const admin = await getAdmin();
    let deletedCount = 0;
    const errors: string[] = [];

    for (const uid of targetIds) {
      try {
        // 1. Tentar chamar a RPC no banco
        const { data: rpcRes, error: rpcErr } = await (
          admin as unknown as { rpc: DeleteUserAccountRpc }
        ).rpc("delete_user_account", {
          p_user_id: uid,
        });

        if (!rpcErr && rpcRes) {
          deletedCount++;
          continue;
        }

        // 2. Se a RPC não existir ou der erro de função não encontrada, faz a exclusão direta via admin client
        // Desvincular de tabelas relacionadas
        try {
          const productionUpdates = admin.from("production_updates") as unknown as UnlinkTable<
            ProductionUpdateUnlink,
            "author_id" | "assigned_to"
          >;
          await productionUpdates
            .update({ author_id: null, assigned_to: null })
            .eq("author_id", uid);
          await productionUpdates.update({ assigned_to: null }).eq("assigned_to", uid);
        } catch {
          // Best-effort unlink: keep deleting the remaining references.
        }

        try {
          await admin
            .from("orders")
            .update({ attendant_id: null, created_by: null })
            .eq("attendant_id", uid);
          await admin.from("orders").update({ created_by: null }).eq("created_by", uid);
        } catch {
          // Best-effort unlink: keep deleting the remaining references.
        }

        try {
          const quotes = admin.from("quotes") as unknown as UnlinkTable<
            QuoteUnlink,
            "attendant_id" | "created_by"
          >;
          await quotes.update({ attendant_id: null, created_by: null }).eq("attendant_id", uid);
          await quotes.update({ created_by: null }).eq("created_by", uid);
        } catch {
          // Best-effort unlink: keep deleting the remaining references.
        }

        try {
          await admin.from("clients").update({ created_by: null }).eq("created_by", uid);
        } catch {
          // Best-effort unlink: keep deleting the remaining references.
        }

        // Remover de user_roles
        await admin.from("user_roles").delete().eq("user_id", uid);

        // Remover de profiles
        await admin.from("profiles").delete().eq("id", uid);

        // Remover de auth.users via Admin API
        try {
          await admin.auth.admin.deleteUser(uid);
        } catch (authErr) {
          console.warn(`[adminDeleteUsersAccount] auth.admin.deleteUser para ${uid}:`, authErr);
        }

        deletedCount++;
      } catch (err: unknown) {
        console.error(`[adminDeleteUsersAccount] Erro ao excluir usuário ${uid}:`, err);
        errors.push(errorMessage(err) || String(uid));
      }
    }

    return {
      success: true,
      deletedCount,
      errors,
      message: `${deletedCount} usuário(s) excluído(s) com sucesso.`,
    };
  });
