-- North Pole's first development/demo database. Prices are placeholders until
-- a coordinator replaces them with verified provider prices in the catalog.
-- SQLite/D1 form: booleans are 1/0 and timestamps are ISO UTC strings.
INSERT OR IGNORE INTO app_settings
  (id, payment_mode, min_balance, max_balance, bank_transfer_enabled, bank_holder, bank_iban,
   online_payments_enabled, families_enabled, card_cycles_enabled, card_settles_wallet,
   wallet_topups_enabled, member_name_prompt, terms_required, signup_mode, signup_role,
   signup_prepaid, public_page_enabled, public_products_preview, public_page_indexable,
   stock_limits_enabled, updated_at, updated_by)
VALUES
  (1, 'wallet', '0', '1000', 1, 'North Pole demo', 'DEMO-TRANSFER-REFERENCE',
   0, 0, 1, 0, 1, 'optional', 0, 'closed', 'utenti', 1, 0, 0, 0, 0,
   '2026-12-10T00:00:00.000Z', 'seed');

INSERT OR IGNORE INTO group_identity (id, overrides, setup_completed_at, updated_at, updated_by)
VALUES (1, '{"appName":"North Pole","shortName":"North Pole","orgName":"Mars College","description":"Shared food ordering, shopping and distribution for Mars College camps","flylabsSignature":false}', '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z', 'seed');

INSERT OR IGNORE INTO members
  (member_id, full_name, email, role, orders_referent, active, pays_offline,
   camp_headcount, costco_membership, created_at, updated_at)
VALUES
  ('camp-demo-admin', 'Demo camp', 'demo.admin@example.com', 'admin', 1, 1, 0,
   25, 0, '2026-12-10T00:00:00.000Z', '2026-12-10T00:00:00.000Z');

INSERT OR IGNORE INTO suppliers (supplier_id, name, active, created_at) VALUES
  ('sup_costco', 'Costco', 1, '2026-12-10T00:00:00.000Z'),
  ('sup_winco', 'WinCo', 1, '2026-12-10T00:00:00.000Z'),
  ('sup_tempakh', 'Tempakh Farm', 1, '2026-12-10T00:00:00.000Z');

INSERT OR IGNORE INTO supplier_products
  (catalog_product_id, supplier_id, name, format, unit, unit_price, category, active, created_at,
   actual_store, storage_class, nutrition_category, allergen_tags, dietary_tags,
   package_quantity, package_unit, purchase_unit, price_source)
VALUES
  ('cp_rice_costco', 'sup_costco', 'Jasmine rice', '25 lb bag', 'lb', '24.99', 'pantry', 1, '2026-12-10T00:00:00.000Z', 'costco', 'shelf_stable', 'grains', '[]', '["vegan","gluten_free"]', '25', 'lb', 'bag', 'unverified estimate'),
  ('cp_beans_winco', 'sup_winco', 'Black beans', 'bulk', 'lb', '1.68', 'pantry', 1, '2026-12-10T00:00:00.000Z', 'winco', 'shelf_stable', 'protein', '[]', '["vegan","gluten_free"]', '1', 'lb', 'lb', 'unverified estimate'),
  ('cp_eggs_costco', 'sup_costco', 'Eggs', '5 dozen', 'dozen', '18.99', 'dairy/eggs', 1, '2026-12-10T00:00:00.000Z', 'costco', 'refrigerated', 'protein', '["egg"]', '["vegetarian"]', '5', 'dozen', 'case', 'unverified estimate'),
  ('cp_onions_winco', 'sup_winco', 'Yellow onions', 'bulk', 'lb', '0.89', 'produce', 1, '2026-12-10T00:00:00.000Z', 'winco', 'produce', 'vegetables', '[]', '["vegan","gluten_free"]', '1', 'lb', 'lb', 'unverified estimate'),
  ('cp_greens_tempakh', 'sup_tempakh', 'Seasonal greens', 'case', 'case', '24.00', 'produce', 1, '2026-12-10T00:00:00.000Z', 'tempakh', 'refrigerated', 'vegetables', '[]', '["vegan","gluten_free"]', '1', 'case', 'case', 'unverified estimate');

INSERT OR IGNORE INTO order_cycles
  (cycle_id, title, pickup_date, pickup_end_time, shipping_mode, order_open_at, order_close_at,
   status, access_level, created_at, payment_mode, dates_tentative, pickup_tentative, product_order)
VALUES
  ('cycle-demo-1', 'Week 1', '2026-12-14', '19:00', 'fixed_per_member',
   '2026-12-09T00:00:00.000Z', '2026-12-13T23:59:00.000Z', 'open', 'utenti',
   '2026-12-10T00:00:00.000Z', 'wallet', 1, 1, 'alpha');

INSERT OR IGNORE INTO products
  (product_id, cycle_id, name, format, unit_price, unit, supplier, sort_order, active, supplier_id,
   category, actual_store, storage_class, nutrition_category, allergen_tags, dietary_tags,
   package_quantity, package_unit, purchase_unit, price_source)
VALUES
  ('p-rice', 'cycle-demo-1', 'Jasmine rice', '25 lb bag', '24.99', 'bag', 'Costco', 1, 1, 'sup_costco', 'pantry', 'costco', 'shelf_stable', 'grains', '[]', '["vegan","gluten_free"]', '25', 'lb', 'bag', 'unverified estimate'),
  ('p-beans', 'cycle-demo-1', 'Black beans', 'bulk', '1.68', 'lb', 'WinCo', 2, 1, 'sup_winco', 'pantry', 'winco', 'shelf_stable', 'protein', '[]', '["vegan","gluten_free"]', '1', 'lb', 'lb', 'unverified estimate'),
  ('p-eggs', 'cycle-demo-1', 'Eggs', '5 dozen', '18.99', 'case', 'Costco', 3, 1, 'sup_costco', 'dairy/eggs', 'costco', 'refrigerated', 'protein', '["egg"]', '["vegetarian"]', '5', 'dozen', 'case', 'unverified estimate'),
  ('p-onions', 'cycle-demo-1', 'Yellow onions', 'bulk', '0.89', 'lb', 'WinCo', 4, 1, 'sup_winco', 'produce', 'winco', 'produce', 'vegetables', '[]', '["vegan","gluten_free"]', '1', 'lb', 'lb', 'unverified estimate'),
  ('p-greens', 'cycle-demo-1', 'Seasonal greens', 'case', '24.00', 'case', 'Tempakh Farm', 5, 1, 'sup_tempakh', 'produce', 'tempakh', 'refrigerated', 'vegetables', '[]', '["vegan","gluten_free"]', '1', 'case', 'case', 'unverified estimate');

INSERT OR IGNORE INTO cycle_camp_participation (cycle_id, member_id, opted_in, updated_at)
VALUES ('cycle-demo-1', 'camp-demo-admin', 1, '2026-12-10T00:00:00.000Z');
