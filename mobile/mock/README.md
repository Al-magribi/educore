# Mock API

Belum diisi. Rencananya: server Express kecil yang meniru kontrak di [../docs/RANCANGAN.md §4](../docs/RANCANGAN.md#4-kontrak-api), supaya aplikasi bisa dikembangkan sebelum endpoint di `main`/`feature/lms` selesai.

Endpoint yang ditiru:

- `GET /api/mobile/app-info`
- `POST /api/auth/login`, `GET /api/auth/load-user`, `POST /api/auth/logout`
- `POST /api/mobile/devices`, `DELETE /api/mobile/devices/:token`
- `GET /api/mobile/notifications`, `POST /api/mobile/notifications/read`
- `GET /api/lms/mobile/home`, `GET /api/lms/mobile/attendance`

Data contoh: 1 akun siswa, 1 akun orang tua dengan 2 anak, 1 akun guru (untuk menguji penolakan role).
