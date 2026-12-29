-- Come-back (回訪) settings per dog + the owner's text language.
-- Safe to run more than once. Nothing here sends any text message.
--   bath_weeks / groom_weeks: NULL = not set yet, 0 = not needed (不需要), otherwise every N weeks
ALTER TABLE pets ADD COLUMN IF NOT EXISTS sex TEXT CHECK (sex IN ('male', 'female'));
ALTER TABLE pets ADD COLUMN IF NOT EXISTS bath_weeks SMALLINT CHECK (bath_weeks BETWEEN 0 AND 52);
ALTER TABLE pets ADD COLUMN IF NOT EXISTS groom_weeks SMALLINT CHECK (groom_weeks BETWEEN 0 AND 52);
ALTER TABLE pets ADD COLUMN IF NOT EXISTS recall_paused BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS booking_note TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS sms_language TEXT CHECK (sms_language IN ('en', 'zh-tw', 'zh-cn'));

-- Make the new columns visible to the app right away
NOTIFY pgrst, 'reload schema';
