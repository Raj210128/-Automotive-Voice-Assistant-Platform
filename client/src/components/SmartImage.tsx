import { useEffect, useRef, useState } from 'react';
import { Car } from 'lucide-react';
import { getApiUrl } from '../config';

export function resolveVehicleImageSrc(url: string): string {
  if (!url) return '';
  if (url.startsWith('https://upload.wikimedia.org/')) {
    return getApiUrl(`/api/image-proxy?url=${encodeURIComponent(url)}`);
  }
  return url;
}

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  onClick?: () => void;
}

export function SmartImage({
  src,
  alt,
  className = '',
  eager = false,
  onClick,
}: SmartImageProps) {
  const proxied = resolveVehicleImageSrc(src);
  const [currentSrc, setCurrentSrc] = useState(proxied);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setCurrentSrc(resolveVehicleImageSrc(src));
    setFailed(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (failed) {
    return (
      <div
        onClick={onClick}
        className={`flex h-full w-full flex-col items-center justify-center bg-[var(--bg-subtle)] text-[var(--text-muted)] ${className}`}
      >
        <Car className="h-7 w-7 opacity-40" />
        <span className="mt-1 text-[11px] font-medium">Photo unavailable</span>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--bg-subtle)]">
      {!loaded && <div className="skeleton-box absolute inset-0" aria-hidden="true" />}
      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onClick={onClick}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (currentSrc !== src) {
            setCurrentSrc(src);
          } else {
            setFailed(true);
          }
        }}
        className={`${className} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}
