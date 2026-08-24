import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import ProfileLockOverlay, { useProfileCheck } from "@/components/ProfileLockOverlay";

type ScannedOwner = {
  discordId: string;
  fullName: string;
  username: string;
  instagram: string;
  prodi: string;
  kelas: string;
  avatarUrl: string;
};

export default function PreviewConfirmModal({
  onClose,
  onRetake,
  scanSession
}: {
  onClose: () => void,
  onRetake: () => void,
  scanSession: { scannedId: string, photoBase64: string, replace?: boolean }
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");
  const { isComplete, missingInfo } = useProfileCheck();

  // Isi QR cuma Discord ID, jadi siapa pemiliknya harus ditanyakan ke server.
  const [owner, setOwner] = useState<ScannedOwner | null>(null);
  const [ownerState, setOwnerState] = useState<"loading" | "ready" | "error">("loading");
  const [ownerError, setOwnerError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setOwnerState("loading");
    setOwnerError("");

    fetch(`/api/ospek/user/${encodeURIComponent(scanSession.scannedId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success) {
          setOwner(data.user as ScannedOwner);
          setOwnerState("ready");
        } else {
          setOwnerError(data?.error || "Data pemilik QR tidak bisa dibaca");
          setOwnerState("error");
        }
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setOwnerError("Jaringan bermasalah, nama pemilik QR belum termuat");
        setOwnerState("error");
      });

    return () => controller.abort();
  }, [scanSession.scannedId]);

  const handleSimpan = () => {
    setIsUploading(true);
    setUploadProgress(0);
    setError("");
    
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/ospek/scan", true);
    xhr.setRequestHeader("Content-Type", "application/json");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        // Since XHR only tracks client-to-server upload, we cap it at 90% 
        // to leave room for server-to-drive/cloudinary processing
        const percentComplete = Math.round((event.loaded / event.total) * 90);
        setUploadProgress(percentComplete);
      }
    };

    xhr.onload = () => {
      setIsUploading(false);
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.success) {
          setUploadProgress(100);
          setTimeout(() => onClose(), 500); // Tunda sedikit agar user bisa lihat 100%
        } else {
          setError(data.error || "Gagal menyimpan data scan");
        }
      } catch (err) {
        setError("Respons server tidak valid. Coba lagi.");
      }
    };

    xhr.onerror = () => {
      setIsUploading(false);
      setError("Terjadi kesalahan jaringan. Coba lagi.");
    };

    xhr.send(JSON.stringify({
      scannedId: scanSession.scannedId,
      photoBase64: scanSession.photoBase64,
      /*
        Hanya dikirim untuk foto pengganti. Server memakainya untuk memperbarui
        mutualan yang sudah ada, bukan mencoba membuat yang kedua — tanpa ini
        permintaannya ditolak "Kalian sudah pernah mutualan!".
      */
      replace: scanSession.replace === true,
    }));
  };

  if (!isComplete) {
    return <ProfileLockOverlay onClose={onClose} missingInfo={missingInfo} />;
  }

  return (
    /*
      Sama seperti ScannerCameraModal: dari md dibatasi jadi kartu berlebar tetap.
      Fotonya `aspect-[3/4]` selebar induknya, jadi tanpa batas ini di layar
      1920px pratinjaunya jadi 1920×2560 dan tombol Simpan-nya terdorong jauh di
      bawah lipatan. z-[70] supaya tidak ditimpa Sidebar (`fixed z-60`).
    */
    <div className="fixed inset-0 z-[70] flex flex-col bg-[var(--color-bg)] md:items-center md:justify-center md:bg-black/95 md:p-8 animate-in fade-in duration-200">
      <div className="flex flex-1 min-h-0 w-full flex-col md:flex-none md:h-[85vh] md:max-h-[840px] md:w-[440px] md:overflow-hidden md:rounded-3xl md:border md:border-white/10 md:bg-[var(--color-bg)]">

      {/* Top Bar */}
      <div className="flex items-center justify-between px-5 pt-10 pb-4">
        <button 
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-[var(--color-surface)] flex items-center justify-center cursor-pointer text-white hover:bg-[var(--color-surface-2)] transition border border-[var(--color-border-color)]"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
            <path d="M18 6 6 18M6 6l12 12"/>
          </svg>
        </button>
        <span className="text-white font-bold">Preview Hasil</span>
        <div className="w-9" />
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-8 flex flex-col">
        {/* Photo Preview */}
        <div className="w-full aspect-[3/4] bg-[#1a1a1c] rounded-2xl border border-[var(--color-border-color)] overflow-hidden relative mb-6">
          <div className="absolute inset-0 flex items-center justify-center">
            {scanSession.photoBase64 ? (
              <img src={scanSession.photoBase64} alt="Captured" className="w-full h-full object-cover" />
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="w-20 h-20 text-[var(--color-text-3)]">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
              </svg>
            )}
          </div>
          {/* Flash effect overlay */}
          <div className="absolute inset-0 bg-white animate-[flash_0.8s_ease-out_forwards]" />
        </div>

        {/*
          Kartu identitas pemilik QR.

          Dulu isinya `scanSession.scannedId` mentah — 18 digit yang tidak bisa
          dipakai siapa pun untuk memastikan QR-nya benar milik orang di foto.
          Sekarang yang tampil nama lengkap + Instagram-nya, dan Discord ID-nya
          hanya jadi cadangan kalau lookup-nya gagal.
        */}
        <div className="bg-[var(--color-surface)] border border-[var(--color-border-color)] rounded-2xl p-5 mb-auto relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-[var(--color-brand-red)] opacity-5 rounded-full blur-xl -mr-8 -mt-8"></div>

          <div className="flex items-center gap-4 relative z-10">
            <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-[#10b981] to-[#047857] flex items-center justify-center text-white font-bold border-2 border-[var(--color-bg)] shadow-lg">
              <Avatar
                src={owner?.avatarUrl}
                size={48}
                alt={owner?.fullName || ""}
                animate="always"
                fallback={<span>{(owner?.fullName || "?").charAt(0).toUpperCase()}</span>}
              />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-[var(--color-text-2)] font-semibold mb-1 uppercase tracking-wide">
                Mutualan dengan
              </p>

              {ownerState === "loading" ? (
                <>
                  <div className="h-5 w-40 max-w-full rounded bg-[var(--color-surface-2)] animate-pulse" />
                  <div className="mt-2 h-3 w-24 rounded bg-[var(--color-surface-2)] animate-pulse" />
                </>
              ) : ownerState === "ready" && owner ? (
                <>
                  <h3 className="text-lg font-bold text-white leading-tight truncate">
                    {owner.fullName || owner.username || scanSession.scannedId}
                  </h3>

                  {owner.instagram ? (
                    <a
                      href={`https://instagram.com/${owner.instagram}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1.5 text-[var(--color-brand-red)] text-xs font-semibold hover:underline"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5 shrink-0">
                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                      </svg>
                      <span className="truncate">@{owner.instagram}</span>
                    </a>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--color-text-3)]">Instagram belum ditautkan</p>
                  )}

                  {(owner.prodi || owner.kelas) && (
                    <p className="mt-1.5 text-[11px] text-[var(--color-text-2)] truncate">
                      {[owner.prodi, owner.kelas].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <h3 className="font-mono text-sm font-bold text-white leading-tight truncate">
                    {scanSession.scannedId}
                  </h3>
                  <p className="mt-1 text-xs text-amber-400">{ownerError}</p>
                </>
              )}
            </div>
          </div>
        </div>

        {error && <p className="text-red-400 text-xs mt-4 text-center">{error}</p>}

        {/* Action Buttons */}
        <div className="flex items-center gap-3 mt-4">
          <button 
            onClick={onRetake}
            disabled={isUploading}
            className="flex-1 bg-[var(--color-surface-2)] text-white font-bold py-3.5 rounded-xl hover:bg-[#2a2a30] transition border border-[var(--color-border-color)] disabled:opacity-50"
          >
            Ulangi Foto
          </button>
          <button 
            onClick={handleSimpan}
            disabled={isUploading}
            className="flex-1 bg-[var(--color-brand-red)] text-white font-bold py-3.5 rounded-xl transition shadow-[0_4px_14px_rgba(229,39,31,0.4)] disabled:opacity-80 relative overflow-hidden flex justify-center items-center gap-2"
          >
            {isUploading ? (
              <>
                {/* Progress bar background */}
                <div 
                  className="absolute left-0 top-0 bottom-0 bg-white/20 transition-all duration-300 ease-out" 
                  style={{ width: `${uploadProgress}%` }} 
                />
                <span className="relative z-10 flex items-center gap-2 text-sm">
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25"/>
                    <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="opacity-75"/>
                  </svg>
                  Mengupload... {uploadProgress}%
                </span>
              </>
            ) : (
              "Simpan"
            )}
          </button>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes flash {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }
      `}} />
      </div>
    </div>
  );
}
