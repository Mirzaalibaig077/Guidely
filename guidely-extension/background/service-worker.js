// Pull in the repository layer that owns all guide persistence.
// All chrome.storage.local access for guides should flow through
// GuidesRepo so the storage backend can later be swapped to IndexedDB
// or a remote API without touching call sites.
importScripts(
  '../storage/guides-repo.js',
  '../storage/media-repo.js',
  '../storage/sync-outbox.js',
  '../api/api-service.js',
  '../sync/sync-orchestrator.js'
);

const SYNC_ALARM_NAME = 'guidely-sync-drain';

chrome.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    SyncOrchestrator.drainOutbox().catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(() => {
  SyncOrchestrator.recoverPendingSync().catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => {
  SyncOrchestrator.recoverPendingSync().catch(() => {});
});

// Offscreen recorder coordinates here so MediaRecorder/getUserMedia can run
// off the service-worker context (neither API is available in MV3 SWs).
const OFFSCREEN_PATH = 'offscreen/recorder.html';
const OFFSCREEN_TARGET = 'guidely-recorder';

// Recording session state
let session = {
  isRecording: false,
  id: null,
  tabId: null,
  steps: [],
  startTime: null,
  startUrl: null,
  captionLanguage: 'en',
  backendDemoId: null,  // NEW: Store backend demo ID for sync
  openFillGroupId: null,
  // Top-level tab viewport (CSS px). Chat widgets in cross-origin iframes
  // cannot read window.top and would otherwise store iframe-sized viewports.
  tabViewport: null
};

// ── Continuous segment recording ───────────────────────────────────────────
// Supademo-style model: a MediaRecorder segment runs continuously between
// user actions. When an action happens (click, navigation, fill), we cut the
// running segment — that clip is the "lead-up" video for the action's step —
// and immediately start a fresh segment for the next action. Operations are
// serialised so overlapping actions never interleave recorder start/stop.
let segmentChain = Promise.resolve();
let segmentActive = false;

// Monotonic suffix so two steps captured in the same millisecond never share
// an id. Step ids key the in-flight sync map (stepSyncPromises); a collision
// would make one step's sync silently reuse another's promise and never reach
// the backend.
let stepIdSeq = 0;
function nextStepId() {
  stepIdSeq += 1;
  return `step_${Date.now()}_${stepIdSeq}`;
}

function runSegmentOp(fn) {
  const result = segmentChain.then(fn, fn);
  segmentChain = result.then(() => {}, () => {});
  return result;
}

function startSegment() {
  return runSegmentOp(async () => {
    if (segmentActive) return;
    const resp = await sendToRecorder('START_RECORDING', {});
    if (resp && resp.success) segmentActive = true;
  });
}

// Stop the running segment (returning its mediaId) and, unless told otherwise,
// immediately begin the next one. Returns null when no clip was produced.
function cutSegment({ restart = true } = {}) {
  return runSegmentOp(async () => {
    let mediaId = null;
    if (segmentActive) {
      const resp = await sendToRecorder('STOP_RECORDING');
      segmentActive = false;
      if (resp && resp.success && resp.mediaId) mediaId = resp.mediaId;
    }
    if (restart) {
      const resp = await sendToRecorder('START_RECORDING', {});
      if (resp && resp.success) segmentActive = true;
    }
    return mediaId;
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Messages addressed to the offscreen recorder are handled there;
  // ignore them here so we don't double-process replies.
  if (msg && msg.target === OFFSCREEN_TARGET) return;
  switch (msg.type) {
    case 'START_RECORDING':
      startRecording(msg.tabId, msg.captionLanguage, sendResponse);
      return true;
    case 'STOP_RECORDING':
      stopRecording(sendResponse);
      return true;
    case 'CAPTURE_STEP':
      captureStep(msg.data, sender, sendResponse);
      return true;
    case 'CAPTURE_FILL_FRAME':
      captureFillFrame(msg.data, sender, sendResponse);
      return true;
    case 'FILL_STARTED':
      fillStarted(msg.groupId, sender.tab, sendResponse);
      return true;
    case 'FILL_ABANDONED':
      fillAbandoned(msg.groupId, sendResponse);
      return true;
    case 'FRAME_READY':
      handleFrameReady(sender, sendResponse);
      return true;
    case 'GET_STATE':
      sendResponse({ ...session, steps: session.steps.length });
      break;
    case 'GET_GUIDES':
      GuidesRepo.list().then(sendResponse);
      return true;
    case 'DELETE_GUIDE':
      deleteGuide(msg.id, sendResponse);
      return true;
    case 'UPDATE_GUIDE_TITLE':
      updateGuideTitle(msg.id, msg.title, sendResponse);
      return true;
    case 'UPDATE_STEP':
      updateStepPatch(msg.guideId, msg.stepIndex, msg.patch, sendResponse);
      return true;
    case 'DELETE_STEP':
      deleteStep(msg.guideId, msg.stepIndex, sendResponse);
      return true;
    case 'RETRY_GUIDE_SYNC':
      SyncOrchestrator.retryGuide(msg.guideId)
        .then((result) => sendResponse({ success: true, ...result }))
        .catch((err) => sendResponse({ success: false, error: err?.message }));
      return true;
    case 'GET_GUIDE_SYNC_SUMMARY': {
      GuidesRepo.get(msg.guideId).then((guide) => {
        sendResponse({
          summary: guide ? GuidesRepo.computeGuideSyncSummary(guide) : null
        });
      });
      return true;
    }
    case 'RESOLVE_STEP_SCREENSHOT': {
      GuidesRepo.get(msg.guideId).then(async (guide) => {
        const step = guide?.steps?.[msg.stepIndex];
        if (!step) {
          sendResponse({ src: null });
          return;
        }
        const src = await MediaRepo.resolveScreenshotForStep(step);
        sendResponse({ src });
      });
      return true;
    }
  }
});

function initStepSync(step) {
  if (!step.sync) {
    step.sync = GuidesRepo.defaultStepSync(step);
  }
  return step;
}

async function persistScreenshot(dataUrl) {
  if (!dataUrl) return null;
  try {
    return await MediaRepo.putScreenshot(dataUrl);
  } catch (err) {
    console.warn('[Guidely] Failed to persist screenshot:', err?.message);
    return null;
  }
}

async function prepareStepForStorage(step) {
  const next = { ...step };
  if (next.screenshot && !next.screenshotMediaId) {
    next.screenshotMediaId = await persistScreenshot(next.screenshot);
    if (next.screenshotMediaId) delete next.screenshot;
  }
  initStepSync(next);
  return next;
}

function applyStepSyncPatch(guideId, localStepId, patch) {
  if (session.id === guideId && Array.isArray(session.steps)) {
    const step = session.steps.find((s) => s.id === localStepId);
    if (step) {
      if (patch.sync) {
        step.sync = {
          ...(step.sync || GuidesRepo.defaultStepSync(step)),
          ...patch.sync,
          updatedAt: Date.now()
        };
      }
      const { sync, ...rest } = patch;
      Object.assign(step, rest);
    }
  }
  return GuidesRepo.updateStepByLocalId(guideId, localStepId, patch);
}

self.applyStepSyncPatch = applyStepSyncPatch;

async function enqueueStepBackendSync(step) {
  if (!session.backendDemoId || !session.id) return;
  const prepared = await prepareStepForStorage(step);
  Object.assign(step, prepared);
  await SyncOutbox.enqueueStepSync(session.id, session.backendDemoId, step);
  SyncOrchestrator.drainOutbox().catch(() => {});
}

async function startRecording(tabId, captionLanguage, sendResponse) {
  if (session.isRecording) {
    sendResponse({ success: false, error: 'Already recording' });
    return;
  }

  try {
    const normalizedLanguage = captionLanguage === 'ar' ? 'ar' : 'en';
    const tab = await chrome.tabs.get(tabId);
    const tabUrl = tab.url || '';

    if (!isRecordableUrl(tabUrl)) {
      sendResponse({ success: false, error: 'This tab cannot be recorded.' });
      return;
    }

    clearFrameOffsetCache();
    session = {
      isRecording: true,
      id: `guide_${Date.now()}`,
      tabId,
      steps: [],
      startTime: Date.now(),
      startUrl: tabUrl,
      captionLanguage: normalizedLanguage,
      preFillScreenshots: {},
      backendDemoId: null,
      openFillGroupId: null,
      tabViewport: await readTabViewport(tabId),
      captureIdToStepNumber: new Map()
    };

    // NEW: Create demo in backend (Immediate Sync)
    try {
      console.log('[Guidely] Creating demo in backend...');
      const title = `Guide — ${new Date().toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      })}`;
      
      // Supademo-style player branding applied to every new demo.
      const branding = {
        accent_color: '#7F77DD',
        theme: 'light',
        cta_text: 'Visit Datics AI Global',
        cta_url: 'https://datics.ai',
        cta_color: '#ffb454',
      };
      const backendDemo = await ApiService.createDemo(title, normalizedLanguage, branding);
      session.backendDemoId = backendDemo.id;
      
      // Store backend demo ID in chrome.storage for persistence
      await chrome.storage.local.set({ 
        [`backend_demo_${session.id}`]: backendDemo.id 
      });
      
      console.log('[Guidely] ✅ Backend demo created:', backendDemo.id);
    } catch (error) {
      console.warn('[Guidely] ⚠️ Failed to create backend demo:', error.message);
      console.warn('[Guidely] Continuing with local-only mode');
      // Continue recording even if backend sync fails
    }

    try {
      await ensureOffscreenDocument();
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
      const resp = await sendToRecorder('START_STREAM', { streamId });
      if (!resp || !resp.success) {
        throw new Error(resp?.error || 'Recorder failed to start');
      }
    } catch (err) {
      await closeOffscreenDocument();
      resetSession();
      chrome.action.setBadgeText({ text: '' });
      sendResponse({ success: false, error: err?.message || 'Failed to start video capture' });
      return;
    }

    chrome.action.setBadgeText({ text: '0' });
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });

    try {
      await broadcastToAllFrames(tabId, {
        type: 'START_RECORDING',
        captionLanguage: normalizedLanguage
      });
    } catch (_) {}

    // DISABLED: Initial page state capture
    // We only capture user-initiated actions (clicks, typing), not automatic page loads
    // This prevents white/blank screenshots and makes demos more focused on user actions
    /*
    try {
      // Short delay so the extension popup can fully close before we capture,
      // preventing an empty or popup-obscured initial screenshot.
      await new Promise((r) => setTimeout(r, 350));
      const screenshot = await captureScreenshot(tab.windowId);
      if (screenshot) {
        // Use session viewport dimensions
        const vp = session.tabViewport || {};
        
        const initialStep = {
          id: `step_${Date.now()}`,
          number: 1,
          description: buildNavigateText(new URL(tabUrl).hostname, normalizedLanguage),
          type: 'navigate',
          url: tabUrl,
          screenshot,
          clickX: null,
          clickY: null,
          viewportWidth: vp.width || null,
          viewportHeight: vp.height || null,
          timestamp: Date.now()
        };
        session.steps.push(initialStep);
        chrome.action.setBadgeText({ text: '1' });
        
        // NEW: Sync initial step to backend immediately
        if (session.backendDemoId) {
          syncStepToBackend(session.backendDemoId, initialStep).catch((error) => {
            console.warn('[Guidely] ⚠️ Failed to sync initial step to backend:', error.message);
          });
        }
      }
    } catch (_) {}
    */

    // Begin the first continuous recording segment. Its clip becomes the
    // lead-up video for whatever action the user performs first.
    segmentActive = false;
    await startSegment();

    sendResponse({ success: true, sessionId: session.id });
  } catch (err) {
    chrome.action.setBadgeText({ text: '' });
    await closeOffscreenDocument();
    resetSession();
    sendResponse({ success: false, error: err?.message || 'Failed to start recording' });
  }
}

