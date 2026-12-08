import { Platform } from 'react-native';
import type { DrawnCard } from '@/decks';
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

/** The most quotable bit: the first sentence or two, up to ~200 characters. */
function pullQuote(text: string) {
  const first = text.split(/\n+/).find((p) => p.trim().length > 40) ?? text;
  const sentences = first.match(/[^.!?]+[.!?]+/g) ?? [first];
  let out = '';
  for (const s of sentences) {
    if ((out + s).length > 200 && out) break;
    out += s;
  }
  return out.trim();
}

export async function makeStoryImage(opts: { cards: DrawnCard[]; text: string; question?: string; label?: string; url: string }): Promise<Blob | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  try {
    await Promise.all([
      document.fonts.load(`60px ${fonts.display}`),
      document.fonts.load(`40px ${fonts.caps}`),
      document.fonts.load(`italic 40px ${fonts.bodyItalic}`),
      document.fonts.load(`40px ${fonts.body}`),
    ]).catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Paper
    ctx.fillStyle = colors.paper;
    ctx.fillRect(0, 0, W, H);
    const paper = await loadImage('/paper.png');
    if (paper) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(paper, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    const vignette = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.4, W / 2, H * 0.45, H * 0.75);
    vignette.addColorStop(0, 'rgba(138,106,62,0)');
    vignette.addColorStop(1, 'rgba(138,106,62,0.30)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // Engraved double frame
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(60, 60, W - 120, H - 120);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let y = 190;

    // Kicker + label
    ctx.fillStyle = colors.oxblood;
    ctx.font = `46px ${fonts.caps}`;
    ctx.fillText(market.persona.name.toUpperCase(), W / 2, y);
    y += 70;
    if (opts.label) {
      ctx.fillStyle = colors.inkSoft;
      ctx.font = `italic 40px ${fonts.bodyItalic}`;
      ctx.fillText(opts.label, W / 2, y);
      y += 30;
    }
    if (opts.question) {
      ctx.fillStyle = colors.ink;
      ctx.font = `italic 46px ${fonts.bodyItalic}`;
      for (const l of wrap(ctx, `“${opts.question}”`, W - 220, 3)) {
        y += 58;
        ctx.fillText(l, W / 2, y);
      }
      y += 20;
    }
    y += 40;

    // Cards
    const cards = opts.cards.slice(0, 5);
    const n = cards.length;
    const gap = 24;
    const cw = n === 1 ? 470 : n <= 3 ? 290 : 172;
    const ch = cw * 1.68;
    const total = n * cw + (n - 1) * gap;
    let x = (W - total) / 2;
    const imgs = await Promise.all(cards.map((c) => loadImage(cardSrc(c.key))));
    cards.forEach((c, i) => {
      const img = imgs[i];
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = colors.paperDeep;
      ctx.fillRect(x, y, cw, ch);
      ctx.restore();
      if (img) {
        ctx.save();
        if (c.reversed) {
          ctx.translate(x + cw / 2, y + ch / 2);
          ctx.rotate(Math.PI);
          ctx.drawImage(img, -cw / 2, -ch / 2, cw, ch);
        } else ctx.drawImage(img, x, y, cw, ch);
        ctx.restore();
      }
      x += cw + gap;
    });
    y += ch + 70;

    // Card names
    ctx.fillStyle = colors.ink;
    ctx.font = `${n > 3 ? 34 : 42}px ${fonts.display}`;
    for (const l of wrap(ctx, cards.map((c) => market.deckNames[c.key]).join('  ·  '), W - 200, 2)) {
      ctx.fillText(l, W / 2, y);
      y += 54;
    }
    y += 30;

    // Ornament
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 200, y);
    ctx.lineTo(W / 2 - 30, y);
    ctx.moveTo(W / 2 + 30, y);
    ctx.lineTo(W / 2 + 200, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2, y - 14);
    ctx.lineTo(W / 2 + 14, y);
    ctx.lineTo(W / 2, y + 14);
    ctx.lineTo(W / 2 - 14, y);
    ctx.closePath();
    ctx.stroke();
    y += 80;

    // Quote
    ctx.fillStyle = colors.ink;
    ctx.font = `italic 48px ${fonts.bodyItalic}`;
    const lines = wrap(ctx, pullQuote(opts.text), W - 240, Math.max(3, Math.floor((H - 330 - y) / 66)));
    for (const l of lines) {
      ctx.fillText(l, W / 2, y);
      y += 66;
    }
    ctx.fillStyle = colors.oxblood;
    ctx.font = `italic 44px ${fonts.displayItalic}`;
    ctx.fillText(market.strings.reading.signature, W / 2, y + 30);

    // Footer
    ctx.fillStyle = colors.oxblood;
    ctx.fillRect(60, H - 230, W - 120, 170);
    ctx.fillStyle = colors.paper;
    ctx.font = `48px ${fonts.caps}`;
    ctx.fillText(market.strings.invite.storyCta.toUpperCase(), W / 2, H - 152);
    ctx.font = `40px ${fonts.body}`;
    ctx.fillText(opts.url.replace(/^https?:\/\//, ''), W / 2, H - 92);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
  } catch {
    return null;
  }
}

// QA hook: /?debugstory exposes the generator so the image can be checked in a browser.
if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.search.includes('debugstory')) {
  (window as unknown as { __makeStory: typeof makeStoryImage }).__makeStory = makeStoryImage;
}
