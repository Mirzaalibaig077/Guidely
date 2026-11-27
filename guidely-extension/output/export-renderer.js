// Guidely export renderer.
//
// Self-contained module that turns a stored guide (steps + base64 screenshots,
// click coordinates and element rects in viewport space) into shareable
// artifacts: PNG, PDF, animated GIF, WebM video, a standalone interactive HTML
// player, embed snippets and a plain-text SOP.
//
// Everything runs client-side in the guide viewer page — no backend. All
// formats share one frame painter (`paintFrame`) so PNG/PDF/GIF/Video look
// consistent with Presentation mode (screenshot + beacon/highlight + tooltip).
//
// Exposed as `window.GuidelyExport`. Coordinate mapping mirrors the demo-mode
// math in guide.js but works purely on the screenshot's natural pixels, with no
// dependency on live DOM layout.
(function () {
  'use strict';

  const ACCENT = '#6366f1';
  const BG = '#0f172a';

  // ── Generic helpers ───────────────────────────────────────────────────────
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeName(title) {
    return String(title || 'guide').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'guide';
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      if (!src) {
        reject(new Error('No image source'));
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image failed to load'));
      img.src = src;
    });
  }

  async function resolveStepScreenshot(step) {
    if (!step) return null;
    if (step.screenshot) return step.screenshot;
    if (step.screenshotMediaId && typeof MediaRepo !== 'undefined') {
      const url = await MediaRepo.resolveScreenshotForStep(step);
      if (!url) return null;
      if (url.startsWith('data:')) return url;
      const resp = await fetch(url);
      const blob = await resp.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
    return null;
  }

  async function loadStepImage(step) {
    const src = await resolveStepScreenshot(step);
    return loadImage(src);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function imgDims(img) {
    return {
      W: img.naturalWidth || img.width,
      H: img.naturalHeight || img.height
    };
  }

  // ── Coordinate mapping (viewport space → screenshot pixels) ─────────────────
  // Mirror of resolvePlaybackViewport() in guide.js: correct viewports that
  // were captured at iframe size while coords live in top-level tab space.
  function resolveViewport(step, imageW, imageH) {
    const rect = step && step.element && step.element.rect;
    const maxX = Math.max(step.clickX || 0, rect ? rect.x + rect.width : 0);
    const maxY = Math.max(step.clickY || 0, rect ? rect.y + rect.height : 0);

    let vpW = step.viewportWidth || 0;
    let vpH = step.viewportHeight || 0;

    if (maxX > vpW + 24) vpW = Math.max(maxX + 100, imageW || maxX + 100);
    if (maxY > vpH + 24) vpH = Math.max(maxY + 80, imageH || maxY + 80);

    if ((!vpW || !vpH) && imageW && imageH) {
      vpW = imageW;
      vpH = imageH;
    }
    if (vpW <= 0 || vpH <= 0) return null;
    return { width: vpW, height: vpH };
  }

  // Focus point in viewport coords (click point, or rect anchor for fills).
  function getFocusPoint(step) {
    let fx = step.clickX;
    let fy = step.clickY;
    const rect = step.element && step.element.rect;
    if ((fx == null || fy == null) && rect) {
      fx = rect.x + rect.width / 2;
      fy = rect.y + rect.height / 2;
    }
    if (fx == null || fy == null) return null;
    return { x: fx, y: fy };
  }

  // ── Canvas painting ─────────────────────────────────────────────────────────
  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function drawBeacon(ctx, x, y, scale) {
    const r = Math.max(10, 16 * scale);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(99, 102, 241, 0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r * 1.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(99, 102, 241, 0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.lineWidth = Math.max(2, 2.5 * scale);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.restore();
  }

  function drawHighlightRect(ctx, x, y, w, h, scale) {
    ctx.save();
    roundRect(ctx, x, y, w, h, 8 * scale);
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.strokeStyle = ACCENT;
    ctx.shadowColor = 'rgba(99, 102, 241, 0.5)';
    ctx.shadowBlur = 14 * scale;
    ctx.stroke();
    ctx.restore();
  }

  function drawTooltip(ctx, focusX, focusY, boxW, boxH, label, scale) {
    const fontSize = Math.max(13, Math.round(15 * scale));
    const pad = Math.round(12 * scale);
    const lineH = Math.round(fontSize * 1.35);
    const maxCardW = Math.min(boxW * 0.5, 340 * scale);
    const textMaxW = maxCardW - pad * 2;

    ctx.font = `600 ${fontSize}px -apple-system, "Segoe UI", system-ui, sans-serif`;
    const lines = wrapText(ctx, label, textMaxW);
    let textW = 0;
    for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width);
    const cardW = Math.min(maxCardW, textW + pad * 2);
    const cardH = lines.length * lineH + pad * 2;

    // Default to below-right of the focus point, then clamp within the frame.
    let cardX = focusX + 22 * scale;
    let cardY = focusY + 22 * scale;
    if (cardX + cardW > boxW - 8) cardX = focusX - cardW - 22 * scale;
    if (cardX < 8) cardX = Math.max(8, (boxW - cardW) / 2);
    if (cardY + cardH > boxH - 8) cardY = focusY - cardH - 22 * scale;
    if (cardY < 8) cardY = 8;

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 20 * scale;
    ctx.shadowOffsetY = 6 * scale;
    roundRect(ctx, cardX, cardY, cardW, cardH, 12 * scale);
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => {
      ctx.fillText(l, cardX + pad, cardY + pad + i * lineH);
    });
  }

  // Paint one step into a target box on `ctx`. The screenshot is contain-fit
  // into (boxW x boxH); overlays are mapped into the fitted content rect.
  function paintFrame(ctx, boxW, boxH, step, img, opts) {
    const options = opts || {};
    const annotate = options.annotate !== false;
    const dims = imgDims(img);

    ctx.save();
    ctx.fillStyle = options.background || BG;
    ctx.fillRect(0, 0, boxW, boxH);

    const scale = Math.min(boxW / dims.W, boxH / dims.H);
    const cw = dims.W * scale;
    const ch = dims.H * scale;
    const ox = (boxW - cw) / 2;
    const oy = (boxH - ch) / 2;
    ctx.drawImage(img, 0, 0, dims.W, dims.H, ox, oy, cw, ch);

    if (!annotate) {
      ctx.restore();
      return;
    }

    const vp = resolveViewport(step, dims.W, dims.H);
    if (vp) {
      const coordScaleX = dims.W / vp.width;
      const coordScaleY = dims.H / vp.height;
      const rect = step.element && step.element.rect;
      const focus = getFocusPoint(step);

      // To canvas pixels: viewport → image px → fitted content px.
      const toCanvas = (vx, vy) => ({
        x: ox + vx * coordScaleX * scale,
        y: oy + vy * coordScaleY * scale
      });

      if (step.type === 'fill' && rect) {
        const tl = toCanvas(rect.x, rect.y);
        const br = toCanvas(rect.x + rect.width, rect.y + rect.height);
        drawHighlightRect(ctx, tl.x, tl.y, br.x - tl.x, br.y - tl.y, scale);
      }

      if (focus) {
        const fp = toCanvas(focus.x, focus.y);
        if (step.type !== 'fill') drawBeacon(ctx, fp.x, fp.y, scale);
        const label = `${step.number || ''}. ${step.description || ''}`.trim();
        drawTooltip(ctx, fp.x, fp.y, boxW, boxH, label, scale);
      } else if (step.description) {
        drawTooltip(ctx, boxW / 2, boxH / 2, boxW, boxH, `${step.number || ''}. ${step.description}`.trim(), scale);
      }
    }

    ctx.restore();
  }

  // Public: render a step to a standalone canvas sized to the screenshot,
  // returning the canvas. Used by PNG (current step).
  async function drawStepToCanvas(step, opts) {
    const options = opts || {};
    const img = await loadStepImage(step);
    const dims = imgDims(img);
    const maxW = options.maxWidth || dims.W;
    const scale = Math.min(1, maxW / dims.W);
    const canvas = options.canvas || document.createElement('canvas');
    canvas.width = Math.round(dims.W * scale);
    canvas.height = Math.round(dims.H * scale);
    const ctx = canvas.getContext('2d');
    paintFrame(ctx, canvas.width, canvas.height, step, img, options);
    return canvas;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), type || 'image/png', quality);
    });
  }

  function stepsWithScreenshots(guide) {
    return guide.steps.filter((s) => s && (s.screenshot || s.screenshotMediaId));
  }

  // ── PNG ─────────────────────────────────────────────────────────────────────
  async function png(guide, opts, ui) {
    const options = opts || {};
    const annotate = options.annotate !== false;
    const name = sanitizeName(guide.title);

    if (options.scope === 'current' && options.currentIndex != null) {
      const step = guide.steps[options.currentIndex];
      if (!step || (!step.screenshot && !step.screenshotMediaId)) {
        throw new Error('This step has no screenshot to export.');
      }
      const canvas = await drawStepToCanvas(step, { annotate });
      const blob = await canvasToBlob(canvas, 'image/png');
      downloadBlob(blob, `${name}_step_${options.currentIndex + 1}.png`);
      return;
    }

    // "All steps" → one stacked poster image.
    const steps = stepsWithScreenshots(guide);
    if (!steps.length) throw new Error('No screenshots to export.');

    const colW = 1000;
    const captionH = 70;
    const gap = 28;
    const pad = 32;

    const loaded = [];
    for (let i = 0; i < steps.length; i++) {
      ui && ui.progress(true, `Loading step ${i + 1}/${steps.length}…`, (i / steps.length) * 40);
      const img = await loadStepImage(steps[i]);
      const dims = imgDims(img);
      const shotH = Math.round((colW * dims.H) / dims.W);
      loaded.push({ step: steps[i], img, shotH });
    }

    let totalH = pad;
    for (const item of loaded) totalH += captionH + item.shotH + gap;
    totalH += pad - gap;

    // Browsers cap canvas height (~32k px). Fall back to PDF guidance if the
    // stacked poster would be too tall.
    if (totalH > 32000) {
      throw new Error('Too many steps for a single image — use PDF instead.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = colW + pad * 2;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = pad;
    for (let i = 0; i < loaded.length; i++) {
      const { step, img, shotH } = loaded[i];
      ui && ui.progress(true, `Composing step ${i + 1}/${loaded.length}…`, 40 + (i / loaded.length) * 55);

      // Caption band.
      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.arc(pad + 18, y + 24, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 15px -apple-system, "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), pad + 18, y + 25);
      ctx.textAlign = 'start';
      ctx.fillStyle = '#1e293b';
      ctx.font = '600 16px -apple-system, "Segoe UI", system-ui, sans-serif';
      const cap = wrapText(ctx, step.description || '', colW - 70);
      ctx.fillText(cap[0] + (cap.length > 1 ? '…' : ''), pad + 46, y + 26);

      // Screenshot with annotations.
      const shotY = y + captionH;
      const sub = document.createElement('canvas');
      sub.width = colW;
      sub.height = shotH;
      const sctx = sub.getContext('2d');
      paintFrame(sctx, colW, shotH, step, img, { annotate, background: '#e2e8f0' });
      ctx.drawImage(sub, pad, shotY);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad + 0.5, shotY + 0.5, colW - 1, shotH - 1);

      y += captionH + shotH + gap;
    }

    ui && ui.progress(true, 'Encoding PNG…', 97);
    const blob = await canvasToBlob(canvas, 'image/png');
    downloadBlob(blob, `${name}_all_steps.png`);
  }

  // ── PDF ─────────────────────────────────────────────────────────────────────
  async function pdf(guide, opts, ui) {
    const options = opts || {};
    const annotate = options.annotate !== false;
    const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDFCtor) throw new Error('PDF library not loaded.');

    const steps = stepsWithScreenshots(guide);
    if (!steps.length) throw new Error('No screenshots to export.');

    const doc = new jsPDFCtor({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 40;

    // Cover page.
    doc.setFillColor(99, 102, 241);
    doc.rect(0, 0, pageW, pageH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(30);
    doc.text(String(guide.title || 'Guide'), margin, pageH / 2 - 10, { maxWidth: pageW - margin * 2 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    const created = guide.createdAt ? new Date(guide.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    doc.text(`${steps.length} steps${created ? ' · ' + created : ''}`, margin, pageH / 2 + 24);

    for (let i = 0; i < steps.length; i++) {
      ui && ui.progress(true, `Rendering page ${i + 1}/${steps.length}…`, (i / steps.length) * 95);
      const step = steps[i];
      const img = await loadStepImage(step);
      const dims = imgDims(img);

      const captionTop = margin;
      const captionH = 46;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2 - captionH;
      const scale = Math.min(availW / dims.W, availH / dims.H);
      const cw = Math.round(dims.W * scale);
      const ch = Math.round(dims.H * scale);

      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      paintFrame(canvas.getContext('2d'), cw, ch, step, img, { annotate, background: '#ffffff' });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

      doc.addPage();
      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(`${i + 1}.`, margin, captionTop + 14);
      doc.setFont('helvetica', 'normal');
      doc.text(String(step.description || ''), margin + 22, captionTop + 14, { maxWidth: availW - 22 });

      const imgX = margin + (availW - cw) / 2;
      const imgY = captionTop + captionH;
      doc.addImage(dataUrl, 'JPEG', imgX, imgY, cw, ch);
    }

    ui && ui.progress(true, 'Saving PDF…', 98);
    doc.save(`${sanitizeName(guide.title)}.pdf`);
  }

  // ── GIF ─────────────────────────────────────────────────────────────────────
  async function gif(guide, opts, ui) {
    const options = opts || {};
    const annotate = options.annotate !== false;
    if (!window.GIF) throw new Error('GIF library not loaded.');

    const steps = stepsWithScreenshots(guide);
    if (!steps.length) throw new Error('No screenshots to export.');

    const targetW = options.width || 960;
    const perStepMs = options.durationMs || 2500;

    // Fixed canvas size (GIF frames must match) using the first screenshot's
    // aspect ratio.
    const first = await loadStepImage(steps[0]);
    const fd = imgDims(first);
    const boxW = targetW;
    const boxH = Math.round((targetW * fd.H) / fd.W);

    const workerUrl = (window.chrome && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('output/vendor/gif.worker.js')
      : 'vendor/gif.worker.js';

    const encoder = new window.GIF({
      workers: 2,
      quality: 10,
      width: boxW,
      height: boxH,
      workerScript: workerUrl,
      background: BG
    });

    const canvas = document.createElement('canvas');
    canvas.width = boxW;
    canvas.height = boxH;
    const ctx = canvas.getContext('2d');

    for (let i = 0; i < steps.length; i++) {
      ui && ui.progress(true, `Capturing frame ${i + 1}/${steps.length}…`, (i / steps.length) * 45);
      const img = i === 0 ? first : await loadStepImage(steps[i]);
      paintFrame(ctx, boxW, boxH, steps[i], img, { annotate });
      encoder.addFrame(ctx, { copy: true, delay: perStepMs });
    }

    return new Promise((resolve, reject) => {
      encoder.on('progress', (p) => {
        ui && ui.progress(true, 'Encoding GIF…', 45 + p * 53);
      });
      encoder.on('finished', (blob) => {
        downloadBlob(blob, `${sanitizeName(guide.title)}.gif`);
        resolve();
      });
      encoder.on('abort', () => reject(new Error('GIF encoding aborted.')));
      try {
        encoder.render();
      } catch (err) {
        reject(err);
      }
    });
  }

  // ── WebM video ────────────────────────────────────────────────────────────
  function pickWebmMime() {
    const candidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const c of candidates) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(c)) return c;
    }
    return 'video/webm';
  }

  async function video(guide, opts, ui) {
    const options = opts || {};
    const annotate = options.annotate !== false;
    if (!window.MediaRecorder) throw new Error('Video recording is not supported in this browser.');

    const steps = stepsWithScreenshots(guide);
    if (!steps.length) throw new Error('No screenshots to export.');

    const fps = options.fps || 30;
    const maxH = options.maxHeight || 720;
    const perStepMs = options.durationMs || 2500;

    const first = await loadStepImage(steps[0]);
    const fd = imgDims(first);
    let boxH = Math.min(maxH, fd.H);
    let boxW = Math.round((boxH * fd.W) / fd.H);
    // Keep dimensions even (some encoders require it).
    boxW -= boxW % 2;
    boxH -= boxH % 2;

    const canvas = document.createElement('canvas');
    canvas.width = boxW;
    canvas.height = boxH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, boxW, boxH);

    // Pre-load all frame images so playback timing isn't disturbed by decoding.
    const imgs = [first];
    for (let i = 1; i < steps.length; i++) {
      ui && ui.progress(true, `Loading step ${i + 1}/${steps.length}…`, (i / steps.length) * 25);
      imgs.push(await loadStepImage(steps[i]));
    }

    const stream = canvas.captureStream(fps);
    const mimeType = pickWebmMime();
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    const done = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    recorder.start();
    const totalMs = steps.length * perStepMs;
    const frameMs = Math.max(16, Math.round(1000 / fps));
    const videoTrack = stream.getVideoTracks()[0];
    let elapsed = 0;
    for (let i = 0; i < steps.length; i++) {
      const holdStart = performance.now();
      while (performance.now() - holdStart < perStepMs) {
        paintFrame(ctx, boxW, boxH, steps[i], imgs[i], { annotate });
        if (videoTrack && typeof videoTrack.requestFrame === 'function') {
          videoTrack.requestFrame();
        }
        elapsed += frameMs;
        ui && ui.progress(true, `Recording ${i + 1}/${steps.length}…`, 25 + Math.min(70, (elapsed / totalMs) * 70));
        // eslint-disable-next-line no-await-in-loop
        await sleep(frameMs);
      }
    }

    recorder.stop();
    ui && ui.progress(true, 'Finalizing video…', 98);
    const blob = await done;
    stream.getTracks().forEach((t) => t.stop());
    downloadBlob(blob, `${sanitizeName(guide.title)}.webm`);
  }

  // ── Interactive HTML player (self-contained) ────────────────────────────────
  async function buildInteractiveHTML(guide) {
    const resolvedSteps = [];
    for (const s of guide.steps) {
      resolvedSteps.push({
        description: s.description || '',
        type: s.type || 'click',
        screenshot: await resolveStepScreenshot(s),
        clickX: s.clickX ?? null,
        clickY: s.clickY ?? null,
        viewportWidth: s.viewportWidth || null,
        viewportHeight: s.viewportHeight || null,
        element: s.element && s.element.rect ? { rect: s.element.rect } : null
      });
    }
    const payload = {
      title: guide.title || 'Guide',
      createdAt: guide.createdAt || Date.now(),
      captionLanguage: guide.captionLanguage || 'en',
      steps: resolvedSteps
    };

    const json = JSON.stringify(payload).replace(/<\/script>/gi, '<\\/script>');
    const isAr = payload.captionLanguage === 'ar';

    return `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escHtml(payload.title)}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#0f172a;color:#e2e8f0;min-height:100vh;display:flex;flex-direction:column}
  .gd-top{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;background:#111827;border-bottom:1px solid #1f2937}
  .gd-title{font-size:15px;font-weight:600;color:#fff}
  .gd-counter{font-size:13px;color:#94a3b8}
  .gd-stage{position:relative;flex:1;display:flex;align-items:center;justify-content:center;padding:24px;overflow:hidden}
  .gd-frame{position:relative;max-width:100%;max-height:100%}
  .gd-shot{display:block;max-width:100%;max-height:78vh;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.45)}
  .gd-beacon{position:absolute;width:26px;height:26px;border-radius:50%;background:#6366f1;border:3px solid #fff;transform:translate(-50%,-50%);box-shadow:0 0 0 8px rgba(99,102,241,.3);animation:gdPulse 1.6s ease-out infinite;pointer-events:none}
  .gd-beacon.hidden{display:none}
  @keyframes gdPulse{0%{box-shadow:0 0 0 0 rgba(99,102,241,.5)}70%{box-shadow:0 0 0 18px rgba(99,102,241,0)}100%{box-shadow:0 0 0 0 rgba(99,102,241,0)}}
  .gd-highlight{position:absolute;border:3px solid #6366f1;border-radius:8px;box-shadow:0 0 14px rgba(99,102,241,.6);transform:translate(-50%,-50%);pointer-events:none}
  .gd-highlight.hidden{display:none}
  .gd-card{position:absolute;max-width:320px;background:#6366f1;color:#fff;padding:12px 14px;border-radius:12px;font-size:14px;line-height:1.45;box-shadow:0 12px 30px rgba(0,0,0,.4);pointer-events:none}
  .gd-card-foot{display:flex;align-items:center;justify-content:space-between;margin-top:10px;gap:10px;pointer-events:auto}
  .gd-prog{font-size:12px;opacity:.85}
  .gd-btns{display:flex;gap:6px}
  .gd-btn{border:none;border-radius:7px;padding:5px 12px;font-size:13px;font-weight:600;cursor:pointer;background:rgba(255,255,255,.2);color:#fff}
  .gd-btn:hover{background:rgba(255,255,255,.32)}
  .gd-btn:disabled{opacity:.4;cursor:default}
  .gd-bar{height:4px;background:#1f2937}
  .gd-bar-fill{height:100%;background:#6366f1;transition:width .25s ease}
  .gd-foot{text-align:center;padding:8px;font-size:11px;color:#475569}
</style>
</head>
<body>
  <div class="gd-top">
    <div class="gd-title" id="gd-title"></div>
    <div class="gd-counter" id="gd-counter"></div>
  </div>
  <div class="gd-bar"><div class="gd-bar-fill" id="gd-bar"></div></div>
  <div class="gd-stage" id="gd-stage">
    <div class="gd-frame" id="gd-frame">
      <img class="gd-shot" id="gd-shot" alt="">
      <div class="gd-highlight hidden" id="gd-highlight"></div>
      <div class="gd-beacon hidden" id="gd-beacon"></div>
      <div class="gd-card" id="gd-card"></div>
    </div>
  </div>
  <div class="gd-foot">Created with Guidely</div>
<script>
const DATA = ${json};
const RTL = ${isAr ? 'true' : 'false'};
let idx = 0;
const $ = (id) => document.getElementById(id);
$('gd-title').textContent = DATA.title;
function resolveVp(step, iw, ih){
  const rect = step.element && step.element.rect;
  const maxX = Math.max(step.clickX||0, rect?rect.x+rect.width:0);
  const maxY = Math.max(step.clickY||0, rect?rect.y+rect.height:0);
  let w = step.viewportWidth||0, h = step.viewportHeight||0;
  if(maxX>w+24) w = Math.max(maxX+100, iw||maxX+100);
  if(maxY>h+24) h = Math.max(maxY+80, ih||maxY+80);
  if((!w||!h)&&iw&&ih){w=iw;h=ih;}
  if(w<=0||h<=0) return null;
  return {width:w,height:h};
}
function focusPoint(step){
  let x=step.clickX,y=step.clickY;
  const r=step.element&&step.element.rect;
  if((x==null||y==null)&&r){x=r.x+r.width/2;y=r.y+r.height/2;}
  if(x==null||y==null) return null;
  return {x,y};
}
function layout(){
  const step = DATA.steps[idx];
  const shot = $('gd-shot'), frame = $('gd-frame');
  const beacon = $('gd-beacon'), hl = $('gd-highlight'), card = $('gd-card');
  const iw = shot.naturalWidth, ih = shot.naturalHeight;
  const rw = shot.clientWidth, rh = shot.clientHeight;
  frame.style.width = rw+'px'; frame.style.height = rh+'px';
  const vp = resolveVp(step, iw, ih);
  beacon.classList.add('hidden'); hl.classList.add('hidden');
  let cardX = rw/2, cardY = rh/2;
  if(vp){
    const sx = rw/vp.width, sy = rh/vp.height;
    const fp = focusPoint(step);
    if(step.type==='fill' && step.element && step.element.rect){
      const r = step.element.rect;
      hl.style.left=((r.x+r.width/2)*sx)+'px';
      hl.style.top=((r.y+r.height/2)*sy)+'px';
      hl.style.width=(r.width*sx)+'px';
      hl.style.height=(r.height*sy)+'px';
      hl.classList.remove('hidden');
    }
    if(fp){
      const px = fp.x*sx, py = fp.y*sy;
      if(step.type!=='fill'){beacon.style.left=px+'px';beacon.style.top=py+'px';beacon.classList.remove('hidden');}
      cardX = px; cardY = py;
    }
  }
  card.innerHTML = '<div>'+(idx+1)+'. '+escapeHtml(step.description)+'</div>'+
    '<div class="gd-card-foot"><span class="gd-prog">'+(idx+1)+' / '+DATA.steps.length+'</span>'+
    '<span class="gd-btns"><button class="gd-btn" id="gd-prev">'+(RTL?'التالي':'Back')+'</button>'+
    '<button class="gd-btn" id="gd-next">'+(RTL?'السابق':'Next')+'</button></span></div>';
  let left = cardX + 20, top = cardY + 20;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  if(left+cw > rw) left = cardX - cw - 20;
  if(left < 0) left = Math.max(0,(rw-cw)/2);
  if(top+ch > rh) top = Math.max(0, cardY - ch - 20);
  card.style.left = left+'px'; card.style.top = top+'px';
  $('gd-prev').disabled = idx===0;
  $('gd-next').disabled = idx===DATA.steps.length-1;
  $('gd-prev').onclick = (e)=>{e.stopPropagation();go(idx-1);};
  $('gd-next').onclick = (e)=>{e.stopPropagation();go(idx+1);};
}
function escapeHtml(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function go(n){
  idx = Math.max(0, Math.min(n, DATA.steps.length-1));
  const step = DATA.steps[idx];
  $('gd-counter').textContent = (idx+1)+' / '+DATA.steps.length;
  $('gd-bar').style.width = (((idx+1)/DATA.steps.length)*100)+'%';
  const shot = $('gd-shot');
  shot.onload = layout;
  shot.src = step.screenshot || '';
  if(shot.complete && shot.naturalWidth) layout();
}
$('gd-stage').addEventListener('click',(e)=>{ if(e.target.closest('.gd-card-foot')) return; if(idx<DATA.steps.length-1) go(idx+1); });
document.addEventListener('keydown',(e)=>{ if(e.key==='ArrowRight'||e.key===' ') go(idx+1); if(e.key==='ArrowLeft') go(idx-1); });
window.addEventListener('resize', layout);
go(0);
</script>
</body>
</html>`;
  }

  async function interactiveHTML(guide) {
    const html = await buildInteractiveHTML(guide);
    downloadBlob(new Blob([html], { type: 'text/html' }), `${sanitizeName(guide.title)}.html`);
  }

  // ── Embed snippets ──────────────────────────────────────────────────────────
  function embedSnippets(guide) {
    const title = escHtml(guide.title || 'Guide');
    const iframe = `<iframe src="GUIDE_URL" title="${title}" width="100%" height="600" style="border:0;border-radius:12px;box-shadow:0 8px 30px rgba(15,23,42,.18)" allowfullscreen></iframe>`;
    const popup = `<button onclick="guidelyOpen('GUIDE_URL')" style="padding:10px 18px;border:0;border-radius:8px;background:#6366f1;color:#fff;font-weight:600;cursor:pointer">Watch the guide</button>
<script>
function guidelyOpen(url){
  var o=document.createElement('div');
  o.style.cssText='position:fixed;inset:0;background:rgba(15,23,42,.7);z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px';
  o.innerHTML='<div style="position:relative;width:100%;max-width:1000px;height:80vh"><iframe src="'+url+'" style="width:100%;height:100%;border:0;border-radius:12px" allowfullscreen></iframe><button style="position:absolute;top:-14px;right:-14px;width:34px;height:34px;border-radius:50%;border:0;background:#fff;cursor:pointer;font-size:18px">&times;</button></div>';
  o.onclick=function(e){if(e.target===o||e.target.tagName==='BUTTON')o.remove();};
  document.body.appendChild(o);
}
<\/script>`;
    return { iframe, popup };
  }

  // ── SOP (plain text / markdown) ─────────────────────────────────────────────
  function sopMarkdown(guide) {
    const lines = [`# ${guide.title || 'Guide'}`, ''];
    guide.steps.forEach((s, i) => {
      lines.push(`${i + 1}. ${s.description || ''}`);
    });
    return lines.join('\n');
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }

  window.GuidelyExport = {
    drawStepToCanvas,
    paintFrame,
    png,
    pdf,
    gif,
    video,
    interactiveHTML,
    buildInteractiveHTML,
    embedSnippets,
    sopMarkdown,
    copyToClipboard
  };
})();
