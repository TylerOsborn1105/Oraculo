import { Platform } from 'react-native';
import type { DrawnCard } from '@/decks';
import { TITLE_BANDS } from '@/decks/bands';
import { market } from '@/markets';
import { colors, fonts } from '@/theme';

// Web: draws a 1080x1920 story card (WhatsApp status / Instagram Stories) in the paper-and-ink style.
// Native builds use react-native-view-shot in ReadingView instead.

const W = 1080;
const H = 1920;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function cardSrc(key: string) {
  return `/cards/${key.startsWith('cigano') ? 'cigano' : 'tarot'}/${key}.jpg`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[,.;:!?]?$/, '')}…`;
  }
  return lines;
}

/**
 * One complete, quotable line: a whole sentence (never cut mid-way), preferring her closing advice.
 * Falls back to the first sentence if nothing fits the length window.
 */
function pullQuote(text: string) {
  const paras = text.split(/\n+/).map((p) => p.trim()).filter((p) => p.length > 30);
  const sentencesOf = (p: string) => (p.match(/[^.!?…]+[.!?…]+["”»]?/g) ?? [p]).map((x) => x.trim());
  const fits = (x: string) => x.length >= 45 && x.length <= 150 && !/^(No passado|No presente|No futuro|Na posição)/i.test(x);
  for (const p of [...paras].reverse().slice(0, 2)) {
    const hit = sentencesOf(p).find(fits);
    if (hit) return hit;
  }
  for (const p of paras) {
    const hit = sentencesOf(p).find(fits);
    if (hit) return hit;
  }
  return sentencesOf(paras[0] ?? text)[0] ?? text;
}

const GOLD = '#B08A3E';
const NIGHT = '#1F1915';
/** Set when the new portrait lands: drawn in a medallion at the top of every story. */
const PORTRAIT_SRC: string | null = null;

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill?: string) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  } else ctx.stroke();
}

/** A card drawn upright: the reversed ones get a ribbon instead of being flipped (upside down reads as a mistake). */
function drawCard(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, c: DrawnCard, x: number, y: number, cw: number, ch: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = colors.paperDeep;
  ctx.fillRect(x, y, cw, ch);
  ctx.restore();
  if (img) {
    const srcH = Math.min(img.height, img.width * (ch / cw));
    const sy = (img.height - srcH) / 2;
    ctx.drawImage(img, 0, sy, img.width, srcH, x, y, cw, ch);
    // Title band: the card's name in Portuguese, where the 1909 deck printed it in English.
    const band = TITLE_BANDS[c.key];
    const name = market.deckNames[c.key];
    if (band && name) {
      const by = y + ((band.top * img.height - sy) / srcH) * ch;
      const bh = ((band.bottom - band.top) * img.height / srcH) * ch;
      const bx = x + band.left * cw;
      const bw = (band.right - band.left) * cw;
      const label = name.toUpperCase();
      let size = Math.min(bh * 0.66, 60);
      ctx.font = `${size}px ${fonts.caps}`;
      while (ctx.measureText(label).width > bw * 0.92 && size > 8) {
        size -= 1;
        ctx.font = `${size}px ${fonts.caps}`;
      }
      ctx.fillStyle = '#1d1a17';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + size * 0.05);
      ctx.textBaseline = 'alphabetic';
    }
  }
  ctx.strokeStyle = 'rgba(29,26,23,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, cw, ch);
  if (c.reversed) {
    const label = market.strings.reading.reversed.toUpperCase();
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cw, ch);
    ctx.clip();
    ctx.translate(x + cw - cw * 0.2, y + cw * 0.2);
    ctx.rotate(Math.PI / 4);
    const rh = Math.max(34, cw * 0.13);
    ctx.fillStyle = colors.oxblood;
    ctx.fillRect(-cw, -rh / 2, cw * 2, rh);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(-cw, -rh / 2 + 4, cw * 2, rh - 8);
    ctx.fillStyle = colors.paper;
    ctx.font = `${Math.round(rh * 0.55)}px ${fonts.caps}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 2);
    ctx.restore();
  }
}

