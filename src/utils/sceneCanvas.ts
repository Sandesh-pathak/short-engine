import type { CaptionStylePreset, SceneBackdropId, VideoScene } from '../types/studio';

export interface BackdropOption {
  id: SceneBackdropId;
  name: string;
  kind: 'photo' | 'editorial';
  imagePath?: string;
  gradient: [string, string];
  accent: string;
}

export const STUDIO_BACKDROPS: BackdropOption[] = [
  {
    id: 'editorial_studio',
    name: 'Architectural Light',
    kind: 'photo',
    imagePath: '/src/assets/images/backdrop_editorial_studio_1797168693220.jpg',
    gradient: ['#1E293B', '#0F172A'],
    accent: '#E2E8F0',
  },
  {
    id: 'science_optics',
    name: 'Optical Prism Slate',
    kind: 'photo',
    imagePath: '/src/assets/images/backdrop_science_optics_1797168692074.jpg',
    gradient: ['#0F172A', '#1E293B'],
    accent: '#93C5FD',
  },
  {
    id: 'urban_dusk',
    name: 'Blue Hour Skyline',
    kind: 'photo',
    imagePath: '/src/assets/images/backdrop_urban_dusk_1797168692573.jpg',
    gradient: ['#0F172A', '#1E3A5F'],
    accent: '#CBD5E1',
  },
  {
    id: 'archive_study',
    name: 'Archival Study Desk',
    kind: 'photo',
    imagePath: '/src/assets/images/backdrop_archive_study_1797168695216.jpg',
    gradient: ['#1C1917', '#292524'],
    accent: '#F5E6D3',
  },
  {
    id: 'slate_minimal',
    name: 'Deep Slate Editorial',
    kind: 'editorial',
    gradient: ['#0F172A', '#1E293B'],
    accent: '#60A5FA',
  },
  {
    id: 'deep_cobalt',
    name: 'Midnight Cobalt',
    kind: 'editorial',
    gradient: ['#0B1530', '#172554'],
    accent: '#93C5FD',
  },
  {
    id: 'warm_charcoal',
    name: 'Charcoal Monograph',
    kind: 'editorial',
    gradient: ['#18181B', '#27272A'],
    accent: '#E4E4E7',
  },
];