function resetSession() {
  clearFrameOffsetCache();
  segmentActive = false;
  segmentChain = Promise.resolve();
  session = {
    isRecording: false,
    id: null,
    tabId: null,
    steps: [],
    startTime: null,
    startUrl: null,
    captionLanguage: 'en',
    activeFillGroupId: null,
    openFillGroupId: null,
    preFillScreenshots: {},
    tabViewport: null,
    backendDemoId: null,
    captureIdToStepNumber: new Map()
  };
}

async function readTabViewport(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => ({
        width: window.innerWidth,
        height: window.innerHeight
      })
    });
    const vp = results?.[0]?.result;
    if (vp?.width > 0 && vp?.height > 0) return vp;
  } catch (_) {}
  return null;
}

const frameOffsetCache = new Map();

function clearFrameOffsetCache() {
  frameOffsetCache.clear();
}

function urlsRoughlyMatch(frameUrl, iframeSrc) {
  if (!frameUrl || !iframeSrc) return false;
  if (frameUrl === iframeSrc) return true;
  try {
    const a = new URL(frameUrl);
    const b = new URL(iframeSrc);
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch (_) {
    return frameUrl.startsWith(iframeSrc) || iframeSrc.startsWith(frameUrl);
  }
}

async function findIframeOffsetInParent(tabId, parentFrameId, childFrameUrl) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [parentFrameId] },
      func: (url) => {
        const matches = (frameUrl, iframeSrc) => {
          if (!frameUrl || !iframeSrc) return false;
          if (frameUrl === iframeSrc) return true;
          try {
            const a = new URL(frameUrl);
            const b = new URL(iframeSrc);
            return a.origin === b.origin && a.pathname === b.pathname;
          } catch (_) {
            return frameUrl.startsWith(iframeSrc) || iframeSrc.startsWith(frameUrl);
          }
        };

        const scan = (doc) => {
          for (const iframe of doc.querySelectorAll('iframe')) {
            const src = iframe.src || '';
            if (!src) continue;
            if (matches(url, src)) {
              const r = iframe.getBoundingClientRect();
              return { left: r.left, top: r.top };
            }
          }
          return null;
        };

        let found = scan(document);
        if (found) return found;

        for (const iframe of document.querySelectorAll('iframe')) {
          try {
            const doc = iframe.contentDocument;
            if (!doc) continue;
            found = scan(doc);
            if (found) {
              const r = iframe.getBoundingClientRect();
              return { left: found.left + r.left, top: found.top + r.top };
            }
          } catch (_) {}
        }
        return null;
      },
      args: [childFrameUrl]
    });
    const offset = results?.[0]?.result;
    if (offset && Number.isFinite(offset.left) && Number.isFinite(offset.top)) {
      return offset;
    }
  } catch (_) {}
  return null;
}

