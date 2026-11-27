let guide = null;
let currentIndex = 0;
let isDemoMode = false;
let isSidebarBound = false;

const appEl = document.querySelector('.app');
const stepList = document.getElementById('step-list');
const screenshotImg = document.getElementById('screenshot-img');
const screenshotImgNext = document.getElementById('screenshot-img-next');
const screenshotVideo = document.getElementById('screenshot-video');
const screenshotArea = document.getElementById('screenshot-area');
const screenshotWrapper = document.getElementById('screenshot-wrapper');
const frameFilmstrip = document.getElementById('frame-filmstrip');
const demoSpotlight = document.getElementById('demo-spotlight');
const demoBackdrop = document.getElementById('demo-backdrop');
const demoHighlight = document.getElementById('demo-highlight');
const demoChrome = document.getElementById('demo-chrome');
const demoExitMode = document.getElementById('demo-exit-mode');
const demoHotspot = document.getElementById('demo-hotspot');
const demoFocusProgress = document.getElementById('demo-focus-progress');
const demoFocusProgressText = document.getElementById('demo-focus-progress-text');
const clickIndicator = document.getElementById('click-indicator');
const noScreenshot = document.getElementById('no-screenshot');
const stepBadge = document.getElementById('step-badge');
const stepDescription = document.getElementById('step-description');
const stepCounter = document.getElementById('step-counter');
const guideTitleInput = document.getElementById('guide-title');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const btnExport = document.getElementById('btn-export');
const exportMenu = document.getElementById('export-menu');
const exportModal = document.getElementById('export-modal');
const exportModalTitle = document.getElementById('export-modal-title');
const exportModalBody = document.getElementById('export-modal-body');
const exportRunBtn = document.getElementById('export-run');
const embedModal = document.getElementById('embed-modal');
const exportProgress = document.getElementById('export-progress');
const exportProgressText = document.getElementById('export-progress-text');
const exportProgressFill = document.getElementById('export-progress-fill');
const btnMode = document.getElementById('btn-mode');
const btnPrevLabel = document.getElementById('btn-prev-label');
const btnNextLabel = document.getElementById('btn-next-label');
const demoCard = document.getElementById('demo-card');
const demoBottomProgress = document.getElementById('demo-bottom-progress');
const demoProgressText = document.getElementById('demo-progress-text');
const demoProgressFill = document.getElementById('demo-progress-fill');
const demoDescription = document.getElementById('demo-description');
const demoPrev = document.getElementById('demo-prev');
const demoNext = document.getElementById('demo-next');
const demoPrevLabel = document.getElementById('demo-prev-label');
const demoNextLabel = document.getElementById('demo-next-label');
const demoCursor = document.getElementById('demo-cursor');
const demoTypingOverlay = document.getElementById('demo-typing-overlay');
const demoTypingText = document.getElementById('demo-typing-text');
const demoHeaderTitle = document.getElementById('demo-header-title');
const demoBrowserUrl = document.getElementById('demo-browser-url');
const demoDots = document.getElementById('demo-dots');
const demoStepBadge = document.getElementById('demo-step-badge');

let demoTimelineRun = 0;
let demoTimelineTimers = [];
let videoFillSyncCleanup = null;
// Object URL currently bound to <video>. Tracked so we can revoke it on
// step change to avoid leaking blob URLs across navigation.
let currentVideoUrl = null;

const TIMELINE = {
  cardEnterMs: 260,
  descriptionStartMs: 70,
  cursorStartMs: 20,
  cursorTravelMs: 380,
  interactionStartMs: 430,
  clickEndMs: 880,
  typingSpeedSlowMs: 85,
  typingSpeedFastMs: 60,
  typingMinTailMs: 500,
  cursorTypingMinMs: 720,
  // Cap real-keystroke replay duration so abnormally slow recordings don't
  // stall playback; we compress proportionally if raw exceeds this value.
  typingMaxPlaybackMs: 6000
};

// ── Init ──────────────────────────────────────────────────────────────────
async function init() {
  const guideId = new URLSearchParams(location.search).get('id');
  if (!guideId) {
    document.body.innerHTML = '<div class="loading">No guide ID specified.</div>';
    return;
  }

  const guides = await sendMsg({ type: 'GET_GUIDES' });
  guide = guides?.find(g => g.id === guideId);

  if (!guide) {
    document.body.innerHTML = '<div class="loading">Guide not found.</div>';
    return;
  }

  guideTitleInput.value = guide.title;
  document.title = guide.title + ' — Guidely';
  document.documentElement.dir = isArabicGuide() ? 'rtl' : 'ltr';
  document.documentElement.lang = isArabicGuide() ? 'ar' : 'en';
  applyUiLanguage();

  renderSidebar();
  initMode();
  showStep(0);
  hydrateSidebarThumbs();
}

async function hydrateSidebarThumbs() {
  if (!guide?.steps?.length || typeof MediaRepo === 'undefined') return;
  for (let i = 0; i < guide.steps.length; i += 1) {
    const step = guide.steps[i];
    if (step.screenshot || step._thumbSrc) continue;
    if (!step.screenshotMediaId) continue;
    try {
      const src = await MediaRepo.resolveScreenshotForStep(step);
      if (!src) continue;
      step._thumbSrc = src;
      const item = stepList.querySelector(`.step-item[data-index="${i}"] .step-thumb`);
      if (item && item.tagName === 'IMG') item.src = getSafeImageSrc(src);
      else if (item) {
        const img = document.createElement('img');
        img.className = 'step-thumb';
        img.loading = 'lazy';
        img.alt = '';
        img.src = getSafeImageSrc(src);
        item.replaceWith(img);
      }
    } catch (_) {}
  }
}

// ── Sidebar ───────────────────────────────────────────────────────────────
function renderSidebar() {
  stepList.innerHTML = guide.steps.map((step, i) => {
    const typeLabel = getTypeLabel(step.type);
    const screenshotSrc = getSafeImageSrc(step._thumbSrc || step.screenshot);
    const thumb = screenshotSrc
      ? `<img class="step-thumb" src="${screenshotSrc}" loading="lazy" alt=""/>`
      : `<div class="step-thumb-placeholder"></div>`;

    return `
      <div class="step-item${i === currentIndex ? ' active' : ''}" data-index="${i}">
        <div class="step-num">${i + 1}</div>
        ${thumb}
        <div class="step-info-sidebar">
          <div class="step-type-badge">${typeLabel}</div>
          <div class="step-desc-sidebar">${escHtml(step.description)}</div>
        </div>
        <button class="sidebar-delete" data-index="${i}" title="${uiText('deleteStepTitle')}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
        </button>
      </div>
    `;
  }).join('');

  bindSidebarClick();
}

function bindSidebarClick() {
  if (isSidebarBound) return;
  isSidebarBound = true;
  stepList.addEventListener('click', (e) => {
    const deleteBtn = e.target.closest('.sidebar-delete');
    if (deleteBtn) {
      e.stopPropagation();
      deleteStep(parseInt(deleteBtn.dataset.index, 10));
      return;
    }
    const item = e.target.closest('.step-item');
    if (item) {
      showStep(parseInt(item.dataset.index, 10));
    }
  });
}

