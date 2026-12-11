-- Refunds: whole order or part (single tickets, some of a kit line), and plain-text copies of every
-- email. docs/plans/club-shop.md "Refunds".
-- * shop_order_items: line_no (the order lines were sold in), refunded_quantity;
-- * shop_orders.refunded_pence; shop_refunds records each refund (amount, postage, what, who, when);
-- * shop_refund (inside), admin_refund_items (part), admin_refund_order (whatever is left);
-- * shop_receipts: kind ('receipt' or 'refund') and text_body (the plain-text copy, sent with the HTML).

-- Order lines ------------------------------------------------------------------------------------------

alter table public.shop_order_items
  add column line_no bigint generated always as identity,
  add column refunded_quantity integer not null default 0;
alter table public.shop_order_items
  add constraint shop_order_items_refunded_quantity check (refunded_quantity >= 0 and refunded_quantity <= quantity);

alter table public.shop_orders add column refunded_pence integer not null default 0;
alter table public.shop_orders
  add constraint shop_orders_refunded_pence check (refunded_pence >= 0 and refunded_pence <= total_pence);

-- Orders refunded before this change were refunded in full.
update public.shop_order_items i set refunded_quantity = i.quantity
  from public.shop_orders o where o.id = i.order_id and o.status = 'refunded';
update public.shop_orders set refunded_pence = total_pence where status = 'refunded';

create table public.shop_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.shop_orders (id) on delete cascade,
  amount_pence integer not null check (amount_pence > 0),
  postage_pence integer not null default 0 check (postage_pence >= 0),
  -- What was refunded: [{item_id, quantity, amount_pence, product_name, variant_label, attendee_name, child_name}]
  items jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index shop_refunds_order on public.shop_refunds (order_id);

insert into public.shop_refunds (order_id, amount_pence, postage_pence, created_at)
  select id, total_pence, postage_pence, updated_at from public.shop_orders where status = 'refunded' and total_pence > 0;

alter table public.shop_refunds enable row level security;
revoke all on public.shop_refunds from anon, authenticated;
grant select on public.shop_refunds to authenticated;
create policy "Admins see refunds" on public.shop_refunds for select to authenticated using (public.is_club_admin());

-- Emails: a kind, and the plain-text copy ---------------------------------------------------------------

alter table public.shop_receipts
  add column kind text not null default 'receipt' check (kind in ('receipt', 'refund')),
  add column text_body text;
grant select (kind) on public.shop_receipts to authenticated;

-- The label of a line in messages and emails: "Gala Dinner (Adult) – Ann".
create function public.shop_line_label(i public.shop_order_items)
returns text
language sql
immutable
set search_path = ''
as $$ select i.product_name || ' (' || i.variant_label || ')' || coalesce(' – ' || i.attendee_name, '') || coalesce(' – ' || i.child_name, '') $$;

