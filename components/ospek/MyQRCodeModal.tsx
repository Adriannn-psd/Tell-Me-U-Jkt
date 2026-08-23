import { QRCodeSVG } from "qrcode.react";

export default function MyQRCodeModal({ 
  onClose,
  discordId,
  displayName,
  dbUsername,
  initial
}: { 
  onClose: () => void,
  discordId: string,
  displayName: string,
  dbUsername: string,
  initial: string
}) {
  return (
    // z-[70], bukan z-50: Sidebar `fixed z-60` menimpa 260px kirinya di desktop.
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal Content */}
      {/*
        Di HP 320x568 kartu ini tingginya 615px: judul di atas dan tombol Tutup di
        bawah dua-duanya keluar layar. Jarak antar bagian dan ukuran QR-nya
        dikecilkan dulu di layar kecil, `max-h-full overflow-y-auto` jadi jaring
        terakhir buat layar yang lebih pendek lagi.
      */}
      <div className="relative w-full max-w-sm max-h-full overflow-y-auto bg-[var(--color-surface)] border border-[var(--color-border-color)] rounded-[32px] p-6 pt-6 pb-6 sm:pt-10 sm:pb-8 flex flex-col items-center animate-in zoom-in-95 duration-300 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">

        {/* Glow effect behind QR */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-[var(--color-brand-red)] opacity-20 blur-3xl rounded-full pointer-events-none"></div>

        <h2 className="text-xl font-extrabold text-white mb-2 relative z-10">QR Code Saya</h2>
        <p className="text-[var(--color-text-2)] text-sm mb-6 sm:mb-8 text-center relative z-10">Tunjukkan QR ini agar teman bisa mutualan denganmu.</p>

        {/*
          QR Code Container

          Tiga hal yang bikin QR ini susah di-scan sebelumnya, semuanya soal
          rendering, bukan soal isinya:

          - `QRCodeCanvas size={180}` dipaksa turun ke ~152px oleh CSS. Canvas
            adalah bitmap, jadi penyusutan non-integer itu mengaburkan tepi tiap
            modul dan dekoder kehilangan batas hitam/putih. `QRCodeSVG` punya
            viewBox, jadi ia tajam di ukuran CSS apa pun — tidak perlu lagi
            menebak ukuran piksel yang cocok dengan kotaknya.
          - `rounded-lg` menempel di elemen QR-nya, jadi tiga pola pencari di
            sudut ikut terpotong. Itu pola pertama yang dicari dekoder; tanpa
            sudutnya utuh, scan gagal sebelum membaca data. Lengkungnya sekarang
            hanya di kartu putihnya.
          - Tidak ada quiet zone. Spesifikasi QR minta 4 modul kosong di
            sekeliling; `marginSize={4}` menyediakannya di dalam gambar, dan
            padding kartu menambah bantalan putih di luarnya.

          `level="M"` bukan penurunan mutu: Discord ID itu 18 digit, dan di
          level "H" jumlah itu tidak masuk versi 1 sehingga naik ke 25×25 modul.
          Di "M" ia tetap 21×21 — modul ~19% lebih besar di layar yang sama.
          `boostLevel` (default true) tetap menaikkan koreksi galat kalau bisa
          gratis, jadi ketahanannya tidak dikorbankan.

          Kotaknya di HP tetap `w-44` supaya tinggi kartu tidak tumbuh lagi
          (lihat catatan 320x568 di atas). Paddingnya malah dikecilkan jadi
          `p-1`: quiet zone-nya sudah ikut di dalam gambar lewat `marginSize`,
          jadi padding kartu tidak perlu menyumbang jarak lagi dan sisanya bisa
          dipakai modul — ~5,8px per modul, dan kali ini tepiannya tajam.
        */}
        <div className="w-44 h-44 p-1 sm:w-60 sm:h-60 sm:p-2 bg-white rounded-3xl shadow-[0_0_25px_rgba(255,255,255,0.1)] relative z-10 flex items-center justify-center">
          <QRCodeSVG
            value={discordId}
            level="M"
            marginSize={4}
            bgColor="#ffffff"
            fgColor="#000000"
            title={`QR mutualan ${displayName}`}
            className="h-full w-full"
          />
        </div>

        {/* User Info */}
        <div className="mt-5 sm:mt-8 flex flex-col items-center relative z-10">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#3a3a3d] to-[#1c1c1e] flex items-center justify-center text-white font-bold text-lg border-2 border-[var(--color-bg)] mb-3 shadow-md">
            {initial}
          </div>
          <h3 className="text-lg font-bold text-white leading-tight">{displayName}</h3>
          <p className="text-[var(--color-text-2)] text-sm">@{dbUsername}</p>
        </div>

        <button
          onClick={onClose}
          className="mt-5 sm:mt-8 bg-[var(--color-surface-2)] text-white text-sm font-bold px-6 py-2.5 rounded-full hover:bg-[#2a2a30] transition border border-[var(--color-border-color)] relative z-10"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}
