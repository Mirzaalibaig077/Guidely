// Sync orchestrator — drains the durable outbox and updates guide sync state.
(function () {
  'use strict';

  const BACKOFF_MS = [5000, 30000, 120000, 600000, 3600000];
  const MAX_CONCURRENT = 4;
  let draining = false;
  let drainChain = Promise.resolve();

  function log(job, msg, extra) {
    const base = `[Guidely:Sync] job=${job?.id || '?'} type=${job?.type || '?'}`;
    if (extra) console.log(base, msg, extra);
    else console.log(base, msg);
  }

  function nextBackoff(attempts) {
    const idx = Math.min(Math.max(attempts, 0), BACKOFF_MS.length - 1);
    return BACKOFF_MS[idx];
  }

  function isTerminalError(err) {
    const msg = String(err?.message || '');
    return /\b40[0-9]\b/.test(msg) && !/\b429\b/.test(msg);
  }

  async function getStepFromGuide(guideId, localStepId) {
    const guide = await GuidesRepo.get(guideId);
    if (!guide || !localStepId) return { guide, step: null, stepIndex: -1 };
    const stepIndex = guide.steps.findIndex((s) => s.id === localStepId);
    return { guide, step: stepIndex >= 0 ? guide.steps[stepIndex] : null, stepIndex };
  }

  async function getScreenshotBlob(step, job) {
    if (job.payload?.screenshotMediaId) {
      return MediaRepo.get(job.payload.screenshotMediaId);
    }
    if (step?.screenshotMediaId) {
      return MediaRepo.get(step.screenshotMediaId);
    }
    if (step?.screenshot) {
      return ApiService.dataUrlToBlob(step.screenshot);
    }
    return null;
  }

  async function processCreateStep(job) {
    const result = await ApiService.createStepMetadata(job.backendDemoId, job.payload.stepData);
    const patch = {
      sync: {
        step: 'synced',
        backendStepId: result.id,
        updatedAt: Date.now()
      }
    };
    if (result.screenshot_upload) patch.sync.screenshotUpload = result.screenshot_upload;
    if (result.video_upload) patch.sync.videoUpload = result.video_upload;
    if (result.image_url) {
      patch.sync.screenshot = 'synced';
      patch.sync.screenshotUrl = result.image_url;
    }
    if (result.video_url) {
      patch.sync.video = 'synced';
      patch.sync.videoUrl = result.video_url;
    }
    await applyStepSyncPatch(job.guideId, job.localStepId, patch);
    return result;
  }

  async function processUploadScreenshot(job) {
    const { step } = await getStepFromGuide(job.guideId, job.localStepId);
    const backendStepId = step?.sync?.backendStepId;
    if (!backendStepId) throw new Error('Waiting for create_step — backendStepId missing');

    const blob = await getScreenshotBlob(step, job);
    if (!blob) {
      await applyStepSyncPatch(job.guideId, job.localStepId, {
        sync: { screenshot: 'skipped', updatedAt: Date.now() }
      });
      return null;
    }

    let result;
    const uploadSpec = step.sync?.screenshotUpload;
    if (uploadSpec) {
      const ext = blob.type === 'image/jpeg' ? 'jpg' : 'png';
      result = await ApiService.uploadViaSpec(uploadSpec, blob, `screenshot.${ext}`);
      if (!uploadSpec.multipart) {
        result = await ApiService.confirmStepMedia(
          job.backendDemoId, backendStepId, { expect: 'screenshot' }
        );
      }
    } else {
      result = await ApiService.uploadStepScreenshot(job.backendDemoId, backendStepId, blob);
    }

    await applyStepSyncPatch(job.guideId, job.localStepId, {
      sync: {
        screenshot: 'synced',
        screenshotUrl: result?.image_url || uploadSpec?.public_url || step.sync?.screenshotUrl,
        updatedAt: Date.now()
      }
    });
    return result;
  }

  async function processUploadVideo(job) {
    const { step } = await getStepFromGuide(job.guideId, job.localStepId);
    const backendStepId = step?.sync?.backendStepId;
    if (!backendStepId) throw new Error('Waiting for create_step — backendStepId missing');

    const mediaId = job.payload?.clipMediaId || step?.clipMediaId;
    const blob = mediaId ? await MediaRepo.get(mediaId) : null;
    if (!blob) {
      await applyStepSyncPatch(job.guideId, job.localStepId, {
        sync: { video: 'skipped', updatedAt: Date.now() }
      });
      return null;
    }

    let result;
    const uploadSpec = step.sync?.videoUpload;
    if (uploadSpec) {
      const name = blob.type?.includes('webm') ? 'step.webm' : 'step.mp4';
      result = await ApiService.uploadViaSpec(uploadSpec, blob, name);
      if (!uploadSpec.multipart) {
        result = await ApiService.confirmStepMedia(
          job.backendDemoId, backendStepId, { expect: 'video' }
        );
      }
    } else {
      result = await ApiService.uploadStepVideo(job.backendDemoId, backendStepId, blob);
    }

    await applyStepSyncPatch(job.guideId, job.localStepId, {
      sync: {
        video: 'synced',
        videoUrl: result?.video_url || uploadSpec?.public_url || step.sync?.videoUrl,
        updatedAt: Date.now()
      }
    });
    return result;
  }

  async function processCompleteDemo(job) {
    const guide = await GuidesRepo.get(job.guideId);
    const steps = guide?.steps || [];
    const allSynced = steps.every((step) => {
      const sync = step.sync || {};
      const parts = [sync.step, sync.screenshot, sync.video].filter((p) => p && p !== 'skipped');
      return parts.every((p) => p === 'synced');
    });

    let status;
    try {
      const remote = await ApiService.getDemoSyncStatus(job.backendDemoId);
      if (remote.all_media_present) {
        status = await ApiService.completeDemo(job.backendDemoId);
      } else if (allSynced) {
        status = await ApiService.completeDemo(job.backendDemoId);
      } else {
        status = await ApiService.updateDemoStatus(job.backendDemoId, 'processing');
      }
      await GuidesRepo.update(job.guideId, {
        syncStatus: remote.summary || { state: allSynced ? 'synced' : 'syncing' }
      });
    } catch (err) {
      if (allSynced) {
        status = await ApiService.completeDemo(job.backendDemoId);
      } else {
        throw err;
      }
    }
    return status;
  }

  async function processJob(job) {
    const started = Date.now();
    job.status = 'in_progress';
    await SyncOutbox.update(job);

    let result;
    switch (job.type) {
      case 'create_step':
        result = await processCreateStep(job);
        break;
      case 'upload_screenshot': {
        const { step } = await getStepFromGuide(job.guideId, job.localStepId);
        if (step?.sync?.screenshot === 'synced') return { skipped: true };
        result = await processUploadScreenshot(job);
        break;
      }
      case 'upload_video': {
        const { step } = await getStepFromGuide(job.guideId, job.localStepId);
        if (step?.sync?.video === 'synced') return { skipped: true };
        result = await processUploadVideo(job);
        break;
      }
      case 'complete_demo':
        result = await processCompleteDemo(job);
        break;
      default:
        throw new Error(`Unknown job type: ${job.type}`);
    }

    job.status = 'done';
    await SyncOutbox.remove(job.id);
    log(job, `done in ${Date.now() - started}ms`);
    return result;
  }

  async function handleJobFailure(job, err) {
    const message = err?.message || String(err);
    log(job, `failed attempt ${job.attempts + 1}:`, message);

    if (isTerminalError(err)) {
      job.status = 'failed';
      job.lastError = message;
      await SyncOutbox.update(job);
      if (job.localStepId) {
        const field = job.type === 'create_step' ? 'step'
          : job.type === 'upload_screenshot' ? 'screenshot'
            : job.type === 'upload_video' ? 'video' : null;
        if (field) {
          await applyStepSyncPatch(job.guideId, job.localStepId, {
            sync: { [field]: 'failed', lastError: message, updatedAt: Date.now() }
          });
        }
      }
      return;
    }

    job.attempts += 1;
    job.status = 'pending';
    job.lastError = message;
    job.nextRetryAt = Date.now() + nextBackoff(job.attempts);
    await SyncOutbox.update(job);

    if (/backendStepId missing/i.test(message)) {
      // Dependency not ready — short retry
      job.nextRetryAt = Date.now() + 2000;
      await SyncOutbox.update(job);
    }
  }

  async function runDrain({ guideId, maxConcurrent } = {}) {
    const online = await ApiService.checkBackendHealth();
    if (!online) return { processed: 0, offline: true };

    let jobs = await SyncOutbox.listDue();
    if (guideId) jobs = jobs.filter((j) => j.guideId === guideId);
    jobs.sort((a, b) => (a.sequence || 0) - (b.sequence || 0) || (a.createdAt || 0) - (b.createdAt || 0));

    const limit = maxConcurrent || MAX_CONCURRENT;
    let processed = 0;
    const queue = [...jobs];

    async function worker() {
      while (queue.length) {
        const job = queue.shift();
        if (!job) break;
        try {
          await processJob(job);
          processed += 1;
        } catch (err) {
          await handleJobFailure(job, err);
        }
      }
    }

    const workers = Array.from({ length: Math.min(limit, Math.max(queue.length, 1)) }, () => worker());
    await Promise.all(workers);
    return { processed, offline: false };
  }

  function drainOutbox(options) {
    drainChain = drainChain.then(async () => {
      if (draining) return drainChain;
      draining = true;
      try {
        return await runDrain(options);
      } finally {
        draining = false;
      }
    });
    return drainChain;
  }

  async function drainGuide(guideId, { timeoutMs = 120000, maxConcurrent } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const pending = await SyncOutbox.hasPendingForGuide(guideId);
      if (!pending) return { done: true };
      await drainOutbox({ guideId, maxConcurrent });
      const stillPending = await SyncOutbox.hasPendingForGuide(guideId);
      if (!stillPending) return { done: true };
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { done: false, timedOut: true };
  }

  async function enqueueAndDrain(guideId, backendDemoId, step) {
    await SyncOutbox.enqueueStepSync(guideId, backendDemoId, step);
    return drainOutbox().catch(() => {});
  }

  async function recoverPendingSync() {
    const guides = await GuidesRepo.list();
    for (const guide of guides) {
      if (!guide.backendDemoId || !Array.isArray(guide.steps)) continue;
      for (const step of guide.steps) {
        const sync = step.sync || {};
        const needsSync = sync.step !== 'synced'
          || (sync.screenshot === 'pending')
          || (sync.video === 'pending');
        if (needsSync) {
          await SyncOutbox.enqueueStepSync(guide.id, guide.backendDemoId, step);
        }
      }
      const summary = GuidesRepo.computeGuideSyncSummary(guide);
      if (summary.state !== 'synced' && summary.state !== 'local') {
        await SyncOutbox.enqueueCompleteDemo(guide.id, guide.backendDemoId);
      }
    }

    const all = await chrome.storage.local.get(null);
    for (const [key, backendDemoId] of Object.entries(all)) {
      if (!key.startsWith('backend_demo_') || !backendDemoId) continue;
      const guideId = key.replace('backend_demo_', '');
      const guide = guides.find((g) => g.id === guideId);
      if (!guide) continue;
      if (!guide.backendDemoId) {
        await GuidesRepo.update(guideId, { backendDemoId });
      }
    }

    return drainOutbox();
  }

  async function retryGuide(guideId) {
    await SyncOutbox.resetFailedJobs(guideId);
    const guide = await GuidesRepo.get(guideId);
    if (guide?.backendDemoId && Array.isArray(guide.steps)) {
      for (const step of guide.steps) {
        await SyncOutbox.enqueueStepSync(guideId, guide.backendDemoId, step);
      }
      await SyncOutbox.enqueueCompleteDemo(guideId, guide.backendDemoId);
    }
    return drainGuide(guideId, { timeoutMs: 120000 });
  }

  self.SyncOrchestrator = {
    drainOutbox,
    drainGuide,
    enqueueAndDrain,
    recoverPendingSync,
    retryGuide,
    processJob
  };
})();