function updateSidebarActive() {
  stepList.querySelectorAll('.step-item').forEach((el, i) => {
    el.classList.toggle('active', i === currentIndex);
  });
  // Scroll active item into view
  const active = stepList.querySelector('.step-item.active');
  if (active) active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ── Step display ──────────────────────────────────────────────────────────
function showStep(index) {
  if (!guide?.steps?.length) return;
  cancelDemoTimeline();
  resetCrossfade();
  revokeCurrentVideoUrl();
  index = Math.max(0, Math.min(index, guide.steps.length - 1));
  currentIndex = index;

  const step = guide.steps[index];
  const total = guide.steps.length;

  stepBadge.textContent = index + 1;
  stepDescription.textContent = step.description;
  stepCounter.textContent = `${index + 1} / ${total}`;
  updateDemoCard(step, total);
  if (isDemoMode && demoBrowserUrl) {
    demoBrowserUrl.textContent = step.url || guide.title || '';
  }

  btnPrev.disabled = index === 0;
  btnNext.disabled = index === total - 1;
  demoPrev.disabled = index === 0;
  demoNext.disabled = index === total - 1;

  if (step.clipMediaId && screenshotVideo && !isDemoMode) {
    showStepVideo(step);
  } else {
    resolveAndShowStepImage(step);
  }

  updateSidebarActive();
}

async function resolveAndShowStepImage(step) {
  const expectedIndex = currentIndex;
  let src = step.screenshot || null;
  if (!src && step.screenshotMediaId && typeof MediaRepo !== 'undefined') {
    try {
      src = await MediaRepo.resolveScreenshotForStep(step);
    } catch (_) {
      src = null;
    }
    if (expectedIndex !== currentIndex) {
      if (src && src.startsWith('blob:')) URL.revokeObjectURL(src);
      return;
    }
  }
  showStepImage(step, src);
}

function showStepImage(step, screenshotSrc) {
  hideStepVideo();
  renderFilmstrip(step);

  const initialScreenshot = screenshotSrc || pickInitialScreenshot(step);
  if (initialScreenshot) {
    screenshotImg.style.display = '';
    noScreenshot.classList.add('hidden');
    screenshotImg.src = '';

    screenshotImg.classList.remove('step-visible');
    screenshotImg.onload = () => {
      requestAnimationFrame(() => screenshotImg.classList.add('step-visible'));
      placeClickIndicator(step);
      if (isDemoMode) placeDemoCard(step, true);
    };
    screenshotImg.src = initialScreenshot;
    if (screenshotImg.complete && screenshotImg.naturalWidth) {
      requestAnimationFrame(() => screenshotImg.classList.add('step-visible'));
    }
  } else {
    screenshotImg.style.display = 'none';
    noScreenshot.classList.remove('hidden');
    clickIndicator.style.display = 'none';
    demoHotspot.classList.add('hidden');
    demoFocusProgress.classList.add('hidden');
    if (isDemoMode) placeDemoCard(step, true);
  }
}

async function showStepVideo(step) {
  screenshotImg.style.display = 'none';
  noScreenshot.classList.add('hidden');
  clickIndicator.style.display = 'none';
  screenshotVideo.classList.remove('step-visible');
  if (!isDemoMode) {
    demoHotspot.classList.add('hidden');
    demoFocusProgress.classList.add('hidden');
  }
  if (frameFilmstrip) {
    frameFilmstrip.classList.add('hidden');
    frameFilmstrip.innerHTML = '';
  }
  if (!isDemoMode) {
    resetDemoZoom();
  }

  const expectedIndex = currentIndex;
  let url;
  try {
    url = await MediaRepo.getObjectURL(step.clipMediaId);
  } catch (_) {
    url = null;
  }
  // The user may have already navigated to a different step while we were
  // resolving the blob — drop the result if so to avoid stomping state.
  if (expectedIndex !== currentIndex) {
    if (url) URL.revokeObjectURL(url);
    return;
  }
  if (!url) {
    showStepImage(step);
    return;
  }

  currentVideoUrl = url;
  screenshotVideo.style.display = '';
  const onVideoReady = () => {
    if (expectedIndex !== currentIndex) return;
    requestAnimationFrame(() => screenshotVideo.classList.add('step-visible'));
    placeClickIndicator(step);
    if (isDemoMode) placeDemoCard(step, true);
  };
  screenshotVideo.onloadedmetadata = onVideoReady;
  screenshotVideo.onloadeddata = onVideoReady;
  screenshotVideo.src = url;
  screenshotVideo.currentTime = 0;
  try { screenshotVideo.pause(); } catch (_) {}
  if (screenshotVideo.readyState >= 1) {
    onVideoReady();
  }
}

function hideStepVideo() {
  if (!screenshotVideo) return;
  stopVideoFillSync();
  screenshotVideo.onloadedmetadata = null;
  screenshotVideo.onloadeddata = null;
  screenshotVideo.classList.remove('step-visible');
  screenshotVideo.style.display = 'none';
  if (screenshotVideo.src) {
    try { screenshotVideo.pause(); } catch (_) {}
    screenshotVideo.removeAttribute('src');
    try { screenshotVideo.load(); } catch (_) {}
  }
}

function revokeCurrentVideoUrl() {
  if (currentVideoUrl) {
    try { URL.revokeObjectURL(currentVideoUrl); } catch (_) {}
    currentVideoUrl = null;
  }
}

window.addEventListener('beforeunload', () => {
  revokeCurrentVideoUrl();
});

function pickInitialScreenshot(step) {
  if (isDemoMode && hasMultipleFrames(step)) {
    return step.frames[0].screenshot || step.screenshot || null;
  }
  return step.screenshot || null;
}

function stepHasScreenshot(step) {
  return !!(step?.screenshot || step?.screenshotMediaId
    || (step?.frames && step.frames.some((f) => f?.screenshot)));
}

function hasMultipleFrames(step) {
  return !!(step && Array.isArray(step.frames) && step.frames.length > 1
    && step.frames.every((f) => f && f.screenshot));
}

function renderFilmstrip(step) {
  if (!frameFilmstrip) return;
  if (!hasMultipleFrames(step)) {
    frameFilmstrip.classList.add('hidden');
    frameFilmstrip.innerHTML = '';
    return;
  }
  const label = isArabicGuide() ? 'الإطارات' : 'Frames';
  const thumbs = step.frames.map((frame, i) => {
    const src = getSafeImageSrc(frame.screenshot);
    return `
      <button class="frame-thumb${i === 0 ? ' active' : ''}" data-frame-index="${i}" title="Frame ${i + 1}">
        <span class="frame-thumb-index">${i + 1}</span>
        ${src ? `<img src="${src}" loading="lazy" alt=""/>` : ''}
      </button>
    `;
  }).join('');

  frameFilmstrip.innerHTML = `<span class="frame-filmstrip-label">${escHtml(label)}</span>${thumbs}`;
  frameFilmstrip.classList.remove('hidden');
  bindFilmstripClicks(step);
}

function bindFilmstripClicks(step) {
  if (!frameFilmstrip) return;
  frameFilmstrip.querySelectorAll('.frame-thumb').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.frameIndex, 10);
      if (isNaN(idx)) return;
      const frame = step.frames[idx];
      if (!frame || !frame.screenshot) return;
      frameFilmstrip.querySelectorAll('.frame-thumb').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (isDemoMode) {
        crossfadeScreenshotTo(frame.screenshot);
      } else {
        resetCrossfade();
        screenshotImg.src = frame.screenshot;
      }
    });
  });
}

function resetCrossfade() {
  if (!screenshotImgNext) return;
  screenshotImgNext.onload = null;
  screenshotImgNext.classList.remove('visible');
  screenshotImgNext.removeAttribute('src');
}

// Show `src` overlaid on top of the main screenshot. We never write to
// `screenshotImg.src` here because that would re-fire its onload handler and
// restart the demo timeline (creating an infinite loop). The overlay img stays
// visible until the next step resets it.
function crossfadeScreenshotTo(src) {
  if (!screenshotImgNext || !src) return;
  if (screenshotImgNext.src === src && screenshotImgNext.classList.contains('visible')) return;

  if (!screenshotImgNext.classList.contains('visible')) {
    screenshotImgNext.onload = () => {
      requestAnimationFrame(() => screenshotImgNext.classList.add('visible'));
    };
    screenshotImgNext.src = src;
    if (screenshotImgNext.complete && screenshotImgNext.naturalWidth) {
      requestAnimationFrame(() => screenshotImgNext.classList.add('visible'));
    }
  } else {
    screenshotImgNext.onload = null;
    screenshotImgNext.src = src;
  }
}

function placeClickIndicator(step) {
  const points = getFocusPoints(step);
  if (!points.hasClick) {
    clickIndicator.style.display = 'none';
    return;
  }

  clickIndicator.style.left = `${points.wrapperX}px`;
  clickIndicator.style.top = `${points.wrapperY}px`;

  if (isDemoMode) {
    clickIndicator.style.display = 'none';
  } else {
    clickIndicator.style.display = '';
  }
}

