export const isValidTelegramChatId = (chatId) => {
  const value = String(chatId || "").trim();
  if (!value) return false;
  return /^-?\d{5,20}$/.test(value);
};

// Wali dicari dari siswa saja, tanpa menyaring u_parent_students.homebase_id:
// siswa sudah dipastikan milik homebase mesin tap, dan homebase_id di tabel
// relasi bisa berbeda (diisi homebase admin saat relasi dibuat). Chat Telegram
// diambil dari baris u_parents mana pun milik akun itu.
// parent_homebase_ids = semua satuan anak-anaknya, dipakai untuk mencoba bot
// satuan lain bila orang tua mengikat chat lewat bot sekolah kakak/adiknya.
const STUDENT_GUARDIAN_CHAT_SQL = `
  WITH parents AS (
    SELECT DISTINCT ps.parent_user_id
    FROM public.u_parent_students ps
    WHERE ps.student_id = $1
  ),
  parent_chats AS (
    SELECT
      pr.parent_user_id,
      pu.full_name,
      (
        SELECT MAX(NULLIF(TRIM(p.telegram_chat_id), ''))
        FROM public.u_parents p
        WHERE p.user_id = pr.parent_user_id
      ) AS chat_id,
      (
        SELECT ARRAY_AGG(DISTINCT COALESCE(s.homebase_id, ps2.homebase_id))
        FROM public.u_parent_students ps2
        LEFT JOIN public.u_students s ON s.user_id = ps2.student_id
        WHERE ps2.parent_user_id = pr.parent_user_id
          AND COALESCE(s.homebase_id, ps2.homebase_id) IS NOT NULL
      ) AS parent_homebase_ids
    FROM parents pr
    JOIN public.u_users pu
      ON pu.id = pr.parent_user_id
     AND pu.is_active = true
  )
  SELECT
    recipient_user_id,
    recipient_name,
    chat_id,
    parent_homebase_ids
  FROM (
    SELECT
      pc.parent_user_id AS recipient_user_id,
      pc.full_name AS recipient_name,
      pc.chat_id,
      pc.parent_homebase_ids,
      0 AS priority
    FROM parent_chats pc

    UNION ALL

    SELECT
      t.user_id AS recipient_user_id,
      tu.full_name AS recipient_name,
      pc.chat_id,
      pc.parent_homebase_ids,
      1 AS priority
    FROM parent_chats pc
    JOIN public.u_teachers t
      ON t.homebase_id = $2
     AND NULLIF(TRIM(t.telegram_chat_id), '') = pc.chat_id
    JOIN public.u_users tu
      ON tu.id = t.user_id
     AND tu.is_active = true
    WHERE pc.chat_id IS NOT NULL
  ) guardians
  WHERE NULLIF(TRIM(chat_id), '') IS NOT NULL
  ORDER BY priority, recipient_user_id
`;

export const listStudentGuardianTelegramChats = async (
  executor,
  { homebaseId, studentId },
) => {
  const result = await executor.query(STUDENT_GUARDIAN_CHAT_SQL, [
    studentId,
    homebaseId,
  ]);

  const unique = new Map();
  for (const row of result.rows) {
    const chatId = String(row.chat_id || "").trim();
    if (!chatId || unique.has(chatId)) continue;
    unique.set(chatId, {
      recipient_user_id: Number(row.recipient_user_id),
      recipient_name: row.recipient_name,
      chat_id: chatId,
      homebase_ids: (row.parent_homebase_ids || [])
        .map(Number)
        .filter((id) => Number.isFinite(id) && id > 0),
    });
  }

  return Array.from(unique.values());
};
