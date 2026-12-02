# Mock API

Server Node kecil (tanpa dependency) yang meniru kontrak [../docs/RANCANGAN.md §4](../docs/RANCANGAN.md#4-kontrak-api), agar aplikasi bisa dikembangkan sebelum endpoint di `main`/`feature/lms` selesai. Pesan error-nya disamakan dengan server asli (`RouterAuth.js`, `authorize.js`).

```bash
npm run mock                                  # port 4000
```

Di PowerShell, env diatur dengan `$env:NAMA="nilai"; npm run mock`.

Di aplikasi (build **development**, karena http dan IP hanya diizinkan di sana), masukkan domain yang dicetak saat server mulai:

| Perangkat | Domain |
|---|---|
| HP di Wi-Fi yang sama | `192.168.x.x:4000` (IP LAN komputer) |
| Emulator Android | `10.0.2.2:4000` |

## Akun

| Username | Kata sandi | Role | Catatan |
|---|---|---|---|
| `siswa` | `siswa123` | student | Ahmad Fauzi (id 101) |
| `siswa2` | `siswa123` | student | Siti Aminah (id 102) |
| `siswa3` | `siswa123` | student | Rina Kartika (id 103) |
| `ortu` | `ortu123` | parent | 2 anak: 101, 102 |
| `ortu1` | `ortu123` | parent | 1 anak: 103 (ChildSwitcher tersembunyi) |
| `guru` | `guru123` | teacher | Untuk menguji penolakan role di aplikasi |

Data absensi dibuat deterministik per siswa dan tanggal (Sabtu/Minggu = libur). Inbox notifikasi diisi riwayat 7 hari terakhir. Semua data hanya di memori, jadi hilang saat server dimatikan.

## Endpoint kontrak

- `GET /api/mobile/app-info`
- `POST /api/auth/signin` (token di body hanya bila header `X-Client: educore-mobile`), `GET /api/auth/load-user`, `POST /api/auth/logout`
- `POST /api/mobile/devices`, `DELETE /api/mobile/devices/:token`
- `GET /api/mobile/notifications?cursor=&limit=`, `POST /api/mobile/notifications/read`
- `GET /api/lms/mobile/home`, `GET /api/lms/mobile/attendance?student_id=&month=YYYY-MM`
- `GET /api/lms/mobile/academic-report?student_id=&month=1..12`, `GET /api/lms/mobile/points?student_id=` (orang tua; siswa mendapat datanya sendiri)
- `GET /api/finance/mobile/bills?student_id=`, `POST /api/finance/mobile/payments` (JSON atau multipart dengan `proof_file`; orang tua), `GET /api/finance/mobile/savings?student_id=` (orang tua & siswa)
- `GET /api/tahfiz/mobile/report?student_id=` (orang tua & siswa)
- Khusus siswa: `GET /api/lms/mobile/schedule`, `GET /api/lms/mobile/subjects`, `GET /api/lms/mobile/subjects/:id` (mapel IPA sengaja tanpa materi), `GET /api/cbt/mobile/exams` (ada ujian berlangsung, mendatang, dan selesai relatif ke jam sekarang), `GET /api/finance/mobile/class-cash`
- `GET`/`PUT /api/database/mobile/student?student_id=` (orang tua; PUT hanya mengubah field yang dikirim)
- `GET`/`POST /api/database/mobile/documents?student_id=`, `DELETE /api/database/mobile/documents/:id`, `GET /api/database/mobile/documents/:id/file` (orang tua; berkas disimpan di memori, anak 102 sudah punya contoh Kartu Keluarga)

## Simulasi

| Request | Kegunaan |
|---|---|
| `GET /__mock` | Konfigurasi, akun, sesi aktif, perangkat terdaftar |
| `POST /__mock/scan` `{ "student_id": 101, "event": "checkin" }` | Scan RFID sekarang: absensi hari ini ditimpa, notifikasi masuk ke inbox siswa + orang tuanya. `event`: `checkin` / `checkout` |
| `POST /__mock/correct` `{ "student_id": 101, "date": "2026-11-28", "status": "izin" }` | Koreksi absensi oleh sekolah (kategori `attendance_update`) |
| `POST /__mock/revoke-all` | Cabut semua sesi untuk menguji 401 → "Sesi berakhir" |

Mock belum mengirim push sungguhan ke HP. Push diuji ke server staging setelah `main` + `feature/lms` selesai (Fase 5).

## Env untuk menguji kondisi gagal

| Env | Efek |
|---|---|
| `PORT` | Port (default `4000`) |
| `MOCK_DELAY_MS` | Jeda tiap respons, untuk melihat Skeleton (default `300`) |
| `MOCK_MOBILE_ENABLED=false` | "Sekolah ini belum mendukung aplikasi EduCore" |
| `MOCK_MIN_APP_VERSION=9.0.0` | "Perbarui aplikasi EduCore untuk melanjutkan" |
| `MOCK_NOT_EDUCORE=1` | "Domain ini bukan server EduCore" |
| `MOCK_PAYMENT_MODE` | Cara bayar sekolah: `bank_transfer` (default), `midtrans`, `unavailable` |
| `MOCK_PRODUCT` | Produk yang ditiru: `cbt-db-lms-finance-tahfiz` (default), `cbt-db-lms-finance` (tanpa tahfiz), `cbt-db-lms-tahfiz` (tanpa keuangan). Menentukan `domains` dan `mobile.features` |
| `MOCK_FEATURES=` | Menimpa daftar `mobile.features` (koma). Fitur siswa berawalan `student:` (RANCANGAN.md §4.6), mis. `student:cbt_exams`. Kosong = sembunyikan fitur (siswa dan orang tua hanya melihat Absensi) |
| `MOCK_EXAM_TOKEN` | Token ujian CBT (default `ABC123`). Masa tenggang keluar ujian 10 detik, batas 3 pelanggaran. Halaman ujian tiruan ada di `/computer-based-test/start` (RANCANGAN.md §4.7). Tanpa `student:cbt_take` di `MOCK_FEATURES`, ujian dibuka di website seperti server lama |
