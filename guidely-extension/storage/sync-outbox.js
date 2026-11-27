// Durable sync job queue backed by IndexedDB.
//
// Jobs survive service worker restarts and are retried with exponential backoff
// by sync-orchestrator.js.
(function () {
  'use strict';

  const DB_NAME = 'guidely-sync-outbox';
  const DB_VERSION = 1;
  const STORE = 'jobs';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('guideId', 'guideId', { unique: false });
          store.createIndex('nextRetryAt', 'nextRetryAt', { unique: false });
          store.createIndex('localStepId', 'localStepId', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function asPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function withStore(mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      Promise.resolve(fn(store)).then((r) => { result = r; }).catch(reject);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }

  function newJobId() {
    return `job_${Date.now()}_${Math.floor(Math.random() * 1e9).toString(36)}`;
  }

  function buildStepData(step) {
    return {
      step_number: step.number,
      action: step.type || null,
      element: step.element?.tag || null,
      coord_x: step.clickX,
      coord_y: step.clickY,
      viewport_width: step.viewportWidth,
      viewport_height: step.viewportHeight,
      hotspot_text: step.description || null
    };
  }

  async function add(job) {
    await withStore('readwrite', (store) => { store.put(job); });
    return job;
  }

  async function get(jobId) {
    return withStore('readonly', (store) => asPromise(store.get(jobId)));
  }

  async function update(job) {
    await withStore('readwrite', (store) => { store.put(job); });
    return job;
  }

  async function remove(jobId) {
    await withStore('readwrite', (store) => { store.delete(jobId); });
  }

  async function listAll() {
    return withStore('readonly', (store) => asPromise(store.getAll()));
  }

  async function listDue(now) {
    const ts = typeof now === 'number' ? now : Date.now();
    const all = await listAll();
    return all
      .filter((j) => j && (j.status === 'pending' || j.status === 'failed') && j.nextRetryAt <= ts)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  async function listByGuide(guideId) {
    const all = await listAll();
    return all.filter((j) => j.guideId === guideId);
  }

  async function hasPendingForGuide(guideId) {
    const jobs = await listByGuide(guideId);
    return jobs.some((j) => j.status === 'pending' || j.status === 'failed' || j.status === 'in_progress');
  }

  async function findJob(guideId, localStepId, type) {
    const jobs = await listByGuide(guideId);
    return jobs.find((j) => j.localStepId === localStepId && j.type === type
      && j.status !== 'done') || null;
  }

  async function enqueueStepSync(guideId, backendDemoId, step) {
    const base = {
      guideId,
      backendDemoId,
      localStepId: step.id,
      status: 'pending',
      attempts: 0,
      nextRetryAt: Date.now(),
      lastError: null,
      createdAt: Date.now()
    };

    const jobs = [];

    const alreadyCreated = !!(step.sync?.backendStepId) || step.sync?.step === 'synced';
    const existingCreate = await findJob(guideId, step.id, 'create_step');
    if (!existingCreate && !alreadyCreated) {
      jobs.push({
        id: newJobId(),
        ...base,
        type: 'create_step',
        sequence: 0,
        payload: { stepData: buildStepData(step) }
      });
    }

    const hasScreenshot = !!(step.screenshotMediaId || step.screenshot);
    if (hasScreenshot) {
      const existingShot = await findJob(guideId, step.id, 'upload_screenshot');
      if (!existingShot && (!step.sync || step.sync.screenshot !== 'synced')) {
        jobs.push({
          id: newJobId(),
          ...base,
          type: 'upload_screenshot',
          sequence: 1,
          payload: {
            stepNumber: step.number,
            screenshotMediaId: step.screenshotMediaId || null
          }
        });
      }
    }

    if (step.clipMediaId) {
      const existingVideo = await findJob(guideId, step.id, 'upload_video');
      if (!existingVideo && (!step.sync || step.sync.video !== 'synced')) {
        jobs.push({
          id: newJobId(),
          ...base,
          type: 'upload_video',
          sequence: 1,
          payload: {
            stepNumber: step.number,
            clipMediaId: step.clipMediaId
          }
        });
      }
    }

    for (const job of jobs) {
      await add(job);
    }
    return jobs;
  }

  async function enqueueCompleteDemo(guideId, backendDemoId) {
    const existing = (await listByGuide(guideId)).find((j) => j.type === 'complete_demo' && j.status !== 'done');
    if (existing) return existing;
    const job = {
      id: newJobId(),
      guideId,
      backendDemoId,
      localStepId: null,
      type: 'complete_demo',
      sequence: 99,
      status: 'pending',
      attempts: 0,
      nextRetryAt: Date.now(),
      lastError: null,
      payload: {},
      createdAt: Date.now()
    };
    await add(job);
    return job;
  }

  async function resetFailedJobs(guideId) {
    const jobs = await listByGuide(guideId);
    for (const job of jobs) {
      if (job.status === 'failed') {
        job.status = 'pending';
        job.nextRetryAt = Date.now();
        job.lastError = null;
        await update(job);
      }
    }
  }

  self.SyncOutbox = {
    add,
    get,
    update,
    remove,
    listAll,
    listDue,
    listByGuide,
    hasPendingForGuide,
    findJob,
    enqueueStepSync,
    enqueueCompleteDemo,
    resetFailedJobs,
    buildStepData
  };
})();
