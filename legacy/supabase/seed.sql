-- managie.ma — demo data (same values as src/client/data.ts)
-- Run after supabase/schema.sql. Safe to run again: rows are replaced.

delete from public.products;
insert into public.products (id, name, sku, category, stock, min_stock, price, supplier) values
  ('p1', 'Huile de table Lesieur 5L', 'LES-5L', 'Épicerie', 18, 24, 89, 'Lesieur Maroc'),
  ('p2', 'Farine Marion 10kg', 'MAR-10K', 'Épicerie', 42, 20, 78, 'Marion Distribution'),
  ('p3', 'Sucre Cosumar 1kg', 'COS-1K', 'Épicerie', 6, 30, 9.5, 'Cosumar'),
  ('p4', 'Thé Sultan 200g', 'SUL-200', 'Boissons', 96, 40, 24, 'Sultan Thé'),
  ('p5', 'Lait Centrale 1L', 'CEN-1L', 'Frais', 34, 48, 8, 'Centrale Danone'),
  ('p6', 'Coca-Cola 1.5L', 'COC-15L', 'Boissons', 120, 60, 11, 'Aïn Saïss'),
  ('p7', 'Eau Sidi Ali 1.5L (x6)', 'SID-6P', 'Boissons', 8, 25, 34, 'Sidi Ali'),
  ('p8', 'Café Dubois 250g', 'DUB-250', 'Épicerie', 27, 20, 46, 'Dubois Café'),
  ('p9', 'Riz Tanit 1kg', 'TAN-1K', 'Épicerie', 65, 30, 14, 'Tanit Distribution'),
  ('p10', 'Lessive Tide 2kg', 'TID-2K', 'Entretien', 12, 18, 32, 'P&G Maroc'),
  ('p11', 'Couscous Dari 1kg', 'DAR-1K', 'Épicerie', 54, 25, 12, 'Dari'),
  ('p12', 'Yaourt Jaouda x8', 'JAO-8P', 'Frais', 4, 15, 19, 'Jaouda');

delete from public.movements;
insert into public.movements (id, product, type, qty, at, "by") values
  ('MV-2041', 'Coca-Cola 1.5L', 'Sortie', 24, 'Aujourd''hui · 10:42', 'Youssef B.'),
  ('MV-2040', 'Farine Marion 10kg', 'Entrée', 30, 'Aujourd''hui · 09:15', 'Nadia E.'),
  ('MV-2039', 'Thé Sultan 200g', 'Sortie', 12, 'Aujourd''hui · 08:51', 'Youssef B.'),
  ('MV-2038', 'Eau Sidi Ali 1.5L (x6)', 'Sortie', 9, 'Hier · 18:20', 'Hamza R.'),
  ('MV-2037', 'Lait Centrale 1L', 'Entrée', 48, 'Hier · 16:04', 'Nadia E.'),
  ('MV-2036', 'Sucre Cosumar 1kg', 'Sortie', 40, 'Hier · 11:37', 'Hamza R.');

delete from public.sales;
insert into public.sales (id, ref, client, items, total, at, status) values
  ('s1', 'V-1042', 'Épicerie Al Baraka', 14, 1840, 'Aujourd''hui · 10:48', 'Payée'),
  ('s2', 'V-1041', 'Café Atlas', 6, 620, 'Aujourd''hui · 09:32', 'Payée'),
  ('s3', 'V-1040', 'Supérette Nour', 22, 3140, 'Hier · 17:10', 'En attente'),
  ('s4', 'V-1039', 'Marché Central', 9, 980, 'Hier · 15:02', 'Payée');
update public.sales set created_at = now() - (id = 's4')::int * interval '1 hour' - (id = 's3')::int * interval '2 hour';

delete from public.invoices;
insert into public.invoices (id, ref, client, total, due, status) values
  ('i1', 'F-2026-118', 'Supérette Nour', 3140, '20 déc. 2026', 'En attente'),
  ('i2', 'F-2026-117', 'Épicerie Al Baraka', 1840, '18 déc. 2026', 'Payée'),
  ('i3', 'F-2026-116', 'Café Atlas', 620, '10 déc. 2026', 'En retard'),
  ('i4', 'F-2026-115', 'Marché Central', 980, '05 déc. 2026', 'Payée');

delete from public.clients;
insert into public.clients (id, name, city, phone, orders, total) values
  ('c1', 'Épicerie Al Baraka', 'Casablanca', '06 61 24 78 90', 24, 18400),
  ('c2', 'Supérette Nour', 'Rabat', '06 12 45 63 21', 18, 12960),
  ('c3', 'Café Atlas', 'Marrakech', '06 77 09 33 12', 11, 7480),
  ('c4', 'Marché Central', 'Fès', '06 55 87 10 44', 9, 5210);

delete from public.suppliers;
insert into public.suppliers (id, name, city, phone, products) values
  ('f1', 'Lesieur Maroc', 'Casablanca', '0522 34 56 78', 3),
  ('f2', 'Centrale Danone', 'Salé', '0537 88 12 30', 2),
  ('f3', 'Cosumar', 'Casablanca', '0522 90 11 22', 1),
  ('f4', 'Sidi Ali', 'Fès', '0535 62 44 09', 1),
  ('f5', 'P&G Maroc', 'Mohammedia', '0523 40 18 55', 1);

delete from public.top_sales;
insert into public.top_sales (name, qty) values
  ('Coca-Cola 1.5L', 312),
  ('Thé Sultan 200g', 248),
  ('Farine Marion 10kg', 196),
  ('Riz Tanit 1kg', 155),
  ('Lait Centrale 1L', 132);