async function getCumulativeFrameOffset(tabId, frameId) {
  if (!frameId) return { left: 0, top: 0 };

  const cacheKey = `${tabId}:${frameId}`;
  if (frameOffsetCache.has(cacheKey)) return frameOffsetCache.get(cacheKey);

  let left = 0;
  let top = 0;
  let currentId = frameId;

  while (currentId != null && currentId !== 0) {
    let frameInfo;
    try {
      frameInfo = await chrome.webNavigation.getFrame({ tabId, frameId: currentId });
    } catch (_) {
      break;
    }
    if (!frameInfo?.url) break;

    const parentId = frameInfo.parentFrameId ?? 0;
    const partial = await findIframeOffsetInParent(tabId, parentId, frameInfo.url);
    if (partial) {
      left += partial.left;
      top += partial.top;
    }
    currentId = parentId;
  }

  const offset = { left, top };
  frameOffsetCache.set(cacheKey, offset);
  return offset;
}

function applyFrameOffsetToCapture(data, offset) {
  if (!data || !offset || (!offset.left && !offset.top)) return data;
  const next = { ...data };
  if (next.clickX != null) next.clickX = Math.round(next.clickX + offset.left);
  if (next.clickY != null) next.clickY = Math.round(next.clickY + offset.top);
  if (next.element?.rect) {
    const r = next.element.rect;
    next.element = {
      ...next.element,
      rect: {
        ...r,
        x: Math.round(r.x + offset.left),
        y: Math.round(r.y + offset.top)
      }
    };
  }
  return next;
}