export function getBackdropById(id: SceneBackdropId): BackdropOption {
  return STUDIO_BACKDROPS.find((b) => b.id === id) || STUDIO_BACKDROPS[0];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders a crisp 720x1280 (9:16) vertical scene panel PNG data URL for short-engine / ffmpeg rendering.
 * Supports English, Hindi (Devanagari), and Hinglish captions cleanly via native browser text shaping.
 */
export async function renderScenePanelToPng(
  scene: VideoScene,
  sceneIndex: number,
  totalScenes: number,
  projectTitle: string,
  captionStyle: CaptionStylePreset
): Promise<string> {
  const width = 720;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const backdrop = getBackdropById(scene.backdropId);

  // 1. Background fill
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, backdrop.gradient[0]);
  bgGrad.addColorStop(1, backdrop.gradient[1]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Backdrop photograph or custom uploaded image (cover fit)
  const imgSrc =
    scene.backdropId === 'custom' && scene.customImageDataUrl
      ? scene.customImageDataUrl
      : backdrop.imagePath;

  if (imgSrc) {
    const img = await loadImage(imgSrc);
    if (img) {
      const imgRatio = img.width / img.height;
      const canvasRatio = width / height;
      let drawW = width;
      let drawH = height;
      let drawX = 0;
      let drawY = 0;
      if (imgRatio > canvasRatio) {
        drawW = height * imgRatio;
        drawX = (width - drawW) / 2;
      } else {
        drawH = width / imgRatio;
        drawY = (height - drawH) / 2;
      }
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    }
  } else {
    // Subtle architectural grid lines for editorial minimal cards
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 90; x < width; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 160; y < height; y += 160) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  const isGraphicNovelVisual =
    scene.backdropId === 'custom' && Boolean(scene.customImageDataUrl?.includes('/scenes/visual_'));

  if (!isGraphicNovelVisual) {
    // 3. Measured readability scrims (top + bottom) for non-illustrated backdrops
    const topScrim = ctx.createLinearGradient(0, 0, 0, 340);
    topScrim.addColorStop(0, 'rgba(9, 13, 24, 0.78)');
    topScrim.addColorStop(1, 'rgba(9, 13, 24, 0.0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, 340);

    const bottomScrim = ctx.createLinearGradient(0, height * 0.42, 0, height);
    bottomScrim.addColorStop(0, 'rgba(9, 13, 24, 0.05)');
    bottomScrim.addColorStop(0.5, 'rgba(9, 13, 24, 0.62)');
    bottomScrim.addColorStop(1, 'rgba(9, 13, 24, 0.90)');
    ctx.fillStyle = bottomScrim;
    ctx.fillRect(0, height * 0.42, width, height * 0.58);

    // 4. Top quiet editorial metadata bar (scene counter + segment beat)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    const topLabel = `${String(sceneIndex + 1).padStart(2, '0')} / ${String(totalScenes).padStart(2, '0')}  ·  ${scene.label}`;
    ctx.fillText(topLabel, 54, 112);

    // Subtle top progress rule
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(54, 132, width - 108, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(54, 132, ((width - 108) * (sceneIndex + 1)) / Math.max(1, totalScenes), 3);

    // 5. Focal headline (for Hook / Payoff / key beat emphasis)
    const displayHeadline = scene.headline.trim() || projectTitle;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
    const headLines = wrapTextLines(ctx, displayHeadline, width - 108).slice(0, 3);
    let headY = 235;
    for (const line of headLines) {
      ctx.fillText(line, 54, headY);
      headY += 56;
    }
  } else {
    // Subtle corner vignette only — keep 2D graphic-novel artwork vivid and unobstructed
    const softBottom = ctx.createLinearGradient(0, height * 0.78, 0, height);
    softBottom.addColorStop(0, 'rgba(6, 9, 15, 0.0)');
    softBottom.addColorStop(1, 'rgba(6, 9, 15, 0.42)');
    ctx.fillStyle = softBottom;
    ctx.fillRect(0, height * 0.78, width, height * 0.22);
  }

  // 6. Synchronized Caption Block according to chosen style
  const captionText = scene.text.trim();
  const maxCaptionW = width - 116;

  if (isGraphicNovelVisual && captionStyle !== 'editorial_card') {
    // Signature crisp dark rounded subtitle pill (matching India in Pixels / PvuylfhJGmA)
    ctx.font = '700 32px "Plus Jakarta Sans", "DM Sans", sans-serif';
    const lines = wrapTextLines(ctx, captionText, maxCaptionW - 40).slice(0, 4);
    const lineH = 44;
    const padX = 24;
    const padY = 14;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 80);
    const pillW = Math.min(width - 72, maxLineW + padX * 2);
    const pillH = lines.length * lineH + padY * 2 - 6;
    const pillX = Math.round((width - pillW) / 2);
    const anchorY = captionStyle === 'bold_center' ? Math.round(height * 0.54) : Math.round(height * 0.73);
    const pillY = Math.round(anchorY - pillH / 2);

    ctx.fillStyle = 'rgba(7, 9, 14, 0.86)';
    roundRect(ctx, pillX, pillY, pillW, pillH, 12);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((l, i) => {
      ctx.fillText(l, width / 2, pillY + padY + 29 + i * lineH);
    });
    ctx.textAlign = 'left';
  } else if (captionStyle === 'bold_center') {
    ctx.font = '700 38px "DM Sans", sans-serif';
    const lines = wrapTextLines(ctx, captionText, maxCaptionW).slice(0, 6);
    const lineH = 52;
    const totalH = lines.length * lineH;
    const startY = Math.round(height * 0.57 - totalH / 2);

    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((l, i) => {
      ctx.fillText(l, width / 2, startY + i * lineH);
    });
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
  } else if (captionStyle === 'editorial_card') {
    ctx.font = '600 32px "DM Sans", sans-serif';
    const lines = wrapTextLines(ctx, captionText, maxCaptionW - 44).slice(0, 6);
    const lineH = 46;
    const boxH = lines.length * lineH + 56;
    const boxY = height - boxH - 185;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, 48, boxY, width - 96, boxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    lines.forEach((l, i) => {
      ctx.fillText(l, 74, boxY + 52 + i * lineH);
    });
  } else {
    // clean_lower
    ctx.font = '600 34px "DM Sans", sans-serif';
    const lines = wrapTextLines(ctx, captionText, maxCaptionW).slice(0, 6);
    const lineH = 48;
    const startY = height - 210 - (lines.length - 1) * lineH;

    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((l, i) => {
      ctx.fillText(l, 58, startY + i * lineH);
    });
    ctx.shadowBlur = 0;
  }

  return canvas.toDataURL('image/png');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
