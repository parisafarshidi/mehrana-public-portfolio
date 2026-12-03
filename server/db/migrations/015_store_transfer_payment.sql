CREATE TABLE IF NOT EXISTS store_payment_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  bank_name TEXT NOT NULL DEFAULT '',
  card_number TEXT NOT NULL DEFAULT '',
  card_holder TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

INSERT INTO store_payment_settings(id, bank_name, card_number, card_holder, instructions, updated_at)
VALUES (1, '', '', '', '', CURRENT_TIMESTAMP);