async function normalizeCaptureData(data, sender) {
  if (!data || typeof data !== 'object') return data;

  let next = { ...data };
  
  // Only use session.tabViewport as fallback if content.js didn't provide dimensions
  if (!next.viewportWidth || !next.viewportHeight) {
    const vp = session.tabViewport;
    if (vp?.width && vp?.height) {
      next.viewportWidth = vp.width;
      next.viewportHeight = vp.height;
    }
  }

  const tabId = sender?.tab?.id;
  const frameId = sender?.frameId;
  if (tabId != null && frameId) {
    const offset = await getCumulativeFrameOffset(tabId, frameId);
    next = applyFrameOffsetToCapture(next, offset);
  }

  return next;
}

async function stopRecording(sendResponse) {
  if (!session.isRecording) {
    sendResponse({ success: false, error: 'Not recording' });
    return;
  }

  const finishedTabId = session.tabId;

  await flushPendingSteps();

  // Stop the trailing segment. If the user stopped mid-typing, attach the
  // partial clip to the in-progress fill step; otherwise it is the lead-up to
  // an action that never happened, so discard it to avoid an orphan blob.
  const trailing = await cutSegment({ restart: false });
  if (trailing) {
    const pending = session.openFillGroupId
      ? session.steps.find((s) => s.groupId === session.openFillGroupId)
      : null;
    if (pending && !pending.clipMediaId) {
      pending.clipMediaId = trailing;
    } else {
      try { await MediaRepo.remove(trailing); } catch (_) {}
    }
  }
  session.openFillGroupId = null;
  try { await sendToRecorder('STOP_STREAM'); } catch (_) {}
  await closeOffscreenDocument();

  // Recording is finished from the user's perspective — drop the in-page REC
  // indicator and stop accepting new captures before the slower save/sync work.
  session.isRecording = false;
  chrome.action.setBadgeText({ text: '' });
  try {
    await broadcastToAllFrames(finishedTabId, { type: 'STOP_RECORDING' });
  } catch (_) {}

  const sanitizedSteps = [];
  for (const step of session.steps) {
    const { groupId, finalized, ...rest } = step;
    sanitizedSteps.push(await prepareStepForStorage(rest));
  }

  const guide = {
    id: session.id,
    title: `Guide — ${new Date(session.startTime).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    })}`,
    createdAt: session.startTime,
    startUrl: session.startUrl,
    steps: sanitizedSteps,
    captionLanguage: session.captionLanguage
  };

  await GuidesRepo.add(guide);

  const finishedId = session.id;
  const backendDemoId = session.backendDemoId;

  // Sync any remaining steps and finalize the demo BEFORE we respond/reset.
  // In MV3 the service worker can be torn down the moment this handler
  // settles, so a fire-and-forget finalize would be killed mid-flight —
  // dropping every step that had not already synced during recording (most
  // notably a never-finalized trailing fill such as a search box). Awaiting
  // here keeps the worker alive until the backend has all steps. The popup
  // already shows a "Saving…" state while this runs.
  if (backendDemoId) {
    try {
      for (const step of guide.steps) {
        await SyncOutbox.enqueueStepSync(finishedId, backendDemoId, step);
      }
      await SyncOutbox.enqueueCompleteDemo(finishedId, backendDemoId);
      await SyncOrchestrator.drainGuide(finishedId, { timeoutMs: 120000 });
      await finalizeBackendSync(backendDemoId, finishedId);
    } catch (error) {
      console.warn('[Guidely] ⚠️ Failed to finalize backend sync:', error.message);
    }
  }

  clearFrameOffsetCache();
  resetSession();

  sendResponse({ success: true, guideId: finishedId });
}

