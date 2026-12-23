-- Durcissement des droits d'acces, suite a l'audit du 23/12/2026.
--
-- Rejouable : chaque objet est supprime « if exists » avant d'etre recree, et les fonctions
-- passent par « create or replace » (qui conserve les droits d'execution deja poses).
--
-- 1. L'inscription ne peut plus donner le rang admin.
-- 2. Un compte RH doit etre VERIFIE et AFFECTE au collaborateur pour lire ses documents en
--    base, avec la restriction par type de document — exactement la regle des routes API
--    (src/lib/rh-access.ts). Les anciennes regles ouvraient tout a quiconque portait le role
--    rh dans son profil, y compris un compte auto-declare RH en attente de validation.
-- 3. Le navigateur n'ecrit plus jamais dans profiles ni employee_documents : toutes les
--    ecritures passent par l'API (cle de service, controles d'habilitation).
-- 4. Stockage : lecture RH limitee aux fichiers des documents qu'il peut voir, plus de
--    depot ni de suppression directs, bucket avatars non listable, tailles plafonnees.
-- 5. Messagerie : un compte retrograde ou non verifie ne lit plus rien en base ni en temps reel.
-- 6. Nettoyage : regles mortes ou en double, index en double.


-- ---------------------------------------------------------------------------------------
-- 1. Creation du profil a l'inscription
-- ---------------------------------------------------------------------------------------
-- `raw_user_meta_data` est ecrit par le visiteur lui-meme (signUp, updateUser) : il ne peut
-- servir qu'a choisir parmi les rangs ouverts a l'inscription, la meme liste fermee que
-- api/auth/bootstrap-profile. Avant ce correctif, la liste contenait `admin` : n'importe qui
-- pouvait s'inscrire administrateur avec la cle publique du site.
-- Un profil deja present n'est jamais re-privilegie (meme regle que bootstrap-profile).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_role text;
  v_status text;
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'candidate');

  if v_role not in ('candidate', 'salarie', 'professional', 'rh') then
    v_role := 'candidate';
  end if;

  if v_role in ('salarie', 'professional', 'rh') then
    v_status := 'pending';
  else
    v_status := 'none';
  end if;

  insert into public.profiles (id, email, full_name, role, professional_status, company_name)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data->>'full_name', ''),
    v_role,
    v_status,
    nullif(new.raw_user_meta_data->>'company_name', '')
  )
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    company_name = coalesce(excluded.company_name, public.profiles.company_name);

  return new;
end;
$fn$;


