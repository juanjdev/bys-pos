-- Local development seed. The Supabase CLI applies it only on the local stack (`supabase start` /
-- `supabase db reset`). It is not a migration and is never pushed to staging or production.
--
-- Local test credentials (this seed only):
--   Station (SAT) login:   caja@buenasysantas.local    / Caja-Local-2026
--   Administrador login:   admin@buenasysantas.local   / Admin-Local-2026
--   Print agent login:     agente@buenasysantas.local  / Agente-Local-2026
--   Cashier PINs:          Marta (cajera) 1234, Luis (admin) 9999

do $$
declare
  v_location uuid := '01940000-0000-7000-8000-000000000001';
  v_user record;
begin
  insert into public.locations (id, name) values (v_location, 'Buenas y Santas (local)');

  for v_user in
    select * from (values
      ('01940000-0000-7000-8000-000000000101'::uuid, 'caja@buenasysantas.local', 'Caja-Local-2026', 'station', 'Caja'),
      ('01940000-0000-7000-8000-000000000102'::uuid, 'admin@buenasysantas.local', 'Admin-Local-2026', 'admin', 'Ana'),
      ('01940000-0000-7000-8000-000000000103'::uuid, 'agente@buenasysantas.local', 'Agente-Local-2026', 'print_agent', 'Agente de impresión')
    ) as u (id, email, password, role, display_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000', v_user.id, 'authenticated', 'authenticated', v_user.email,
      extensions.crypt(v_user.password, extensions.gen_salt('bf')), now(),
      '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
      '', '', '', ''
    );

    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_user.id::text, v_user.id,
            jsonb_build_object('sub', v_user.id::text, 'email', v_user.email, 'email_verified', true),
            'email', now(), now(), now());

    insert into public.members (user_id, location_id, role, display_name)
    values (v_user.id, v_location, v_user.role, v_user.display_name);
  end loop;

  insert into public.cashiers (id, location_id, name, role, pin_hash) values
    ('01940000-0000-7000-8000-000000000201', v_location, 'Marta', 'cashier', extensions.crypt('1234', extensions.gen_salt('bf'))),
    ('01940000-0000-7000-8000-000000000202', v_location, 'Luis', 'admin', extensions.crypt('9999', extensions.gen_salt('bf')));

  -- The restaurant's menu. Prices are examples matching the design screens; Bebidas are placeholders.
  insert into public.categories (id, location_id, name, sort_order) values
    ('01940000-0000-7000-8000-000000000301', v_location, 'Hamburguesas', 1),
    ('01940000-0000-7000-8000-000000000302', v_location, 'Empanadas', 2),
    ('01940000-0000-7000-8000-000000000303', v_location, 'Perros', 3),
    ('01940000-0000-7000-8000-000000000304', v_location, 'Arepas y más', 4),
    ('01940000-0000-7000-8000-000000000305', v_location, 'Bebidas', 5);

  insert into public.products (id, location_id, category_id, name, price) values
    ('01940000-0000-7000-8000-000000000401', v_location, '01940000-0000-7000-8000-000000000301', 'Hamburguesa sencilla', 14000),
    ('01940000-0000-7000-8000-000000000402', v_location, '01940000-0000-7000-8000-000000000301', 'Hamburguesa mixta', 17000),
    ('01940000-0000-7000-8000-000000000403', v_location, '01940000-0000-7000-8000-000000000301', 'Hamburguesa doble carne', 20000),
    ('01940000-0000-7000-8000-000000000404', v_location, '01940000-0000-7000-8000-000000000301', 'Mixta doble carne', 23000),
    ('01940000-0000-7000-8000-000000000405', v_location, '01940000-0000-7000-8000-000000000301', 'Hamburguesa de pollo', 16000),
    ('01940000-0000-7000-8000-000000000406', v_location, '01940000-0000-7000-8000-000000000302', 'Empanada carne con arroz', 3500),
    ('01940000-0000-7000-8000-000000000407', v_location, '01940000-0000-7000-8000-000000000302', 'Empanada pipián', 3500),
    ('01940000-0000-7000-8000-000000000408', v_location, '01940000-0000-7000-8000-000000000302', 'Empanada hawaiana', 3500),
    ('01940000-0000-7000-8000-000000000409', v_location, '01940000-0000-7000-8000-000000000302', 'Empanada pollo con champiñones', 4000),
    ('01940000-0000-7000-8000-000000000410', v_location, '01940000-0000-7000-8000-000000000302', 'Empanada ranchera', 3500),
    ('01940000-0000-7000-8000-000000000411', v_location, '01940000-0000-7000-8000-000000000303', 'Perro sencillo', 9000),
    ('01940000-0000-7000-8000-000000000412', v_location, '01940000-0000-7000-8000-000000000303', 'Perro especial', 12000),
    ('01940000-0000-7000-8000-000000000413', v_location, '01940000-0000-7000-8000-000000000304', 'Arepa de queso', 5000),
    ('01940000-0000-7000-8000-000000000414', v_location, '01940000-0000-7000-8000-000000000304', 'Palitos de queso con bocadillo', 6000),
    ('01940000-0000-7000-8000-000000000415', v_location, '01940000-0000-7000-8000-000000000305', 'Gaseosa personal', 3500),
    ('01940000-0000-7000-8000-000000000416', v_location, '01940000-0000-7000-8000-000000000305', 'Gaseosa litro y medio', 7000),
    ('01940000-0000-7000-8000-000000000417', v_location, '01940000-0000-7000-8000-000000000305', 'Agua', 3000);

  -- Removable ingredients are free "Sin ..." modifiers; "Con papas" is the paid extra.
  insert into public.modifiers (id, location_id, name, price_delta) values
    ('01940000-0000-7000-8000-000000000501', v_location, 'Con papas', 4000),
    ('01940000-0000-7000-8000-000000000502', v_location, 'Sin lechuga', 0),
    ('01940000-0000-7000-8000-000000000503', v_location, 'Sin tomate', 0),
    ('01940000-0000-7000-8000-000000000504', v_location, 'Sin cebolla', 0),
    ('01940000-0000-7000-8000-000000000505', v_location, 'Sin salsas', 0),
    ('01940000-0000-7000-8000-000000000506', v_location, 'Sin queso', 0),
    ('01940000-0000-7000-8000-000000000507', v_location, 'Sin papita de perro', 0),
    ('01940000-0000-7000-8000-000000000508', v_location, 'Sin huevo de codorniz', 0);

  insert into public.product_modifiers (product_id, modifier_id, location_id)
  select p.id, m.id, v_location
    from public.products p
    join public.modifiers m on m.location_id = v_location
   where p.location_id = v_location
     and (
       (p.category_id = '01940000-0000-7000-8000-000000000301'
          and m.name in ('Con papas', 'Sin lechuga', 'Sin tomate', 'Sin cebolla', 'Sin salsas'))
       or (p.category_id = '01940000-0000-7000-8000-000000000303'
          and m.name in ('Con papas', 'Sin queso', 'Sin salsas', 'Sin papita de perro', 'Sin huevo de codorniz'))
     );
end;
$$;
