-- Receipt fixes from the shop audit (docs/PROGRESS.md, Session 6):
-- * text buyers type (names, ticket names, dietary, children) is HTML-escaped in the email;
-- * dietary needs are shown; orders with kit and tickets get both sentences;
-- * the receipt names a club address to contact (shop_settings.contact_email);
-- * receipts are built from the saved order (shop_receipt_html), so Resend sends the current wording;
--   Resend is refused for refunded orders (the email would say "Total paid");
-- * place_order: length limits on what buyers type, and one option split over several lines
--   counts together (20 at most, never more than are left).

alter table public.shop_settings add column contact_email text not null default 'communications.lisburnstpatricks.antrim@gaa.ie';

create function public.html_escape(t text)
returns text
language sql
immutable
strict -- null stays null, so optional parts of the receipt drop out
set search_path = ''
as $$ select replace(replace(replace(replace(replace(t, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;') $$;

create function public.shop_receipt_html(p_order_id uuid)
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
  e text;
begin
  select * into o from public.shop_orders where id = p_order_id;
  select contact_email into v_contact from public.shop_settings;
  for i in select * from public.shop_order_items where order_id = p_order_id order by ctid loop -- the order they were saved in
    v_has_kit := v_has_kit or i.kind = 'item';
    v_has_tickets := v_has_tickets or i.kind = 'ticket';
    v_rows := v_rows || format('<tr><td>%s (%s)%s%s%s</td><td>%s</td><td style="text-align:right">%s</td></tr>',
      public.html_escape(i.product_name), public.html_escape(i.variant_label),
      coalesce(' – ' || public.html_escape(i.attendee_name), ''),
      coalesce(' – ' || public.html_escape(i.child_name) || ', ' || public.html_escape(i.child_age_group), ''),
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
    '%s<tr><td colspan="2"><strong>Total paid</strong></td><td style="text-align:right"><strong>%s</strong></td></tr></table>'
    '<p>%s</p><p>Card ending %s. Questions? Email <a href="mailto:%s">%s</a> and quote SP-%s.</p><p>St Patrick''s GAC Lisburn (Naomh Pádraig)</p>',
    public.html_escape(o.full_name), o.number, to_char(o.created_at at time zone 'Europe/London', 'DD Mon YYYY'), v_rows,
    case when o.postage_pence > 0 then format('<tr><td colspan="2">Postage</td><td style="text-align:right">%s</td></tr>', public.format_pence(o.postage_pence)) else '' end,
    public.format_pence(o.total_pence), v_note, coalesce(public.html_escape(o.card_last4), ''), e, e, o.number);
end;
$$;

revoke execute on function public.shop_receipt_html(uuid) from public, anon, authenticated;

create or replace function public.place_order(items jsonb, buyer jsonb, delivery text, card text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(buyer ->> 'full_name', ''));
  v_email text := lower(btrim(coalesce(buyer ->> 'email', '')));
  v_phone text := nullif(btrim(coalesce(buyer ->> 'phone', '')), '');
  v_card text := regexp_replace(coalesce(card, ''), '\s', '', 'g');
  v_delivery text := case when delivery = 'post' then 'post' else 'collect' end;
  v_item jsonb;
  v_qty integer;
  v_tickets jsonb;
  v_ticket jsonb;
  r record;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal integer := 0;
  v_has_kit boolean := false;
  v_postage integer := 0;
  v_order public.shop_orders;
  v_line jsonb;
begin
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'Your basket is empty.';
  end if;
  if v_name = '' then
    raise exception 'Enter your name.';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' then
    raise exception 'Enter an email address for your receipt.';
  end if;
  if length(v_name) > 120 or length(v_email) > 254 or length(coalesce(v_phone, '')) > 30 then
    raise exception 'Your name, email or mobile is too long.';
  end if;
  if exists (select 1 from jsonb_array_elements(items) x,
                  jsonb_array_elements(case when jsonb_typeof(x -> 'tickets') = 'array' then x -> 'tickets' else '[]'::jsonb end) t
             where length(t ->> 'attendee_name') > 120 or length(t ->> 'child_name') > 120
                or length(t ->> 'dietary') > 300 or length(t ->> 'child_age_group') > 20) then
    raise exception 'A ticket name, child''s name or dietary note is too long.';
  end if;

  for v_item in select * from jsonb_array_elements(items) loop
    v_qty := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_qty < 1 or v_qty > 20 then
      raise exception 'Choose between 1 and 20 of each item.';
    end if;
    select v.id, v.label, v.stock, coalesce(v.price_pence, p.price_pence) as price, p.id as product_id, p.name, p.kind,
           p.active, p.sales_close_at, p.asks_attendee_name, p.asks_dietary, p.asks_child
      into r
      from public.shop_variants v join public.shop_products p on p.id = v.product_id
      where v.id = (v_item ->> 'variant_id')::uuid
      for update of v;
    if not found then
      raise exception 'That item is no longer in the shop.';
    end if;
    if not r.active then
      raise exception 'Not on sale: %', r.name;
    end if;
    if r.sales_close_at is not null and r.sales_close_at < now() then
      raise exception 'Sales have closed: %', r.name;
    end if;
    if r.stock is not null and r.stock = 0 then
      raise exception 'Sold out: % (%)', r.name, r.label;
    end if;
    if r.stock is not null and r.stock < v_qty then
      raise exception 'Only % left: % (%)', r.stock, r.name, r.label;
    end if;

    if r.kind = 'ticket' then
      v_tickets := coalesce(v_item -> 'tickets', '[]'::jsonb);
      if r.asks_attendee_name and (jsonb_array_length(v_tickets) <> v_qty
          or exists (select 1 from jsonb_array_elements(v_tickets) t where btrim(coalesce(t ->> 'attendee_name', '')) = '')) then
        raise exception 'Enter a name for each ticket: %.', r.name;
      end if;
      if r.asks_child and (jsonb_array_length(v_tickets) <> v_qty
          or exists (select 1 from jsonb_array_elements(v_tickets) t
                     where btrim(coalesce(t ->> 'child_name', '')) = '' or btrim(coalesce(t ->> 'child_age_group', '')) = '')) then
        raise exception 'Enter the child''s name and age group for each place: %.', r.name;
      end if;
      -- One line per ticket, with its details.
      for i in 0 .. v_qty - 1 loop
        v_ticket := coalesce(v_tickets -> i, '{}'::jsonb);
        v_lines := v_lines || jsonb_build_object(
          'product_id', r.product_id, 'variant_id', r.id, 'product_name', r.name, 'variant_label', r.label, 'kind', r.kind,
          'unit_pence', r.price, 'quantity', 1,
          'attendee_name', case when r.asks_attendee_name then nullif(btrim(v_ticket ->> 'attendee_name'), '') end,
          'dietary', case when r.asks_dietary then nullif(btrim(v_ticket ->> 'dietary'), '') end,
          'child_name', case when r.asks_child then nullif(btrim(v_ticket ->> 'child_name'), '') end,
          'child_age_group', case when r.asks_child then nullif(btrim(v_ticket ->> 'child_age_group'), '') end);
      end loop;
    else
      v_has_kit := true;
      v_lines := v_lines || jsonb_build_object(
        'product_id', r.product_id, 'variant_id', r.id, 'product_name', r.name, 'variant_label', r.label, 'kind', r.kind,
        'unit_pence', r.price, 'quantity', v_qty);
    end if;
    v_subtotal := v_subtotal + r.price * v_qty;
  end loop;

  -- The same option on several lines counts together: at most 20, and no more than are left.
  for r in select p.name, v.label, v.stock, sum((l ->> 'quantity')::integer) as qty
             from jsonb_array_elements(v_lines) l
             join public.shop_variants v on v.id = (l ->> 'variant_id')::uuid
             join public.shop_products p on p.id = v.product_id
            group by v.id, p.name, v.label, v.stock loop
    if r.qty > 20 then
      raise exception 'Choose between 1 and 20 of each item.';
    end if;
    if r.stock is not null and r.qty > r.stock then
      raise exception 'Only % left: % (%)', r.stock, r.name, r.label;
    end if;
  end loop;

  -- Payment (Stripe test cards while building).
  if v_card = '4000000000000002' then
    raise exception 'Your card was declined.';
  elsif v_card = '4000000000009995' then
    raise exception 'Your card has insufficient funds.';
  elsif v_card <> '4242424242424242' then
    raise exception 'Use a Stripe test card while the shop is being built, such as 4242 4242 4242 4242.';
  end if;

  if v_delivery = 'post' and v_has_kit then
    select postage_pence into v_postage from public.shop_settings;
  end if;

  insert into public.shop_orders (user_id, email, full_name, phone, delivery, postage_pence, total_pence, card_last4)
  values ((select auth.uid()), v_email, v_name, v_phone, v_delivery, v_postage, v_subtotal + v_postage, right(v_card, 4))
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into public.shop_order_items (order_id, product_id, variant_id, product_name, variant_label, kind, unit_pence, quantity,
                                         attendee_name, dietary, child_name, child_age_group)
    values (v_order.id, (v_line ->> 'product_id')::uuid, (v_line ->> 'variant_id')::uuid, v_line ->> 'product_name',
            v_line ->> 'variant_label', v_line ->> 'kind', (v_line ->> 'unit_pence')::integer, (v_line ->> 'quantity')::integer,
            v_line ->> 'attendee_name', v_line ->> 'dietary', v_line ->> 'child_name', v_line ->> 'child_age_group');
    update public.shop_variants set stock = stock - (v_line ->> 'quantity')::integer
      where id = (v_line ->> 'variant_id')::uuid and stock is not null;
  end loop;

  insert into public.shop_receipts (order_id, to_email, subject, html)
  values (v_order.id, v_email, format('Your St Pats order SP-%s', v_order.number), public.shop_receipt_html(v_order.id));

  return jsonb_build_object('id', v_order.id, 'number', v_order.number, 'total_pence', v_order.total_pence);
end;
$$;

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
  if not found or not exists (select 1 from public.shop_receipts r where r.order_id = o.id) then
    raise exception 'No email to resend for that order.';
  end if;
  if o.status = 'refunded' then
    raise exception 'That order was refunded, so there is no receipt to resend.';
  end if;
  insert into public.shop_receipts (order_id, to_email, subject, html)
  values (o.id, o.email, format('Your St Pats order SP-%s', o.number), public.shop_receipt_html(o.id));
end;
$$;
