'use client';

import { useEffect, useState } from 'react';
import { Image as KonvaImage, Layer } from 'react-konva';
import type { OpenSchemReferenceLayer } from '@openschem/schema';

interface ReferenceLayerProps {
  reference?: OpenSchemReferenceLayer;
  visible: boolean;
  opacity?: number;
}

export function ReferenceLayer({ reference, visible, opacity = 0.35 }: ReferenceLayerProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!reference || reference.type !== 'image' || !reference.dataUrl) {
      setImg(null);
      return;
    }
    let cancelled = false;
    const image = new window.Image();
    image.onload = () => {
      if (!cancelled) setImg(image);
    };
    image.src = reference.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [reference]);

  if (!visible || !img || !reference) return null;

  const pxPerMm = reference.pixelsPerMm ?? 0.1;
  const widthMm = img.naturalWidth / pxPerMm;
  const heightMm = img.naturalHeight / pxPerMm;
  const [ox, oy] = reference.originOffsetMm ?? [0, 0];

  return (
    <Layer listening={false}>
      <KonvaImage
        image={img}
        x={ox}
        y={oy}
        width={widthMm}
        height={heightMm}
        opacity={opacity}
      />
    </Layer>
  );
}
