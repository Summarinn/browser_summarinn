# PKN Browser untuk macOS

Port Electron terpisah untuk macOS; project WPF Windows tidak diubah. Aplikasi menyediakan browser multi-tab, hotkey global, screenshot monitor yang sedang dipakai pointer, pengiriman screenshot ke Google Lens, dan riwayat screenshot lokal.

## Hotkey

| Hotkey | Fungsi |
| --- | --- |
| `Shift + Option + Z` | Ambil screenshot dan buka Google Lens dengan gambar terunggah |
| `Shift + Option + X` | Tutup tab aktif |
| `Shift + Option + Q` / `E` | Scroll atas / bawah di tab aktif |
| `Shift + Option + R` | Refresh tab aktif |
| `Shift + Option + C` | Minimize / pulihkan jendela |
| `Shift + Option + W/A/S/D` | Pindahkan jendela browser |

Di macOS, `Option` adalah nama untuk tombol yang pada keyboard Windows disebut `Alt`. Hotkey global dapat gagal didaftarkan bila aplikasi lain memakai kombinasi yang sama; statusnya akan terlihat di bar bawah aplikasi.

## Izin dan instalasi

Pada screenshot pertama, izinkan **Screen Recording** untuk PKN Browser melalui **System Settings → Privacy & Security → Screen Recording**, lalu tutup dan buka kembali aplikasi jika macOS memintanya. Aplikasi memilih layar tempat pointer berada. Google Lens memerlukan koneksi internet.

ZIP hasil build berisi aplikasi `.app` unsigned dan tidak notarized. Ekstrak ZIP, pindahkan PKN Browser ke Applications, lalu pada peringatan macOS gunakan Control-click/klik kanan pada aplikasi → **Open** jika Anda mempercayai file ini. Ini bukan installer yang ditandatangani oleh Apple Developer ID.

Paket tersedia terpisah untuk Apple Silicon (`arm64`) dan Intel (`x64`). Build dibuat cross-package dari Linux, bukan dijalankan pada Mac. Karena itu runtime browser, izin Screen Recording, hotkey, dan upload Lens belum diuji pada perangkat macOS; pengujian pertama di Mac tetap diperlukan.

## Build lokal

Memerlukan Node.js. Jalankan `npm install`, lalu `npm run build:mac:arm64` atau `npm run build:mac:x64`. Untuk menjalankan aplikasi pengembangan pada mesin saat ini: `npm start`.
