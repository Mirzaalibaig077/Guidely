// Repository for guide CRUD.
//
// All read/write access to the stored list of guides flows through this
// module so callers never touch chrome.storage.local directly.
//
// Exposed as `self.GuidesRepo` so the file works unchanged in service
// workers (`self`), popup pages, and the guide viewer.
(function () {
  'use strict';

  const STORAGE_KEY = 'guides';
  const MAX_GUIDES = 100;

  function defaultStepSync(step) {
    const hasScreenshot = !!(step.screenshotMediaId || step.screenshot);
    const hasVideo = !!step.clipMediaId;
    return {
      step: 'pending',
      screenshot: hasScreenshot ? 'pending' : 'skipped',
      video: hasVideo ? 'pending' : 'skipped',
      backendStepId: step.sync?.backendStepId || null,
      screenshotUrl: step.sync?.screenshotUrl || null,
      videoUrl: step.sync?.videoUrl || null,
      lastError: step.sync?.lastError || null,
      updatedAt: Date.now()
    };
  }

  async function readAll() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
  }

  async function writeAll(guides) {
    await chrome.storage.local.set({ [STORAGE_KEY]: guides });
  }

  async function migrateGuideScreenshots(guide) {
    if (!guide || !Array.isArray(guide.steps) || typeof MediaRepo === 'undefined') {
      return guide;
    }
    let changed = false;
    for (const step of guide.steps) {
      if (step.screenshot && !step.screenshotMediaId) {
        try {
          step.screenshotMediaId = await MediaRepo.putScreenshot(step.screenshot);
          delete step.screenshot;
          changed = true;
        } catch (err) {
          console.warn('[Guidely] Failed to migrate screenshot for step', step.number, err);
        }
      }
      if (!step.sync) {
        step.sync = defaultStepSync(step);
        changed = true;
      }
    }
    if (changed) {
      const guides = await readAll();
      const idx = guides.findIndex((g) => g.id === guide.id);
      if (idx >= 0) {
        guides[idx] = guide;
        await writeAll(guides);
      }
    }
    return guide;
  }

  async function list() {
    const guides = await readAll();
    const migrated = [];
    for (const guide of guides) {
      migrated.push(await migrateGuideScreenshots(guide));
    }
    return migrated;
  }

  async function get(id) {
    const guides = await readAll();
    const guide = guides.find((g) => g.id === id) || null;
    if (!guide) return null;
    return migrateGuideScreenshots(guide);
  }

  async function add(guide) {
    const guides = await readAll();
    if (Array.isArray(guide.steps)) {
      for (const step of guide.steps) {
        if (!step.sync) step.sync = defaultStepSync(step);
      }
    }
    guides.unshift(guide);
    if (guides.length > MAX_GUIDES) guides.splice(MAX_GUIDES);
    await writeAll(guides);
    return guide;
  }

  async function update(id, patch) {
    const guides = await readAll();
    const guide = guides.find((g) => g.id === id);
    if (!guide) return null;
    Object.assign(guide, patch);
    await writeAll(guides);
    return guide;
  }

  async function remove(id) {
    const guides = await readAll();
    const next = guides.filter((g) => g.id !== id);
    await writeAll(next);
  }

  async function updateStep(guideId, stepIndex, patch) {
    const guides = await readAll();
    const guide = guides.find((g) => g.id === guideId);
    if (!guide || !Array.isArray(guide.steps)) return null;
    if (stepIndex < 0 || stepIndex >= guide.steps.length) return null;
    if (patch.sync) {
      const step = guide.steps[stepIndex];
      step.sync = {
        ...(step.sync || defaultStepSync(step)),
        ...patch.sync,
        updatedAt: Date.now()
      };
      const { sync, ...rest } = patch;
      Object.assign(step, rest);
    } else {
      Object.assign(guide.steps[stepIndex], patch);
    }
    await writeAll(guides);
    return guide.steps[stepIndex];
  }

  async function updateStepByLocalId(guideId, localStepId, patch) {
    const guides = await readAll();
    const guide = guides.find((g) => g.id === guideId);
    if (!guide || !Array.isArray(guide.steps)) return null;
    const stepIndex = guide.steps.findIndex((s) => s.id === localStepId);
    if (stepIndex < 0) return null;
    return updateStep(guideId, stepIndex, patch);
  }

  async function removeStep(guideId, stepIndex) {
    const guides = await readAll();
    const guide = guides.find((g) => g.id === guideId);
    if (!guide || !Array.isArray(guide.steps)) return null;
    if (stepIndex < 0 || stepIndex >= guide.steps.length) return null;
    guide.steps.splice(stepIndex, 1);
    guide.steps.forEach((s, i) => { s.number = i + 1; });
    await writeAll(guides);
    return guide;
  }

  function computeGuideSyncSummary(guide) {
    if (!guide?.backendDemoId) {
      return { state: 'local', pending: 0, failed: 0, total: guide?.steps?.length || 0 };
    }
    const steps = guide.steps || [];
    let pending = 0;
    let failed = 0;
    let synced = 0;
    for (const step of steps) {
      const sync = step.sync || {};
      const parts = [sync.step, sync.screenshot, sync.video].filter((p) => p && p !== 'skipped');
      if (parts.some((p) => p === 'failed')) failed += 1;
      else if (parts.every((p) => p === 'synced')) synced += 1;
      else pending += 1;
    }
    let state = 'synced';
    if (failed > 0) state = 'failed';
    else if (pending > 0) state = 'syncing';
    return { state, pending, failed, synced, total: steps.length };
  }

  self.GuidesRepo = {
    list,
    get,
    add,
    update,
    remove,
    updateStep,
    updateStepByLocalId,
    removeStep,
    migrateGuideScreenshots,
    computeGuideSyncSummary,
    defaultStepSync
  };
})();
