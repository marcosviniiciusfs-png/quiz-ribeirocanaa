ALTER TABLE leads ADD COLUMN meta_conversion_sent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN meta_conversion_status INTEGER;
ALTER TABLE leads ADD COLUMN meta_conversion_response TEXT;
ALTER TABLE leads ADD COLUMN meta_conversion_error TEXT;