async function flushPendingSteps() {
  if (!session.isRecording || !session.tabId) return;
  try {
    await broadcastToAllFramesAndWait(session.tabId, { type: 'FLUSH_CAPTURE_QUEUE' });
  } catch (_) {}
}

// Called as soon as the user focuses a fill field. The video segment is always
// running (continuous recording), so we no longer start a per-fill recorder
// here — we just grab a still as a poster fallback in case the finalize-time
// screenshot fails.
async function fillStarted(groupId, tab, sendResponse) {
  if (!session.isRecording) {
    sendResponse({ success: true });
    return;
  }
  if (!groupId) {
    sendResponse({ success: false });
    return;
  }
  if (tab) {
    const preFill = await captureScreenshot(tab.windowId);
    if (preFill) {
      if (!session.preFillScreenshots) session.preFillScreenshots = {};
      session.preFillScreenshots[groupId] = preFill;
    }
  }
  sendResponse({ success: true });
}

// Called when the user blurs a fill field without producing a net value
// change. The continuous segment keeps running (it becomes the lead-up to the
// next real action); we just drop the unused poster.
async function fillAbandoned(groupId, sendResponse) {
  if (session.preFillScreenshots) delete session.preFillScreenshots[groupId];
  if (session.openFillGroupId === groupId) {
    session.openFillGroupId = null;
  }
  sendResponse({ success: true });
}

