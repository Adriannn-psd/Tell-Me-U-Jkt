"use client";

/**
 * Tab yang dibuka SEKARANG untuk diarahkan NANTI.
 *
 * `window.open()` yang dipanggil setelah `await` sudah berada di luar tumpukan
 * pemanggilan gestur kliknya, dan browser memblokirnya sebagai popup: tanpa
 * error, tanpa tab, tanpa jejak di console. Gejalanya persis "tombol Export
 * diklik, tidak terjadi apa-apa" — padahal servernya sudah membuat
 * spreadsheet-nya dengan benar.
 *
 * Karena itu tab-nya dibuka lebih dulu, masih di dalam handler klik, lalu
 * diarahkan ke URL-nya begitu server menjawab. Selama menunggu, tab-nya diisi
 * pesan supaya tidak terlihat seperti tab kosong yang macet.
 */

export type DeferredTab = {
  /**
   * Arahkan tab ke URL tujuan. Mengembalikan `false` kalau tab-nya tidak pernah
   * ada (diblokir) atau sudah ditutup pengguna — pemanggil WAJIB menyiapkan
   * jalan lain, mis. tautan yang terlihat di halaman.
   */
  navigate: (url: string) => boolean;
  /** Tutup tab tunggunya kalau prosesnya gagal, supaya tidak meninggalkan tab nyangkut. */
  cancel: () => void;
};

export function openDeferredTab(message = "Menyiapkan…"): DeferredTab {
  let tab: Window | null = null;
  try {
    tab = window.open("", "_blank");
  } catch {
    tab = null;
  }

  if (tab) {
    try {
      // about:blank satu origin dengan pembukanya, jadi boleh ditulisi. Kalau
      // browsernya menolak, tab kosong tetap lebih baik daripada gagal total —
      // karena itu dibungkus try sendiri.
      tab.document.write(
        `<!doctype html><html lang="id"><head><meta charset="utf-8">` +
          `<title>${message}</title></head>` +
          `<body style="margin:0;display:flex;align-items:center;justify-content:center;` +
          `height:100vh;background:#0a0a0b;color:#f5f5f7;` +
          `font:600 15px/1.5 system-ui,-apple-system,sans-serif">${message}</body></html>`
      );
      tab.document.close();
    } catch {
      /* biarkan kosong */
    }
  }

  return {
    navigate(url: string) {
      if (!tab || tab.closed) return false;
      try {
        tab.location.replace(url);
        tab.focus();
        return true;
      } catch {
        return false;
      }
    },
    cancel() {
      if (tab && !tab.closed) {
        try {
          tab.close();
        } catch {
          /* tab yang tidak mau ditutup bukan alasan menggagalkan apa pun */
        }
      }
    },
  };
}