function updateDemoCard(step, total) {
  const connector = isArabicGuide() ? 'من' : 'of';
  demoProgressText.textContent = `${currentIndex + 1} ${connector} ${total}`;
  demoFocusProgressText.textContent = `${currentIndex + 1} / ${total}`;
  demoDescription.dataset.fullText = step.description || '';
  demoDescription.textContent = step.description;
  demoProgressFill.style.width = `${((currentIndex + 1) / total) * 100}%`;
  updateDemoDots(currentIndex);
  if (demoStepBadge) demoStepBadge.textContent = currentIndex + 1;
}

function renderDemoDots() {
  if (!demoDots || !guide) return;
  demoDots.innerHTML = guide.steps.map((_, i) =>
    `<div class="demo-dot${i === currentIndex ? ' active' : ''}" data-dot="${i}"></div>`
  ).join('');
}

function updateDemoDots(index) {
  if (!demoDots) return;
  demoDots.querySelectorAll('.demo-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === index);
  });
}

function getFieldGeometryInArea(step, points) {
  const field = getFieldOverlayRect(step, points);
  return {
    left: field.centerX - field.width / 2,
    top: field.centerY - field.height / 2,
    width: field.width,
    height: field.height
  };
}

function placeDemoBackdrop(step, focusX, focusY, fieldGeom, hasFieldAnchor) {
  if (!demoBackdrop || !demoHighlight) return;

  if (!isDemoMode || !step?.screenshot) {
    demoBackdrop.classList.add('hidden');
    demoHighlight.classList.add('hidden');
    return;
  }

  // Click/nav steps rely on the clip itself; fill steps still need a field cutout.
  if (isVideoStepShowing() && step?.type !== 'fill') {
    demoBackdrop.classList.add('hidden');
    demoHighlight.classList.add('hidden');
    return;
  }

  if (!hasFieldAnchor) {
    demoBackdrop.classList.add('hidden');
    demoHighlight.classList.add('hidden');
    return;
  }

  demoBackdrop.classList.remove('hidden', 'no-cutout');
  demoHighlight.classList.remove('hidden');

  const pad = step?.type === 'fill' ? 10 : 14;
  let left;
  let top;
  let width;
  let height;

  if (fieldGeom && step?.type === 'fill') {
    left = fieldGeom.left - pad;
    top = fieldGeom.top - pad;
    width = fieldGeom.width + pad * 2;
    height = fieldGeom.height + pad * 2;
  } else {
    const size = step?.type === 'fill' ? 52 : 46;
    left = focusX - size / 2 - pad;
    top = focusY - size / 2 - pad;
    width = size + pad * 2;
    height = size + pad * 2;
  }

  demoHighlight.style.left = `${Math.round(left)}px`;
  demoHighlight.style.top = `${Math.round(top)}px`;
  demoHighlight.style.width = `${Math.round(width)}px`;
  demoHighlight.style.height = `${Math.round(height)}px`;
}

function placeDemoPointer(focusX, focusY, step, showPointer) {
  if (!demoHotspot) return;
  if (!showPointer || step?.type === 'fill' || isVideoStepShowing()) {
    demoHotspot.classList.add('hidden');
    return;
  }
  demoHotspot.style.left = `${focusX}px`;
  demoHotspot.style.top = `${focusY}px`;
  demoHotspot.classList.remove('hidden', 'inferred');
}

function placeDemoCard(step, replayTimeline = false) {
  if (!isDemoMode || demoCard.classList.contains('hidden')) return;

  // Reset any lingering zoom transform from the previous step so that
  // getBoundingClientRect() below reads the natural, untransformed layout.
  // applyDemoZoom() is called at the end of this function to re-apply zoom.
  resetDemoZoom();

  const areaRect = screenshotArea.getBoundingClientRect();

  // Use the browser frame's rect for card constraints so the tooltip stays
  // within the visible frame, not in the dark padding / dots zone.
  const demoBrowserFrameEl = document.getElementById('demo-browser-frame');
  const frameRect = (isDemoMode && demoBrowserFrameEl)
    ? demoBrowserFrameEl.getBoundingClientRect()
    : areaRect;
  const fLeft   = frameRect.left   - areaRect.left;
  const fTop    = frameRect.top    - areaRect.top;
  const fRight  = frameRect.right  - areaRect.left;
  const fBottom = frameRect.bottom - areaRect.top;

  const cardWidth = Math.min(320, Math.max(240, frameRect.width - 36));
  demoCard.style.width = `${cardWidth}px`;
  const points = getAnchoredFocusPoints(step, currentIndex);
  let focusX = points.areaX;
  let focusY = points.areaY;
  const hasActionFocus = shouldShowDemoFocus(step, points);

  let fieldGeom = null;
  if (step?.type === 'fill' && step?.element?.rect && step?.screenshot) {
    fieldGeom = getFieldGeometryInArea(step, points);
    focusX = fieldGeom.left + fieldGeom.width / 2;
    focusY = fieldGeom.top + fieldGeom.height / 2;
  }

  const cardHeight = demoCard.offsetHeight || 180;
  const margin = 12;
  const anchorGap = 4;
  let left = fLeft + (frameRect.width - cardWidth) / 2;
  let top = fBottom - cardHeight - 28;
  let bubblePos = 'none';

  const hasFieldAnchor = hasActionFocus && (
    points.hasClick
    || (step?.type === 'fill' && step?.element?.rect)
  );

  if (hasFieldAnchor) {
    const nearRight = focusX > fLeft + frameRect.width * 0.55;
    const nearLeft = focusX < fLeft + frameRect.width * 0.45;
    if (isArabicGuide()) {
      left = nearLeft ? focusX - cardWidth - anchorGap : focusX + anchorGap;
    } else if (nearRight) {
      left = focusX - cardWidth - anchorGap;
    } else if (nearLeft) {
      left = focusX + anchorGap;
    } else {
      left = focusX - cardWidth / 2;
    }
    left = Math.max(fLeft + margin, Math.min(left, fRight - cardWidth - margin));

    const nearBottom = focusY > fTop + frameRect.height * 0.58;
    const preferTop = nearBottom || focusY > fTop + frameRect.height * 0.5;
    top = preferTop ? focusY - cardHeight - anchorGap : focusY + anchorGap;
    top = Math.max(fTop + margin, Math.min(top, fBottom - cardHeight - margin));
    bubblePos = preferTop ? 'above' : 'below';

    const tailX = Math.max(22, Math.min(cardWidth - 22, focusX - left));
    demoCard.style.setProperty('--bubble-tail-x', `${tailX}px`);
  }

  demoCard.style.left = `${left}px`;
  demoCard.style.top = `${top}px`;
  demoCard.dataset.bubblePos = bubblePos;

  placeDemoBackdrop(step, focusX, focusY, fieldGeom, hasFieldAnchor);
  placeDemoPointer(focusX, focusY, step, hasFieldAnchor && step?.type !== 'fill');
  demoSpotlight.classList.add('hidden');
  demoFocusProgress.classList.add('hidden');
  applyDemoZoom(points, hasActionFocus, step);
  startDemoTimeline(step, points, hasActionFocus, replayTimeline);
  if (!stepHasScreenshot(step)) {
    resetDemoZoom();
    return;
  }
}

function startDemoTimeline(step, points, hasActionFocus, replayTimeline) {
  if (!isDemoMode) return;
  if (!replayTimeline) return;
  if (isVideoStepShowing()) {
    if (step?.type === 'fill' && hasActionFocus) {
      startVideoFillSync(step, points);
    }
    return;
  }

  demoTimelineRun += 1;
  const runId = demoTimelineRun;
  clearDemoTimelineArtifacts();

  demoCard.classList.add('timeline-enter');
  queueDemoTimeline(runId, TIMELINE.cardEnterMs, () => demoCard.classList.remove('timeline-enter'));
  const fieldTypingDuration = getFieldTypingDuration(step);
  queueDemoTimeline(runId, TIMELINE.descriptionStartMs, () => animateDescriptionText(step, runId));

  if (step?.screenshot && hasActionFocus) {
    animateTypingOverlay(step, points, runId, fieldTypingDuration + TIMELINE.descriptionStartMs);
    animateDemoCursor(step, points, runId, fieldTypingDuration + TIMELINE.descriptionStartMs);
  }
}