async function captureStep(data, sender, sendResponse) {
  const tab = sender?.tab;
  if (!session.isRecording || !tab) {
    sendResponse({ success: false });
    return;
  }

  if (data?.captureId && session.captureIdToStepNumber?.has(data.captureId)) {
    sendResponse({
      success: true,
      stepNumber: session.captureIdToStepNumber.get(data.captureId)
    });
    return;
  }

  try {
    const capture = await normalizeCaptureData(data, sender);
    // Cut the lead-up segment right at the action so the clip ends on the
    // click/navigation; this becomes the step's video.
    const clipMediaId = await cutSegment();
    
    // Brief pause so the page can render hover/focus feedback from the
    // interaction before we capture (avoids blank or mid-transition screenshots).
    await new Promise((r) => setTimeout(r, 200));
    
    const screenshot = await captureScreenshot(tab.windowId);
    const screenshotMediaId = await persistScreenshot(screenshot);

    const step = initStepSync({
      id: nextStepId(),
      number: session.steps.length + 1,
      description: capture.description,
      type: capture.type,
      url: tab.url,
      screenshotMediaId: screenshotMediaId || null,
      clipMediaId: clipMediaId || null,
      clickX: capture.clickX ?? null,
      clickY: capture.clickY ?? null,
      viewportWidth: capture.viewportWidth ?? null,
      viewportHeight: capture.viewportHeight ?? null,
      element: capture.element ?? null,
      timestamp: Date.now()
    });

    session.steps.push(step);

    if (data?.captureId) {
      if (!session.captureIdToStepNumber) session.captureIdToStepNumber = new Map();
      session.captureIdToStepNumber.set(data.captureId, step.number);
    }

    chrome.action.setBadgeText({ text: String(session.steps.length) });

    if (session.backendDemoId) {
      enqueueStepBackendSync(step).catch((error) => {
        console.warn('[Guidely] ⚠️ Failed to enqueue step sync:', error.message);
      });
    }

    sendResponse({ success: true, stepNumber: step.number });
  } catch (err) {
    sendResponse({ success: false, error: err.message });
  }
}

// Chrome's captureVisibleTab is rate-limited (~2/sec). Serialise calls with a
// minimum spacing and retry once on rate-limit errors so the typing-frame loop
// never trips MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND.
const SCREENSHOT_MIN_SPACING_MS = 520;
let screenshotChain = Promise.resolve(null);
let lastScreenshotAt = 0;

function captureScreenshot(windowId) {
  const job = screenshotChain.then(async () => {
    const wait = Math.max(0, SCREENSHOT_MIN_SPACING_MS - (Date.now() - lastScreenshotAt));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      const dataUrl = await captureOnce(windowId);
      lastScreenshotAt = Date.now();
      return dataUrl;
    } catch (err) {
      const msg = String(err?.message || '');
      if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND/i.test(msg) || /rate/i.test(msg)) {
        await new Promise((r) => setTimeout(r, SCREENSHOT_MIN_SPACING_MS));
        try {
          const dataUrl = await captureOnce(windowId);
          lastScreenshotAt = Date.now();
          return dataUrl;
        } catch (_) {
          return null;
        }
      }
      return null;
    }
  });
  // Use the same safe promise for both chaining and the return value so
  // callers always receive null on failure instead of a rejected promise.
  screenshotChain = job.catch(() => null);
  return screenshotChain;
}

function captureOnce(windowId) {
  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(windowId, { format: 'jpeg', quality: 72 }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(dataUrl);
      }
    });
  });
}

