-- Aplikasi Android siswa & orang tua (mobile/docs/RANCANGAN.md §6).
--
-- Menambah tiga tabel inti (milik main):
--   u_mobile_sessions       sesi login aplikasi 90 hari yang bisa dicabut
--   u_mobile_devices        token push Expo per perangkat, terikat ke sesi
--   u_mobile_notifications  inbox notifikasi per user (idempoten per ref_key)
-- dan trigger yang mencabut semua sesi + token push user saat kata sandinya
-- diganti atau akunnya dinonaktifkan, dari halaman mana pun perubahan itu dibuat.
--
-- Selama patch ini belum dijalankan, GET /api/mobile/app-info menjawab
-- mobile.enabled = false sehingga aplikasi menolak sekolah ini dengan pesan jelas.
--
-- Idempoten (aman dijalankan ulang), satu transaksi. Butuh PostgreSQL 13+
-- (gen_random_uuid bawaan).
--
-- Jalankan: psql "$DATABASE_URL" -f database/patches/20261201_mobile_app.sql

BEGIN;

CREATE TABLE IF NOT EXISTS public.u_mobile_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       INT NOT NULL REFERENCES public.u_users(id) ON DELETE CASCADE,
  device_name   TEXT,
  app_version   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_u_mobile_sessions_user
  ON public.u_mobile_sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.u_mobile_devices (
  id               BIGSERIAL PRIMARY KEY,
  user_id          INT NOT NULL REFERENCES public.u_users(id) ON DELETE CASCADE,
  session_id       UUID REFERENCES public.u_mobile_sessions(id) ON DELETE SET NULL,
  expo_push_token  TEXT NOT NULL UNIQUE,
  platform         TEXT NOT NULL DEFAULT 'android',
  app_version      TEXT,
  device_name      TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_u_mobile_devices_user
  ON public.u_mobile_devices(user_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_u_mobile_devices_session
  ON public.u_mobile_devices(session_id);

CREATE TABLE IF NOT EXISTS public.u_mobile_notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES public.u_users(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  ref_key     TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at     TIMESTAMPTZ,
  UNIQUE (user_id, category, ref_key)
);
CREATE INDEX IF NOT EXISTS idx_u_mobile_notifications_user
  ON public.u_mobile_notifications(user_id, created_at DESC);

-- Ganti kata sandi / nonaktifkan akun -> cabut semua sesi aplikasi user itu.
CREATE OR REPLACE FUNCTION public.u_mobile_revoke_on_user_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.password IS DISTINCT FROM OLD.password
     OR (NEW.is_active = FALSE AND OLD.is_active IS DISTINCT FROM FALSE) THEN
    UPDATE public.u_mobile_sessions
       SET revoked_at = NOW()
     WHERE user_id = NEW.id AND revoked_at IS NULL;
    UPDATE public.u_mobile_devices
       SET is_active = FALSE
     WHERE user_id = NEW.id AND is_active;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_u_users_mobile_revoke ON public.u_users;
CREATE TRIGGER trg_u_users_mobile_revoke
  AFTER UPDATE OF password, is_active ON public.u_users
  FOR EACH ROW
  EXECUTE FUNCTION public.u_mobile_revoke_on_user_change();

COMMIT;
