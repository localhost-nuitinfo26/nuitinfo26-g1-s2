import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, Play, X } from 'lucide-react';
import type { Photo } from '../lib/types';

export function PhotoWall({ photos, onOpen, limit = 12 }: { photos: Photo[]; onOpen: (p: Photo) => void; limit?: number }) {
  return (
    <section className="panel p-4" aria-labelledby="photos-title">
      <h2 id="photos-title" className="flex items-center gap-2 font-display text-2xl">
        <Camera size={20} className="text-violet-300" aria-hidden /> Mur de photos
      </h2>
      {photos.length === 0 ? (
        <p className="mt-2 text-sm text-white/50">Les photos de la nuit arrivent bientôt 📸</p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-2">
          <AnimatePresence initial={false}>
            {photos.slice(0, limit).map((p) => (
              <motion.li key={p.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                <button onClick={() => onOpen(p)} className="focus-ring relative block aspect-square w-full overflow-hidden rounded-lg" aria-label={`${p.videoUrl ? 'Lire la vidéo' : 'Agrandir'} : ${p.caption}`}>
                  <img src={p.url} alt={p.caption} loading="lazy" className="h-full w-full object-cover transition duration-300 hover:scale-110" />
                  {p.videoUrl && <PlayBadge />}
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/** Pastille « lecture » posée sur la vignette d'une vidéo. */
export function PlayBadge({ size = 18 }: { size?: number }) {
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
      <span className="rounded-full bg-night-950/70 p-2 ring-1 ring-white/30">
        <Play size={size} className="fill-white text-white" />
      </span>
    </span>
  );
}

export function Lightbox({ photo, onClose }: { photo: { url: string; caption: string; videoUrl?: string | null } | null; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!photo) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photo, onClose]);
  return (
    <AnimatePresence>
      {photo && (
        <motion.div className="fixed inset-0 z-40 grid place-items-center bg-night-950/90 p-4 backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} role="dialog" aria-modal="true" aria-label={photo.videoUrl ? 'Vidéo' : 'Photo agrandie'}>
          <motion.figure initial={{ scale: 0.92 }} animate={{ scale: 1 }} className="relative max-h-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            {photo.videoUrl ? (
              <video src={photo.videoUrl} poster={photo.url} controls autoPlay playsInline className="mx-auto block h-[75vh] max-w-full rounded-2xl bg-black object-contain shadow-2xl" aria-label={photo.caption} />
            ) : (
              <img src={photo.url} alt={photo.caption} className="max-h-[80vh] rounded-2xl object-contain shadow-2xl" />
            )}
            <figcaption className="mt-3 text-center text-lg text-white/90">{photo.caption}</figcaption>
            <button ref={closeRef} onClick={onClose} className="focus-ring absolute -top-3 -right-3 rounded-full bg-white/15 p-2 hover:bg-white/25" aria-label="Fermer">
              <X size={20} />
            </button>
          </motion.figure>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
