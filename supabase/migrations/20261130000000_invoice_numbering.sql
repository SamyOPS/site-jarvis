-- Numerotation legale des factures : une serie par emetteur (le collaborateur),
-- chronologique, continue, jamais reutilisee (art. 242 nonies A du CGI).
--
-- Avant : le numero n'etait stocke nulle part (seulement imprime dans le PDF), et chaque
-- chemin le calculait a sa facon — par mois du CRA cote collaborateur, par mois seul cote
-- RH, ce qui reutilisait le meme numero a chaque nouvelle generation.
--
-- Lu par src/lib/invoice-compliance.ts (`allocateInvoiceNumber`). A APPLIQUER AVANT de
-- deployer le code : sans la fonction, la generation de facture echoue.

-- 1. Le numero est desormais conserve avec le document, et unique par emetteur.
alter table public.employee_documents
  add column if not exists invoice_number text;

create unique index if not exists employee_documents_invoice_number_unique
  on public.employee_documents (employee_id, invoice_number)
  where invoice_number is not null;

-- 2. Un compteur par collaborateur. Reserve au serveur : RLS active, aucune regle.
create table if not exists public.invoice_number_counters (
  employee_id uuid primary key references public.profiles (id) on delete cascade,
  last_value integer not null default 0 check (last_value >= 0),
  updated_at timestamptz not null default now()
);

alter table public.invoice_number_counters enable row level security;
revoke all on table public.invoice_number_counters from anon, authenticated;

-- Point de depart : le nombre de factures deja emises par chaque collaborateur (supprimees
-- comprises). La nouvelle serie prolonge l'ancienne au lieu de repartir a 1.
insert into public.invoice_number_counters (employee_id, last_value)
select d.employee_id, count(*)
from public.employee_documents d
join public.document_types t on t.id = d.document_type_id and t.code = 'facture'
group by d.employee_id
on conflict (employee_id) do nothing;

-- 3. Tirage du numero suivant, en une instruction : deux generations simultanees ne
--    peuvent pas obtenir la meme valeur.
create or replace function public.next_invoice_sequence(p_employee_id uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  insert into public.invoice_number_counters as c (employee_id, last_value)
  values (p_employee_id, 1)
  on conflict (employee_id) do update
    set last_value = c.last_value + 1,
        updated_at = now()
  returning c.last_value;
$$;

-- Reservee au serveur (service role), comme les fonctions de dossiers. Les privileges par
-- defaut de Supabase l'ouvrent a anon et authenticated a la creation : on les retire.
revoke all on function public.next_invoice_sequence(uuid) from public, anon, authenticated;
grant execute on function public.next_invoice_sequence(uuid) to service_role;