function cancelDemoTimeline() {
  demoTimelineRun += 1;
  clearDemoTimelineArtifacts();
}

function stopVideoFillSync() {
  if (videoFillSyncCleanup) {
    videoFillSyncCleanup();
    videoFillSyncCleanup = null;
  }
}

function positionFillTypingOverlay(step, points, text) {
  if (!demoTypingOverlay || !demoTypingText) return;
  const fieldRect = getFieldOverlayRect(step, points);
  demoTypingOverlay.style.left = `${fieldRect.centerX}px`;
  demoTypingOverlay.style.top = `${fieldRect.centerY}px`;
  demoTypingOverlay.style.width = `${fieldRect.width}px`;
  demoTypingOverlay.style.height = `${fieldRect.height}px`;
  demoTypingOverlay.style.maxWidth = `${fieldRect.width}px`;
  demoTypingOverlay.style.minWidth = `${fieldRect.width}px`;
  demoTypingText.textContent = text;
}

function startVideoFillSync(step, points) {
  stopVideoFillSync();
  if (!demoTypingOverlay || !demoTypingText || !screenshotVideo) return;

  const ks = sanitizeKeystrokes(step);
  const fallbackText = clampDisplayValue(getTypedPreview(step) || step?.element?.valuePreview || '');

  demoTypingOverlay.classList.remove('hidden');
  demoTypingOverlay.classList.add('active');
  positionFillTypingOverlay(step, points, fallbackText);

  if (!ks || !ks.length) return;

  const t0 = ks[0].t;
  const rawDuration = Math.max(0, ks[ks.length - 1].t - t0);
  const factor = computeTypingSpeedFactor(rawDuration);

  const syncTyping = () => {
    const elapsedMs = screenshotVideo.currentTime * 1000;
    let value = ks[0].value;
    for (const { value: nextValue, t } of ks) {
      if ((t - t0) * factor <= elapsedMs) value = nextValue;
      else break;
    }
    demoTypingText.textContent = clampDisplayValue(value);
  };

  syncTyping();
  screenshotVideo.addEventListener('timeupdate', syncTyping);
  screenshotVideo.addEventListener('seeked', syncTyping);
  videoFillSyncCleanup = () => {
    screenshotVideo.removeEventListener('timeupdate', syncTyping);
    screenshotVideo.removeEventListener('seeked', syncTyping);
  };
}

function clearDemoTimelineArtifacts() {
  stopVideoFillSync();
  for (const timer of demoTimelineTimers) clearTimeout(timer);
  demoTimelineTimers = [];
  demoCard.classList.remove('timeline-enter', 'typing-active');
  if (demoDescription.dataset.fullText) {
    demoDescription.textContent = demoDescription.dataset.fullText;
  }
  if (demoCursor) {
    demoCursor.classList.add('hidden');
    demoCursor.classList.remove('moving', 'click', 'typing');
  }
  if (demoTypingOverlay && demoTypingText) {
    demoTypingOverlay.classList.add('hidden');
    demoTypingOverlay.classList.remove('active');
    demoTypingText.textContent = '';
  }
  resetCrossfade();
}

function queueDemoTimeline(runId, delay, callback) {
  const timer = setTimeout(() => {
    if (runId !== demoTimelineRun) return;
    callback();
  }, delay);
  demoTimelineTimers.push(timer);
}

function animateDescriptionText(step, runId) {
  const fullText = demoDescription.dataset.fullText || step?.description || '';
  if (!fullText) return;
  demoDescription.textContent = fullText;
  demoCard.classList.remove('typing-active');
}

function getTimelineText(step, fallback = '') {
  const valuePreview = step?.element?.valuePreview;
  if (!valuePreview || step?.type !== 'fill') return fallback;
  if (isArabicGuide()) {
    return `اكتب "${valuePreview}" ثم تابع.`;
  }
  return `Type "${valuePreview}" and continue.`;
}

function getFieldTypingDuration(step) {
  const ks = sanitizeKeystrokes(step);
  if (ks && ks.length) {
    const raw = Math.max(0, ks[ks.length - 1].t - ks[0].t);
    const factor = computeTypingSpeedFactor(raw);
    return raw * factor + TIMELINE.typingMinTailMs;
  }
  const typedValue = getTypedPreview(step);
  if (!typedValue) return 0;
  const speed = typedValue.length > 26 ? TIMELINE.typingSpeedFastMs : TIMELINE.typingSpeedSlowMs;
  return typedValue.length * speed + TIMELINE.typingMinTailMs;
}

function animateTypingOverlay(step, points, runId, typingDuration = 0) {
  if (!demoTypingOverlay || !demoTypingText) return;
  if (step?.type !== 'fill') return;

  const ks = sanitizeKeystrokes(step);

  if (ks && ks.length) {
    demoTypingText.textContent = '';
    demoTypingOverlay.classList.remove('hidden');
    demoTypingOverlay.classList.add('active');

    const fieldRect = getFieldOverlayRect(step, points);
    demoTypingOverlay.style.left = `${fieldRect.centerX}px`;
    demoTypingOverlay.style.top = `${fieldRect.centerY}px`;
    demoTypingOverlay.style.width = `${fieldRect.width}px`;
    demoTypingOverlay.style.height = `${fieldRect.height}px`;
    demoTypingOverlay.style.maxWidth = `${fieldRect.width}px`;
    demoTypingOverlay.style.minWidth = `${fieldRect.width}px`;

    const t0 = ks[0].t;
    const rawDuration = Math.max(0, ks[ks.length - 1].t - t0);
    const factor = computeTypingSpeedFactor(rawDuration);

    ks.forEach(({ value, t }) => {
      const at = Math.max(0, (t - t0) * factor);
      queueDemoTimeline(runId, at, () => {
        demoTypingText.textContent = clampDisplayValue(value);
      });
    });

    scheduleFrameSwapsByKeystroke(step, ks, runId, t0, factor);

    const tail = rawDuration * factor + TIMELINE.typingMinTailMs;
    queueDemoTimeline(runId, Math.max(tail, TIMELINE.interactionStartMs + typingDuration), () => {
      demoTypingOverlay.classList.remove('active');
      demoTypingOverlay.classList.add('hidden');
      demoTypingText.textContent = '';
    });
    return;
  }

  const typedValue = getTypedPreview(step);
  if (!typedValue) return;

  demoTypingText.textContent = '';
  demoTypingOverlay.classList.remove('hidden');
  demoTypingOverlay.classList.add('active');

  const fieldRect = getFieldOverlayRect(step, points);
  demoTypingOverlay.style.left = `${fieldRect.centerX}px`;
  demoTypingOverlay.style.top = `${fieldRect.centerY}px`;
  demoTypingOverlay.style.width = `${fieldRect.width}px`;
  demoTypingOverlay.style.height = `${fieldRect.height}px`;
  demoTypingOverlay.style.maxWidth = `${fieldRect.width}px`;
  demoTypingOverlay.style.minWidth = `${fieldRect.width}px`;

  const speed = typedValue.length > 26 ? TIMELINE.typingSpeedFastMs : TIMELINE.typingSpeedSlowMs;
  const frameSwapByLength = buildFrameSwapMap(step, typedValue);

  for (let i = 1; i <= typedValue.length; i += 1) {
    const charIndex = i;
    queueDemoTimeline(runId, charIndex * speed, () => {
      demoTypingText.textContent = typedValue.slice(0, charIndex);
      if (frameSwapByLength && frameSwapByLength.has(charIndex)) {
        crossfadeScreenshotTo(frameSwapByLength.get(charIndex));
      }
    });
  }

  queueDemoTimeline(runId, Math.max(typedValue.length * speed + TIMELINE.typingMinTailMs, TIMELINE.interactionStartMs + typingDuration), () => {
    demoTypingOverlay.classList.remove('active');
    demoTypingOverlay.classList.add('hidden');
    demoTypingText.textContent = '';
  });
}

function sanitizeKeystrokes(step) {
  if (!step || !Array.isArray(step.keystrokes) || step.keystrokes.length === 0) return null;
  const cleaned = step.keystrokes
    .filter((k) => k && typeof k.value === 'string' && typeof k.t === 'number' && isFinite(k.t))
    .map((k) => ({ value: k.value, t: Math.max(0, k.t) }))
    .sort((a, b) => a.t - b.t);
  return cleaned.length ? cleaned : null;
}

