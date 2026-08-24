"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";

interface PhotoDetail {
  id: string;
  scannerName: string;
  scannedName: string;
  scannerIg?: string;
  scannedIg?: string;
  /** true = pemirsa yang memindai QR, false = QR pemirsa yang dipindai. */
  iAmScanner?: boolean;
  photoUrl: string;
  /**
   * Pemiliknya menghapus baris (atau sel foto) mutualan ini dari spreadsheet-nya.
   *
   * Fotonya masih utuh di server — yang hilang cuma izin menampilkannya. Karena itu
   * `photoUrl` datang kosong dari server saat ini true (lihat /api/ospek/board), dan
   * keadaan ini punya jalan keluarnya sendiri: Pulihkan atau foto ulang.
   */
  photoHidden?: boolean;
  /** Lawan pemirsa — dipakai "Foto lagi dengan orang ini" untuk melompati QR. */
  friendId?: string;
  friendName?: string;
  createdAt: string;
}

/**
 * Satu orang di panel info: perannya, namanya, dan Instagram-nya.
 *
 * Sebelumnya panel ini cuma menulis "A & B" dengan satu `@handle` menggantung di
 * bawahnya, jadi tiga hal tidak terjawab: siapa yang memindai siapa, `@handle`
 * itu milik yang mana, dan apakah itu username situs ini atau Instagram.
 * Perannya sekarang jadi label, tiap nama membawa Instagram-nya sendiri, dan
 * ikon + tautan instagram.com yang menjelaskan jenis handle-nya.
 */