create or replace function public.shop_receipt_html(p_order_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
  i public.shop_order_items;
  v_rows text := '';
  v_has_kit boolean := false;
  v_has_tickets boolean := false;
  v_contact text;
  v_note text;
  v_refunded text;
  e text;
begin
  select * into o from public.shop_orders where id = p_order_id;
  select contact_email into v_contact from public.shop_settings;
  for i in select * from public.shop_order_items where order_id = p_order_id order by line_no loop
    v_has_kit := v_has_kit or i.kind = 'item';
    v_has_tickets := v_has_tickets or i.kind = 'ticket';
    v_refunded := case when i.refunded_quantity = 0 then ''
                       when i.refunded_quantity = i.quantity then ' <em>(refunded)</em>'
                       else format(' <em>(%s refunded)</em>', i.refunded_quantity) end;
    v_rows := v_rows || format('<tr><td>%s (%s)%s%s%s%s</td><td>%s</td><td style="text-align:right">%s</td></tr>',
      public.html_escape(i.product_name), public.html_escape(i.variant_label),
      coalesce(' – ' || public.html_escape(i.attendee_name), ''),
      coalesce(' – ' || public.html_escape(i.child_name) || ', ' || public.html_escape(i.child_age_group), ''),
      v_refunded,
      coalesce('<br><small>Dietary: ' || public.html_escape(i.dietary) || '</small>', ''),
      i.quantity, public.format_pence(i.unit_pence * i.quantity));
  end loop;
  v_note := concat_ws(' ',
    case when v_has_kit and o.delivery = 'collect' then 'Collect your kit at the club: we''ll email you when it''s ready.'
         when v_has_kit then 'We''ll post your kit to you.' end,
    case when v_has_tickets then 'Your tickets and entries are confirmed: this email is your ticket, show it at the door.' end);
  e := public.html_escape(v_contact);
  return format(
    '<h2>Thank you, %s</h2><p>Order <strong>SP-%s</strong>, %s.</p>'
    '<table cellpadding="6"><tr><th align="left">Item</th><th>Qty</th><th align="right">Price</th></tr>%s'
    '%s<tr><td colspan="2"><strong>Total paid</strong></td><td style="text-align:right"><strong>%s</strong></td></tr>%s</table>'
    '<p>%s</p><p>Card ending %s. Questions? Email <a href="mailto:%s">%s</a> and quote SP-%s.</p><p>St Patrick''s GAC Lisburn (Naomh Pádraig)</p>',
    public.html_escape(o.full_name), o.number, to_char(o.created_at at time zone 'Europe/London', 'DD Mon YYYY'), v_rows,
    case when o.postage_pence > 0 then format('<tr><td colspan="2">Postage</td><td style="text-align:right">%s</td></tr>', public.format_pence(o.postage_pence)) else '' end,
    public.format_pence(o.total_pence),
    case when o.refunded_pence > 0 then format('<tr><td colspan="2">Refunded</td><td style="text-align:right">%s</td></tr>', public.format_pence(o.refunded_pence)) else '' end,
    v_note, coalesce(public.html_escape(o.card_last4), ''), e, e, o.number);
end;
$$;

-- The plain-text copy of the receipt: the same words, no formatting.
create function public.shop_receipt_text(p_order_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
  i public.shop_order_items;
  v_rows text := '';
  v_has_kit boolean := false;
  v_has_tickets boolean := false;
  v_contact text;
  nl constant text := E'\n';
begin
  select * into o from public.shop_orders where id = p_order_id;
  select contact_email into v_contact from public.shop_settings;
  for i in select * from public.shop_order_items where order_id = p_order_id order by line_no loop
    v_has_kit := v_has_kit or i.kind = 'item';
    v_has_tickets := v_has_tickets or i.kind = 'ticket';
    v_rows := v_rows || public.shop_line_label(i) || coalesce(', ' || i.child_age_group, '')
      || case when i.refunded_quantity = 0 then '' when i.refunded_quantity = i.quantity then ' (refunded)' else format(' (%s refunded)', i.refunded_quantity) end || nl
      || coalesce('  Dietary: ' || i.dietary || nl, '')
      || format('  %s × %s = %s', i.quantity, public.format_pence(i.unit_pence), public.format_pence(i.unit_pence * i.quantity)) || nl || nl;
  end loop;
  return concat(
    'Thank you, ', o.full_name, nl, nl,
    'Order SP-', o.number, ', ', to_char(o.created_at at time zone 'Europe/London', 'DD Mon YYYY'), nl, nl,
    v_rows,
    case when o.postage_pence > 0 then 'Postage: ' || public.format_pence(o.postage_pence) || nl end,
    'Total paid: ', public.format_pence(o.total_pence), nl,
    case when o.refunded_pence > 0 then 'Refunded: ' || public.format_pence(o.refunded_pence) || nl end,
    nl,
    concat_ws(' ',
      case when v_has_kit and o.delivery = 'collect' then 'Collect your kit at the club: we''ll email you when it''s ready.'
           when v_has_kit then 'We''ll post your kit to you.' end,
      case when v_has_tickets then 'Your tickets and entries are confirmed: this email is your ticket, show it at the door.' end), nl, nl,
    'Card ending ', coalesce(o.card_last4, ''), '. Questions? Email ', v_contact, ' and quote SP-', o.number, '.', nl, nl,
    'St Patrick''s GAC Lisburn (Naomh Pádraig)', nl);
end;
$$;

-- Receipts get their plain-text copy as they are queued (before the send trigger, which runs after
-- this one: triggers run in name order).
create function public.shop_receipts_fill_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'receipt' and new.text_body is null then
    new.text_body := public.shop_receipt_text(new.order_id);
  end if;
  return new;
end;
$$;
create trigger shop_receipts_fill_text before insert on public.shop_receipts
  for each row execute function public.shop_receipts_fill_text();

create or replace function public.send_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shop_settings;
begin
  select * into s from public.shop_settings;
  if s.receipt_provider = 'mailpit' and s.receipt_endpoint is not null then
    -- Both copies: mail apps show the formatted one, and fall back to the text.
    new.request_id := net.http_post(
      url := s.receipt_endpoint,
      body := jsonb_strip_nulls(jsonb_build_object(
        'From', jsonb_build_object('Email', s.receipt_from_email, 'Name', s.receipt_from_name),
        'To', jsonb_build_array(jsonb_build_object('Email', new.to_email)),
        'Subject', new.subject,
        'HTML', new.html,
        'Text', new.text_body)),
      headers := '{"Content-Type": "application/json"}'::jsonb);
  end if;
  -- 'resend' (live) is added with the Stripe and live-email step (it takes html and text the same way).
  return new;
end;
$$;

revoke execute on function public.shop_receipt_text(uuid) from public, anon, authenticated;
revoke execute on function public.shop_receipts_fill_text() from public, anon, authenticated;
revoke execute on function public.shop_line_label(public.shop_order_items) from public, anon, authenticated;

-- Refund emails ------------------------------------------------------------------------------------------

create function public.shop_refund_email(p_refund_id uuid, p_text boolean)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.shop_refunds;
  o public.shop_orders;
  x jsonb;
  v_rows text := '';
  v_tickets boolean := false;
  v_left_tickets boolean;
  v_contact text;
  v_tail text;
  e text;
  nl constant text := E'\n';
begin
  select * into r from public.shop_refunds where id = p_refund_id;
  select * into o from public.shop_orders where id = r.order_id;
  select contact_email into v_contact from public.shop_settings;
  for x in select * from jsonb_array_elements(r.items) loop
    v_tickets := v_tickets or x ->> 'kind' = 'ticket';
    v_rows := v_rows || case when p_text
      then concat(x ->> 'label', nl, '  ', x ->> 'quantity', ' × refunded = ', public.format_pence((x ->> 'amount_pence')::integer), nl)
      else format('<tr><td>%s</td><td>%s</td><td style="text-align:right">%s</td></tr>', public.html_escape(x ->> 'label'), x ->> 'quantity', public.format_pence((x ->> 'amount_pence')::integer)) end;
  end loop;
  select exists (select 1 from public.shop_order_items where order_id = o.id and kind = 'ticket' and refunded_quantity < quantity) into v_left_tickets;
  v_tail := concat_ws(' ',
    case when v_tickets then 'The refunded tickets and entries are cancelled.' end,
    case when o.status = 'refunded' then 'There is nothing left on this order.'
         when v_left_tickets then 'Everything else on your order is unchanged, and your other tickets and entries are still confirmed.'
         else 'Everything else on your order is unchanged.' end);
  if p_text then
    return concat(
      'Refund for order SP-', o.number, nl, nl,
      'Hello ', o.full_name, ', we''ve refunded ', public.format_pence(r.amount_pence), ' for your order SP-', o.number,
      ' (', to_char(o.created_at at time zone 'Europe/London', 'DD Mon YYYY'), ').', nl, nl,
      v_rows,
      case when r.postage_pence > 0 then 'Postage: ' || public.format_pence(r.postage_pence) || nl end,
      'Refunded: ', public.format_pence(r.amount_pence), nl, nl,
      'The money goes back to your card ending ', coalesce(o.card_last4, ''), '. It usually shows on your statement within 5–10 working days.', nl, nl,
      v_tail, nl, nl,
      'Questions? Email ', v_contact, ' and quote SP-', o.number, '.', nl, nl,
      'St Patrick''s GAC Lisburn (Naomh Pádraig)', nl);
  end if;
  e := public.html_escape(v_contact);
  return format(
    '<h2>Refund for order SP-%s</h2><p>Hello %s, we''ve refunded <strong>%s</strong> for your order SP-%s (%s).</p>'
    '<table cellpadding="6"><tr><th align="left">Refunded</th><th>Qty</th><th align="right">Amount</th></tr>%s%s'
    '<tr><td colspan="2"><strong>Total refunded</strong></td><td style="text-align:right"><strong>%s</strong></td></tr></table>'
    '<p>The money goes back to your card ending %s. It usually shows on your statement within 5–10 working days.</p>'
    '<p>%s</p><p>Questions? Email <a href="mailto:%s">%s</a> and quote SP-%s.</p><p>St Patrick''s GAC Lisburn (Naomh Pádraig)</p>',
    o.number, public.html_escape(o.full_name), public.format_pence(r.amount_pence), o.number,
    to_char(o.created_at at time zone 'Europe/London', 'DD Mon YYYY'), v_rows,
    case when r.postage_pence > 0 then format('<tr><td colspan="2">Postage</td><td style="text-align:right">%s</td></tr>', public.format_pence(r.postage_pence)) else '' end,
    public.format_pence(r.amount_pence), coalesce(public.html_escape(o.card_last4), ''), v_tail, e, e, o.number);
end;
$$;
revoke execute on function public.shop_refund_email(uuid, boolean) from public, anon, authenticated;

-- Refunding ------------------------------------------------------------------------------------------------

-- The refund itself, for admin_refund_items and admin_refund_order (not callable directly).
-- p_lines: [{item_id, quantity}], or null for everything left. Amounts come from the order.
create function public.shop_refund(p_order_id uuid, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
  x jsonb;
  l record;
  v_amount integer := 0;
  v_postage integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_left integer;
  v_refund_id uuid;
begin
  -- One refund at a time per order: the row lock makes a second one wait, then see the first.
  select * into o from public.shop_orders where id = p_order_id for update;
  if not found then
    raise exception 'That order was not found.';
  end if;
  if o.status = 'refunded' then
    raise exception 'This order was already refunded.';
  end if;

  -- Everything left: the same as asking for every line that still has something to refund.
  if p_lines is null then
    select jsonb_agg(jsonb_build_object('item_id', id, 'quantity', quantity - refunded_quantity) order by line_no)
      into p_lines from public.shop_order_items where order_id = o.id and refunded_quantity < quantity;
    if p_lines is null then
      raise exception 'Choose what to refund.';
    end if;
  else
    if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
      raise exception 'Choose what to refund.';
    end if;
    for x in select * from jsonb_array_elements(p_lines) loop
      if jsonb_typeof(x -> 'quantity') is distinct from 'number'
         or (x ->> 'quantity')::numeric < 1 or (x ->> 'quantity')::numeric > 100000
         or (x ->> 'quantity')::numeric <> trunc((x ->> 'quantity')::numeric) then
        raise exception 'Choose how many to refund (1 or more of each).';
      end if;
      if coalesce(x ->> 'item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'That item is not in this order.';
      end if;
    end loop;
  end if;

  -- The same line asked for twice counts together.
  for l in
    select s.qty, i as i, i.id is null as missing
      from (select (req ->> 'item_id')::uuid as item_id, sum((req ->> 'quantity')::numeric)::integer as qty
              from jsonb_array_elements(p_lines) req group by 1) s
      left join public.shop_order_items i on i.id = s.item_id and i.order_id = o.id
     order by i.line_no nulls first
  loop
    if l.missing then
      raise exception 'That item is not in this order.';
    end if;
    if (l.i).quantity = (l.i).refunded_quantity then
      raise exception 'Already refunded: %', public.shop_line_label(l.i);
    end if;
    if l.qty > (l.i).quantity - (l.i).refunded_quantity then
      raise exception 'Only % left to refund: %', (l.i).quantity - (l.i).refunded_quantity, public.shop_line_label(l.i);
    end if;
    update public.shop_order_items set refunded_quantity = refunded_quantity + l.qty where id = (l.i).id;
    -- Stock and places go back, if the option is still sold.
    update public.shop_variants set stock = stock + l.qty where id = (l.i).variant_id and stock is not null;
    v_amount := v_amount + (l.i).unit_pence * l.qty;
    v_items := v_items || jsonb_build_object('item_id', (l.i).id, 'quantity', l.qty, 'amount_pence', (l.i).unit_pence * l.qty,
      'kind', (l.i).kind, 'label', public.shop_line_label(l.i));
  end loop;

  if v_amount = 0 then
    raise exception 'Choose what to refund.';
  end if;
  -- Nothing left: the postage goes back too, and the order is Refunded.
  select coalesce(sum(quantity - refunded_quantity), 0) into v_left from public.shop_order_items where order_id = o.id;
  if v_left = 0 then
    v_postage := o.postage_pence;
  end if;
  v_amount := v_amount + v_postage;
  if o.refunded_pence + v_amount > o.total_pence then
    raise exception 'That is more than was paid for this order.';
  end if;

  insert into public.shop_refunds (order_id, amount_pence, postage_pence, items, created_by)
    values (o.id, v_amount, v_postage, v_items, (select auth.uid()))
    returning id into v_refund_id;
  update public.shop_orders
     set refunded_pence = refunded_pence + v_amount,
         status = case when v_left = 0 then 'refunded' else status end,
         updated_at = now()
   where id = o.id;
  insert into public.shop_receipts (order_id, to_email, subject, html, text_body, kind)
    values (o.id, o.email, format('Refund for your St Pats order SP-%s', o.number),
            public.shop_refund_email(v_refund_id, false), public.shop_refund_email(v_refund_id, true), 'refund');
  return jsonb_build_object('refund_id', v_refund_id, 'amount_pence', v_amount, 'postage_pence', v_postage, 'fully_refunded', v_left = 0);
end;
$$;
revoke execute on function public.shop_refund(uuid, jsonb) from public, anon, authenticated;

create function public.admin_refund_items(order_id uuid, lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can refund orders' using errcode = '42501';
  end if;
  if lines is null then
    raise exception 'Choose what to refund.';
  end if;
  return public.shop_refund(admin_refund_items.order_id, lines);
end;
$$;
revoke execute on function public.admin_refund_items(uuid, jsonb) from public, anon;
grant execute on function public.admin_refund_items(uuid, jsonb) to authenticated;

-- Refund whole order: whatever is left, and the postage.
create or replace function public.admin_refund_order(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can refund orders' using errcode = '42501';
  end if;
  perform public.shop_refund(admin_refund_order.order_id, null);
end;
$$;

-- Resend: the receipt (not a refund email), rebuilt, while anything is left on the order.
create or replace function public.admin_resend_receipt(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.shop_orders;
begin
  if not public.is_club_admin() then
    raise exception 'Only club admins can resend emails' using errcode = '42501';
  end if;
  select * into o from public.shop_orders where id = admin_resend_receipt.order_id;
  if not found or not exists (select 1 from public.shop_receipts r where r.order_id = o.id and r.kind = 'receipt') then
    raise exception 'No email to resend for that order.';
  end if;
  if o.status = 'refunded' then
    raise exception 'That order was refunded, so there is no receipt to resend.';
  end if;
  insert into public.shop_receipts (order_id, to_email, subject, html)
  values (o.id, o.email, format('Your St Pats order SP-%s', o.number), public.shop_receipt_html(o.id));
end;
$$;
