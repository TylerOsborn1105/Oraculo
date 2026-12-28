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
/** Persona portrait at the top of every story. Mexico serves dona-lupe.jpg from its static overlay. */
const PORTRAIT_SRC: string | null = market.id === 'es-MX' ? '/dona-lupe.jpg' : '/dona-cida.jpg';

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

    const portrait = PORTRAIT_SRC ? await loadImage(PORTRAIT_SRC) : null;
    const cards = opts.cards.slice(0, 5);
    const imgs = await Promise.all(cards.map((c) => loadImage(cardSrc(c.key))));
    const footerTop = H - 250;
    const quote = `“${pullQuote(opts.text)}”`;

    // Lay the content out once on a scratch canvas to measure it, then draw it centred between header and footer.
    const layout = (c: CanvasRenderingContext2D, y: number): number => {
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      if (portrait) {
        const rx = 100;
        const ry = 130;
        const cy = y + ry;
        c.save();
        c.beginPath();
        c.ellipse(W / 2, cy, rx, ry, 0, 0, Math.PI * 2);
        c.clip();
        c.drawImage(portrait, W / 2 - rx, y, rx * 2, ry * 2);
        c.restore();
        c.strokeStyle = colors.ink;
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(W / 2, cy, rx + 2, ry + 2, 0, 0, Math.PI * 2);
        c.stroke();
        c.strokeStyle = GOLD;
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(W / 2, cy, rx + 12, ry + 12, 0, 0, Math.PI * 2);
        c.stroke();
        y += ry * 2 + 70;
      } else y += 40;
      c.fillStyle = colors.oxblood;
      c.font = `52px ${fonts.caps}`;
      c.fillText(market.persona.name.toUpperCase(), W / 2, y);
      y += 64;
      if (opts.label) {
        c.fillStyle = colors.inkSoft;
        c.font = `italic 44px ${fonts.bodyItalic}`;
        c.fillText(opts.label, W / 2, y);
        y += 20;
      }
      if (opts.question) {
        c.fillStyle = colors.ink;
        c.font = `italic 48px ${fonts.bodyItalic}`;
        for (const l of wrap(c, `“${opts.question}”`, W - 260, 2)) {
          y += 60;
          c.fillText(l, W / 2, y);
        }
      }
      y += 60;

      const n = cards.length;
      const gap = 24;
      const cw = n === 1 ? 500 : n <= 3 ? 286 : 168;
      const ch = cw * 1.68;
      let x = (W - (n * cw + (n - 1) * gap)) / 2;
      cards.forEach((card, i) => {
        drawCard(c, imgs[i], card, x, y, cw, ch);
        x += cw + gap;
      });
      y += ch;

      c.fillStyle = colors.ink;
      if (n === 1) {
        y += 84;
        c.font = `66px ${fonts.display}`;
        c.fillText(market.deckNames[cards[0].key], W / 2, y);
        y += 66;
      } else y += 70;

      c.strokeStyle = colors.ink;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(W / 2 - 200, y);
      c.lineTo(W / 2 - 30, y);
      c.moveTo(W / 2 + 30, y);
      c.lineTo(W / 2 + 200, y);
      c.stroke();
      diamond(c, W / 2, y, 13);
      y += 96;

      // The line: one whole sentence, as big as the room allows, never cut off.
      // The quote is measured from y=0 and then shifted down by at least M+40, so a budget
      // that ignores that shift lets a long Spanish line run under the footer banner.
      const room = market.id === 'es-MX'
        ? Math.max(120, footerTop - (M + 40) - y - 160)
        : Math.max(260, footerTop - y - 150);
      let size = 68;
      let lines: string[] = [];
      if (market.id === 'es-MX') {
        for (size = 60; size >= 28; size -= 2) {
          c.font = `italic ${size}px ${fonts.displayItalic}`;
          lines = wrap(c, quote, W - 250, 3);
          if (lines.length * size * 1.3 <= room) break;
        }
      } else {
        for (; size >= 38; size -= 2) {
          c.font = `italic ${size}px ${fonts.displayItalic}`;
          lines = wrap(c, quote, W - 250, 99);
          if (lines.length * size * 1.3 <= room && lines.length <= 4) break;
        }
      }
      c.fillStyle = colors.ink;
      for (const l of lines) {
        c.fillText(l, W / 2, y);
        y += size * 1.3;
      }
      c.fillStyle = colors.oxblood;
      c.font = `italic 46px ${fonts.displayItalic}`;
      c.fillText(market.strings.reading.signature, W / 2, y + 22);
      return y + 40;
    };
    const scratch = document.createElement('canvas');
    scratch.width = W;
    scratch.height = H * 2;
    const sctx = scratch.getContext('2d');
    const top = M + 40;
    const used = sctx ? layout(sctx, 0) : 0;
    layout(ctx, top + Math.max(0, (footerTop - top - used) / 2));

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

