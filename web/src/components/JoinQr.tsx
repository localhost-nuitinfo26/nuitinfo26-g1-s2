import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** QR code vers le direct, pour que la salle le rejoigne avec un téléphone. */
export function JoinQr({ size = 220, compact = false }: { size?: number; compact?: boolean }) {
  const url = `${location.origin}/`;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#0b1020', light: '#ffffff' } })
      .then(setSrc)
      .catch(() => setSrc(null));
  }, [url, size]);

  if (compact) {
    return (
      <div className="panel flex items-center gap-3 p-2 pr-4">
        {src && <img src={src} alt="" width={size} height={size} className="rounded-lg" />}
        <div className="leading-tight">
          <p className="text-sm text-white/70">Rejoignez le direct</p>
          <p className="font-display text-xl text-gold-300">{location.host}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="panel flex items-center gap-4 p-4">
      {src && <img src={src} alt={`QR code vers ${url}`} width={size} height={size} className="shrink-0 rounded-xl" />}
      <div>
        <p className="text-base text-white/70">📱 Scannez pour suivre le direct, envoyer de l’énergie et voter</p>
        <p className="mt-1 font-display text-2xl break-all text-gold-300">{location.host}</p>
      </div>
    </div>
  );
}
