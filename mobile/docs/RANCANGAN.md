# Rancangan Aplikasi Android EduCore (Siswa & Orang Tua)

Status: **rancangan v1**. Aplikasi: fondasi (Fase 1) dan layar siswa & orang tua ke mock API (Fase 3) selesai; server `main` (Fase 2, langkah 1–7 di §7), `feature/lms` (Fase 4, langkah 8–9), dan push di aplikasi (Fase 5, `src/push/`) sudah di-commit. Ganti kata sandi/nonaktifkan akun mencabut sesi lewat trigger `trg_u_users_mobile_revoke` di `u_users`. Push sungguhan butuh `eas init` (projectId) + development build, lalu diuji ke server staging. Aturan kerja harian ada di [../CLAUDE.md](../CLAUDE.md).

## 1. Ringkasan keputusan

| Hal | Keputusan |
|---|---|
| Teknologi | React Native dengan **Expo SDK 58** (managed + prebuild), JavaScript, `expo-router` |
| Masa login | **90 hari**, bisa dicabut per perangkat (§4.2) |
| Usia pengguna | Siswa termuda **15 tahun** → bukan aplikasi anak (Families Policy tidak berlaku) |
| Notifikasi | Scan RFID datang/pulang **dan** koreksi absensi oleh sekolah |
| Biaya | Semua layanan paket **gratis** (Expo Push, FCM, EAS Build Free); tanpa OTA. Satu-satunya biaya: Play Console US$25 sekali (§9.5) |
| Package id | `id.educore.app` (**final**) |
| Aplikasi | **Satu aplikasi untuk semua sekolah** di Play Store |
| Pilih sekolah | Layar pertama: input **domain sekolah**, lalu aplikasi memakai API yang sudah ada di server sekolah itu |
| Pengguna v1 | **Siswa** dan **orang tua** saja |
| Fitur native v1 | **Notifikasi absensi datang dan pulang** (dari scan RFID gerbang) |
| Koneksi | Selalu online. Tidak ada cache offline atau sinkronisasi |
| Produk yang didukung | Server hasil `product/cbt-db-lms-finance`, `product/cbt-db-lms-finance-tahfiz`, dan `product/cbt-db-lms-tahfiz` (tanpa menu keuangan) |
| Lokasi kode | Repo ini, folder `mobile/`, branch `feature/mobile` |
| Palet | `#1B365D` · `#005A9C` · `#60C1E5` · `#A0E0EF` ([colorhunt](https://colorhunt.co/palette/1b365d005a9c60c1e5a0e0ef)) |

## 2. Gambaran arsitektur

```text
 HP siswa / orang tua                     Server sekolah A (product/cbt-db-lms-finance[-tahfiz])
┌──────────────────────┐   HTTPS + Bearer  ┌───────────────────────────────────────────┐
│ EduCore (Expo RN)    │ ────────────────▶ │ /api/mobile/app-info   (main)             │
│  - domain tersimpan  │                   │ /api/auth/signin|load-user|logout (main)  │
│  - token (SecureStore)│                  │ /api/mobile/devices, /notifications (main)│
│  - Expo push token   │                   │ /api/lms/mobile/home|attendance (lms)     │
└──────────▲───────────┘                   │                                           │
           │ notifikasi                    │ scan RFID ─▶ notifyGatePush (lms)         │
           │                               │   └▶ services/push (main) ─▶ pg-boss job  │
┌──────────┴───────────┐   HTTPS           └──────────────────────┬────────────────────┘
│ FCM (Firebase proyek │ ◀── Expo Push Service (exp.host) ◀────────┘
│ milik pengembang)    │
└──────────────────────┘
```

- Setiap sekolah tetap satu server dengan domain sendiri. Aplikasi tidak punya backend pusat.
- Kredensial FCM disimpan di **EAS (Expo)**, bukan di server sekolah. Server sekolah cukup mengirim ke Expo Push API memakai token perangkat (opsional `EXPO_ACCESS_TOKEN` per server bila "enhanced push security" diaktifkan).
- Pembatasan produk dijaga oleh endpoint `app-info`. Server tanpa domain `lms` menjawab `mobile.enabled: false`, lalu aplikasi menolaknya dengan pesan yang jelas.

## 3. Alur pengguna

### 3.1 Pertama kali dibuka

```text
Splash ─▶ [domain tersimpan?] ──tidak──▶ Layar "Masukkan domain sekolah"
                 │ya                              │ ketik: smaalbayan.sch.id
                 ▼                                ▼
         [token valid?]                 Normalisasi ─▶ GET https://<domain>/api/mobile/app-info
          │ya        │tidak                         │
          ▼          ▼                              ▼
       Beranda     Login  ◀── "Ya, ini sekolah saya" ── Kartu konfirmasi (logo + nama sekolah)
```

Normalisasi domain:
1. `trim`, huruf kecil, buang `https://`/`http://`, path, query, dan `/` di akhir.
2. Selalu pakai `https://`. `http://` dan IP lokal hanya diizinkan di build development.
3. Timeout 10 detik.

Pesan kegagalan (Bahasa Indonesia, dengan langkah berikutnya):

| Kondisi | Pesan |
|---|---|
| Tidak bisa dihubungi / timeout | "Server sekolah tidak bisa dihubungi. Periksa domain dan koneksi internet." |
| Respons bukan EduCore (`app !== "educore"`) | "Domain ini bukan server EduCore. Tanyakan alamat yang benar ke sekolah." |
| `mobile.enabled === false` | "Sekolah ini belum mendukung aplikasi EduCore. Silakan gunakan website sekolah." |
| Versi aplikasi < `min_app_version` | "Perbarui aplikasi EduCore untuk melanjutkan." + tombol ke Play Store |

### 3.2 Login

- Menampilkan logo dan nama sekolah, field **Username** dan **Kata sandi**, serta tautan "Ganti sekolah".
- Request `POST /api/auth/signin` (endpoint login yang sudah dipakai web; tidak ada `/api/auth/login`) dengan header `X-Client: educore-mobile`. Body sama dengan web (`username`, `password`). Respons: `{ message, user, token }`.
- Role yang diterima hanya `student` dan `parent`. Role lain langsung di-logout dengan pesan: "Aplikasi ini untuk siswa dan orang tua. Guru dan staf silakan memakai website sekolah."
- Setelah login: minta izin notifikasi (Android 13+), daftarkan perangkat, lalu buka Beranda.

### 3.3 Navigasi utama (tab bawah)

| Tab | Siswa | Orang tua |
|---|---|---|
| **Beranda** | Kartu identitas (nama, kelas, NIS), absensi hari ini, ujian berlangsung/mendatang, jadwal hari ini, ringkasan kehadiran bulan ini + kartu tabungan, kas kelas, hafalan, poin | Pemilih anak (bila lebih dari 1), absensi hari ini, ringkasan kehadiran + kartu tagihan, tabungan, hafalan, poin anak terpilih |
| **Menu** | Pembelajaran: Absensi, Jadwal Pelajaran, Mata Pelajaran, Ujian (CBT), Laporan Akademik, Poin. Keuangan: Tabungan, Uang Kas Kelas. Tahfiz: Laporan Tahfiz (§4.6) | Pembelajaran: Absensi, Laporan Akademik, Poin. Keuangan: Pembayaran, Tabungan. Tahfiz. Data Siswa: Data, Berkas (§4.5) |
| **Notifikasi** | Riwayat notifikasi, tanda belum dibaca | Sama |
| **Akun** | Profil, sekolah, status izin notifikasi, Keluar, Ganti sekolah | Sama + daftar anak terhubung |

Menu dan kartu Beranda hanya tampil bila fiturnya diumumkan server untuk role itu (§4.6). Produk tanpa domain tertentu (mis. `cbt-db-lms-tahfiz` tanpa finance, `cbt-db-lms-finance` tanpa tahfiz) tidak mengumumkan fiturnya, jadi menunya tidak muncul.

Ketuk notifikasi absensi untuk membuka **Absensi** pada anak dan tanggal yang bersangkutan.

### 3.4 Keluar / ganti sekolah

1. `DELETE /api/mobile/devices/:token` (abaikan bila gagal).
2. `POST /api/auth/logout`.
3. Hapus token dari SecureStore. "Ganti sekolah" juga menghapus domain dan kembali ke layar domain.

## 4. Kontrak API

Aturan: aplikasi **hanya** memanggil `/api/mobile/*`, `/api/auth/*`, dan `/api/<domain>/mobile/*`. Endpoint halaman web tidak dipakai karena bentuknya ikut berubah bersama UI web, sedangkan aplikasi versi lama tetap beredar di HP pengguna. Semua endpoint mobile wajib **kompatibel ke belakang**. Perubahan yang memutus kontrak harus menaikkan `api_version` dan `min_app_version`.

### 4.1 `GET /api/mobile/app-info` (publik, milik `main`)

```json
{
  "app": "educore",
  "api_version": 1,
  "school": { "name": "SMA Al Bayan", "logo_url": "/assets/web/logo-xxx.png" },
  "domains": ["cbt", "database", "lms", "finance", "tahfiz"],
  "mobile": {
    "enabled": true,
    "min_app_version": "1.0.0",
    "features": ["attendance_push"]
  }
}
```

- `school` diambil dari tabel `configurations` (kategori `app`), sumber yang sama dengan halaman web.
- `domains` = router opsional yang berhasil dimuat di `registerApiRoutes.js`. Server tidak perlu env tambahan.
- `mobile.enabled` = `domains` memuat `lms` (sebelumnya juga `finance`; dilonggarkan agar `cbt-db-lms-tahfiz` bisa memakai aplikasi, menu keuangan disaring lewat `mobile.features`), dan tidak dimatikan lewat env `MOBILE_APP_ENABLED=false`.
- `mobile.features` dipakai aplikasi untuk menyembunyikan fitur yang belum ada di server sekolah itu, karena tiap sekolah bisa memakai versi server yang berbeda. Isinya gabungan `export default [...]` dari `server/router/<domain>/mobile/features.js` tiap domain yang terpasang (lms: `["attendance_push"]`).
- `mobile.enabled` juga `false` selama patch `database/patches/20261201_mobile_app.sql` belum dijalankan. `min_app_version` dari env `MOBILE_MIN_APP_VERSION` (bawaan `1.0.0`).

### 4.2 Auth (milik `main`, kecuali `authorize.js`)

| Endpoint | Perubahan |
|---|---|
| `POST /api/auth/signin` | Bila header `X-Client: educore-mobile`: tambahkan `token` di body respons `{ message, user, token }` (cookie tetap di-set seperti biasa; aplikasi mengirim `credentials: "omit"` dan hanya memakai Bearer) |
| `GET /api/auth/load-user` | Tidak berubah, otomatis jalan setelah `authorize` menerima Bearer |
| `POST /api/auth/logout` | Baca token dari cookie **atau** `Authorization: Bearer` untuk log |
| `server/middleware/authorize.js` (**milik `feature/lms`**) | `token = req.cookies.token \|\| bearer(req)`. Bila JWT punya `sid`: tolak (401) jika sesi di `u_mobile_sessions` dicabut, lalu perbarui `last_seen_at` paling sering 1x/jam |

**Sesi mobile 90 hari.** Login web tetap 7 hari. Login dengan `X-Client: educore-mobile`:
1. membuat baris `u_mobile_sessions` (§6);
2. menerbitkan JWT `{ id, role, sid }` dengan `expiresIn: "90d"`.

Sesi dicabut (`revoked_at = NOW()`) saat:
- pengguna menekan Keluar atau Ganti sekolah (`POST /api/auth/logout`);
- kata sandi diganti, yang mencabut **semua** sesi user itu;
- akun dinonaktifkan;
- admin menekan "Keluarkan dari semua perangkat" (nanti, di halaman pengguna web).

Perangkat push (`u_mobile_devices`) terikat ke sesi. Mencabut sesi juga menonaktifkan token push-nya, sehingga HP yang sudah logout tidak menerima notifikasi anak lagi.

Token 90 hari yang bocor berlaku lama. Karena itu token hanya disimpan di `expo-secure-store` (Android Keystore), tidak pernah ditulis ke log, dan pencabutan sesi dicek di setiap request.

### 4.3 Perangkat & notifikasi (milik `main`)

| Endpoint | Fungsi |
|---|---|
| `POST /api/mobile/devices` | Body `{ expo_push_token, platform, app_version, device_name }`. Upsert berdasarkan token. Bila token sudah dipakai user lain, pindahkan ke user ini |
| `DELETE /api/mobile/devices/:token` | Nonaktifkan token milik user ini |
| `GET /api/mobile/notifications?cursor=&limit=20` | Riwayat notifikasi user, terbaru dulu, plus `unread_count` |
| `POST /api/mobile/notifications/read` | Body `{ ids: [...] }` atau `{ all: true }` |

Semua endpoint di atas hanya menerima token sesi aplikasi (JWT dengan `sid`) milik siswa/orang tua aktif. Pemeriksaannya ada di `server/router/mobile/sessions.js` (`requireMobileUser`), bukan di `authorize.js`, sehingga `/api/mobile/*` sudah berjalan sebelum langkah 8 di `feature/lms`. Token web (tanpa `sid`) dibalas 403.

Ganti kata sandi dan nonaktifkan akun mencabut sesi lewat trigger `trg_u_users_mobile_revoke` di `u_users`, sehingga berlaku dari halaman mana pun (pusat, akademik, lms, impor). Login aplikasi untuk role selain siswa/orang tua langsung ditolak 403 tanpa menerbitkan token.

Bentuk respons `GET /api/mobile/notifications` (dipakai mock dan aplikasi; `cursor` = `id` terakhir halaman sebelumnya):

```json
{
  "items": [
    { "id": 62, "category": "attendance_checkin", "title": "Ahmad tiba terlambat",
      "body": "Masuk 07.21 · Terlambat 21 menit",
      "data": { "type": "attendance", "event": "checkin", "student_id": 101, "date": "2026-12-01", "notification_id": 62 },
      "created_at": "2026-12-01T00:21:00.000Z", "read_at": null }
  ],
  "next_cursor": 58,
  "unread_count": 5
}
```

`POST /api/mobile/notifications/read` membalas `{ "updated": 5, "unread_count": 0 }`.

### 4.4 Data absensi (milik `feature/lms`)

| Endpoint | Fungsi |
|---|---|
| `GET /api/lms/mobile/home` | Siswa: profil singkat + absensi hari ini + ringkasan bulan ini. Orang tua: daftar anak (dari `u_parent_students`), masing-masing dengan absensi hari ini |
| `GET /api/lms/mobile/attendance?student_id=&month=YYYY-MM` | Daftar harian dari `attendance.daily_attendance`: tanggal, jam datang, jam pulang, status, keterangan |

Aturan akses: siswa hanya boleh dirinya sendiri dan `student_id` diabaikan. Orang tua hanya boleh anak yang tercatat di `u_parent_students` dan mendapat 403 untuk anak lain.

Contoh item absensi:

```json
{ "date": "2026-11-28", "checkin_at": "2026-11-28T06:52:10+07:00", "checkout_at": "2026-11-28T15:05:44+07:00",
  "status": "hadir", "late_minutes": 0, "note": null }
```

`status`: `hadir` · `terlambat` · `izin` · `sakit` · `alpa` · `libur` · `belum_absen`, mengikuti status yang sudah dihitung `rfidDailyAttendance`. Status lain yang mungkin ditambahkan server nanti tetap ditampilkan aplikasi sebagai label netral.

Bentuk respons (dipakai mock dan aplikasi):

```jsonc
// GET /api/lms/mobile/home — siswa
{ "role": "student", "date": "2026-12-01",
  "student": { "id": 101, "full_name": "Ahmad Fauzi", "nis": "2024001", "class_name": "XI IPA 1", "gender": "L", "img_url": null },
  "today": { /* item absensi */ },
  "month": "2026-12",
  "month_summary": { "hadir": 19, "terlambat": 1, "izin": 0, "sakit": 0, "alpa": 1, "libur": 9, "belum_absen": 0, "school_days": 21 } }

// GET /api/lms/mobile/home — orang tua
{ "role": "parent", "date": "2026-12-01",
  "children": [ { "student": { /* sama dengan di atas */ }, "today": { /* item absensi */ } } ] }

// GET /api/lms/mobile/attendance?student_id=101&month=2026-11
{ "student": { /* ... */ }, "month": "2026-11",
  "items": [ /* item absensi, terbaru dulu, hanya sampai hari ini */ ],
  "summary": { /* sama dengan month_summary */ } }
```

Error: `400` bila `month` bukan `YYYY-MM` atau orang tua tidak mengirim `student_id`; `403` bila anak bukan miliknya.

### 4.5 Menu orang tua (setara menu website)

Tab **Menu** menampilkan menu website orang tua di produk `cbt-db-lms-finance` dan `cbt-db-lms-finance-tahfiz`. Dikerjakan bertahap per domain. Setiap menu hanya tampil bila fiturnya ada di `mobile.features` (diumumkan `server/router/<domain>/mobile/features.js`). Perhitungan memakai fungsi yang sama dengan halaman web; endpoint mobile hanya menyusun ulang bentuk datanya.

| Tahap | Menu web | Fitur | Endpoint | Branch server |
|---|---|---|---|---|
| 1 | Laporan Akademik | `academic_report` | `GET /api/lms/mobile/academic-report?student_id=&month=1..12` | `feature/lms` |
| 1 | Poin Siswa | `student_points` | `GET /api/lms/mobile/points?student_id=` | `feature/lms` |
| 2 | Keuangan → Pembayaran (lihat + bayar) | `finance_bills` | `GET /api/finance/mobile/bills?student_id=`, `POST /api/finance/mobile/payments` | `feature/finance` |
| 2 | Keuangan → Laporan Tabungan | `finance_savings` | `GET /api/finance/mobile/savings?student_id=` | `feature/finance` |
| 3 | Laporan Tahfiz | `tahfiz_report` | `GET /api/tahfiz/mobile/report?student_id=` | `feature/tahfiz` |
| 4 | Database siswa (lihat + edit) | `student_profile` | `GET`/`PUT /api/database/mobile/student?student_id=` | `feature/db` |
| 4 | Database siswa → Dokumen (lihat, unggah, ganti, hapus) | `student_documents` | `GET`/`POST /api/database/mobile/documents?student_id=`, `DELETE /api/database/mobile/documents/:id?student_id=`, `GET /api/database/mobile/documents/:id/file?student_id=` | `feature/db` |

Endpoint ini memakai aturan akses anak yang sama dengan §4.4. Siswa hanya boleh memanggil yang fiturnya diumumkan dengan awalan `student:` (§4.6), dan selalu mendapat datanya sendiri; sisanya (`finance_bills`, `student_profile`, `student_documents`) membalas `403` untuk siswa.

```jsonc
// GET /api/lms/mobile/academic-report?student_id=101&month=10
// Tanpa month: bulan rapor terakhir yang dirilis (sebelum tgl 10 → dua bulan lalu).
{ "student": { /* ... */ }, "month": 10, "semester": 1, "year": 2026,
  "periode_name": "2026/2027",
  "months": [ { "month": 7, "year": 2026, "semester": 1 }, /* ... sampai Juni */ ],
  "summary": { "subjects": 17, "attendance_percent": 95, "attitude_average": 85,
               "formative_average": 80.5, "summative_average": null },
  "subjects": [ {
    "id": 3, "name": "Matematika", "code": "MTK",
    "attendance": { "meetings": 4, "percent": 75, "hadir": 3, "sakit": 1, "izin": 0, "alpa": 0 },
    "attitude": { "average": 85, "kinerja": 80, "kedisiplinan": 90, "keaktifan": 85, "percaya_diri": 85, "note": null },
    "formative": { "average": 80, "entries": [ { "chapter": "Bab 1", "type": "Tugas", "score": 80 } ] },
    "summative": { "average": 82.5, "entries": [ { "chapter": "Bab 1", "type": "UH", "written": 80, "skill": 85, "final": 82.5 } ] }
  } ],
  "notice": "Siswa belum terdaftar di kelas pada periode aktif." /* hanya bila tidak ada kelas */ }

// GET /api/lms/mobile/points?student_id=101
{ "student": { /* ... */ }, "periode_name": "2026/2027", "show_balance": true,
  "summary": { "reward_total": 20, "punishment_total": 5, "reward_count": 2, "punishment_count": 1,
               "balance": 15 /* null bila sekolah menyembunyikan poin bersih */ },
  "entries": [ { "id": 9, "type": "reward", "value": 10, "title": "Juara 2 lomba pidato",
                 "description": null, "category": "Prestasi lomba", "date": "2026-11-20", "given_by": "Bu Rahma" } ],
  "rules": { "reward": [ { "category": "Prestasi lomba", "rules": [ { "name": "...", "value": 10, "description": null } ] } ],
             "punishment": [ /* sama */ ] } }
```

Nilai yang belum ada dikirim `null` (bukan `0`) supaya aplikasi bisa menampilkan "–".

**Keuangan** (tahap 2). Cara bayar mengikuti pengaturan sekolah, sama dengan website: `midtrans` (aplikasi membuka `redirect_url` Snap di browser; status diperbarui webhook Midtrans yang sudah ada) atau `bank_transfer` (pilih rekening + foto bukti dari galeri, diverifikasi admin keuangan). SPP dibayar sebesar sisa tagihan; tagihan lain boleh dicicil (`payment_amount`). Selalu di periode aktif.

```jsonc
// GET /api/finance/mobile/bills?student_id=101
{ "student": { "id": 101, "full_name": "...", "nis": "...", "class_name": "..." },
  "periode_name": "2026/2027",
  "payment": { "mode": "bank_transfer", // midtrans | bank_transfer | unavailable
               "bank_accounts": [ { "id": 1, "bank_name": "BSI", "account_name": "...", "account_number": "...", "branch": null } ] },
  "summary": { "total_due": 0, "total_paid": 0, "total_remaining": 0,
               "paid_count": 0, "partial_count": 0, "pending_count": 0, "unpaid_count": 0 },
  "items": [ {
    "key": "spp-7", "type": "spp", "title": "SPP Juli", "subtitle": null,
    "amount_due": 350000, "paid_amount": 0, "remaining_amount": 350000, "pending_amount": 0,
    "status": "unpaid", // paid | partial | pending (menunggu verifikasi) | unpaid
    "can_pay": true, "allow_partial": false,
    "has_scholarship": false, "scholarship_cover": 0, "last_paid_at": null,
    "pay": { "item_type": "spp", "bill_month": 7, "charge_id": null, "component_id": null }, // dikirim balik ke POST
    "installments": [ { "date": "2026-11-02", "amount": 250000, "reference_no": null } ]
  } ],
  "notice": "..." /* hanya bila siswa belum punya kelas di periode aktif */ }

// POST /api/finance/mobile/payments
// JSON (midtrans) atau multipart (bank_transfer, file di field proof_file, harus gambar):
// { student_id, item_type, bill_month?, charge_id?, component_id?, payment_amount?, bank_account_id?, notes? }
{ "message": "...", "payment_id": 55, "method": "midtrans", "redirect_url": "https://app.midtrans.com/snap/..." }
// Error 400 dengan message dari server (sudah lunas, masih ada pembayaran pending, nominal melebihi sisa, dst).

// GET /api/finance/mobile/savings?student_id=101
{ "student": { /* ... */ }, "periode_name": "2026/2027",
  "summary": { "balance": 135000, "total_deposit": 175000, "total_withdrawal": 40000, "deposit_count": 3, "withdrawal_count": 1 },
  "transactions": [ { "id": 9, "type": "deposit", "amount": 50000, "date": "2026-11-28",
                      "description": null, "processed_by": "Bu Sari", "created_at": "2026-11-28T02:00:00.000Z" } ],
  "notice": "..." /* bila periode/kelas aktif belum ada */ }
```

Di semua endpoint Keuangan, `student_id` yang bukan anak sendiri dibalas `403`. Endpoint web lama diam-diam memakai anak pertama; endpoint mobile tidak.

**Anak yang ditampilkan.** Aplikasi hanya menampilkan anak yang terdaftar di kelas pada periode aktif satuannya (`u_parent_students` + `u_class_enrollments` periode aktif). Anak yang lulus/keluar tidak muncul di `GET /api/lms/mobile/home`, dan endpoint lms serta tahfiz membalas `403` untuknya.

**Laporan Tahfiz** (tahap 3), memakai perhitungan yang sama dengan halaman web (`buildPersonalReportResponse`):

```jsonc
// GET /api/tahfiz/mobile/report?student_id=101
{ "periode_name": "2026/2027",
  "summary": { "target_ayahs": 594, "achieved_ayahs": 442, "completion_percent": 86.52,
               "active_plans": 2, "completed_plans": 1, "total_records": 24, "ziyadah_records": 15,
               "last_record_date": "2026-11-30" },
  "targets": [ { "id": 1, "title": "Target Juz 30", "target_ayahs": 564, "achieved_ayahs": 412,
                 "percent": 73.05, "completed": false, "items": [ "Juz 30" ], "notes": null } ],
  "records": [ { "id": 7, "date": "2026-11-30", "activity": "Ziyadah", "range": "79. An-Nazi'at ayat 1-15",
                 "fluency": "A", "tajweed": "B", "note": null, "recorded_by": "Ust. Hasan" } ],
  "notice": "..." /* bila belum ada data siswa di periode aktif */ }
```

**Data Siswa** (tahap 4). `updateStudentProfileData` milik web menimpa semua kolom, jadi endpoint mobile **menggabungkan** perubahan dengan data lama: hanya field di `profile` yang berubah, `siblings` diganti hanya bila dikirim. Aplikasi versi lama yang belum mengenal field baru tidak akan menghapusnya. Validasi: NIK 16 digit, telepon 8–15 digit, tanggal `YYYY-MM-DD`, nama saudara wajib.

```jsonc
// GET /api/database/mobile/student?student_id=101
{ "student": { "id": 101, "full_name": "...", "nis": "...", "class_name": "8A" },
  "school": { "education_unit": "...", "academic_year": "2026/2027", "class_name": "8A", "grade_name": "8" },
  "completion": { "percent": 75, "complete": false },
  "profile": { "full_name": "...", "gender": "L", "nis": "...", "nisn": null, "birth_place": "Medan",
               "birth_date": "2012-05-03", "height": "140", "weight": null, "head_circumference": null,
               "order_number": "1", "siblings_count": "2", "postal_code": null, "address": null,
               "father_name": "...", "father_nik": null, "father_birth_place": null, "father_birth_date": null, "father_phone": null,
               "mother_name": "...", "mother_nik": null, "mother_birth_place": null, "mother_birth_date": null, "mother_phone": null },
  "siblings": [ { "name": "Rina", "gender": "P", "birth_date": "2015-06-01" } ] }

// PUT /api/database/mobile/student?student_id=101
// Body: { "profile": { "height": "145" }, "siblings": [ ... ] /* opsional */ }
// Respons: { "message": "Data siswa berhasil diperbarui.", ...sama dengan GET }
```

**Berkas Siswa** (tahap 4). Jenis berkas sama dengan web: Ijazah, Akta Kelahiran, Kartu Keluarga. Satu jenis hanya punya satu berkas; unggah ulang mengganti berkas lama (id tetap). Format PDF/JPG/JPEG/PNG, maks. 5 MB; batasnya dikirim server (`max_size_bytes`, `extensions`) dan dicek juga di aplikasi sebelum unggah. Logika simpan/hapus memakai fungsi yang sama dengan route web (`saveStudentDocumentUpload`, `deleteStudentDocument` di `RouterDatabase.js`).

Isi berkas butuh login, sedangkan penampil PDF/gambar Android tidak bisa membawa header `Authorization`. Karena itu aplikasi mengunduh berkas ke cache lewat `expo-file-system` dengan header yang sama dengan `baseQuery` (`src/api/download.js`), lalu membukanya dengan `File.preview()`. Unduhan yang gagal hanya memberi kode status (pesan server tidak terbaca), jadi pesannya dibuat di aplikasi: `401` → sesi berakhir, `403`/`404` → kalimat sendiri.

```jsonc
// GET /api/database/mobile/documents?student_id=101
{ "types": [
    { "type": "ijazah", "label": "Ijazah", "document": null },
    { "type": "kartu_keluarga", "label": "Kartu Keluarga",
      "document": { "id": 12, "file_name": "Kartu_Keluarga_Abdul_Azis_1764600000000.png",
                    "original_file_name": "kk.png", "mime_type": "image/png", "file_size": 393493,
                    "uploader_name": "...", "updated_at": "2026-11-28T09:00:00.000Z" } } ],
  "max_size_bytes": 5242880, "extensions": ["pdf", "jpg", "jpeg", "png"] }

// POST /api/database/mobile/documents?student_id=101   (multipart: file, document_type)
// 201 baru / 200 mengganti: { "message": "Berkas Ijazah berhasil disimpan.", "document": { ... } }
// 400: format/ukuran/jenis salah

// DELETE /api/database/mobile/documents/12?student_id=101
// { "message": "Berkas Kartu Keluarga berhasil dihapus." }

// GET /api/database/mobile/documents/12/file?student_id=101
// Isi berkas (Content-Disposition: attachment)
```

### 4.6 Menu siswa (setara menu website siswa)

Siswa memakai layar menu yang sama dengan orang tua, dengan data dirinya sendiri (`student_id` diabaikan server, §4.4), plus menu khusus siswa. Menu website siswa yang diacu: LMS (Mata Pelajaran, Poin Siswa), CBT (Jadwal Ujian), Keuangan (Laporan Tabungan, Laporan Uang Kas), Tahfiz (Laporan Tahfiz), serta jadwal pelajaran di dashboard siswa. Pembayaran, Data Siswa, dan Berkas Siswa tetap khusus orang tua.

**Kunci fitur per role.** `mobile.features` lama hanya untuk orang tua dan endpoint-nya membalas `403` untuk siswa. Karena itu fitur untuk siswa diumumkan dengan awalan `student:`. Aplikasi menampilkan menu siswa hanya bila kunci berawalan itu ada (`src/features/school/features.js`), jadi server yang belum diperbarui tidak membuat siswa melihat error.

| Menu siswa | Fitur (`mobile.features`) | Endpoint | Branch server |
|---|---|---|---|
| Laporan Akademik | `student:academic_report` | `GET /api/lms/mobile/academic-report?month=` (§4.5, siswa sendiri) | `feature/lms` |
| Poin Siswa | `student:student_points` | `GET /api/lms/mobile/points` (§4.5) | `feature/lms` |
| Jadwal Pelajaran + kartu Beranda | `student:lms_schedule` | `GET /api/lms/mobile/schedule` | `feature/lms` |
| Mata Pelajaran | `student:lms_subjects` | `GET /api/lms/mobile/subjects`, `GET /api/lms/mobile/subjects/:id` | `feature/lms` |
| Ujian (CBT) + kartu Beranda | `student:cbt_exams` | `GET /api/cbt/mobile/exams` | `main` (`server/router/cbt/mobile/`; CBT tidak punya `feature/*`) |
| Tabungan | `student:finance_savings` | `GET /api/finance/mobile/savings` (§4.5) | `feature/finance` |
| Uang Kas Kelas | `student:finance_class_cash` | `GET /api/finance/mobile/class-cash` | `feature/finance` |
| Laporan Tahfiz | `student:tahfiz_report` | `GET /api/tahfiz/mobile/report` (§4.5) | `feature/tahfiz` |

Fitur siswa per produk (diumumkan `server/router/<domain>/mobile/features.js` hanya bila domainnya ada di produk):

| Produk | Menu siswa |
|---|---|
| `cbt-db-lms-finance-tahfiz` | Semua di tabel atas |
| `cbt-db-lms-finance` | Semua kecuali Laporan Tahfiz |
| `cbt-db-lms-tahfiz` | Semua kecuali Tabungan dan Uang Kas Kelas |

Endpoint khusus siswa (`schedule`, `subjects`, `exams`, `class-cash`) memakai kelas siswa di periode aktif dan membalas `403` untuk orang tua. Siswa tanpa kelas aktif mendapat `notice` (bukan error), seperti §4.5.

```jsonc
// GET /api/lms/mobile/schedule — jadwal kelas seminggu. day: 1 = Senin … 7 = Minggu (ISO).
{ "class_name": "XI IPA 1", "periode_name": "2026/2027", "today": 2,
  "days": [ { "day": 1, "day_name": "Senin",
              "entries": [ { "id": 10, "start_time": "07:00:00", "end_time": "07:45:00",
                             "subject_id": 3, "subject_name": "Matematika", "teacher_name": "Pak Budi" } ] } ],
  "notice": "..." /* bila belum ada kelas/jadwal */ }

// GET /api/lms/mobile/subjects
{ "class_name": "XI IPA 1", "periode_name": "2026/2027",
  "subjects": [ { "id": 3, "name": "Matematika", "code": "MTK", "teacher_name": "Pak Budi",
                  "chapter_count": 2, "content_count": 4 } ] }

// GET /api/lms/mobile/subjects/3 — hanya mapel kelas siswa (404 untuk mapel lain).
// body = HTML dari editor web; aplikasi menampilkannya sebagai teks biasa.
// attachments[].url boleh relatif ("/assets/..."), dibuka di browser, jadi harus bisa diakses tanpa header login.
{ "subject": { "id": 3, "name": "Matematika", "code": "MTK", "teacher_name": "Pak Budi" },
  "chapters": [ { "id": 30, "title": "Bab 1", "description": "<p>…</p>",
                  "contents": [ { "id": 300, "title": "Materi 1.1", "body": "<p>…</p>",
                                  "video_urls": [ "https://www.youtube.com/watch?v=…" ],
                                  "attachments": [ { "name": "Ringkasan.pdf", "url": "/assets/lms/…" } ] } ] } ] }

// GET /api/cbt/mobile/exams — ujian aktif kelas siswa + ujian yang pernah ia ikuti.
// Server tanpa fitur student:cbt_take: ujian dikerjakan di website (token pengawas + layar ujian khusus),
// aplikasi membuka https://<domain><web_path>. Dengan fitur itu, ujian dikerjakan di aplikasi (§4.7). CBT dibuka-tutup lewat c_exam.is_active
// tanpa jam, jadi start_at/end_at saat ini selalu null (disiapkan bila nanti ada jadwal).
{ "web_path": "/siswa/jadwal-ujian",
  "exams": [ { "id": 55, "name": "Penilaian Harian Bab 2", "subject_name": "Matematika",
               "teacher_name": "Pak Budi", "bank_type": "Ujian", "duration_minutes": 60,
               "start_at": null, "end_at": null,
               "status": "active",               // active (is_active) | finished; upcoming hanya bila ada jadwal
               "attempt_status": "not_started",  // not_started | in_progress | submitted | blocked (pelanggaran)
               "attempt_started_at": null,
               "score": null } ] }               // halaman web siswa tidak menampilkan nilai → selalu null

// GET /api/finance/mobile/class-cash
{ "class_name": "XI IPA 1", "periode_name": "2026/2027",
  "summary": { "balance": 25000, "total_income": 50000, "total_expense": 25000 },
  "contribution": { "paid_total": 10000, "paid_count": 2, "last_paid_at": "2026-12-01" }, // iuran siswa ini
  "transactions": [ { "id": 9, "type": "income", "amount": 5000, "date": "2026-12-01",
                      "description": "Iuran mingguan", "student_name": "Ahmad Fauzi" } ],
  "notice": "..." }
```

### 4.7 Mengerjakan ujian CBT di aplikasi

Diputuskan 2026-12-02. Siswa bisa mengerjakan ujian langsung dari aplikasi dengan aturan yang sama seperti di website. Server lama yang belum mengumumkan fiturnya tetap memakai perilaku §4.6, yaitu membuka website di browser.

**Pendekatan: WebView + penjaga native.** Halaman ujian web (`/computer-based-test/start?exam_id=`) dibuka di dalam WebView. Aturan ujian, tampilan 6 tipe soal (pilihan ganda, pilihan ganda kompleks, esai, isian singkat, benar/salah, menjodohkan), media, dan teks Arab tetap satu sumber di web. Perbaikan CBT di `main` langsung ikut ke aplikasi. Sisi native hanya menambah penjagaan yang tidak bisa dilakukan browser.

**Aturan yang sudah dijaga server** (`server/router/cbt/RouterExam.js`, tidak perlu ditulis ulang):

| Aturan | Endpoint |
|---|---|
| Token pengawas, ujian aktif (`is_active`), kelas & tingkat cocok | `POST /api/cbt/student-exams/enter` |
| Status `pelanggaran` / `selesai` / `mengerjakan` menolak masuk ulang | `enter` |
| Urutan soal acak dikunci per siswa (`question_order`) | `GET /api/cbt/student-exams/:id/questions` |
| Sisa waktu dari sesi server (`remaining_seconds`) | info ujian |
| Pelanggaran: masa tenggang `violation_duration_seconds`, toleransi `violation_tolerance`, dikeluarkan bila batas tercapai | `POST /api/cbt/student-exams/:id/violation` (`leave` / `return` / `expire`) |
| Simpan jawaban, selesai | `POST …/answers`, `POST …/finish` |

Masa tenggang dihitung server dari `NOW() - away_started_at` (`recordAwayViolationIfDue`). Timer di HP hanya untuk tampilan, jadi timer yang terhenti saat aplikasi di background tidak mengubah hasil.

**Apa yang dihitung keluar ujian.** Semua kejadian di bawah ini memakai satu aturan yang sama dengan pindah tab di web: kirim `leave` → masa tenggang berjalan → kembali sebelum habis aman, lewat dari itu pelanggaran bertambah.

| Kejadian | Deteksi |
|---|---|
| Pindah aplikasi, tombol Home/Recent, layar dikunci | `AppState` → `background` |
| Panel notifikasi, telepon masuk, dialog sistem | `AppState` → `inactive` dan kehilangan fokus jendela |
| Chat bubble, jendela mengambang, pop-up aplikasi lain | kehilangan fokus jendela (`onWindowFocusChanged`) |
| Split screen / multi-window dibuka di tengah ujian | `isInMultiWindowMode` (dihitung keluar sampai kembali layar penuh) |

`AppState` saja tidak cukup, karena di split screen Android tetap melaporkan `active`. Karena itu dibuat modul native kecil `mobile/modules/exam-guard/` (Expo Modules API, modul lokal yang ikut prebuild) yang meneruskan `onWindowFocusChanged` dan `onMultiWindowModeChanged` dari Activity. Ini kode native di luar config plugin; **disetujui 2026-12-02** sebagai pengecualian `mobile/CLAUDE.md` §1. Modul hanya ada di development/preview/production build. Di Expo Go dan Jest, `modules/exam-guard/index.js` melapor "fokus, bukan split screen", jadi hanya baris `AppState` yang terdeteksi. Kejadian yang beruntun (mis. `inactive` lalu `background`) digabung jadi satu `leave` sampai aplikasi kembali fokus.

Paket baru (semua lewat `npx expo install`): `react-native-webview`, `expo-screen-capture`, `expo-navigation-bar`.

**Penjagaan tambahan di aplikasi** (lebih ketat dari web):
- `FLAG_SECURE` (`expo-screen-capture`): screenshot dan rekam layar diblokir, layar ujian kosong di daftar Recent.
- Tombol Back diblokir (`BackHandler`). Keluar ujian hanya lewat tombol Selesai di halaman. Ini pengecualian dari aturan "Back kembali satu layar" (`mobile/CLAUDE.md` §5), khusus layar ujian.
- Status bar dan navigation bar disembunyikan (mode imersif).
- Masuk ujian ditolak saat masih split screen: "Tutup mode layar terpisah untuk memulai ujian."
- Yang tetap tidak bisa dicegah di HP pribadi: perangkat kedua dan aplikasi overlay yang tidak mengambil fokus. Lock task (kios) butuh perangkat milik sekolah, jadi tidak dipakai.

**Satu sumber deteksi: native.** Saat aplikasi di background, JavaScript di WebView ikut dijeda, jadi `visibilitychange` di halaman tidak bisa diandalkan. Aturannya:
1. Halaman ujian web punya **mode aplikasi** (`window.ReactNativeWebView` ada). Di mode ini halaman mematikan listener `visibilitychange`/`pagehide`/`keydown` miliknya, supaya pelanggaran tidak tercatat dua kali.
2. Native mengirim `leave`/`return` dengan Bearer ke `POST /api/cbt/mobile/exams/:id/violation`. Ini pembungkus di `server/router/cbt/mobile/` yang memanggil `settleStudentAway` yang sama dengan web, karena aplikasi hanya boleh memanggil `/api/<domain>/mobile/*` (`mobile/CLAUDE.md` §2). Aplikasi tidak mengirim `expire`, karena `return` sudah memicu perhitungan di server. Halaman web tetap boleh mengirim `expire` sendiri (cookie) saat ia masih terlihat, mis. di split screen atau di balik panel notifikasi, supaya hitung mundurnya langsung berubah jadi "pelanggaran tercatat". Server mencegah hitungan ganda (`away_counted`).
3. Hasilnya (`strike_count`, `recorded`, `kicked`) diteruskan ke halaman lewat `postMessage`. Halaman menampilkan overlay hitung mundur dan jumlah pelanggaran yang sama seperti di web.
4. Halaman memberi tahu native lewat `postMessage` saat ujian selesai atau siswa dikeluarkan (`{ type: "exam:finished" | "exam:kicked" }`). Native lalu menutup WebView dan kembali ke daftar ujian.

**Gangguan jaringan & aplikasi ditutup paksa.**
- Tidak ada antrean offline (`mobile/CLAUDE.md` §5). Selama layar ujian terbuka, `leave`/`return` yang gagal dicoba ulang beberapa kali. `return` hanya dikirim setelah `leave`-nya berhasil, dan banner "Tidak ada koneksi internet" tampil di atas WebView. Penyimpanan jawaban tetap diurus halaman web.
- Bila aplikasi dimatikan saat di background, `leave` sudah tercatat. Ujian itu tampil dengan tombol **Lanjutkan ujian** (`attempt_status: "in_progress"`). Setiap kali layar ujian dibuka, aplikasi lebih dulu mengirim `return`, jadi server yang memutuskan apakah masa tenggang terlewat.
- Batasan: bila `leave` tidak pernah sampai ke server (mis. sinyal mati tepat saat keluar), kepergian itu tidak terhitung. Waktu dari HP tidak dipakai karena tidak bisa dipercaya.
- Bila siswa tidak pernah kembali, status tetap `mengerjakan` dengan tanda keluar, dan pengawas yang memutuskan.

**Alur masuk ujian.**
1. Daftar ujian (`GET /api/cbt/mobile/exams`) → **Mulai ujian** / **Lanjutkan ujian** → layar penuh `/exam` (rute `src/app/exam.jsx`, tanpa tab bar). Layar ini mengirim `return` untuk membaca status sesi. Bila `belum_masuk`, layar menampilkan form **Masukkan token ujian** → `POST /api/cbt/mobile/exams/:id/enter` `{ token }` dengan Bearer. Endpoint ini pembungkus logika `POST /api/cbt/student-exams/enter`; fungsinya dipindah ke helper bersama, bukan disalin. Pesan status (`pelanggaran`, `selesai`, `mengerjakan`) ditampilkan seperti `JoinExamModal` di web. Status `mengerjakan` langsung melanjutkan ke langkah 2.
2. Aplikasi meminta tiket sesi web: `POST /api/mobile/web-session` (Bearer) → `{ "code": "…", "expires_in": 60 }`. Kode acak, sekali pakai, berlaku 60 detik, terikat ke sesi mobile (`sid`).
3. WebView membuka `GET /api/mobile/web-session/<code>?next=/computer-based-test/start?exam_id=55&app=1`. Server memasang cookie `token` httpOnly lalu redirect ke `next`. `next` hanya boleh path internal. Token Bearer tidak pernah masuk ke JavaScript halaman.
4. Mencabut sesi mobile (logout, ganti kata sandi) juga mematikan cookie WebView, karena `authorize.js` mengecek `sid` yang sama (§7 langkah 8).

**Kunci fitur.** `student:cbt_take`, diumumkan `server/router/cbt/mobile/features.js` bersama `student:cbt_exams`. Tanpa kunci ini aplikasi tetap membuka `web_path` di browser seperti §4.6. Respons `GET /api/cbt/mobile/exams` tidak berubah, jadi aplikasi versi lama tetap jalan.

**Prasyarat keamanan (sudah diperbaiki di `main`).** Respons `GET /api/cbt/student-exams/:id/questions` dulu membawa `is_correct` di `options`, dan opsi isian singkat berisi daftar jawaban yang diterima. Sekarang `is_correct` tidak diambil dan opsi esai/isian singkat tidak dikirim. Soal menjodohkan dulu bisa dijawab benar tanpa membaca soal (jawaban benar bila `leftId === rightId`, dan siswa menerima id kanan asli). Sekarang premis dikirim tanpa pasangannya, kolom kanan memakai id samaran per siswa yang diterjemahkan server saat menyimpan, pasangan dengan id asli dibuang, dan nilai dibagi jumlah premis (bukan jumlah pasangan yang dikirim). `answer_json` tetap memakai id asli.

**Pembagian kerja:**

| Branch | Pekerjaan | File |
|---|---|---|
| `main` | Buang `is_correct` dari soal untuk siswa | `server/router/cbt/RouterExam.js` |
| `main` | Tiket sesi web (`POST /api/mobile/web-session`, `GET /api/mobile/web-session/:code`) | `server/router/mobile/` |
| `main` | Mode aplikasi di halaman ujian: matikan listener sendiri, terima/kirim `postMessage`, layout 360px | `client/src/module/cbt/student/view/ExamInterface.jsx` |
| `main` | `POST /api/cbt/mobile/exams/:id/enter` dan `…/violation` (memakai helper bersama dengan endpoint web) | `server/router/cbt/mobile/`, `server/router/cbt/RouterExam.js` |
| `main` | Umumkan `student:cbt_take` | `server/router/cbt/mobile/features.js` |
| `feature/mobile` | Layar token, layar ujian WebView, `exam-guard`, `FLAG_SECURE`, blokir Back, mode imersif, antrean `leave`/`return`, lanjutkan ujian `in_progress` | `mobile/` |

Urutan: pekerjaan `main` dulu (perbaikan `is_correct` paling awal), lalu aplikasi. Bagian aplikasi bisa dimulai paralel memakai mock API.

## 5. Notifikasi absensi datang & pulang

### 5.1 Alur

1. ESP32 memanggil `POST /api/lms/attendance/rfid/scan` (sudah ada).
2. Setelah scan siswa tercatat sebagai datang/pulang, di titik yang sama dengan `notifyGateTelegramTap`, panggil `notifyGatePush(pool, {...})` (file baru di `server/router/lms/mobile/`). Pemanggilannya `void` dan tidak boleh memperlambat atau menggagalkan respons ke perangkat.
3. `notifyGatePush` menentukan penerima: user siswa + semua orang tua di `u_parent_students` untuk siswa tersebut. Lalu memanggil `sendPushToUsers` dari `server/services/push/` (milik `main`).
4. `sendPushToUsers`:
   - menulis baris di `u_mobile_notifications` (inbox, idempoten lewat `UNIQUE (user_id, category, ref_key)`);
   - memasukkan job pg-boss `mobile.push_send` (pg-boss sudah dipakai di `server/config/pgBoss.js`).
5. Worker `mobile.push_send` mengirim ke `https://exp.host/--/api/v2/push/send` per batch ≤100, lalu memeriksa receipt. Token dengan `DeviceNotRegistered` diubah menjadi `is_active = false`. Kegagalan sementara di-retry oleh pg-boss (3x, backoff).

### 5.2 Isi pesan

| Kejadian | Judul | Isi |
|---|---|---|
| Datang tepat waktu | `Ahmad sudah tiba di sekolah` | `Masuk 06.52 · Tepat waktu` |
| Datang terlambat | `Ahmad tiba terlambat` | `Masuk 07.21 · Terlambat 21 menit` |
| Pulang | `Ahmad sudah pulang` | `Pulang 15.05` |

- Untuk akun siswa, nama diganti "Kamu" (misalnya `Kamu sudah tercatat masuk`).
- `data`: `{ type: "attendance", event: "checkin"|"checkout", student_id, date, notification_id }`.
- Android channel `absensi` ("Absensi datang & pulang"), importance HIGH.
- `ref_key` = `rfid:<scan_log_id>:<user_id>`, sehingga scan ganda tidak mengirim dua kali.
- Mengikuti hari libur dan kebijakan absensi yang sama dengan Telegram: tidak ada notifikasi bila scan ditolak/diabaikan.
- Implementasi (`server/router/lms/mobile/notify.js`): route scan hanya memasukkan job pg-boss `lms.mobile_attendance_notify` (mulai 3 detik kemudian). Worker membaca `daily_attendance` setelah commit dan hanya mengirim bila scan itu menjadi `first_gate_scan_id` (datang) atau `last_gate_scan_id` (pulang), sehingga scan ulang dan transaksi batal tidak mengirim apa-apa.

### 5.3 Koreksi absensi oleh sekolah

Perubahan absensi harian dari web juga dikirim ke siswa dan orang tua: input manual, ubah status (izin/sakit/alpa), atau koreksi jam lewat `attendance_manual_adjustment` / `attendance/reports/daily/:id`.

| Kejadian | Judul | Isi |
|---|---|---|
| Status diubah | `Absensi Ahmad diperbarui` | `Jumat, 28 November · Izin` |
| Jam datang/pulang dikoreksi | `Absensi Ahmad diperbarui` | `Jumat, 28 November · Masuk 06.52, Pulang 15.05` |
| Data absensi dihapus | `Absensi Ahmad dihapus` | `Jumat, 28 November · Hubungi sekolah bila ada pertanyaan` |

- Kategori `attendance_update`. `attendance_manual_adjustment` belum dipakai server, jadi `ref_key` = `update:<attendance_id>:<updated_at>:<user_id>` untuk koreksi/input manual dan `delete:<attendance_id,...>:<user_id>` untuk hapus. Worker membandingkan data sesudah commit dengan nilai sebelum diubah; perubahan yang hanya menyentuh catatan tidak dikirim.
- Pemicu terpasang di `PUT/DELETE /attendance/reports/daily/:id`, `POST /attendance/reports/daily/bulk-delete`, dan input/ubah/hapus absensi kelas (`/attendance/class/records`). Hapus log scan (`/attendance/reports/scan-logs/*`) dan job auto-absen tidak mengirim notifikasi.
- Dikirim **setelah transaksi commit** agar notifikasi tidak terkirim untuk perubahan yang gagal disimpan.
- Hapus massal (`bulk-delete`) dan impor tidak mengirim notifikasi satu per satu: hapus massal dikirim sebagai satu notifikasi per siswa ("3 hari · …"), dan koreksi berulang dibatasi 1 push per siswa per tanggal dalam 5 menit (`singletonKey` pg-boss; inbox tetap mencatat semuanya). Tujuannya agar orang tua tidak dibanjiri pesan saat admin merapikan data.
- Absensi per mata pelajaran (`/attendance/submit` oleh guru) **tidak** termasuk v1. Hanya absensi harian datang/pulang.
- Nama petugas yang mengubah tidak ditampilkan, cukup "sekolah".

### 5.4 Pengaturan

v1: satu saklar di konfigurasi absensi LMS (`attendance_feature_setting`, `feature_code = 'mobile_push'`), yaitu "Kirim Notifikasi Aplikasi", default **aktif** (tidak ada baris = aktif). CHECK `feature_code` di database lama diperluas otomatis saat saklar disimpan. Pengguna bisa mematikan notifikasi dari pengaturan Android (per channel).

## 6. Data baru

Skema inti (milik `main`) di `database/newtable.sql` + patch `database/patches/<tanggal>_mobile_app.sql`:

```sql
CREATE TABLE IF NOT EXISTS public.u_mobile_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       INT NOT NULL REFERENCES public.u_users(id) ON DELETE CASCADE,
  device_name   TEXT,
  app_version   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL,          -- created_at + 90 hari
  revoked_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_u_mobile_sessions_user ON public.u_mobile_sessions(user_id) WHERE revoked_at IS NULL;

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
CREATE INDEX IF NOT EXISTS idx_u_mobile_devices_user ON public.u_mobile_devices(user_id) WHERE is_active;

CREATE TABLE IF NOT EXISTS public.u_mobile_notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES public.u_users(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,              -- 'attendance_checkin' | 'attendance_checkout' | 'attendance_update'
  ref_key     TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at     TIMESTAMPTZ,
  UNIQUE (user_id, category, ref_key)
);
CREATE INDEX IF NOT EXISTS idx_u_mobile_notifications_user ON public.u_mobile_notifications(user_id, created_at DESC);
```

Job pg-boss harian menghapus riwayat notifikasi yang lebih dari 90 hari, serta sesi yang sudah kedaluwarsa atau dicabut lebih dari 30 hari lalu. `gen_random_uuid()` sudah bawaan PostgreSQL 13+.

## 7. Pembagian kerja per branch

| # | Branch | Pekerjaan | File |
|---|---|---|---|
| 1 | `main` | Peta kepemilikan: tambah `mobile: ["mobile/"]` ke `FEATURE_OWNED_PATHS`; `server/router/mobile/` dan `server/services/push/` ke `MAIN_OWNED_PATHS` | `scripts/ci/shared-paths.js` |
| 2 | `main` | `app-info`, perangkat, inbox notifikasi; daftarkan `/api/mobile` | `server/router/mobile/`, `server/router/registerApiRoutes.js` |
| 3 | `main` | Service push + worker pg-boss | `server/services/push/` |
| 4 | `main` | Login mobile: buat sesi + JWT 90 hari + `token` di body; logout baca Bearer & cabut sesi; ganti kata sandi/nonaktifkan akun mencabut semua sesi | `server/router/auth/RouterAuth.js`, router reset kata sandi/aktivasi pengguna (center/academic) |
| 5 | `main` | Tabel baru | `database/newtable.sql`, `database/patches/…_mobile_app.sql` |
| 6 | `main` | Bagian "Aplikasi mobile" di CLAUDE.md root | `CLAUDE.md` |
| 7 | `main` | Workflow `build-mobile.yml` (jalan hanya untuk `feature/mobile` + path `mobile/**`), lalu merge manual ke semua `feature/*` (aturan §0.6) | `.github/workflows/` |
| 8 | `feature/lms` | `authorize.js` menerima Bearer + cek sesi `sid` | `server/middleware/authorize.js` |
| 9 | `feature/lms` | `/api/lms/mobile/home`, `/api/lms/mobile/attendance`, `notifyGatePush` di scan RFID, `notifyAttendanceUpdate` di koreksi manual/hapus, saklar di konfigurasi absensi | `server/router/lms/mobile/`, `server/router/lms/RouterAttendance.js`, `server/router/lms/index.js`, `database/attendance_schema.sql` |
| 10 | `feature/mobile` | Aplikasi Expo | `mobile/` saja |

Urutan: 1 → 2–5 di `main` → tunggu sync → 8–9 di `feature/lms` → produk ter-publish → 10 bisa diuji ke server staging. Langkah 10 bisa dimulai paralel dengan mock API (§9).

`feature/mobile`:
- **tidak** di-compose ke `release/*` mana pun, karena aplikasi tidak di-deploy ke server sekolah;
- **tidak** masuk daftar `sync-main-to-features.yml`. Merge `origin/main` secara manual bila butuh perubahan `CLAUDE.md`/workflow;
- hanya boleh mengubah `mobile/`.

## 8. Struktur folder `mobile/`

Sudah dibuat sebagai boilerplate. Folder berisi `.gitkeep` = belum diisi.

```text
mobile/
├── CLAUDE.md                # aturan proyek (+ @AGENTS.md: panduan Expo SDK 58)
├── AGENTS.md                # dari template Expo
├── README.md                # cara menjalankan & build
├── docs/RANCANGAN.md
├── app.config.js            # nama, package id, varian, plugin notifikasi & splash
├── eas.json                 # profil development / preview / production
├── eslint.config.js         # eslint-config-expo
├── package.json             # terpisah dari root dan client; jest-expo
├── mock/                    # mock API + halaman ujian tiruan (token ABC123)
├── modules/exam-guard/      # modul native lokal: fokus jendela & split screen (§4.7)
├── src/
│   ├── app/                 # expo-router (konvensi SDK 58: rute di src/app)
│   │   ├── _layout.jsx      # provider: Redux, font, notifikasi
│   │   ├── index.jsx        # redirect sesuai state (domain/token)
│   │   ├── (onboarding)/school.jsx
│   │   ├── (auth)/login.jsx
│   │   └── (tabs)/_layout.jsx, home.jsx, menu/ (Absensi + menu lain), notifications.jsx, account.jsx
│   ├── api/                 # RTK Query: baseQuery dinamis (domain + Bearer), endpoint per domain
│   ├── features/            # school, auth, home, attendance, notifications, account, app, menu,
│   │                        # academic, points, finance, tahfiz, profile, documents, lms, cbt
│   ├── push/                # registrasi token, handler tap, channel Android
│   ├── storage/             # SecureStore (token), AsyncStorage (domain, info sekolah)
│   ├── theme/               # tokens.js (palet, spacing, radius, tipografi)
│   ├── ui/                  # komponen bersama (lihat ../CLAUDE.md §4) + icons.js (ikon lucide per file)
│   └── utils/               # normalizeDomain, format tanggal id-ID (Asia/Jakarta), versi
└── assets/                  # ikon aplikasi, splash, ikon notifikasi (monokrom)
```

## 9. Rilis & kualitas

### 9.1 Identitas aplikasi

| Item | Bisa diganti setelah rilis? | Keterangan |
|---|---|---|
| **Package id** (`android.package`) | **Tidak, selamanya.** Mengganti = aplikasi baru, unduhan, rating, dan pengguna mulai dari nol | Format nama domain terbalik dari domain **yang Anda miliki**, mis. domain `educore.id` → `id.educore.app`. Harus unik di seluruh Play Store. **Final: `id.educore.app`** (2026-11-28) |
| Nama di Play Store | Ya | Maks. 30 karakter, mis. "EduCore – Siswa & Orang Tua". Cek dulu tidak bentrok dengan merek/aplikasi lain bernama EduCore |
| Nama di layar HP | Ya | `name` di `app.config.js` ("EduCore") |
| Akun developer | Aplikasi bisa dipindah antar akun (app transfer), tetapi prosesnya repot | Lihat 9.2 |

Varian development/preview otomatis memakai `<package>.dev` / `<package>.preview` agar bisa terpasang berdampingan dengan versi Play Store di HP yang sama.

### 9.2 Akun Play Console: perorangan vs organisasi

| | Perorangan | Organisasi |
|---|---|---|
| Biaya | US$25 sekali bayar | US$25 sekali bayar |
| Verifikasi | KTP/identitas + alamat + nomor HP | Badan usaha (PT/CV/yayasan) + **nomor D-U-N-S** (gratis, pengurusan bisa sampai ±30 hari) + situs web organisasi |
| Nama penerbit di Play Store | Nama asli pemilik akun | Nama organisasi |
| Syarat sebelum production | Akun yang dibuat setelah 13 Nov 2023 wajib **closed testing ≥12 tester yang ikut terus-menerus selama 14 hari**, baru bisa mengajukan akses production | Tidak ada syarat 12 tester |
| Kesan bagi sekolah & orang tua | Penerbit nama pribadi | Lebih meyakinkan untuk aplikasi yang memegang data siswa |

Saran: **akun organisasi** bila sudah ada badan usahanya. Urus D-U-N-S sekarang, karena memakan waktu paling lama, paralel dengan pengerjaan kode. Bila memakai akun perorangan, 12 tester bisa diambil dari guru/orang tua sekolah pilot, dan closed testing sekaligus menjadi uji lapangan. Mereka harus tetap terdaftar selama 14 hari penuh dan benar-benar memakai aplikasinya.

### 9.3 Kebijakan Play

- **Target audience**: 13–15, 16–17, dan 18+ (orang tua). Siswa termuda 15 tahun, jadi tidak memilih kelompok di bawah 13 tahun dan **Families Policy tidak berlaku**. Konten tetap harus sesuai untuk remaja: tanpa iklan dan tanpa konten pengguna publik.
- **Data Safety**: data yang dikumpulkan = nama, username, ID pengguna, data absensi, dan token perangkat (untuk notifikasi). Dienkripsi saat transit. Tidak dijual dan tidak dibagikan, kecuali ke penyedia notifikasi (Expo/Firebase) sebagai pemroses. Pengguna bisa meminta penghapusan data lewat sekolah.
- **Kebijakan privasi**: URL publik (mis. halaman di situs EduCore). Isinya juga menjelaskan bahwa data disimpan di server masing-masing sekolah.
- **Akses untuk reviewer**: wajib menyediakan server demo + akun siswa dan orang tua di "App access", lengkap dengan domain yang harus dimasukkan.
- **Izin**: hanya `POST_NOTIFICATIONS` dan internet. Izin penyimpanan dan overlay diblokir di `app.config.js`.

### 9.4 Build, rilis, dan pengujian

- **Build**: EAS Build paket Free menghasilkan AAB yang ditandatangani lewat Play App Signing. Keystore upload dikelola EAS. `versionCode` di-auto-increment EAS (`appVersionSource: remote`).
- **Jalur rilis**: internal testing → closed testing (sekolah pilot) → production. `eas submit` mengunggah ke track internal sebagai draft, memakai service account Google Play (gratis).
- **Tanpa OTA**: `expo-updates` tidak dipakai (§9.5). Semua perbaikan, termasuk JS kecil, dirilis sebagai versi baru di Play Store. Karena itu perbaikan butuh waktu review Google (biasanya beberapa jam sampai beberapa hari). Fitur penting dicek dulu di track internal.
- **Pengujian**: Jest (`jest-expo`) + React Native Testing Library untuk `normalizeDomain`, baseQuery, dan reducer. Uji manual di Android 7.0 (API 24) & terbaru, layar 360dp, font scale 1.3x.
- **Mock API**: `mobile/mock/` agar pengembangan aplikasi tidak menunggu langkah 2–9.

### 9.5 Biaya: semua layanan di paket gratis

Dicek 2026-11-28 dari halaman harga resmi. Cek ulang sebelum rilis, karena paket bisa berubah.

| Layanan | Paket | Biaya | Batas yang relevan | Cara tetap gratis |
|---|---|---|---|---|
| Expo Push Service | — | **Gratis** ("no cost associated with sending notifications") | 600 notifikasi/detik **per proyek**, dipakai bersama semua server sekolah. Maks. 100 pesan per request. Tanpa SLA | Worker mengirim per batch ≤100 dan retry dengan backoff saat `TOO_MANY_REQUESTS`. Contoh: 20 sekolah × 1.000 siswa × 2 penerima dalam 30 menit pagi ≈ 22/detik, jauh di bawah batas |
| Firebase Cloud Messaging | Spark | **Gratis** (produk no-cost, tanpa data pembayaran) | — | Proyek Firebase hanya dipakai untuk FCM. Jangan mengaktifkan produk berbayar (Firestore/Functions/Storage) di proyek ini |
| EAS Build | Free | **Gratis**, tidak pernah ditagih biaya kelebihan | 15 build Android/bulan, antrean prioritas rendah (bisa 90+ menit), timeout 45 menit | Build production hanya untuk rilis. Pengembangan harian memakai satu development build + Metro (tanpa build ulang). Bila kuota habis: tunggu tanggal 1, atau build lokal (`eas build --local`) di Linux/macOS/WSL. Windows tidak didukung untuk build lokal |
| EAS Update (OTA) | Free | Gratis, tetapi hanya 1.000 pengguna aktif/bulan | Pasti terlewati dengan banyak sekolah | **Tidak dipakai** di v1 |
| EAS Submit | Free | Gratis | — | — |
| Akun Expo | Free | Gratis | — | Akun tim/organisasi, bukan akun pribadi developer |
| Google Play Console | — | **US$25 sekali bayar** (satu-satunya biaya, tidak bisa dihindari) | — | — |
| Server sekolah | — | Sudah ada | — | Push dikirim dari server sekolah yang sudah berjalan; tidak ada backend pusat |

Aturan: **jangan menambah layanan berbayar** (Sentry berbayar, CodePush/OTA berbayar, backend pusat, paket EAS Starter) tanpa persetujuan. Untuk laporan crash, gunakan Play Console (Android vitals), yang gratis.

## 10. Keputusan & pertanyaan terbuka

Sudah diputuskan (2026-11-28):
- sesi mobile 90 hari yang bisa dicabut;
- siswa termuda 15 tahun (bukan aplikasi anak);
- koreksi absensi ikut dikirim;
- package id `id.educore.app` final;
- semua layanan di paket gratis, tanpa OTA (§9.5);
- closed testing memakai sekolah pilot.

Sudah diputuskan (2026-12-02):
- ujian CBT bisa dikerjakan di aplikasi lewat WebView + penjaga native, dengan aturan server yang sama dengan web (§4.7);
- panel notifikasi, telepon masuk, pindah aplikasi, jendela mengambang, dan split screen dihitung keluar ujian dengan masa tenggang yang sama seperti pindah tab di web;
- modul native lokal `modules/exam-guard` disetujui sebagai pengecualian `mobile/CLAUDE.md` §1.

Masih terbuka:

1. **Jenis akun Play Console** (perorangan atau organisasi, §9.2). Biayanya sama, US$25.
2. **Enhanced push security**: pasang `EXPO_ACCESS_TOKEN` di setiap server sekolah (gratis, mencegah pihak lain mengirim push memakai token perangkat yang bocor)? Usulan: ya, diaktifkan sebelum rilis production.
3. **Aplikasi iOS** di masa depan? Rancangan ini sudah siap (Expo), tetapi v1 hanya Android (`platforms: ["android"]`). Akun Apple Developer **berbayar** (US$99/tahun), jadi butuh keputusan biaya tersendiri.