/** 1080x1920 share card for the New Year: the Card of 2027, a short blessing, and the site name. */
export async function makeYearCardImage(opts: {
  card: DrawnCard;
  blessing: string;
  url: string;
}): Promise<Blob | null> {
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

    const year = market.strings.year2027;
    const img = await loadImage(cardSrc(opts.card.key));
    const host = (() => {
      try { return new URL(opts.url).host.replace(/^www\./, ''); } catch { return market.links.site.replace(/^https?:\/\//, ''); }
    })();

    ctx.textAlign = 'center';
    ctx.fillStyle = colors.oxblood;
    ctx.font = `44px ${fonts.caps}`;
    ctx.fillText(market.persona.name.toUpperCase(), W / 2, 168);
    ctx.fillStyle = colors.inkSoft;
    ctx.font = `italic 40px ${fonts.bodyItalic}`;
    ctx.fillText(year.cardKicker, W / 2, 222);
    ctx.fillStyle = colors.ink;
    ctx.font = `64px ${fonts.display}`;
    ctx.fillText(year.cardTitle, W / 2, 292);

    const cw = 520;
    const ch = cw * 1.68;
    const cx = (W - cw) / 2;
    const cy = 330;
    drawCard(ctx, img, opts.card, cx, cy, cw, ch);

    let y = cy + ch + 78;
    ctx.fillStyle = colors.ink;
    ctx.font = `58px ${fonts.display}`;
    ctx.fillText(market.deckNames[opts.card.key] ?? '', W / 2, y);
    if (opts.card.reversed) {
      y += 48;
      ctx.fillStyle = colors.inkSoft;
      ctx.font = `italic 36px ${fonts.bodyItalic}`;
      ctx.fillText(market.strings.reading.reversed, W / 2, y);
    }

    y += 56;
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 200, y);
    ctx.lineTo(W / 2 - 30, y);
    ctx.moveTo(W / 2 + 30, y);
    ctx.lineTo(W / 2 + 200, y);
    ctx.stroke();
    diamond(ctx, W / 2, y, 13);

    y += 78;
    const quote = `“${opts.blessing}”`;
    let size = 46;
    let lines: string[] = [];
    const footerTop = H - 250;
    for (; size >= 30; size -= 2) {
      ctx.font = `italic ${size}px ${fonts.displayItalic}`;
      lines = wrap(ctx, quote, W - 250, 4);
      if (lines.length * size * 1.28 <= footerTop - y - 90) break;
    }
    ctx.fillStyle = colors.ink;
    for (const l of lines) {
      ctx.fillText(l, W / 2, y);
      y += size * 1.28;
    }
    ctx.fillStyle = colors.oxblood;
    ctx.font = `italic 40px ${fonts.displayItalic}`;
    ctx.fillText(market.strings.reading.signature, W / 2, Math.min(y + 28, footerTop - 28));

    ctx.fillStyle = colors.oxblood;
    ctx.fillRect(M + 16, footerTop, W - 2 * M - 32, 176);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(M + 26, footerTop + 10, W - 2 * M - 52, 156);
    ctx.fillStyle = colors.paper;
    ctx.font = `46px ${fonts.caps}`;
    ctx.fillText(year.cardKicker.toUpperCase(), W / 2, footerTop + 80);
    ctx.font = `44px ${fonts.body}`;
    ctx.fillStyle = '#E9D9B4';
    ctx.fillText(host, W / 2, footerTop + 138);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
  } catch {
    return null;
  }
}