async function captureFillFrame(data, sender, sendResponse) {
  const tab = sender?.tab;
  if (!session.isRecording || !tab) {
    sendResponse({ success: false });
    return;
  }
  if (!data || !data.groupId) {
    sendResponse({ success: false });
    return;
  }

  try {
    const capture = await normalizeCaptureData(data, sender);
    let step = session.steps.find((s) => s.groupId === capture.groupId);
    const isNew = !step;
    if (isNew) {
      step = initStepSync({
        id: nextStepId(),
        groupId: capture.groupId,
        number: session.steps.length + 1,
        description: capture.description || '',
        type: 'fill',
        url: tab.url,
        screenshotMediaId: null,
        clipMediaId: null,
        clickX: capture.clickX ?? null,
        clickY: capture.clickY ?? null,
        viewportWidth: capture.viewportWidth ?? null,
        viewportHeight: capture.viewportHeight ?? null,
        element: capture.element ?? null,
        frames: [],
        keystrokes: [],
        timestamp: Date.now(),
        finalized: false
      });
      session.steps.push(step);
      // Mark this fill as the open (not-yet-finalised) group so a mid-typing
      // stop can attach its trailing clip to the right step.
      session.openFillGroupId = capture.groupId;
    }

    if (Array.isArray(capture.keystrokes) && capture.keystrokes.length) {
      if (!Array.isArray(step.keystrokes)) step.keystrokes = [];
      for (const ks of capture.keystrokes) {
        if (!ks || typeof ks !== 'object') continue;
        step.keystrokes.push({
          value: typeof ks.value === 'string' ? ks.value : '',
          t: typeof ks.t === 'number' ? ks.t : 0
        });
      }
    }

    // The video segment runs continuously; it is cut below on finalize.

    if (capture.isFinal) {
      step.finalized = true;
      step.description = capture.description || step.description;
      step.clickX = capture.clickX ?? step.clickX;
      step.clickY = capture.clickY ?? step.clickY;
      step.viewportWidth = capture.viewportWidth ?? step.viewportWidth;
      step.viewportHeight = capture.viewportHeight ?? step.viewportHeight;
      step.element = capture.element ?? step.element;

      // Cut the typing segment FIRST so the full clip is attached to this fill
      // step before any action that immediately follows the blur (e.g. clicking
      // a "Submit"/"Next" button) can enqueue its own cut and steal it. The
      // blur (focusout) message reaches us before that click's message, but
      // capturing the poster first would stall this handler up to ~520ms on the
      // screenshot rate limiter — long enough for the click's captureStep to cut
      // the segment first and walk away with the typing. Cutting here keeps the
      // entire typing on the fill step's video.
      const clipMediaId = await cutSegment();
      if (clipMediaId) step.clipMediaId = clipMediaId;
      // Poster after the cut: the tab still shows the filled field, so the
      // screenshot is valid. If it fails, fall back to the pre-fill screenshot.
      const poster = await captureScreenshot(tab.windowId);
      if (session.openFillGroupId === capture.groupId) {
        session.openFillGroupId = null;
      }
      if (poster) {
        step.screenshotMediaId = await persistScreenshot(poster);
        delete step.screenshot;
      } else if (session.preFillScreenshots?.[capture.groupId]) {
        step.screenshotMediaId = await persistScreenshot(session.preFillScreenshots[capture.groupId]);
        delete step.screenshot;
      }
      if (session.preFillScreenshots) {
        delete session.preFillScreenshots[capture.groupId];
      }
      initStepSync(step);

      if (session.backendDemoId) {
        enqueueStepBackendSync(step).catch((error) => {
          console.warn('[Guidely] ⚠️ Failed to enqueue fill step sync:', error.message);
        });
      }
    } else {
      step.description = capture.description || step.description;
      step.element = capture.element ?? step.element;
      step.clickX = capture.clickX ?? step.clickX;
      step.clickY = capture.clickY ?? step.clickY;
      step.viewportWidth = capture.viewportWidth ?? step.viewportWidth;
      step.viewportHeight = capture.viewportHeight ?? step.viewportHeight;
    }

    chrome.action.setBadgeText({ text: String(session.steps.length) });
    sendResponse({ success: true, stepNumber: step.number });
  } catch (err) {
    sendResponse({ success: false, error: err?.message || 'capture failed' });
  }
}

// ── Backend Sync ──────────────────────────────────────────────────────────

async function finalizeBackendSync(backendDemoId, guideId) {
  try {
    const status = await ApiService.getDemoSyncStatus(backendDemoId);
    if (status.all_media_present) {
      await ApiService.completeDemo(backendDemoId);
    } else {
      await ApiService.updateDemoStatus(backendDemoId, 'processing');
    }
    await GuidesRepo.update(guideId, {
      backendDemoId,
      syncStatus: status.summary
    });
    console.log('[Guidely] ✅ Backend sync finalized:', backendDemoId);
  } catch (error) {
    const guide = await GuidesRepo.get(guideId);
    const summary = guide ? GuidesRepo.computeGuideSyncSummary(guide) : { state: 'syncing' };
    await GuidesRepo.update(guideId, { backendDemoId, syncStatus: summary });
    throw error;
  } finally {
    try {
      await chrome.storage.local.remove(`backend_demo_${guideId}`);
    } catch (_) {}
  }
}

async function deleteGuide(id, sendResponse) {
  const guide = await GuidesRepo.get(id);
  await GuidesRepo.remove(id);
  if (guide) {
    try { await MediaRepo.removeMany(collectGuideMediaIds(guide)); } catch (_) {}
  }
  sendResponse({ success: true });
}

function collectStepMediaIds(step) {
  if (!step) return [];
  const ids = [];
  if (step.clipMediaId) ids.push(step.clipMediaId);
  if (step.screenshotMediaId) ids.push(step.screenshotMediaId);
  return ids;
}

function collectGuideMediaIds(guide) {
  if (!guide || !Array.isArray(guide.steps)) return [];
  const ids = [];
  for (const step of guide.steps) ids.push(...collectStepMediaIds(step));
  return ids;
}

async function updateGuideTitle(id, title, sendResponse) {
  await GuidesRepo.update(id, { title });
  sendResponse({ success: true });
}