function computeTypingSpeedFactor(rawDurationMs) {
  if (!isFinite(rawDurationMs) || rawDurationMs <= 0) return 1;
  if (rawDurationMs <= TIMELINE.typingMaxPlaybackMs) return 1;
  return TIMELINE.typingMaxPlaybackMs / rawDurationMs;
}

function clampDisplayValue(raw) {
  const s = String(raw || '');
  if (s.length <= 48) return s;
  return `${s.slice(0, 48)}...`;
}

function scheduleFrameSwapsByKeystroke(step, ks, runId, t0, factor) {
  if (!hasMultipleFrames(step) || !ks || !ks.length) return;
  for (let i = 1; i < step.frames.length; i += 1) {
    const frame = step.frames[i];
    if (!frame || !frame.screenshot) continue;
    const frameT = typeof frame.t === 'number' ? frame.t : null;
    if (frameT == null) continue;
    // Anchor each non-leading screenshot crossfade to the keystroke whose
    // timestamp lands closest to that frame — keeps screenshot swaps in sync
    // with the field content the user actually saw at capture time.
    let bestT = ks[0].t;
    let bestDiff = Math.abs(bestT - frameT);
    for (let j = 1; j < ks.length; j += 1) {
      const diff = Math.abs(ks[j].t - frameT);
      if (diff < bestDiff) { bestT = ks[j].t; bestDiff = diff; }
    }
    const at = Math.max(0, (bestT - t0) * factor);
    queueDemoTimeline(runId, at, () => {
      crossfadeScreenshotTo(frame.screenshot);
    });
  }
}

function buildFrameSwapMap(step, typedValue) {
  if (!hasMultipleFrames(step)) return null;
  const map = new Map();
  const finalLen = typedValue.length;
  // Frame 0 is already shown by the main <img>; we only need to crossfade
  // toward subsequent frames as the typewriter advances.
  for (let i = 1; i < step.frames.length; i += 1) {
    const frame = step.frames[i];
    if (!frame || !frame.screenshot) continue;
    const v = String(frame.value || '');
    const len = Math.min(v.length, finalLen);
    map.set(len, frame.screenshot);
  }
  if (map.size === 0) return null;
  return map;
}

function getTypedPreview(step) {
  const raw = String(step?.element?.valuePreview || '').trim();
  if (!raw) return '';
  if (raw.length <= 48) return raw;
  return `${raw.slice(0, 48)}...`;
}

function getFieldOverlayRect(step, points) {
  const areaRect = screenshotArea.getBoundingClientRect();
  const margin = 16;
  const fallback = {
    centerX: points.areaX,
    centerY: points.areaY + 30,
    width: 230,
    height: 42
  };

  const mediaEl = getActiveMediaElement();
  const mediaRect = getMediaRect();
  const vp = resolvePlaybackViewport(step, mediaEl);
  const fitStep = vp ? correctIframeLocalPlayback(step, vp) : step;
  const rect = fitStep?.element?.rect;
  const fit = rect && mediaRect ? getScreenshotFitMetrics(fitStep, mediaRect) : null;
  if (rect && fit) {
    const rx = rect.x * fit.coordScaleX;
    const ry = rect.y * fit.coordScaleY;
    const rawScaledW = rect.width * fit.coordScaleX * fit.scale;
    const rawScaledH = rect.height * fit.coordScaleY * fit.scale;
    const width = Math.max(120, Math.min(420, rawScaledW));
    const chatLike = isChatLikeFillStep(fitStep);
    const height = chatLike || rawScaledH > 56
      ? Math.max(34, Math.min(52, rawScaledH))
      : Math.max(34, Math.min(66, rawScaledH));
    const centerX = (mediaRect.left - areaRect.left) + fit.offsetX + (rx * fit.scale) + (rawScaledW / 2);
    const bottomY = (mediaRect.top - areaRect.top) + fit.offsetY + (ry * fit.scale) + rawScaledH;
    const centerY = chatLike || rawScaledH > 56
      ? bottomY - height / 2
      : (mediaRect.top - areaRect.top) + fit.offsetY + (ry * fit.scale) + (rawScaledH / 2);
    return clampFieldRect({ centerX, centerY, width, height }, areaRect, margin);
  }

  return clampFieldRect(fallback, areaRect, margin);
}

function clampFieldRect(rect, areaRect, margin) {
  const result = { ...rect };
  const halfW = result.width / 2;
  const halfH = result.height / 2;
  result.centerX = Math.max(margin + halfW, Math.min(result.centerX, areaRect.width - margin - halfW));
  result.centerY = Math.max(margin + halfH, Math.min(result.centerY, areaRect.height - margin - halfH));
  return result;
}

function animateDemoCursor(step, points, runId, typingDuration = 0) {
  if (!demoCursor) return;

  const startX = points.areaX - 38;
  const startY = points.areaY + 32;
  setDemoCursorPosition(startX, startY);
  demoCursor.classList.remove('click', 'typing');
  demoCursor.classList.remove('hidden');

  queueDemoTimeline(runId, TIMELINE.cursorStartMs, () => {
    demoCursor.classList.add('moving');
    setDemoCursorPosition(points.areaX, points.areaY);
  });
  queueDemoTimeline(runId, TIMELINE.cursorTravelMs, () => demoCursor.classList.remove('moving'));

  if (step?.type === 'fill') {
    queueDemoTimeline(runId, TIMELINE.interactionStartMs, () => demoCursor.classList.add('typing'));
    queueDemoTimeline(runId, TIMELINE.interactionStartMs + Math.max(TIMELINE.cursorTypingMinMs, typingDuration), () => demoCursor.classList.remove('typing'));
    return;
  }

  queueDemoTimeline(runId, TIMELINE.interactionStartMs, () => demoCursor.classList.add('click'));
  queueDemoTimeline(runId, TIMELINE.clickEndMs, () => demoCursor.classList.remove('click'));
}

function setDemoCursorPosition(x, y) {
  if (!demoCursor) return;
  demoCursor.style.left = `${x}px`;
  demoCursor.style.top = `${y}px`;
}

function applyDemoZoom(points, hasActionFocus, step) {
  if (!isDemoMode || !step?.screenshot || isVideoStepShowing()) {
    resetDemoZoom();
    return;
  }

  if (!hasActionFocus) {
    resetDemoZoom();
    return;
  }

  const scale = getDemoZoomScale(step);
  screenshotWrapper.style.transformOrigin = `${points.wrapperX}px ${points.wrapperY}px`;
  screenshotWrapper.style.transform = `scale(${scale})`;
}

function resetDemoZoom() {
  screenshotWrapper.style.transformOrigin = '50% 50%';
  screenshotWrapper.style.transform = 'scale(1)';
}

