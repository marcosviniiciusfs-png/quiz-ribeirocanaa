CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  meta_event_id TEXT NOT NULL UNIQUE,
  lead_name TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  whatsapp_digits TEXT NOT NULL,
  interest TEXT,
  has_down_payment TEXT,
  down_payment_value REAL,
  requested_credit_value REAL,
  requested_credit_range TEXT,
  source_url TEXT,
  landing_domain TEXT,
  user_agent TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  fbclid TEXT,
  fbp TEXT,
  fbc TEXT,
  raw_answers TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  webhook_sent INTEGER NOT NULL DEFAULT 0,
  webhook_status INTEGER,
  webhook_error TEXT
);

CREATE INDEX IF NOT EXISTS leads_created_at_idx ON leads(created_at DESC);
CREATE INDEX IF NOT EXISTS leads_whatsapp_digits_idx ON leads(whatsapp_digits);
CREATE INDEX IF NOT EXISTS leads_interest_idx ON leads(interest);