/**
 * 1080x1350 WhatsApp chat card: card name, one teaser line, and the domain.
 * Never draws the reading letter. Missing art still yields a paper card with the name.
 */
function drawCardBack(ctx: CanvasRenderingContext2D, x: number, y: number, cw: number, ch: number) {
  ctx.fillStyle = colors.oxblood;
  ctx.fillRect(x, y, cw, ch);
  ctx.strokeStyle = colors.paper;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 14, y + 14, cw - 28, ch - 28);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 24, y + 24, cw - 48, ch - 48);
  const cx = x + cw / 2;
  const cy = y + ch / 2;
  const r = cw * 0.18;
  ctx.strokeStyle = colors.paper;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 1.15);
    ctx.lineTo(cx + Math.cos(a) * r * (i % 2 ? 1.6 : 2.1), cy + Math.sin(a) * r * (i % 2 ? 1.6 : 2.1));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  diamond(ctx, cx, cy, r * 0.42, colors.paper);
  ctx.strokeStyle = 'rgba(29,26,23,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, cw, ch);
}

export async function makeFriendShareImage(opts: {
  cardName: string;
  cardNames?: string[];
  cardKey?: string | null;
  reversed?: boolean;
  teaser: string;
  url: string;
  generic?: boolean;
}): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    await Promise.all([
      document.fonts.load(`60px ${fonts.display}`),
      document.fonts.load(`40px ${fonts.caps}`),
      document.fonts.load(`italic 40px ${fonts.bodyItalic}`),
      document.fonts.load(`italic 40px ${fonts.displayItalic}`),
      document.fonts.load(`40px ${fonts.body}`),
    ]).catch(() => {});
    const FW = 1080;
    const FH = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = FW;
    canvas.height = FH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, FW, FH);
    const M = 48;
    ctx.fillStyle = colors.paper;
    ctx.fillRect(M, M, FW - 2 * M, FH - 2 * M);
    const paper = await loadImage('/paper.png');
    if (paper) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(paper, M, M, FW - 2 * M, FH - 2 * M);
      ctx.globalAlpha = 1;
    }
    const vignette = ctx.createRadialGradient(FW / 2, FH * 0.42, FW * 0.32, FW / 2, FH * 0.42, FH * 0.7);
    vignette.addColorStop(0, 'rgba(138,106,62,0)');
    vignette.addColorStop(1, 'rgba(110,80,40,0.42)');
    ctx.fillStyle = vignette;
    ctx.fillRect(M, M, FW - 2 * M, FH - 2 * M);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 4;
    ctx.strokeRect(M - 16, M - 16, FW - 2 * M + 32, FH - 2 * M + 32);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(M - 26, M - 26, FW - 2 * M + 52, FH - 2 * M + 52);
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(M + 14, M + 14, FW - 2 * M - 28, FH - 2 * M - 28);
    for (const [cx, cy] of [[M - 21, M - 21], [FW - M + 21, M - 21], [M - 21, FH - M + 21], [FW - M + 21, FH - M + 21]]) {
      diamond(ctx, cx, cy, 11, GOLD);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = colors.oxblood;
    ctx.font = `42px ${fonts.caps}`;
    ctx.fillText(market.persona.name.toUpperCase(), FW / 2, 128);

    const generic = !!opts.generic || !opts.cardKey;
    const img = opts.cardKey ? await loadImage(cardSrc(opts.cardKey)) : null;
    const namesPreview = (opts.cardNames ?? []).filter(Boolean);
    const cw = namesPreview.length > 1 ? 340 : 430;
    const ch = cw * 1.68;
    const cx = (FW - cw) / 2;
    const cy = 158;
    if (opts.cardKey && !generic) {
      drawCard(ctx, img, { key: opts.cardKey, reversed: !!opts.reversed }, cx, cy, cw, ch);
    } else {
      drawCardBack(ctx, cx, cy, cw, ch);
    }

    let y = cy + ch + 78;
    ctx.fillStyle = colors.ink;
    const names = (opts.cardNames ?? []).filter(Boolean);
    if (generic || !names.length) {
      const title = market.strings.invite.friendGenericTitle;
      let titleSize = 52;
      for (; titleSize >= 32; titleSize -= 2) {
        ctx.font = `${titleSize}px ${fonts.display}`;
        if (ctx.measureText(title).width <= FW - 220) break;
      }
      ctx.fillText(title, FW / 2, y);
      y += titleSize * 1.2;
    } else if (names.length === 1) {
      let nameSize = 56;
      const name = names[0];
      for (; nameSize >= 28; nameSize -= 2) {
        ctx.font = `${nameSize}px ${fonts.display}`;
        if (ctx.measureText(name).width <= FW - 200) break;
      }
      ctx.fillText(name, FW / 2, y);
      y += nameSize * 1.15;
    } else {
      // One card name per line, shrunk to fit, so a name never breaks mid-word.
      let nameSize = 40;
      for (; nameSize >= 24; nameSize -= 2) {
        ctx.font = `${nameSize}px ${fonts.display}`;
        if (names.every((n) => ctx.measureText(n).width <= FW - 200)) break;
      }
      for (const name of names.slice(0, 3)) {
        ctx.fillText(name, FW / 2, y);
        y += nameSize * 1.18;
      }
    }

    y += 28;
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FW / 2 - 180, y);
    ctx.lineTo(FW / 2 - 28, y);
    ctx.moveTo(FW / 2 + 28, y);
    ctx.lineTo(FW / 2 + 180, y);
    ctx.stroke();
    diamond(ctx, FW / 2, y, 12);

    y += 64;
    const teaser = `“${opts.teaser}”`;
    let teaserSize = 40;
    let teaserLines: string[] = [];
    const footerTop = FH - 188;
    for (; teaserSize >= 28; teaserSize -= 2) {
      ctx.font = `italic ${teaserSize}px ${fonts.displayItalic}`;
      teaserLines = wrap(ctx, teaser, FW - 220, 3);
      if (teaserLines.length * teaserSize * 1.28 <= footerTop - y - 48) break;
    }
    ctx.fillStyle = colors.ink;
    for (const line of teaserLines) {
      ctx.fillText(line, FW / 2, y);
      y += teaserSize * 1.28;
    }

    const host = (() => {
      try { return new URL(opts.url).host.replace(/^www\./, ''); } catch { return market.links.site.replace(/^https?:\/\//, ''); }
    })();
    ctx.fillStyle = colors.oxblood;
    ctx.fillRect(M + 14, footerTop, FW - 2 * M - 28, 108);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(M + 24, footerTop + 8, FW - 2 * M - 48, 92);
    ctx.fillStyle = colors.paper;
    ctx.font = `36px ${fonts.caps}`;
    ctx.fillText(market.strings.invite.storyCta.toUpperCase(), FW / 2, footerTop + 48);
    ctx.font = `34px ${fonts.body}`;
    ctx.fillStyle = '#E9D9B4';
    ctx.fillText(host, FW / 2, footerTop + 86);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  } catch {
    return null;
  }
}

// QA hook: /?debugstory exposes the generator so the image can be checked in a browser.
if (Platform.OS === 'web' && typeof window !== 'undefined' && (window.location.search.includes('debugstory') || window.location.search.includes('debugshare'))) {
  (window as unknown as {
    __makeStory: typeof makeStoryImage;
    __makeYearCard: typeof makeYearCardImage;
    __makeFriendShare: typeof makeFriendShareImage;
  }).__makeStory = makeStoryImage;
  (window as unknown as { __makeYearCard: typeof makeYearCardImage }).__makeYearCard = makeYearCardImage;
  (window as unknown as { __makeFriendShare: typeof makeFriendShareImage }).__makeFriendShare = makeFriendShareImage;
}