function getDemoZoomScale(step) {
  if (step?.type === 'fill') return 1.1;
  const tag = (step?.element?.tag || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return 1.16;
  if (tag === 'button') return 1.12;
  return 1.1;
}

function shouldShowDemoFocus(step, points) {
  if (!isDemoMode || !step) return false;
  if (points?.hasClick) return true;
  if (step.type === 'fill') return true;

  const element = step.element || {};
  const tag = (element.tag || '').toLowerCase();
  const role = (element.role || '').toLowerCase();
  const type = (element.type || '').toLowerCase();

  if (['input', 'select', 'textarea', 'button', 'option'].includes(tag)) return true;
  if (type) return true;
  if (['button', 'checkbox', 'radio', 'switch', 'textbox', 'combobox', 'option', 'listbox', 'slider', 'spinbutton'].includes(role)) {
    return true;
  }
  return false;
}

function isVideoStepShowing() {
  return !!(screenshotVideo
    && screenshotVideo.style.display !== 'none'
    && screenshotVideo.src);
}

function getActiveMediaElement() {
  if (isVideoStepShowing()) return screenshotVideo;
  if (screenshotImg && screenshotImg.style.display !== 'none' && (screenshotImg.src || screenshotImg.naturalWidth)) {
    return screenshotImg;
  }
  return null;
}

function getMediaRect() {
  const el = getActiveMediaElement();
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return rect;
}

// Correct viewport when chat/iframes stored iframe-sized dimensions (coords
// are in top-level tab space but viewportWidth was too small).
function resolvePlaybackViewport(step, mediaEl) {
  const rect = step?.element?.rect;
  const maxX = Math.max(
    step?.clickX || 0,
    rect ? rect.x + rect.width : 0
  );
  const maxY = Math.max(
    step?.clickY || 0,
    rect ? rect.y + rect.height : 0
  );

  let vpW = step?.viewportWidth || 0;
  let vpH = step?.viewportHeight || 0;

  if (maxX > vpW + 24) {
    vpW = Math.max(maxX + 100, mediaEl?.naturalWidth || maxX + 100);
  }
  if (maxY > vpH + 24) {
    vpH = Math.max(maxY + 80, mediaEl?.naturalHeight || maxY + 80);
  }

  if ((!vpW || !vpH) && mediaEl?.naturalWidth && mediaEl?.naturalHeight) {
    vpW = mediaEl.naturalWidth;
    vpH = mediaEl.naturalHeight;
  }

  if (vpW <= 0 || vpH <= 0) return null;
  return { width: vpW, height: vpH };
}

// Screenshots use object-fit: contain, so map viewport coords into the painted
// image area instead of the full <img> layout box (which includes letterboxing).
function getScreenshotFitMetrics(step, mediaRect) {
  const mediaEl = getActiveMediaElement();
  const vp = resolvePlaybackViewport(step, mediaEl);
  if (!mediaRect || !vp) return null;

  const vpW = vp.width;
  const vpH = vp.height;
  const imageW = mediaEl?.naturalWidth > 0 ? mediaEl.naturalWidth : vpW;
  const imageH = mediaEl?.naturalHeight > 0 ? mediaEl.naturalHeight : vpH;

  const scale = Math.min(mediaRect.width / imageW, mediaRect.height / imageH);
  return {
    scale,
    vpW,
    vpH,
    imageW,
    imageH,
    coordScaleX: imageW / vpW,
    coordScaleY: imageH / vpH,
    contentWidth: imageW * scale,
    contentHeight: imageH * scale,
    offsetX: (mediaRect.width - imageW * scale) / 2,
    offsetY: (mediaRect.height - imageH * scale) / 2
  };
}

function mapViewportPointToArea(pointX, pointY, step, areaRect, wrapperRect, mediaRect) {
  const fit = getScreenshotFitMetrics(step, mediaRect);
  if (!fit) return null;

  const baseLeft = mediaRect.left - areaRect.left;
  const baseTop = mediaRect.top - areaRect.top;
  const wrapLeft = mediaRect.left - wrapperRect.left;
  const wrapTop = mediaRect.top - wrapperRect.top;

  const ix = pointX * fit.coordScaleX;
  const iy = pointY * fit.coordScaleY;

  return {
    areaX: baseLeft + fit.offsetX + ix * fit.scale,
    areaY: baseTop + fit.offsetY + iy * fit.scale,
    wrapperX: wrapLeft + fit.offsetX + ix * fit.scale,
    wrapperY: wrapTop + fit.offsetY + iy * fit.scale,
    hasClick: true
  };
}

function isChatLikeFillStep(step) {
  if (step?.type !== 'fill') return false;
  const haystack = [
    step.description,
    step.element?.text,
    step.element?.type
  ].filter(Boolean).join(' ').toLowerCase();
  if (/type a message|message\.\.\.|chat|composer|reply/i.test(haystack)) return true;
  const r = step.element?.rect;
  if (!r) return false;
  if (r.height > 52) return true;
  const role = (step.element?.role || '').toLowerCase();
  return role === 'textbox' && r.height > 36;
}

function getFillAnchorInRect(r) {
  const useBottom = r.height > 48;
  return {
    x: r.x + r.width / 2,
    y: useBottom ? r.y + r.height - Math.min(20, r.height * 0.22) : r.y + r.height / 2
  };
}

// Guides recorded before iframe-offset fix store chat field coords in the
// iframe's local space (left side of the page). Shift them to the right edge.
function correctIframeLocalPlayback(step, vp) {
  const r = step?.element?.rect;
  if (!r || step?.type !== 'fill' || !vp?.width) return step;

  const centerX = step.clickX ?? (r.x + r.width / 2);
  if (centerX > vp.width * 0.42) return step;

  const margin = 28;
  const offsetX = vp.width - r.x - r.width - margin;
  if (offsetX < vp.width * 0.15) return step;

  let nextRect = { ...r, x: r.x + offsetX };

  if (isChatLikeFillStep(step)) {
    const inputH = Math.min(Math.max(r.height, 34), 52);
    const bottomGap = 32;
    nextRect = {
      ...nextRect,
      y: vp.height - inputH - bottomGap,
      height: inputH
    };
  }

  const anchor = getFillAnchorInRect(nextRect);
  return {
    ...step,
    clickX: anchor.x,
    clickY: anchor.y,
    element: {
      ...step.element,
      rect: nextRect
    }
  };
}

function getStepViewportPoint(step) {
  const mediaEl = getActiveMediaElement();
  const vp = resolvePlaybackViewport(step, mediaEl);
  const resolved = vp ? correctIframeLocalPlayback(step, vp) : step;

  let pointX = resolved.clickX;
  let pointY = resolved.clickY;
  if ((pointX == null || pointY == null) && resolved.element?.rect) {
    const anchor = getFillAnchorInRect(resolved.element.rect);
    pointX = anchor.x;
    pointY = anchor.y;
  } else if (resolved.element?.rect && isChatLikeFillStep(resolved)) {
    const anchor = getFillAnchorInRect(resolved.element.rect);
    pointX = anchor.x;
    pointY = anchor.y;
  }
  if (pointX == null || pointY == null) return null;
  return { pointX, pointY, stepForFit: resolved };
}

function getFocusPoints(step) {
  const areaRect = screenshotArea.getBoundingClientRect();
  const wrapperRect = screenshotWrapper.getBoundingClientRect();
  const center = {
    areaX: areaRect.width / 2,
    areaY: areaRect.height / 2,
    wrapperX: wrapperRect.width / 2,
    wrapperY: wrapperRect.height / 2,
    hasClick: false
  };

  const point = getStepViewportPoint(step);
  if (!point) return center;

  const fitStep = point.stepForFit || step;
  const mediaRect = getMediaRect();
  const mediaEl = getActiveMediaElement();
  const vp = resolvePlaybackViewport(fitStep, mediaEl);
  if (mediaRect && vp) {
    const mapped = mapViewportPointToArea(
      point.pointX,
      point.pointY,
      fitStep,
      areaRect,
      wrapperRect,
      mediaRect
    );
    if (mapped) return mapped;
  }

  if (!vp) {
    if (mediaRect) {
      return {
        areaX: (mediaRect.left - areaRect.left) + (mediaRect.width / 2),
        areaY: (mediaRect.top - areaRect.top) + (mediaRect.height / 2),
        wrapperX: (mediaRect.left - wrapperRect.left) + (mediaRect.width / 2),
        wrapperY: (mediaRect.top - wrapperRect.top) + (mediaRect.height / 2),
        hasClick: false
      };
    }
    return center;
  }

  // No rendered media yet — scale against the screenshot area as a fallback.
  const scaleX = areaRect.width / vp.width;
  const scaleY = areaRect.height / vp.height;
  const ax = point.pointX * scaleX;
  const ay = point.pointY * scaleY;
  return {
    areaX: ax,
    areaY: ay,
    wrapperX: ax - (areaRect.left - wrapperRect.left),
    wrapperY: ay - (areaRect.top - wrapperRect.top),
    hasClick: true
  };
}

function getAnchoredFocusPoints(step, stepIndex) {
  const direct = getFocusPoints(step);
  const isFillStep = step?.type === 'fill';

  // Fill steps must anchor to their own field, never a nearby click (e.g. chat launcher).
  if (isFillStep && step?.element?.rect) return direct;

  if (direct.hasClick) return direct;

  // For other steps without coords, re-use a nearby click on the same URL.
  for (let i = stepIndex - 1; i >= Math.max(0, stepIndex - 3); i -= 1) {
    const candidate = guide.steps[i];
    if (!candidate || candidate.url !== step.url) continue;
    const points = getFocusPoints(candidate);
    if (points.hasClick) return points;
  }

  if (isFillStep) return direct;

  for (let i = stepIndex + 1; i <= Math.min(guide.steps.length - 1, stepIndex + 2); i += 1) {
    const candidate = guide.steps[i];
    if (!candidate || candidate.url !== step.url) continue;
    const points = getFocusPoints(candidate);
    if (points.hasClick) return points;
  }

  return direct;
}

function placeFocusProgress(points) {
  if (!isDemoMode) return;
  const areaRect = screenshotArea.getBoundingClientRect();
  const margin = 14;
  const offsetX = isArabicGuide() ? -58 : 58;
  const offsetY = -44;
  const boxW = demoFocusProgress.offsetWidth || 70;
  const boxH = demoFocusProgress.offsetHeight || 28;

  let x = points.areaX + offsetX;
  let y = points.areaY + offsetY;

  const minX = margin + (boxW / 2);
  const maxX = areaRect.width - margin - (boxW / 2);
  const minY = margin + (boxH / 2);
  const maxY = areaRect.height - margin - (boxH / 2);

  x = Math.max(minX, Math.min(x, maxX));
  y = Math.max(minY, Math.min(y, maxY));

  demoFocusProgress.style.left = `${x}px`;
  demoFocusProgress.style.top = `${y}px`;
  demoFocusProgress.classList.remove('hidden');
}

function initMode() {
  const params = new URLSearchParams(location.search);
  const queryMode = params.get('mode');
  const savedMode = PrefsRepo.getGuideViewMode();
  const initialDemo = queryMode === 'demo' || (!queryMode && savedMode === 'demo');
  setMode(initialDemo);
}

function setMode(demoMode) {
  isDemoMode = !!demoMode;
  appEl.classList.toggle('demo-mode', isDemoMode);
  btnMode.classList.toggle('active', isDemoMode);
  btnMode.textContent = isDemoMode ? uiText('modeEditor') : uiText('modePresentation');
  stepDescription.contentEditable = isDemoMode ? 'false' : 'true';
  demoCard.classList.toggle('hidden', !isDemoMode);
  demoBottomProgress?.classList.toggle('hidden', !isDemoMode);
  demoChrome?.classList.toggle('hidden', !isDemoMode);
  demoSpotlight.classList.add('hidden');
  demoBackdrop?.classList.add('hidden');
  demoHighlight?.classList.add('hidden');
  demoFocusProgress.classList.add('hidden');
  if (!isDemoMode) {
    cancelDemoTimeline();
    resetDemoZoom();
    demoHotspot.classList.add('hidden');
    demoFocusProgress.classList.add('hidden');
    screenshotImg?.classList.remove('step-visible');
  }
  PrefsRepo.setGuideViewMode(isDemoMode ? 'demo' : 'editor');

  if (demoExitMode) {
    demoExitMode.textContent = uiText('exitPresentation');
  }

  if (isDemoMode && guide) {
    if (demoHeaderTitle) demoHeaderTitle.textContent = guide.title || '';
    if (demoBrowserUrl) demoBrowserUrl.textContent = guide.steps?.[currentIndex]?.url || guide.title || '';
    renderDemoDots();
    updateDemoDots(currentIndex);
    if (demoStepBadge) demoStepBadge.textContent = currentIndex + 1;
  }

  if (guide?.steps?.length) {
    // Re-render the current step so the right media shows for the new mode:
    // the interactive screenshot walkthrough in demo mode, or the recorded
    // video in editor mode.
    showStep(currentIndex);
  }
}

// ── Navigation ────────────────────────────────────────────────────────────
btnPrev.addEventListener('click', () => showStep(currentIndex - 1));
btnNext.addEventListener('click', () => showStep(currentIndex + 1));
demoPrev.addEventListener('click', () => showStep(currentIndex - 1));
demoNext.addEventListener('click', () => showStep(currentIndex + 1));
btnMode.addEventListener('click', () => setMode(!isDemoMode));
demoExitMode?.addEventListener('click', () => setMode(false));
screenshotArea.addEventListener('click', (e) => {
  if (!isDemoMode) return;
  if (e.target.closest('#demo-card')) return;
  if (e.target.closest('#demo-chrome')) return;
  if (currentIndex < guide.steps.length - 1) showStep(currentIndex + 1);
});

document.addEventListener('keydown', (e) => {
  if (e.target === guideTitleInput || e.target === stepDescription) return;
  const nextDelta = isArabicGuide() ? -1 : 1;
  const prevDelta = isArabicGuide() ? 1 : -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') showStep(currentIndex + nextDelta);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') showStep(currentIndex + prevDelta);
  if (isDemoMode && e.key === ' ') {
    e.preventDefault();
    showStep(currentIndex + 1);
  }
  if (isDemoMode && e.key === 'Escape') {
    setMode(false);
  }
});

