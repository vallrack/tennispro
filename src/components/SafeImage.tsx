import { useEffect, useState } from 'react';
import { Footprints } from 'lucide-react';
import { isSafeImageUrl } from '../types/store';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
}

export function SafeImage({ src, alt, className = '', containerClassName = '' }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const validSrc = isSafeImageUrl(src) && !failed;

  if (!validSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#181612] text-[#B0A695] select-none ${containerClassName}`}
        role="img"
        aria-label={alt}
      >
        <Footprints className="w-8 h-8 stroke-[1.5] mb-2 text-[#D4A24C]/60" />
        <span className="text-xs px-4 text-center line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}