async function updateStepPatch(guideId, stepIndex, patch, sendResponse) {
  if (!patch || typeof patch !== 'object') {
    sendResponse({ success: false, error: 'Invalid patch' });
    return;
  }
  try {
    const updated = await GuidesRepo.updateStep(guideId, stepIndex, patch);
    sendResponse({ success: !!updated });
  } catch (err) {
    sendResponse({ success: false, error: err?.message || 'update failed' });
  }
}

// NOTE: This listener is DISABLED because content.js already handles all navigation
// via history API interception (pushState, replaceState) and popstate events.
// Having both active creates duplicate navigation steps.
//
// We keep the frame reinitialization logic but skip step creation to avoid duplicates.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!session.isRecording || tabId !== session.tabId) return;
  if (changeInfo.status !== 'complete') return;
  if (!tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) return;
  
  // Update viewport and reinitialize content scripts on page load
  clearFrameOffsetCache();
  session.tabViewport = await readTabViewport(tabId);

  // Re-send recording state to all frames (including iframes)
  try {
    await broadcastToAllFrames(tabId, {
      type: 'START_RECORDING',
      captionLanguage: session.captionLanguage
    });
  } catch (_) {}

  // NOTE: We do NOT create a navigation step here because content.js already handles it
  // via history API interception and onUrlChange(). Creating it here causes duplicates.
});

async function deleteStep(guideId, stepIndex, sendResponse) {
  const guide = await GuidesRepo.get(guideId);
  const step = guide?.steps?.[stepIndex];
  const idsToRemove = collectStepMediaIds(step);
  await GuidesRepo.removeStep(guideId, stepIndex);
  if (idsToRemove.length) {
    try { await MediaRepo.removeMany(idsToRemove); } catch (_) {}
  }
  sendResponse({ success: true });
}

function buildNavigateText(destination, language = 'en') {
  if (language === 'ar') {
    return `الانتقال إلى ${destination}`;
  }
  return `Navigate to ${destination}`;
}

function isRecordableUrl(url) {
  if (!url) return false;
  return !(
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:')
  );
}

async function broadcastToAllFrames(tabId, message) {
  let frames;
  try {
    frames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch (_) {
    frames = null;
  }
  if (!frames?.length) {
    frames = [{ frameId: 0 }];
  }
  await Promise.allSettled(
    frames.map((f) =>
      chrome.tabs.sendMessage(tabId, message, { frameId: f.frameId })
    )
  );
}

function sendMessageToFrame(tabId, frameId, message) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, message, { frameId }, (resp) => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(resp);
      });
    } catch (_) {
      resolve(null);
    }
  });
}

async function broadcastToAllFramesAndWait(tabId, message) {
  let frames;
  try {
    frames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch (_) {
    frames = null;
  }
  if (!frames?.length) {
    frames = [{ frameId: 0 }];
  }
  await Promise.allSettled(
    frames.map((f) => sendMessageToFrame(tabId, f.frameId, message))
  );
}

async function handleFrameReady(sender, sendResponse) {
  if (!session.isRecording || !sender.tab || sender.tab.id !== session.tabId) {
    sendResponse({ success: true });
    return;
  }
  const frameId = sender.frameId;
  if (frameId == null || frameId === 0) {
    sendResponse({ success: true });
    return;
  }
  try {
    await chrome.tabs.sendMessage(
      session.tabId,
      { type: 'START_RECORDING', captionLanguage: session.captionLanguage },
      { frameId }
    );
  } catch (_) {}
  sendResponse({ success: true });
}

// ── Offscreen recorder bridge ─────────────────────────────────────────────
// Wraps chrome.offscreen + chrome.runtime.sendMessage so the rest of the
// file can treat the recorder as a simple request/response RPC.

async function ensureOffscreenDocument() {
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: ['USER_MEDIA'],
      justification: 'Record short tab-capture clips for guide steps'
    });
  } catch (err) {
    const msg = String(err?.message || '');
    // createDocument rejects if a document already exists; that's fine.
    if (!/single offscreen document|already exists/i.test(msg)) {
      throw err;
    }
  }
}

async function closeOffscreenDocument() {
  try {
    await chrome.offscreen.closeDocument();
  } catch (_) {}
}

function sendToRecorder(type, payload = {}) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(
        { ...payload, type, target: OFFSCREEN_TARGET },
        (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ success: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(resp || { success: false });
          }
        }
      );
    } catch (err) {
      resolve({ success: false, error: err?.message || 'sendMessage failed' });
    }
  });
}