// Re-place indicator on window resize
window.addEventListener('resize', () => {
  if (guide?.steps[currentIndex]) {
    placeClickIndicator(guide.steps[currentIndex]);
    placeDemoCard(guide.steps[currentIndex], isDemoMode);
  }
});

// ── Editable title ────────────────────────────────────────────────────────
guideTitleInput.addEventListener('blur', async () => {
  const newTitle = guideTitleInput.value.trim() || 'Untitled Guide';
  guideTitleInput.value = newTitle;
  if (guide) {
    guide.title = newTitle;
    document.title = newTitle + ' — Guidely';
    await sendMsg({ type: 'UPDATE_GUIDE_TITLE', id: guide.id, title: newTitle });
  }
});

guideTitleInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') guideTitleInput.blur();
});

// ── Editable step description ─────────────────────────────────────────────
stepDescription.addEventListener('blur', async () => {
  if (!guide) return;
  const newDesc = stepDescription.textContent.trim();
  if (newDesc && guide.steps[currentIndex]) {
    guide.steps[currentIndex].description = newDesc;
    const sidebarDesc = stepList.querySelectorAll('.step-desc-sidebar')[currentIndex];
    if (sidebarDesc) sidebarDesc.textContent = newDesc;
    await sendMsg({
      type: 'UPDATE_STEP',
      guideId: guide.id,
      stepIndex: currentIndex,
      patch: { description: newDesc }
    });
  }
});

// ── Delete step ───────────────────────────────────────────────────────────
async function deleteStep(index) {
  if (!guide || guide.steps.length <= 1) {
    showToast('Cannot delete the only step');
    return;
  }
  guide.steps.splice(index, 1);
  guide.steps.forEach((s, i) => { s.number = i + 1; });

  await sendMsg({ type: 'DELETE_STEP', guideId: guide.id, stepIndex: index });

  const newIndex = Math.min(currentIndex, guide.steps.length - 1);
  renderSidebar();
  showStep(newIndex);
}

// ── Export menu + distribution ──────────────────────────────────────────────
let pendingFormat = null;

function toggleExportMenu(force) {
  const show = force != null ? force : exportMenu.classList.contains('hidden');
  exportMenu.classList.toggle('hidden', !show);
  btnExport.setAttribute('aria-expanded', show ? 'true' : 'false');
}

btnExport.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleExportMenu();
});

document.addEventListener('click', (e) => {
  if (!exportMenu.classList.contains('hidden') && !e.target.closest('.export-wrap')) {
    toggleExportMenu(false);
  }
});

exportMenu.addEventListener('click', (e) => {
  const opt = e.target.closest('.export-opt');
  if (!opt) return;
  toggleExportMenu(false);
  handleExportFormat(opt.dataset.format);
});

function handleExportFormat(format) {
  if (!guide) return;
  switch (format) {
    case 'png':
    case 'gif':
    case 'video':
    case 'pdf':
      openExportModal(format);
      break;
    case 'html':
      exportInteractiveHTML();
      break;
    case 'embed':
      showEmbed();
      break;
    case 'sop':
      copyAsSOP();
      break;
    default:
      break;
  }
}

// ── Options modal ───────────────────────────────────────────────────────────
const FORMAT_TITLES = {
  png: 'Export image (PNG)',
  pdf: 'Export document (PDF)',
  gif: 'Export animated GIF',
  video: 'Export video (WebM)'
};

