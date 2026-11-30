-- Repair the permanent user deletion RPC's cleanup targets.
-- The previous function referenced columns that do not exist on
-- production_updates or quotes, and consulted profiles.role even though
-- application authorization is sourced from public.user_roles.
CREATE OR REPLACE FUNCTION public.delete_user_account(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_admin_count integer := 0;
  v_user_email text;
  v_is_target_admin boolean := false;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Apenas administradores podem excluir usuários.'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Por segurança, você não pode excluir a sua própria conta.'
      USING ERRCODE = '42501';
  END IF;

  SELECT email INTO v_user_email FROM auth.users WHERE id = p_user_id;
  IF v_user_email IS NULL THEN
    SELECT email INTO v_user_email FROM public.profiles WHERE id = p_user_id;
  END IF;

  IF v_user_email IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = p_user_id
      AND role = 'administrador'::public.app_role
  ) INTO v_is_target_admin;

  IF v_is_target_admin THEN
    SELECT count(DISTINCT user_id)::integer
      INTO v_admin_count
      FROM public.user_roles
     WHERE role = 'administrador'::public.app_role;

    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'Não é permitido excluir o único administrador ativo do sistema.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'production_updates'
  ) THEN
    UPDATE public.production_updates SET author_id = NULL WHERE author_id = p_user_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'orders'
  ) THEN
    UPDATE public.orders SET attendant_id = NULL WHERE attendant_id = p_user_id;
    UPDATE public.orders SET created_by = NULL WHERE created_by = p_user_id;
    UPDATE public.orders SET assigned_to = NULL WHERE assigned_to = p_user_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'quotes'
  ) THEN
    UPDATE public.quotes SET created_by = NULL WHERE created_by = p_user_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'clients'
  ) THEN
    UPDATE public.clients SET created_by = NULL WHERE created_by = p_user_id;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = p_user_id;
  DELETE FROM public.profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'email', v_user_email,
    'message', 'Usuário ' || v_user_email || ' foi excluído com sucesso.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_account(uuid) TO authenticated, service_role;
