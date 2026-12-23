import { useEffect, useRef, useState, type WheelEvent, type PointerEvent } from 'react';
import {
  Download,
  Grid,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';

interface ImageCanvasViewProps {
  src: string;
  alt: string;
  caption?: string;
  fileName?: string;
  fileSizeBytes?: number;
  initialWidth?: number;
  initialHeight?: number;
  mimeType?: string;
  compact?: boolean;
  onClose?: () => void;
  onSetAsCover?: () => void;
}

export function ImageCanvasView({
  src,
  alt,
  caption,
  fileName,
  fileSizeBytes,
  initialWidth,
  initialHeight,
  mimeType,
  compact = false,
  onClose,
  onSetAsCover,
}: ImageCanvasViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: initialWidth || 0,
    h: initialHeight || 0,
  });
  const [zoom, setZoom] = useState<number>(1);
  const [fitScale, setFitScale] = useState<number>(1);
  const [mode, setMode] = useState<'fit' | 'manual'>('fit');
  const [rotation, setRotation] = useState<number>(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [checkerboard, setCheckerboard] = useState(false);

  // Recalculate fit scale when stage or image changes
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !naturalSize.w || !naturalSize.h) return;

    const updateFit = () => {
      const rect = el.getBoundingClientRect();
      const pad = compact ? 56 : 72;
      const availW = Math.max(120, rect.width - pad);
      const availH = Math.max(120, rect.height - pad);
      const isRotated = rotation % 180 !== 0;
      const imgW = isRotated ? naturalSize.h : naturalSize.w;
      const imgH = isRotated ? naturalSize.w : naturalSize.h;
      const nextFit = Math.min(1, availW / imgW, availH / imgH);
      setFitScale(nextFit > 0 ? nextFit : 1);
    };

    updateFit();
    const ro = new ResizeObserver(updateFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [naturalSize, rotation, compact]);

  const effectiveScale = mode === 'fit' ? fitScale : zoom;

  const adjustZoom = (delta: number) => {
    setMode('manual');
    setZoom((prev) => {
      const base = mode === 'fit' ? fitScale : prev;
      return Math.min(5, Math.max(0.15, +(base + delta).toFixed(2)));
    });
  };

  const setActualSize = () => {
    setMode('manual');
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const resetToFit = () => {
    setMode('fit');
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 0.15 : -0.15;
    adjustZoom(factor * (effectiveScale > 1.5 ? 1.8 : 1));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = src;
    a.download = fileName || alt.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase() || 'image';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const megapixels =
    naturalSize.w && naturalSize.h
      ? ((naturalSize.w * naturalSize.h) / 1_000_000).toFixed(2)
      : null;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--mica-base)]">
      {/* Toolbar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--stroke-subtle)] bg-[var(--layer-surface)] px-4">
        <div className="min-w-0 flex items-center gap-2 text-xs">
          <span className="truncate font-semibold text-[var(--text-primary)]">{alt}</span>
          {naturalSize.w > 0 && (
            <span className="hidden sm:inline text-[var(--text-tertiary)] tabular-nums whitespace-nowrap">
              · {naturalSize.w} × {naturalSize.h} px
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => adjustZoom(-0.2)}
            aria-label="Zoom out"
            title="Zoom out"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 text-center font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
            {Math.round(effectiveScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => adjustZoom(0.2)}
            aria-label="Zoom in"
            title="Zoom in"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={setActualSize}
            title="Actual pixel size (1:1)"
            className={`ml-1 rounded-md px-2 h-7 text-[11px] font-medium transition-colors whitespace-nowrap ${
              mode === 'manual' && Math.abs(zoom - 1) < 0.02
                ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)]'
            }`}
          >
            1:1
          </button>
          <button
            type="button"
            onClick={resetToFit}
            title="Fit to window"
            className={`rounded-md px-2 h-7 text-[11px] font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
              mode === 'fit'
                ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)]'
            }`}
          >
            <Maximize className="h-3 w-3" />
            <span>Fit</span>
          </button>

          <button
            type="button"
            onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
            title="Rotate counter-clockwise"
            aria-label="Rotate left"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Rotate clockwise"
            aria-label="Rotate right"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCheckerboard((v) => !v)}
            title="Toggle transparency grid"
            aria-label="Toggle transparency grid"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
              checkerboard
                ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--card-hover)]'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>

          {onSetAsCover && (
            <button
              type="button"
              onClick={onSetAsCover}
              className="ml-1 rounded-md border border-[var(--stroke-strong)] bg-[var(--card-surface)] px-2.5 h-7 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--card-hover)] whitespace-nowrap"
            >
              Use as cover
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            title="Save image"
            aria-label="Save image"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close viewer (Esc)"
              aria-label="Close image viewer"
              className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--card-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Zoom & Pan Canvas */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 items-center justify-center overflow-hidden select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        } ${
          checkerboard
            ? 'bg-[image:linear-gradient(45deg,rgba(128,128,128,0.16)_25%,transparent_25%),linear-gradient(-45deg,rgba(128,128,128,0.16)_25%,transparent_25%),linear-gradient(45deg,transparent_75%,rgba(128,128,128,0.16)_75%),linear-gradient(-45deg,transparent_75%,rgba(128,128,128,0.16)_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0]'
            : 'bg-black/[0.04] dark:bg-black/35'
        }`}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${effectiveScale}) rotate(${rotation}deg)`,
            transformOrigin: 'center center',
            maxWidth: 'none',
            maxHeight: 'none',
          }}
          className="rounded-sm shadow-2xl transition-transform duration-75 will-change-transform"
        />
      </div>

      {/* Metadata footer */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-4 border-t border-[var(--stroke-subtle)] bg-[var(--layer-surface)] px-4 text-[11.5px] text-[var(--text-tertiary)]">
        <span className="truncate">{caption || fileName || alt}</span>
        <div className="flex items-center gap-2 tabular-nums whitespace-nowrap shrink-0">
          {naturalSize.w > 0 && <span>{naturalSize.w} × {naturalSize.h}</span>}
          {megapixels && (
            <>
              <span aria-hidden="true">·</span>
              <span>{megapixels} MP</span>
            </>
          )}
          {mimeType && (
            <>
              <span aria-hidden="true">·</span>
              <span>{mimeType.replace('image/', '').toUpperCase()}</span>
            </>
          )}
          {fileSizeBytes !== undefined && fileSizeBytes > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{(fileSizeBytes / 1024).toFixed(fileSizeBytes > 1024 * 1024 ? 0 : 1)} KB</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface ImageLightboxProps {
  image: { src: string; alt: string; caption?: string } | null;
  onClose: () => void;
}

export function ImageLightbox({ image, onClose }: ImageLightboxProps) {
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={image.alt}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
    >
      <div className="h-full w-full max-w-6xl overflow-hidden rounded-xl border border-[var(--stroke-strong)] bg-[var(--mica-base)] shadow-2xl">
        <ImageCanvasView
          src={image.src}
          alt={image.alt}
          caption={image.caption}
          compact
          onClose={onClose}
        />
      </div>
    </div>
  );
}
