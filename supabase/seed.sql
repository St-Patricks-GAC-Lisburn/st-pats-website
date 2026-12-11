-- Local development only (runs on `npx supabase db reset`; never on the live project).
-- Receipts go to the local mail viewer, and the shop has example products to try.

update public.shop_settings
set receipt_provider = 'mailpit',
    receipt_endpoint = 'http://supabase_inbucket_st-pats-website:8025/api/v1/send',
    receipt_from_email = 'shop@stpatsgac.example',
    receipt_from_name = 'St Pats Lisburn GAC (local test)';

-- Example products: made up, for trying the shop. Prices and dates are not real.
insert into public.shop_products (slug, name, description, kind, price_pence, event_starts_at, venue, sales_close_at, asks_attendee_name, asks_dietary, asks_child) values
  ('example-club-jersey', 'Club Jersey (example)', 'Blue and sky club jersey with the crest.', 'item', 3420, null, null, null, false, false, false),
  ('example-gala-dinner', 'Gala Dinner 2027 (example)', 'Three-course dinner, music and awards. Tables of 10.', 'ticket', 4500, now() + interval '60 days', 'Example Hotel, Lisburn', now() + interval '50 days', true, true, false),
  ('example-easter-camp', 'Easter Camp 2027 (example)', 'Three mornings of Gaelic football for ages 6 to 12.', 'ticket', 2500, now() + interval '100 days', 'Kirkwoods Road', now() + interval '95 days', false, false, true),
  ('example-last-man-standing', 'Last Man Standing entry (example)', 'Premier League Last Man Standing. Entry per person.', 'ticket', 1000, null, null, now() + interval '20 days', true, false, false)
on conflict (slug) do nothing;

-- Their categories.
insert into public.shop_product_categories (product_id, category_id)
select p.id, c.id from (values ('example-club-jersey', 'kit'), ('example-gala-dinner', 'events'), ('example-easter-camp', 'camps'), ('example-last-man-standing', 'fundraisers')) as x(slug, cat)
join public.shop_products p on p.slug = x.slug join public.shop_categories c on c.slug = x.cat
on conflict do nothing;

insert into public.shop_variants (product_id, label, stock, sort)
select p.id, v.label, v.stock, v.sort
from (values
  ('example-club-jersey', 'Age 9-10', 4, 1), ('example-club-jersey', 'Small', 8, 2), ('example-club-jersey', 'Medium', 10, 3), ('example-club-jersey', 'Large', 0, 4),
  ('example-gala-dinner', 'Adult ticket', 120, 1),
  ('example-easter-camp', 'Camp place', 40, 1),
  ('example-last-man-standing', 'Entry', null, 1)
) as v(slug, label, stock, sort)
join public.shop_products p on p.slug = v.slug
where not exists (select 1 from public.shop_variants x where x.product_id = p.id);