export async function makeStoryImage(opts: { cards: DrawnCard[]; text: string; question?: string; label?: string; url: string }): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    await Promise.all([
      document.fonts.load(`60px ${fonts.display}`),
      document.fonts.load(`40px ${fonts.caps}`),
      document.fonts.load(`italic 40px ${fonts.bodyItalic}`),
      document.fonts.load(`italic 40px ${fonts.displayItalic}`),
      document.fonts.load(`40px ${fonts.body}`),
    ]).catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Night-dark border that stops the scroll, with an old-gold double rule around a paper panel.
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, W, H);
    const M = 58;
    ctx.fillStyle = colors.paper;
    ctx.fillRect(M, M, W - 2 * M, H - 2 * M);
    const paper = await loadImage('/paper.png');
    if (paper) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(paper, M, M, W - 2 * M, H - 2 * M);
      ctx.globalAlpha = 1;
    }
    const vignette = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.35, W / 2, H * 0.45, H * 0.72);
    vignette.addColorStop(0, 'rgba(138,106,62,0)');
    vignette.addColorStop(1, 'rgba(110,80,40,0.42)');
    ctx.fillStyle = vignette;
    ctx.fillRect(M, M, W - 2 * M, H - 2 * M);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.strokeRect(M - 18, M - 18, W - 2 * M + 36, H - 2 * M + 36);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(M - 28, M - 28, W - 2 * M + 56, H - 2 * M + 56);
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(M + 16, M + 16, W - 2 * M - 32, H - 2 * M - 32);
    for (const [cx, cy] of [[M - 23, M - 23], [W - M + 23, M - 23], [M - 23, H - M + 23], [W - M + 23, H - M + 23]]) diamond(ctx, cx, cy, 12, GOLD);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let y = 175;

    const portrait = PORTRAIT_SRC ? await loadImage(PORTRAIT_SRC) : null;
    if (portrait) {
      const r = 92;
      ctx.save();
      ctx.beginPath();
      ctx.arc(W / 2, y + r - 40, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(portrait, W / 2 - r, y - 40, r * 2, r * 2);
      ctx.restore();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(W / 2, y + r - 40, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      y += r * 2 + 10;
    }

    ctx.fillStyle = colors.oxblood;
    ctx.font = `50px ${fonts.caps}`;
    ctx.fillText(market.persona.name.toUpperCase(), W / 2, y);
    y += 62;
    if (opts.label) {
      ctx.fillStyle = colors.inkSoft;
      ctx.font = `italic 42px ${fonts.bodyItalic}`;
      ctx.fillText(opts.label, W / 2, y);
      y += 20;
    }
    if (opts.question) {
      ctx.fillStyle = colors.ink;
      ctx.font = `italic 46px ${fonts.bodyItalic}`;
      for (const l of wrap(ctx, `“${opts.question}”`, W - 260, 2)) {
        y += 58;
        ctx.fillText(l, W / 2, y);
      }
    }
    y += 64;

    // Cards
    const cards = opts.cards.slice(0, 5);
    const n = cards.length;
    const gap = 26;
    const cw = n === 1 ? 430 : n <= 3 ? 268 : 160;
    const ch = cw * 1.68;
    const total = n * cw + (n - 1) * gap;
    let x = (W - total) / 2;
    const imgs = await Promise.all(cards.map((c) => loadImage(cardSrc(c.key))));
    cards.forEach((c, i) => {
      drawCard(ctx, imgs[i], c, x, y, cw, ch);
      x += cw + gap;
    });
    y += ch + 66;

    // Names (one card: big; a spread: the positions are on the cards' bands already)
    ctx.fillStyle = colors.ink;
    if (n === 1) {
      ctx.font = `64px ${fonts.display}`;
      ctx.fillText(market.deckNames[cards[0].key], W / 2, y);
      y += 30;
    } else y -= 30;

    // Ornament
    y += 40;
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 200, y);
    ctx.lineTo(W / 2 - 30, y);
    ctx.moveTo(W / 2 + 30, y);
    ctx.lineTo(W / 2 + 200, y);
    ctx.stroke();
    diamond(ctx, W / 2, y, 13);
    y += 86;

    // The line: one whole sentence, sized to fit, never cut off.
    const quote = `“${pullQuote(opts.text)}”`;
    const footerTop = H - 250;
    const room = footerTop - y - 110;
    let size = 62;
    let lines: string[] = [];
    for (; size >= 38; size -= 2) {
      ctx.font = `italic ${size}px ${fonts.displayItalic}`;
      lines = wrap(ctx, quote, W - 250, 99);
      if (lines.length * size * 1.32 <= room) break;
    }
    ctx.fillStyle = colors.ink;
    for (const l of lines) {
      ctx.fillText(l, W / 2, y);
      y += size * 1.32;
    }
    ctx.fillStyle = colors.oxblood;
    ctx.font = `italic 44px ${fonts.displayItalic}`;
    ctx.fillText(market.strings.reading.signature, W / 2, y + 26);

    // Footer: the call to action and a short, typeable address (the full invite link travels with the message).
    ctx.fillStyle = colors.oxblood;
    ctx.fillRect(M + 16, footerTop, W - 2 * M - 32, 176);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(M + 26, footerTop + 10, W - 2 * M - 52, 156);
    ctx.fillStyle = colors.paper;
    ctx.font = `50px ${fonts.caps}`;
    ctx.fillText(market.strings.invite.storyCta.toUpperCase(), W / 2, footerTop + 80);
    ctx.font = `44px ${fonts.body}`;
    ctx.fillStyle = '#E9D9B4';
    ctx.fillText(new URL(opts.url).host.replace(/^www\./, ''), W / 2, footerTop + 138);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
  } catch {
    return null;
  }
}

// QA hook: /?debugstory exposes the generator so the image can be checked in a browser.
if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.search.includes('debugstory')) {
  (window as unknown as { __makeStory: typeof makeStoryImage }).__makeStory = makeStoryImage;
}