function PersonRow({
  role,
  name,
  instagram,
  isMe,
}: {
  role: string;
  name: string;
  instagram?: string;
  isMe?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 rounded-full bg-[var(--color-brand-red)]/20 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 text-[var(--color-brand-red)]">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
          <circle cx="12" cy="7" r="4"/>
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] text-[var(--color-text-2)] font-semibold uppercase tracking-wide">{role}</p>
        {/*
          Nama di sini TIDAK boleh dipotong. Di ubin galeri `truncate` masih wajar
          — ubinnya kecil dan namanya cuma pengingat — tapi panel ini justru satu-
          satunya tempat yang menjawab "siapa ini". Nama panjang seperti
          "VERONICA STANDY CHRISTIANI" kena elipsis di kolom 360px, jadi biarkan
          membungkus ke baris berikutnya.
        */}
        <p className="text-white font-bold text-sm break-words">
          {name}
          {isMe && (
            <span className="ml-1.5 align-middle text-[10px] font-bold uppercase tracking-wide text-[var(--color-text-3)] border border-white/15 rounded px-1.5 py-0.5">
              Kamu
            </span>
          )}
        </p>
        {instagram ? (
          <a
            href={`https://instagram.com/${instagram}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 inline-flex items-center gap-1 text-[var(--color-brand-red)] text-xs font-medium hover:underline"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
              <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
              <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
            </svg>
            <span className="break-all">@{instagram}</span>
          </a>
        ) : (
          <p className="mt-0.5 text-xs text-[var(--color-text-3)]">Instagram belum ditautkan</p>
        )}
      </div>
    </div>
  );
}

export default function PhotoDetailModal({
  photo,
  onClose,
  onDeleted,
  onRestored,
  onRetake,
}: {
  photo: PhotoDetail;
  onClose: () => void;
  onDeleted: (id: string) => void;
  /** Barisnya sudah ditulis kembali ke spreadsheet; ubin galerinya ikut diperbarui. */
  onRestored?: (id: string, photoUrl: string) => void;
  onRetake?: (friendId: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [restoring, setRestoring] = useState(false);

  /*
    Sekarang bentuknya popup di desktop, jadi dua kebiasaan popup harus ada:
    Esc menutup, dan klik di luar kartunya menutup. Esc di-pasang di sini, bukan
    di elemen overlay-nya, karena overlay-nya tidak pernah dapat fokus keyboard.

    Kalau konfirmasi hapus sedang terbuka, Esc membatalkan konfirmasinya dulu —
    supaya tidak ada jalur di mana satu tekan Esc menutup modal sementara jari
    berikutnya sudah menuju "Ya, Hapus".
  */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || deleting || restoring) return;
      if (confirmDelete) setConfirmDelete(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmDelete, deleting, restoring, onClose]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/ospek/scan/${photo.id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.success) {
        onDeleted(photo.id);
      } else {
        toast.error(data.error || "Gagal menghapus foto");
      }
    } catch {
      toast.error("Terjadi kesalahan jaringan");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  /**
   * Pulihkan: tulis kembali barisnya ke spreadsheet, lalu tampilkan fotonya lagi.
   *
   * URL-nya diambil dari jawaban server, bukan dari `photo.photoUrl` — nilai itu
   * sengaja dikosongkan /api/ospek/board selama fotonya tersembunyi, jadi memakainya
   * akan "memulihkan" ke gambar kosong.
   */
  const handleRestore = async () => {
    setRestoring(true);
    try {
      const res = await fetch(`/api/ospek/scan/${photo.id}/restore`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.success) {
        onRestored?.(photo.id, data.photoUrl || "");
        toast.success("Foto dipulihkan dan barisnya ditulis ulang di spreadsheet.");
      } else {
        toast.error(data.error || "Gagal memulihkan foto");
      }
    } catch {
      toast.error("Terjadi kesalahan jaringan");
    } finally {
      setRestoring(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  };

  return (
    /*
      Di HP: satu layar penuh, foto di atas dan panel info sebagai lembar bawah.
      Dari md: jadi dialog di tengah dengan lebar terbatas, foto di kiri dan
      panel info sebagai kolom kanan yang bisa di-scroll sendiri. Sebelumnya
      tata letak HP-nya dipakai apa adanya di desktop 1920px — fotonya melebar
      sampai raksasa dan panel infonya jadi satu baris tipis selebar layar.

      Latarnya gradien, bukan `bg-black/95`. Hitam rata membuat foto potret
      (hampir semua foto ospek) mengapung di kotak hitam raksasa tanpa arah.
      Gradiennya dibuat dari CSS murni, BUKAN dari fotonya sendiri yang di-blur:
      `blur` pada gambar selebar layar adalah efek yang paling mahal di HP, dan
      aturan `data-lowfx` di app/globals.css hanya mematikan `backdrop-filter`,
      jadi bloom berbasis blur akan tetap jalan justru di HP yang paling lemah.

      z-[70] harus di atas Sidebar (`fixed z-60`), dan <main> di app/ospek/page.tsx
      tidak boleh membuat stacking context, kalau tidak angka ini tidak berarti apa-apa.
    */
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-gradient-to-b from-[#1b1b21] via-[#0c0c0f] to-black md:items-center md:justify-center md:p-8 animate-in fade-in duration-200"
      onClick={(e) => {
        // Hanya klik pada overlay-nya sendiri yang menutup; klik di dalam kartu
        // ikut menggelembung ke sini dengan target !== currentTarget.
        if (e.target === e.currentTarget && !deleting && !restoring) onClose();
      }}
    >
      {/* Sapuan merah tipis dari atas supaya latarnya punya arah, bukan cuma gelap rata. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-2/3 bg-[radial-gradient(70%_100%_at_50%_0%,rgba(229,39,31,0.16),transparent_70%)]"
      />

      <div className="relative flex flex-1 min-h-0 flex-col w-full md:flex-none md:flex-row md:h-[85vh] md:max-h-[820px] md:max-w-5xl md:overflow-hidden md:rounded-3xl md:border md:border-white/10 md:bg-gradient-to-b md:from-[#15151a] md:to-[#0b0b0d] md:shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)]">

      {/* Kolom kiri (desktop) / bagian atas (HP): tombol tutup + foto */}
      <div className="flex flex-1 min-h-0 min-w-0 flex-col">

      {/* Top bar */}
      <div className="flex items-center justify-between px-5 pt-12 pb-3 md:px-4 md:pt-4">
        <button
          onClick={onClose}
          className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center backdrop-blur-md text-white hover:bg-white/20 transition"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
            <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
          </svg>
        </button>
        <span className="text-white/60 text-sm font-medium">Detail Foto</span>
        <div className="w-10" />
      </div>

      {/* Photo */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-4 py-2 overflow-hidden md:p-4 md:pt-0">

        {photo.photoHidden ? (
          /*
            Fotonya tidak ditampilkan, tapi keadaannya dijelaskan — dan dijelaskan
            bahwa fotonya masih ada. Tanpa kalimat itu, satu-satunya kesimpulan yang
            bisa diambil dari layar ini adalah "fotoku hilang", dan tombol Pulihkan
            di panel sebelah jadi terlihat seperti tebakan.
          */
          <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-10 text-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-14 h-14 text-[var(--color-text-3)]">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <path d="m3 3 18 18"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
            <p className="text-white font-bold text-sm">Foto telah dihapus dari spreadsheet</p>
            <p className="text-[var(--color-text-3)] text-xs leading-relaxed">
              Fotonya masih tersimpan — cuma barisnya yang hilang dari spreadsheet kamu.
              Pulihkan untuk menulisnya kembali, atau ambil foto baru dengan orang ini.
            </p>
          </div>
        ) : photo.photoUrl ? (
          <img
            src={photo.photoUrl}
            alt={`${photo.scannerName} & ${photo.scannedName}`}
            className="max-w-full max-h-full object-contain rounded-2xl ring-1 ring-white/10 shadow-[0_25px_70px_-20px_rgba(0,0,0,0.95)]"
          />
        ) : (
          <div className="w-64 h-64 bg-[var(--color-surface)] rounded-2xl flex items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-16 h-16 text-[var(--color-text-3)]">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
          </div>
        )}
      </div>

      </div>

      {/* Info Panel */}
      <div className="bg-gradient-to-b from-[#16161b] to-[#0f0f12] border-t border-white/10 rounded-t-3xl px-6 pt-5 pb-8 space-y-4 md:w-[360px] md:shrink-0 md:overflow-y-auto md:rounded-none md:border-t-0 md:border-l md:bg-none md:bg-[#101014] md:pb-6">

        
        {/* Siapa mutualan dengan siapa, dan arahnya */}
        <PersonRow
          role="Memindai QR"
          name={photo.scannerName}
          instagram={photo.scannerIg}
          isMe={photo.iAmScanner === true}
        />
        <PersonRow
          role="Pemilik QR yang dipindai"
          name={photo.scannedName}
          instagram={photo.scannedIg}
          isMe={photo.iAmScanner === false}
        />

        {/* Date & Time */}
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 text-blue-400">
              <circle cx="12" cy="12" r="10"/>
              <polyline points="12 6 12 12 16 14"/>
            </svg>
          </div>
          <div>
            <p className="text-[10px] text-[var(--color-text-2)] font-semibold uppercase tracking-wide">Waktu mutualan</p>
            <p className="text-white text-sm font-semibold">{formatDate(photo.createdAt)}</p>
            <p className="text-[var(--color-text-3)] text-xs">{formatTime(photo.createdAt)} WIB</p>
          </div>
        </div>

        {/*
          Dua jalan keluar dari keadaan "dihapus dari spreadsheet", dan urutannya
          disengaja: Pulihkan lebih dulu karena itu yang tidak menghabiskan apa pun.
          "Foto lagi" ditaruh di bawahnya sebagai tombol garis, bukan tombol penuh —
          mengambil foto baru berarti foto yang lama ditimpa.
        */}
        {photo.photoHidden && (
          <div className="space-y-2 pt-1">
            <button
              onClick={handleRestore}
              disabled={restoring}
              className="w-full py-3 rounded-xl bg-[#0f9d58] text-white font-bold text-sm hover:bg-[#0b8a4a] transition disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {restoring ? (
                <>
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25"/>
                    <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="opacity-75"/>
                  </svg>
                  Memulihkan...
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <path d="M3 12a9 9 0 1 0 3-6.7"/>
                    <polyline points="3 4 3 10 9 10"/>
                  </svg>
                  Pulihkan
                </>
              )}
            </button>
            {photo.friendId && onRetake && (
              <button
                onClick={() => onRetake(photo.friendId!)}
                disabled={restoring}
                className="w-full py-3 rounded-xl border border-[var(--color-border-color)] text-[var(--color-text-2)] font-bold text-sm hover:text-white hover:border-[var(--color-text-3)] transition disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
                  <circle cx="12" cy="13" r="3"/>
                </svg>
                Foto lagi dengan orang ini
              </button>
            )}
          </div>
        )}

        {/* Delete */}
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="w-full py-3 rounded-xl border border-red-500/30 text-red-400 font-bold text-sm hover:bg-red-500/10 transition flex items-center justify-center gap-2"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
            Hapus Foto
          </button>
        ) : (
          <div className="flex gap-3">
            <button
              onClick={() => setConfirmDelete(false)}
              className="flex-1 py-3 rounded-xl bg-[var(--color-surface)] text-[var(--color-text-2)] font-bold text-sm transition"
            >
              Batal
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {deleting ? (
                <>
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25"/>
                    <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="opacity-75"/>
                  </svg>
                  Menghapus...
                </>
              ) : "Ya, Hapus"}
            </button>
          </div>
        )}
      </div>

      </div>
    </div>
  );
}