function segGroup(name, label, options, current) {
  const btns = options.map((o) =>
    `<button type="button" class="export-seg-btn${o.value === current ? ' active' : ''}" data-group="${name}" data-value="${o.value}">${escHtml(o.label)}</button>`
  ).join('');
  return `<div class="export-field"><span class="export-field-label">${escHtml(label)}</span><div class="export-seg" data-seg="${name}">${btns}</div></div>`;
}

function openExportModal(format) {
  pendingFormat = format;
  exportModalTitle.textContent = FORMAT_TITLES[format] || 'Export';

  let body = '';
  if (format === 'png') {
    body += segGroup('scope', 'Scope', [
      { value: 'all', label: 'All steps (one image)' },
      { value: 'current', label: 'Current step only' }
    ], 'all');
  }
  if (format === 'gif' || format === 'video') {
    body += segGroup('duration', 'Seconds per step', [
      { value: '2000', label: '2s' },
      { value: '3000', label: '3s' },
      { value: '5000', label: '5s' }
    ], '3000');
  }
  if (format === 'gif') {
    body += segGroup('width', 'Width', [
      { value: '720', label: '720px' },
      { value: '960', label: '960px' },
      { value: '1280', label: '1280px' }
    ], '960');
  }
  if (format === 'video') {
    body += segGroup('maxHeight', 'Resolution', [
      { value: '480', label: '480p' },
      { value: '720', label: '720p' },
      { value: '1080', label: '1080p' }
    ], '720');
    body += segGroup('fps', 'Frame rate', [
      { value: '30', label: '30 FPS' },
      { value: '60', label: '60 FPS' }
    ], '30');
  }
  body += `<label class="export-check"><input type="checkbox" id="export-annotate" checked> Include step highlights and tooltips</label>`;
  if (format === 'video') {
    body += `<p class="export-hint">Recording runs in real time, so a long guide takes a moment. Keep this tab focused while it records.</p>`;
  }

  exportModalBody.innerHTML = body;
  exportModalBody.querySelectorAll('.export-seg').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const btn = e.target.closest('.export-seg-btn');
      if (!btn) return;
      seg.querySelectorAll('.export-seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  exportModal.classList.remove('hidden');
}

function readSeg(name, fallback) {
  const active = exportModalBody.querySelector(`.export-seg[data-seg="${name}"] .export-seg-btn.active`);
  return active ? active.dataset.value : fallback;
}

function closeModals() {
  exportModal.classList.add('hidden');
  embedModal.classList.add('hidden');
}

[exportModal, embedModal].forEach((modal) => {
  modal.addEventListener('click', (e) => {
    if (e.target.dataset && e.target.dataset.close) closeModals();
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModals();
});

exportRunBtn.addEventListener('click', () => {
  const annotate = exportModalBody.querySelector('#export-annotate')?.checked !== false;
  const format = pendingFormat;
  if (format === 'png') {
    exportModal.classList.add('hidden');
    exportPNG({ scope: readSeg('scope', 'all'), annotate });
  } else if (format === 'pdf') {
    exportModal.classList.add('hidden');
    exportPDF({ annotate });
  } else if (format === 'gif') {
    exportModal.classList.add('hidden');
    exportGIF({
      durationMs: parseInt(readSeg('duration', '3000'), 10),
      width: parseInt(readSeg('width', '960'), 10),
      annotate
    });
  } else if (format === 'video') {
    exportModal.classList.add('hidden');
    exportVideo({
      durationMs: parseInt(readSeg('duration', '3000'), 10),
      maxHeight: parseInt(readSeg('maxHeight', '720'), 10),
      fps: parseInt(readSeg('fps', '30'), 10),
      annotate
    });
  }
});

// ── Progress helper ─────────────────────────────────────────────────────────
function exportUI() {
  return {
    progress(show, text, pct) {
      exportProgress.classList.toggle('hidden', !show);
      if (text != null) exportProgressText.textContent = text;
      if (pct != null) exportProgressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    }
  };
}

function hideProgress() {
  exportProgress.classList.add('hidden');
  exportProgressFill.style.width = '0%';
}

async function runExport(label, fn) {
  const ui = exportUI();
  ui.progress(true, label, 2);
  try {
    await fn(ui);
    ui.progress(true, 'Done!', 100);
    setTimeout(hideProgress, 500);
    showToast('Export ready — check your downloads.');
  } catch (err) {
    hideProgress();
    showToast(err && err.message ? err.message : 'Export failed.');
  }
}

// ── Per-format exports (delegate to GuidelyExport renderer) ─────────────────
function exportPNG(opts) {
  runExport('Building image…', (ui) =>
    GuidelyExport.png(guide, { ...opts, currentIndex }, ui)
  );
}

function exportPDF(opts) {
  runExport('Building PDF…', (ui) => GuidelyExport.pdf(guide, opts, ui));
}

function exportGIF(opts) {
  runExport('Building GIF…', (ui) => GuidelyExport.gif(guide, opts, ui));
}

function exportVideo(opts) {
  runExport('Recording video…', (ui) => GuidelyExport.video(guide, opts, ui));
}

function exportInteractiveHTML() {
  runExport('Building interactive HTML…', () => GuidelyExport.interactiveHTML(guide));
}

async function copyAsSOP() {
  const ok = await GuidelyExport.copyToClipboard(GuidelyExport.sopMarkdown(guide));
  showToast(ok ? 'Steps copied to clipboard.' : 'Could not copy to clipboard.');
}

function showEmbed() {
  const snippets = GuidelyExport.embedSnippets(guide);
  document.getElementById('embed-iframe-code').value = snippets.iframe;
  document.getElementById('embed-popup-code').value = snippets.popup;
  embedModal.classList.remove('hidden');
}

embedModal.addEventListener('click', async (e) => {
  const copyBtn = e.target.closest('.embed-copy');
  if (!copyBtn) return;
  const ta = document.getElementById(copyBtn.dataset.copy);
  if (!ta) return;
  const ok = await GuidelyExport.copyToClipboard(ta.value);
  showToast(ok ? 'Snippet copied.' : 'Could not copy.');
});

// ── Helpers ───────────────────────────────────────────────────────────────
function isArabicGuide() {
  return guide?.captionLanguage === 'ar';
}

function uiText(key) {
  const en = {
    prev: 'Prev',
    next: 'Next',
    back: 'Back',
    modePresentation: 'Presentation',
    modeEditor: 'Editor',
    exitPresentation: 'Exit',
    stepLabel: 'Step',
    deleteStepTitle: 'Delete step',
    typeNavigate: 'Navigate',
    typeFill: 'Fill',
    typeClick: 'Click'
  };
  const ar = {
    prev: 'السابق',
    next: 'التالي',
    back: 'السابق',
    modePresentation: 'عرض',
    modeEditor: 'تحرير',
    exitPresentation: 'خروج',
    stepLabel: 'الخطوة',
    deleteStepTitle: 'حذف الخطوة',
    typeNavigate: 'تنقل',
    typeFill: 'إدخال',
    typeClick: 'نقر'
  };
  const dict = isArabicGuide() ? ar : en;
  return dict[key] || en[key] || key;
}

function getTypeLabel(type) {
  if (type === 'navigate') return uiText('typeNavigate');
  if (type === 'fill') return uiText('typeFill');
  return uiText('typeClick');
}

function applyUiLanguage() {
  btnPrevLabel.textContent = uiText('prev');
  btnNextLabel.textContent = uiText('next');
  demoPrevLabel.textContent = uiText('back');
  demoNextLabel.textContent = uiText('next');
  btnPrev.title = uiText('prev');
  btnNext.title = uiText('next');
  demoPrev.title = uiText('back');
  demoNext.title = uiText('next');
  if (demoExitMode) demoExitMode.textContent = uiText('exitPresentation');
}

function sendMsg(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSafeImageSrc(src) {
  const value = String(src || '').trim();
  if (!value) return '';
  if (value.startsWith('data:image/')) return escHtml(value);
  if (value.startsWith('blob:')) return escHtml(value);
  return '';
}

function showToast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

init();