-- ---------------------------------------------------------------------------------------
-- 2. Habilitation RH sur un document
-- ---------------------------------------------------------------------------------------
-- Copie fidele de canRhAccessEmployee (src/lib/rh-access.ts) : RH verifie, et soit ses
-- propres documents, soit un collaborateur qui lui est affecte, dans les types autorises
-- (tableau vide ou nul = tous les types ; type inconnu = pas de controle de type).
create or replace function public.rh_can_access_document(
  p_employee_id uuid,
  p_document_type_id uuid
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $fn$
  select exists (
    select 1
    from public.profiles me
    where me.id = (select auth.uid())
      and me.role = 'rh'
      and me.professional_status = 'verified'
  )
  and (
    p_employee_id = (select auth.uid())
    or exists (
      select 1
      from public.rh_employee_assignments a
      where a.rh_id = (select auth.uid())
        and a.employee_id = p_employee_id
        and (
          p_document_type_id is null
          or coalesce(cardinality(array_remove(a.allowed_document_type_ids, null)), 0) = 0
          or p_document_type_id = any (a.allowed_document_type_ids)
        )
    )
  );
$fn$;

revoke execute on function public.rh_can_access_document(uuid, uuid) from public, anon;
grant execute on function public.rh_can_access_document(uuid, uuid) to authenticated, service_role;


-- ---------------------------------------------------------------------------------------
-- 3a. profiles
-- ---------------------------------------------------------------------------------------
-- Le profil est cree par le declencheur ci-dessus, puis modifie par l'API uniquement
-- (account/profile, account/avatar, admin/users). Les ecritures directes permettaient a un
-- utilisateur de changer son e-mail de notification, son statut d'emploi ou le chemin de sa
-- photo (et donc de faire supprimer celle d'un autre par api/account/avatar).
drop policy if exists insert_own_profile on public.profiles;
drop policy if exists insert_self_profile on public.profiles;
drop policy if exists profile_update_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists rh_update_salaries on public.profiles;
-- Doublon de rh_read_all_salaries, sans l'exigence de compte verifie.
drop policy if exists rh_select_salaries on public.profiles;

revoke insert, update on public.profiles from anon, authenticated;


-- ---------------------------------------------------------------------------------------
-- 3b. employee_documents
-- ---------------------------------------------------------------------------------------
drop policy if exists employee_documents_select on public.employee_documents;
drop policy if exists employee_documents_select_scoped on public.employee_documents;
create policy employee_documents_select_scoped
  on public.employee_documents
  for select
  to authenticated
  using (
    employee_id = (select auth.uid())
    or uploaded_by = (select auth.uid())
    or public.is_admin()
    or public.rh_can_access_document(employee_id, document_type_id)
  );

drop policy if exists employee_documents_insert on public.employee_documents;
drop policy if exists employee_documents_update_rh_admin on public.employee_documents;
drop policy if exists employee_documents_delete on public.employee_documents;

revoke insert, update, delete on public.employee_documents from anon, authenticated;


-- ---------------------------------------------------------------------------------------
-- 3c. document_requests (meme perimetre que les documents)
-- ---------------------------------------------------------------------------------------
drop policy if exists document_requests_select_scoped on public.document_requests;
create policy document_requests_select_scoped
  on public.document_requests
  for select
  to authenticated
  using (
    employee_id = (select auth.uid())
    or requested_by = (select auth.uid())
    or public.is_admin()
    or public.rh_can_access_document(employee_id, document_type_id)
  );


-- ---------------------------------------------------------------------------------------
-- 4. Stockage
-- ---------------------------------------------------------------------------------------
-- Un RH lit un fichier si, et seulement si, il voit la ligne de document qui le designe :
-- la sous-requete est elle-meme soumise a la regle de lecture de employee_documents.
drop policy if exists emp_docs_rh_read_all on storage.objects;
drop policy if exists emp_docs_rh_read_scoped on storage.objects;
create policy emp_docs_rh_read_scoped
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'employee-documents'
    and public.is_rh_verified()
    and exists (
      select 1
      from public.employee_documents d
      where d.storage_bucket = 'employee-documents'
        and d.storage_path = storage.objects.name
    )
  );

-- Depots et suppressions passent par l'API (taille, format, habilitation verifies).
drop policy if exists emp_docs_rh_delete_all on storage.objects;
drop policy if exists emp_docs_salarie_insert_own on storage.objects;
drop policy if exists emp_docs_salarie_delete_own on storage.objects;
-- Bucket pay-slips inutilise (aucun document ne le designe).
drop policy if exists pay_slips_rh_read_all on storage.objects;
drop policy if exists pay_slips_rh_insert_all on storage.objects;
drop policy if exists pay_slips_rh_delete_all on storage.objects;

-- avatars est public : l'URL publique ne demande aucune regle. Celle-ci ne servait qu'a
-- LISTER le bucket, donc a enumerer les identifiants de tous les utilisateurs.
drop policy if exists avatars_read_all on storage.objects;
-- L'envoi passe par api/account/avatar.
drop policy if exists avatars_insert_own on storage.objects;
drop policy if exists avatars_update_own on storage.objects;
drop policy if exists avatars_delete_own on storage.objects;

update storage.buckets
set file_size_limit = 2 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'avatars';

update storage.buckets
set file_size_limit = 10 * 1024 * 1024
where id = 'employee-documents';


-- ---------------------------------------------------------------------------------------
-- 5. Messagerie : compte actif et verifie exige, comme pour l'API
-- ---------------------------------------------------------------------------------------
alter policy conversations_select_participant on public.conversations
  using (public.is_conversation_participant(id) and public.can_join_console_presence());
alter policy conversation_participants_select_participant on public.conversation_participants
  using (public.is_conversation_participant(conversation_id) and public.can_join_console_presence());
alter policy messages_select_participant on public.messages
  using (public.is_conversation_participant(conversation_id) and public.can_join_console_presence());
alter policy games_select_participant on public.games
  using (public.is_conversation_participant(conversation_id) and public.can_join_console_presence());


-- ---------------------------------------------------------------------------------------
-- 6. Nettoyage
-- ---------------------------------------------------------------------------------------
-- Plus aucun formulaire de contact n'ecrit dans cette table : l'insertion anonyme ouverte
-- ne servait qu'a la remplir de spam.
drop policy if exists contact_messages_insert_public on public.contact_messages;
revoke insert on public.contact_messages from anon, authenticated;

-- N'importe quel compte connecte pouvait publier une offre. job_insert_verified_pro reste :
-- professionnel verifie ou admin.
drop policy if exists job_offers_insert_own on public.job_offers;

-- Index strictement identiques a un autre (signales par l'analyseur Supabase).
drop index if exists public.cra_records_employee_period_active_idx;
drop index if exists public.idx_employee_documents_created_at;
drop index if exists public.idx_employee_documents_employee_id;
drop index if exists public.idx_employee_documents_status;
