-- Per-client switch for automatic come-back texts (自動回訪提醒). OFF for everyone until staff turn it on.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS recall_sms_enabled BOOLEAN NOT NULL DEFAULT FALSE;
NOTIFY pgrst, 'reload schema';
