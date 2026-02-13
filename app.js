const A4 = { widthMm: 210, heightMm: 297 };

const state = {
  image: null,
  imageUrl: "",
  cuts: [],
  pages: [],
  overlapPx: 0,
  segmentPx: 0,
  dragIndex: -1,
  crop: null,
  cropDragEdge: "",
  cropMoveStart: null,
  detectedDate: "",
  dateDetecting: false,
  modalSheet: -1,
  modalCfg: null,
  sheetDateOverrides: {},
  capture: null
};

const els = {
  fileInput: document.getElementById("fileInput"),
  presetMode: document.getElementById("presetMode"),
  scalePercent: document.getElementById("scalePercent"),
  overlapPercent: document.getElementById("overlapPercent"),
  segmentsPerSheet: document.getElementById("segmentsPerSheet"),
  segmentGap: document.getElementById("segmentGap"),
  layoutMode: document.getElementById("layoutMode"),
  horizontalCols: document.getElementById("horizontalCols"),
  safeCutMode: document.getElementById("safeCutMode"),
  cropEnabled: document.getElementById("cropEnabled"),
  resetCropBtn: document.getElementById("resetCropBtn"),
  marginTop: document.getElementById("marginTop"),
  marginBottom: document.getElementById("marginBottom"),
  marginLeft: document.getElementById("marginLeft"),
  marginRight: document.getElementById("marginRight"),
  bindingLeft: document.getElementById("bindingLeft"),
  dateMode: document.getElementById("dateMode"),
  manualDate: document.getElementById("manualDate"),
  headerHeight: document.getElementById("headerHeight"),
  autoScrollMode: document.getElementById("autoScrollMode"),
  autoScrollStep: document.getElementById("autoScrollStep"),
  captureToggleBtn: document.getElementById("captureToggleBtn"),
  autoPaginateBtn: document.getElementById("autoPaginateBtn"),
  exportPdfBtn: document.getElementById("exportPdfBtn"),
  sourceWrap: document.getElementById("sourceWrap"),
  sourceImage: document.getElementById("sourceImage"),
  cropLayer: document.getElementById("cropLayer"),
  cropBox: document.getElementById("cropBox"),
  cropEdgeLeft: document.getElementById("cropEdgeLeft"),
  cropEdgeRight: document.getElementById("cropEdgeRight"),
  cropEdgeTop: document.getElementById("cropEdgeTop"),
  cropEdgeBottom: document.getElementById("cropEdgeBottom"),
  lineLayer: document.getElementById("lineLayer"),
  previewGrid: document.getElementById("previewGrid"),
  metaInfo: document.getElementById("metaInfo"),
  previewModal: document.getElementById("previewModal"),
  previewModalTitle: document.getElementById("previewModalTitle"),
  previewModalClose: document.getElementById("previewModalClose"),
  previewModalCanvas: document.getElementById("previewModalCanvas"),
  previewModalDateInput: document.getElementById("previewModalDateInput"),
  previewModalDateSheet: document.getElementById("previewModalDateSheet"),
  previewModalDateAll: document.getElementById("previewModalDateAll")
};

function num(el, fallback = 0) {
  const value = Number(el.value);
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function pad2(v) {
  return String(v).padStart(2, "0");
}

function applyPreset() {
  const mode = els.presetMode.value;
  if (mode === "economy") {
    els.scalePercent.value = "90";
  } else {
    els.scalePercent.value = "100";
  }
}

function updateDateControlsState() {
  const manualMode = els.dateMode.value === "manual";
  els.manualDate.disabled = !manualMode;
}

function updateLayoutControlsState() {
  const isHorizontal = els.layoutMode.value === "horizontal";
  els.horizontalCols.disabled = !isHorizontal;
  els.safeCutMode.disabled = !isHorizontal;
}

function updateAutoScrollControlsState() {
  els.autoScrollStep.disabled = els.autoScrollMode.value !== "on";
}

function ensureCropRect() {
  if (!state.image) return;
  const imgW = state.image.naturalWidth;
  const imgH = state.image.naturalHeight;
  if (!state.crop) {
    state.crop = { left: 0, right: imgW, top: 0, bottom: imgH };
    return;
  }
  const minW = Math.max(80, Math.round(imgW * 0.08));
  const minH = Math.max(120, Math.round(imgH * 0.08));
  state.crop.left = clamp(Math.round(state.crop.left), 0, imgW - minW);
  state.crop.right = clamp(Math.round(state.crop.right), state.crop.left + minW, imgW);
  state.crop.top = clamp(Math.round(state.crop.top), 0, imgH - minH);
  state.crop.bottom = clamp(Math.round(state.crop.bottom), state.crop.top + minH, imgH);
}

function resetCropRect() {
  if (!state.image) return;
  state.crop = {
    left: 0,
    right: state.image.naturalWidth,
    top: 0,
    bottom: state.image.naturalHeight
  };
}

function getCropRect() {
  if (!state.image) return null;
  ensureCropRect();
  const useCrop = els.cropEnabled.value === "on";
  const full = {
    x: 0,
    y: 0,
    width: state.image.naturalWidth,
    height: state.image.naturalHeight,
    enabled: false
  };
  if (!useCrop || !state.crop) return full;
  return {
    x: state.crop.left,
    y: state.crop.top,
    width: state.crop.right - state.crop.left,
    height: state.crop.bottom - state.crop.top,
    enabled: true
  };
}

function cloneCanvas(srcCanvas) {
  const c = document.createElement("canvas");
  c.width = srcCanvas.width;
  c.height = srcCanvas.height;
  c.getContext("2d").drawImage(srcCanvas, 0, 0);
  return c;
}

function setCaptureButtonState(running) {
  els.captureToggleBtn.textContent = running ? "停止并拼接" : "开始录屏拼接";
}

function getCaptureSupportInfo() {
  const reasons = [];
  if (!window.isSecureContext) {
    reasons.push("当前页面不是安全上下文");
  }
  if (!navigator.mediaDevices) {
    reasons.push("navigator.mediaDevices 不可用");
  } else if (typeof navigator.mediaDevices.getDisplayMedia !== "function") {
    reasons.push("getDisplayMedia 不可用（可能被浏览器策略禁用）");
  }
  return {
    supported: reasons.length === 0,
    reasons
  };
}

function updateCaptureAvailabilityUI() {
  const info = getCaptureSupportInfo();
  if (info.supported) {
    els.captureToggleBtn.disabled = false;
    if (!state.capture?.running) {
      els.captureToggleBtn.textContent = "开始录屏拼接";
    }
    return;
  }
  els.captureToggleBtn.disabled = true;
  const reasonText = info.reasons[0] || "录屏接口不可用";
  els.captureToggleBtn.textContent = `录屏不可用：${reasonText}`;
}

function tryAutoScrollDuringCapture() {
  if (els.autoScrollMode.value !== "on") return;
  const step = clamp(num(els.autoScrollStep, 120), 20, 400);
  const scrollRoot = document.scrollingElement || document.documentElement;
  if (!scrollRoot) return;
  const before = scrollRoot.scrollTop;
  scrollRoot.scrollTop = before + step;
}

function stopCaptureStreamOnly() {
  const cap = state.capture;
  if (!cap) return;
  if (cap.timerId) {
    clearInterval(cap.timerId);
    cap.timerId = null;
  }
  if (cap.stream) {
    cap.stream.getTracks().forEach((t) => t.stop());
  }
  state.capture = null;
  setCaptureButtonState(false);
}

function overlapScore(aData, bData, width, height, overlap) {
  const xStart = Math.round(width * 0.18);
  const xEnd = Math.round(width * 0.82);
  const xStep = 6;
  const yStep = 6;
  let total = 0;
  let count = 0;
  for (let y = 0; y < overlap; y += yStep) {
    const ya = height - overlap + y;
    const yb = y;
    for (let x = xStart; x < xEnd; x += xStep) {
      const ia = (ya * width + x) * 4;
      const ib = (yb * width + x) * 4;
      const la = (aData[ia] * 3 + aData[ia + 1] * 6 + aData[ia + 2]) / 10;
      const lb = (bData[ib] * 3 + bData[ib + 1] * 6 + bData[ib + 2]) / 10;
      total += Math.abs(la - lb);
      count += 1;
    }
  }
  return count > 0 ? total / count : Number.POSITIVE_INFINITY;
}

function estimateOverlap(prevCanvas, currCanvas) {
  const width = prevCanvas.width;
  const height = prevCanvas.height;
  const pctx = prevCanvas.getContext("2d", { willReadFrequently: true });
  const cctx = currCanvas.getContext("2d", { willReadFrequently: true });
  const aData = pctx.getImageData(0, 0, width, height).data;
  const bData = cctx.getImageData(0, 0, width, height).data;
  const minOverlap = Math.max(40, Math.round(height * 0.12));
  const maxOverlap = Math.max(minOverlap + 1, Math.round(height * 0.92));
  const coarseStep = 8;

  let bestOverlap = minOverlap;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let ov = minOverlap; ov <= maxOverlap; ov += coarseStep) {
    const score = overlapScore(aData, bData, width, height, ov);
    if (score < bestScore) {
      bestScore = score;
      bestOverlap = ov;
    }
  }

  const refineFrom = Math.max(minOverlap, bestOverlap - coarseStep);
  const refineTo = Math.min(maxOverlap, bestOverlap + coarseStep);
  for (let ov = refineFrom; ov <= refineTo; ov += 1) {
    const score = overlapScore(aData, bData, width, height, ov);
    if (score < bestScore) {
      bestScore = score;
      bestOverlap = ov;
    }
  }

  const likelyValid = bestScore < 30;
  return { overlap: bestOverlap, score: bestScore, likelyValid };
}

function appendFrameToStitch(frameCanvas) {
  const cap = state.capture;
  if (!cap) return;
  if (!cap.lastFrame) {
    cap.lastFrame = cloneCanvas(frameCanvas);
    cap.stitchedCanvas = cloneCanvas(frameCanvas);
    return;
  }

  const match = estimateOverlap(cap.lastFrame, frameCanvas);
  const startY = match.likelyValid ? match.overlap : 0;
  const appendHeight = frameCanvas.height - startY;
  const minAppend = Math.max(20, Math.round(frameCanvas.height * 0.05));
  cap.lastFrame = cloneCanvas(frameCanvas);
  if (appendHeight < minAppend) return;

  const newHeight = cap.stitchedCanvas.height + appendHeight;
  if (newHeight > 58000) {
    stopCaptureAndStitch(true);
    alert("拼接高度过大，已自动停止。建议分段录制。");
    return;
  }

  const merged = document.createElement("canvas");
  merged.width = cap.width;
  merged.height = newHeight;
  const mctx = merged.getContext("2d");
  mctx.drawImage(cap.stitchedCanvas, 0, 0);
  mctx.drawImage(
    frameCanvas,
    0,
    startY,
    cap.width,
    appendHeight,
    0,
    cap.stitchedCanvas.height,
    cap.width,
    appendHeight
  );
  cap.stitchedCanvas = merged;
}

function captureOneFrame() {
  const cap = state.capture;
  if (!cap || !cap.running) return;
  if (!cap.video || cap.video.readyState < 2) return;

  tryAutoScrollDuringCapture();
  cap.workCtx.drawImage(cap.video, 0, 0, cap.width, cap.height);
  appendFrameToStitch(cap.workCanvas);
  cap.frameCount += 1;
  const scrollTip = els.autoScrollMode.value === "on"
    ? "自动滚动已开启（仅对浏览器可滚动页面生效，微信桌面客户端不受控）。"
    : "请在微信窗口缓慢滚动。";
  els.metaInfo.textContent = `录制中：已采样 ${cap.frameCount} 帧。${scrollTip} 完成后点“停止并拼接”。`;
}

async function loadImageFromBlob(blob) {
  if (!blob) return;
  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
  closeSheetPreview();
  state.detectedDate = "";
  state.dateDetecting = false;
  state.sheetDateOverrides = {};

  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    state.image = img;
    state.imageUrl = url;
    resetCropRect();
    els.sourceImage.src = url;
    els.sourceImage.style.display = "block";
    els.sourceWrap.classList.remove("empty");
    autoPaginate();
    detectDateFromImage();
  };
  img.onerror = () => {
    alert("拼接图加载失败，请重试。");
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

async function stopCaptureAndStitch(autoTriggered = false) {
  const cap = state.capture;
  if (!cap) return;
  cap.running = false;
  if (cap.timerId) {
    clearInterval(cap.timerId);
    cap.timerId = null;
  }
  if (cap.stream) {
    cap.stream.getTracks().forEach((t) => t.stop());
  }
  setCaptureButtonState(false);

  if (!cap.stitchedCanvas || cap.frameCount < 2) {
    if (!autoTriggered) {
      alert("采样帧太少，未生成拼接图。请重试并滚动更久。");
    }
    state.capture = null;
    return;
  }

  cap.stitchedCanvas.toBlob((blob) => {
    if (!blob) {
      alert("拼接失败，请重试。");
      state.capture = null;
      return;
    }
    loadImageFromBlob(blob);
    state.capture = null;
  }, "image/png");
}

async function startCaptureAndStitch() {
  const support = getCaptureSupportInfo();
  if (!support.supported) {
    const tips = [];
    if (!window.isSecureContext) {
      tips.push("请改用 http://127.0.0.1:端口 或 https 打开页面");
    }
    tips.push("如果你在 Chrome，请确认不是在受限 iframe 中打开");
    alert(`当前环境无法录屏：${support.reasons.join("；")}。\n${tips.join("；")}`);
    return;
  }

  if (state.capture?.running) return;
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 15 },
      audio: false
    });
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    const rawW = video.videoWidth || 1080;
    const rawH = video.videoHeight || 1920;
    const scale = Math.min(1, 960 / rawW);
    const width = Math.max(320, Math.round(rawW * scale));
    const height = Math.max(480, Math.round(rawH * scale));

    const workCanvas = document.createElement("canvas");
    workCanvas.width = width;
    workCanvas.height = height;
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true });

    state.capture = {
      running: true,
      stream,
      video,
      width,
      height,
      workCanvas,
      workCtx,
      frameCount: 0,
      lastFrame: null,
      stitchedCanvas: null,
      timerId: null
    };

    const [track] = stream.getVideoTracks();
    if (track) {
      track.addEventListener("ended", () => {
        if (state.capture?.running) stopCaptureAndStitch(true);
      });
    }

    setCaptureButtonState(true);
    captureOneFrame();
    state.capture.timerId = setInterval(captureOneFrame, 450);
  } catch (error) {
    console.warn("启动录屏失败:", error);
    alert("未开始录屏。请在系统弹窗里选择要录制的窗口并允许共享。注意：网页无法控制微信桌面客户端自动滚动。");
    stopCaptureStreamOnly();
  }
}

function onCaptureToggle() {
  if (state.capture?.running) {
    stopCaptureAndStitch(false);
  } else {
    startCaptureAndStitch();
  }
}

function normalizeDateString(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";

  const ymdCn = raw.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (ymdCn) {
    return `${ymdCn[1]}-${pad2(ymdCn[2])}-${pad2(ymdCn[3])}`;
  }

  const ymd = raw.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${pad2(ymd[2])}-${pad2(ymd[3])}`;
  }

  const mdCn = raw.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (mdCn) {
    const y = new Date().getFullYear();
    return `${y}-${pad2(mdCn[1])}-${pad2(mdCn[2])}`;
  }

  return raw;
}

function extractDateFromText(text) {
  const src = String(text || "").replace(/\s+/g, " ");
  if (!src) return "";

  const patterns = [
    /(\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日)/,
    /(\d{4}[./-]\d{1,2}[./-]\d{1,2})/,
    /(\d{1,2}\s*月\s*\d{1,2}\s*日)/
  ];

  for (const pattern of patterns) {
    const m = src.match(pattern);
    if (m && m[1]) return normalizeDateString(m[1]);
  }
  return "";
}

function getBaseHeaderDateText(cfg) {
  if (cfg.dateMode === "off") return "";
  if (cfg.dateMode === "manual") {
    const manual = normalizeDateString(cfg.manualDate);
    if (manual) return manual;
    return state.detectedDate || "未填写日期";
  }
  if (state.detectedDate) return state.detectedDate;
  return state.dateDetecting ? "日期识别中..." : "未识别到日期";
}

function getHeaderDateText(cfg, sheetIndex = -1) {
  if (cfg.dateMode === "off") return "";
  if (sheetIndex >= 0) {
    const override = normalizeDateString(state.sheetDateOverrides[sheetIndex]);
    if (override) return override;
  }
  return getBaseHeaderDateText(cfg);
}

function readLayoutConfig() {
  const top = clamp(num(els.marginTop, 12), 0, 40);
  const bottom = clamp(num(els.marginBottom, 12), 0, 40);
  const left = clamp(num(els.marginLeft, 12), 0, 40);
  const right = clamp(num(els.marginRight, 12), 0, 40);
  const binding = clamp(num(els.bindingLeft, 6), 0, 30);
  const overlapRatio = clamp(num(els.overlapPercent, 10), 3, 30) / 100;
  const scale = clamp(num(els.scalePercent, 100), 70, 100) / 100;
  let segmentsPerSheet = clamp(num(els.segmentsPerSheet, 1), 1, 6);
  const segmentGap = clamp(num(els.segmentGap, 4), 0, 20);
  const layoutMode = els.layoutMode.value;
  const horizontalCols = clamp(num(els.horizontalCols, 2), 2, 3);
  const safeCutMode = els.safeCutMode.value;
  if (layoutMode === "horizontal") {
    // Horizontal mode is fixed as one-row columns to match evidence print layout.
    if (segmentsPerSheet !== horizontalCols) {
      segmentsPerSheet = horizontalCols;
      els.segmentsPerSheet.value = String(horizontalCols);
    }
  }
  const dateMode = els.dateMode.value;
  const manualDate = els.manualDate.value.trim();
  const headerHeight = clamp(num(els.headerHeight, 9), 6, 20);
  const headerReserve = dateMode === "off" ? 0 : headerHeight;

  const contentLeft = left + binding;
  const drawMaxW = A4.widthMm - contentLeft - right;
  const drawW = drawMaxW * scale;
  const drawH = A4.heightMm - top - bottom;
  const drawAreaH = drawH - headerReserve;
  const cols = layoutMode === "horizontal" ? Math.min(horizontalCols, segmentsPerSheet) : 1;
  const rows = Math.ceil(segmentsPerSheet / cols);
  const slotW = (drawW - (cols - 1) * segmentGap) / cols;
  const slotH = (drawAreaH - (rows - 1) * segmentGap) / rows;

  if (drawW <= 0 || drawH <= 0 || slotW <= 0 || slotH <= 0) {
    throw new Error("边距或段数设置过大，A4 可用区域不足");
  }

  return {
    top,
    bottom,
    left,
    right,
    binding,
    overlapRatio,
    scale,
    segmentsPerSheet,
    segmentGap,
    layoutMode,
    horizontalCols,
    safeCutMode,
    dateMode,
    manualDate,
    headerHeight,
    headerReserve,
    contentLeft,
    drawW,
    drawH,
    drawMaxW,
    drawAreaH,
    cols,
    rows,
    slotW,
    slotH
  };
}

function findQuietCutY(targetY, minY, maxY) {
  const img = state.image;
  if (!img) return clamp(Math.round(targetY), minY, maxY);
  const center = clamp(Math.round(targetY), minY, maxY);
  const radius = clamp(Math.round(state.segmentPx * 0.18), 40, 260);
  const fromY = clamp(center - radius, minY, maxY);
  const toY = clamp(center + radius, minY, maxY);
  const scanH = toY - fromY + 1;
  if (scanH < 12) return center;

  const sampleW = 180;
  const sample = document.createElement("canvas");
  sample.width = sampleW;
  sample.height = scanH;
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(img, 0, fromY, img.naturalWidth, scanH, 0, 0, sampleW, scanH);
  const data = sctx.getImageData(0, 0, sampleW, scanH).data;

  let bestY = center;
  let bestScore = Number.POSITIVE_INFINITY;
  const stepX = 2;
  for (let y = 0; y < scanH; y += 1) {
    let dark = 0;
    let edge = 0;
    for (let x = 0; x < sampleW; x += stepX) {
      const i = (y * sampleW + x) * 4;
      const l = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (l < 205) dark += 1;
      if (x > 0) {
        const p = (y * sampleW + (x - stepX)) * 4;
        const pl = (data[p] + data[p + 1] + data[p + 2]) / 3;
        if (Math.abs(l - pl) > 24) edge += 1;
      }
    }
    const absY = fromY + y;
    const distancePenalty = Math.abs(absY - center) * 0.12;
    const score = dark * 2.2 + edge * 1.1 + distancePenalty;
    if (score < bestScore) {
      bestScore = score;
      bestY = absY;
    }
  }
  return clamp(bestY, minY, maxY);
}

function optimizeCuts(cuts, imgH) {
  if (!cuts.length) return cuts;
  const optimized = [];
  const minGap = Math.max(80, Math.round(state.segmentPx * 0.2));
  const movableCount = cuts.length - 1;

  for (let i = 0; i < cuts.length; i += 1) {
    const isLast = i === cuts.length - 1;
    if (isLast) {
      optimized.push(imgH);
      break;
    }
    const target = cuts[i];
    const prev = optimized.length === 0 ? 0 : optimized[optimized.length - 1];
    const remainingMovable = movableCount - i - 1;
    const max = imgH - minGap * (remainingMovable + 1);
    const min = prev + minGap;
    const safeTarget = clamp(target, min, max);
    const snapped = findQuietCutY(safeTarget, min, max);
    optimized.push(snapped);
  }

  return optimized;
}

function updateMetaInfo(cfg) {
  if (!state.image) {
    els.metaInfo.textContent = "请先上传长截图。";
    return;
  }
  const crop = getCropRect();
  const overlapRatio = state.segmentPx > 0
    ? ((state.overlapPx / state.segmentPx) * 100).toFixed(1)
    : "0.0";
  const sheetCount = Math.max(1, Math.ceil(state.pages.length / cfg.segmentsPerSheet));
  const layoutText = cfg.layoutMode === "horizontal" ? `左右${cfg.cols}列` : "上下单列";
  const headerDate = getHeaderDateText(cfg);
  const overrideCount = Object.keys(state.sheetDateOverrides).length;
  const datePart = cfg.dateMode === "off" ? "页眉日期：关闭" : `页眉日期：${headerDate}`;
  const overridePart = overrideCount > 0 ? `（已手动修正${overrideCount}页）` : "";
  const cropPart = crop.enabled
    ? `裁剪区域 ${crop.width}×${crop.height}px`
    : `全图 ${crop.width}×${crop.height}px`;

  els.metaInfo.textContent =
    `原图 ${state.image.naturalWidth}×${state.image.naturalHeight}px，` +
    `${cropPart}，` +
    `共 ${state.pages.length} 段，按每张A4 ${cfg.segmentsPerSheet} 段输出约 ${sheetCount} 张，` +
    `布局：${layoutText}，页间重叠约 ${overlapRatio}%（${Math.round(state.overlapPx)}px）；${datePart}${overridePart}`;
}

function autoPaginate() {
  if (!state.image) return;

  let cfg;
  try {
    cfg = readLayoutConfig();
  } catch (error) {
    els.metaInfo.textContent = error.message;
    return;
  }

  const crop = getCropRect();
  const imgW = crop.width;
  const imgH = crop.height;
  state.segmentPx = imgW * (cfg.slotH / cfg.slotW);
  state.overlapPx = state.segmentPx * cfg.overlapRatio;

  const step = Math.max(1, state.segmentPx - state.overlapPx);
  const cuts = [];
  let y = state.segmentPx;

  while (y < imgH) {
    cuts.push(Math.round(y));
    y += step;
  }
  cuts.push(imgH);
  const needOptimize = cfg.safeCutMode === "on" && cfg.layoutMode === "horizontal";
  state.cuts = needOptimize ? optimizeCuts(cuts, imgH) : cuts;

  recomputePagesAndRender(cfg);
}

function recomputePagesAndRender(cfgFromCaller) {
  if (!state.image || state.cuts.length === 0) return;

  let cfg = cfgFromCaller;
  if (!cfg) {
    try {
      cfg = readLayoutConfig();
    } catch (error) {
      els.metaInfo.textContent = error.message;
      return;
    }
  }

  const crop = getCropRect();
  const imgH = crop.height;
  const pages = [];
  let start = 0;

  for (let i = 0; i < state.cuts.length; i += 1) {
    const end = clamp(Math.round(state.cuts[i]), 1, imgH);
    if (end <= start + 5) continue;
    pages.push({ start, end, index: pages.length + 1 });
    if (end >= imgH) break;
    start = clamp(Math.round(end - state.overlapPx), 0, imgH - 1);
  }

  state.pages = pages;
  renderLines();
  renderPreview(cfg);
  updateMetaInfo(cfg);
}

function renderCropOverlay() {
  if (!state.image || els.cropEnabled.value !== "on") {
    els.cropLayer.classList.add("hidden");
    return;
  }
  ensureCropRect();
  const imgW = state.image.naturalWidth;
  const imgH = state.image.naturalHeight;
  const renderedW = els.sourceImage.clientWidth;
  const renderedH = els.sourceImage.clientHeight;
  if (!renderedW || !renderedH) {
    els.cropLayer.classList.add("hidden");
    return;
  }

  const ratioX = renderedW / imgW;
  const ratioY = renderedH / imgH;
  const left = state.crop.left * ratioX;
  const right = state.crop.right * ratioX;
  const top = state.crop.top * ratioY;
  const bottom = state.crop.bottom * ratioY;
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);

  els.cropLayer.classList.remove("hidden");
  els.cropBox.style.left = `${left}px`;
  els.cropBox.style.top = `${top}px`;
  els.cropBox.style.width = `${width}px`;
  els.cropBox.style.height = `${height}px`;

  const topMask = els.cropLayer.querySelector(".crop-mask-top");
  const rightMask = els.cropLayer.querySelector(".crop-mask-right");
  const bottomMask = els.cropLayer.querySelector(".crop-mask-bottom");
  const leftMask = els.cropLayer.querySelector(".crop-mask-left");

  topMask.style.left = "0px";
  topMask.style.top = "0px";
  topMask.style.width = `${renderedW}px`;
  topMask.style.height = `${top}px`;

  rightMask.style.left = `${right}px`;
  rightMask.style.top = `${top}px`;
  rightMask.style.width = `${Math.max(0, renderedW - right)}px`;
  rightMask.style.height = `${height}px`;

  bottomMask.style.left = "0px";
  bottomMask.style.top = `${bottom}px`;
  bottomMask.style.width = `${renderedW}px`;
  bottomMask.style.height = `${Math.max(0, renderedH - bottom)}px`;

  leftMask.style.left = "0px";
  leftMask.style.top = `${top}px`;
  leftMask.style.width = `${left}px`;
  leftMask.style.height = `${height}px`;

  const edgeW = 4;
  els.cropEdgeLeft.style.left = `${Math.max(0, left - edgeW / 2)}px`;
  els.cropEdgeLeft.style.top = `${top}px`;
  els.cropEdgeLeft.style.height = `${height}px`;
  els.cropEdgeRight.style.left = `${Math.max(0, right - edgeW / 2)}px`;
  els.cropEdgeRight.style.top = `${top}px`;
  els.cropEdgeRight.style.height = `${height}px`;
  els.cropEdgeTop.style.left = `${left}px`;
  els.cropEdgeTop.style.top = `${Math.max(0, top - edgeW / 2)}px`;
  els.cropEdgeTop.style.width = `${width}px`;
  els.cropEdgeBottom.style.left = `${left}px`;
  els.cropEdgeBottom.style.top = `${Math.max(0, bottom - edgeW / 2)}px`;
  els.cropEdgeBottom.style.width = `${width}px`;
}

function onCropEdgePointerDown(event) {
  if (!state.image || els.cropEnabled.value !== "on") return;
  event.preventDefault();
  const edge = event.currentTarget.dataset.edge || "";
  state.cropDragEdge = edge;
  event.currentTarget.setPointerCapture(event.pointerId);
  event.currentTarget.addEventListener("pointermove", onCropEdgePointerMove);
  event.currentTarget.addEventListener("pointerup", onCropEdgePointerUp, { once: true });
  event.currentTarget.addEventListener("pointercancel", onCropEdgePointerUp, { once: true });
}

function onCropEdgePointerMove(event) {
  if (!state.image || !state.cropDragEdge) return;
  const rect = els.sourceImage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const xRatio = state.image.naturalWidth / rect.width;
  const yRatio = state.image.naturalHeight / rect.height;
  const x = clamp(Math.round((event.clientX - rect.left) * xRatio), 0, state.image.naturalWidth);
  const y = clamp(Math.round((event.clientY - rect.top) * yRatio), 0, state.image.naturalHeight);

  ensureCropRect();
  const minW = Math.max(80, Math.round(state.image.naturalWidth * 0.08));
  const minH = Math.max(120, Math.round(state.image.naturalHeight * 0.08));

  if (state.cropDragEdge === "left") {
    state.crop.left = clamp(x, 0, state.crop.right - minW);
  } else if (state.cropDragEdge === "right") {
    state.crop.right = clamp(x, state.crop.left + minW, state.image.naturalWidth);
  } else if (state.cropDragEdge === "top") {
    state.crop.top = clamp(y, 0, state.crop.bottom - minH);
  } else if (state.cropDragEdge === "bottom") {
    state.crop.bottom = clamp(y, state.crop.top + minH, state.image.naturalHeight);
  }

  renderCropOverlay();
}

function onCropEdgePointerUp(event) {
  const edge = event.currentTarget;
  edge.releasePointerCapture(event.pointerId);
  edge.removeEventListener("pointermove", onCropEdgePointerMove);
  state.cropDragEdge = "";
  autoPaginate();
  detectDateFromImage();
}

function onCropBoxPointerDown(event) {
  if (!state.image || els.cropEnabled.value !== "on") return;
  if (state.cropDragEdge) return;
  event.preventDefault();
  ensureCropRect();
  state.cropMoveStart = {
    pointerX: event.clientX,
    pointerY: event.clientY,
    left: state.crop.left,
    right: state.crop.right,
    top: state.crop.top,
    bottom: state.crop.bottom
  };
  els.cropBox.setPointerCapture(event.pointerId);
  els.cropBox.addEventListener("pointermove", onCropBoxPointerMove);
  els.cropBox.addEventListener("pointerup", onCropBoxPointerUp, { once: true });
  els.cropBox.addEventListener("pointercancel", onCropBoxPointerUp, { once: true });
}

function onCropBoxPointerMove(event) {
  if (!state.image || !state.cropMoveStart) return;
  const rect = els.sourceImage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const start = state.cropMoveStart;
  const deltaX = (event.clientX - start.pointerX) * (state.image.naturalWidth / rect.width);
  const deltaY = (event.clientY - start.pointerY) * (state.image.naturalHeight / rect.height);

  const boxW = start.right - start.left;
  const boxH = start.bottom - start.top;
  const maxLeft = state.image.naturalWidth - boxW;
  const maxTop = state.image.naturalHeight - boxH;
  const nextLeft = clamp(Math.round(start.left + deltaX), 0, Math.max(0, maxLeft));
  const nextTop = clamp(Math.round(start.top + deltaY), 0, Math.max(0, maxTop));

  state.crop.left = nextLeft;
  state.crop.right = nextLeft + boxW;
  state.crop.top = nextTop;
  state.crop.bottom = nextTop + boxH;
  renderCropOverlay();
}

function onCropBoxPointerUp(event) {
  els.cropBox.releasePointerCapture(event.pointerId);
  els.cropBox.removeEventListener("pointermove", onCropBoxPointerMove);
  state.cropMoveStart = null;
  autoPaginate();
  detectDateFromImage();
}

function renderLines() {
  els.lineLayer.innerHTML = "";
  renderCropOverlay();
  if (!state.image) return;

  const crop = getCropRect();
  const renderedH = els.sourceImage.clientHeight;
  const ratio = renderedH / state.image.naturalHeight;

  for (let i = 0; i < state.cuts.length - 1; i += 1) {
    const top = (crop.y + state.cuts[i]) * ratio;
    const line = document.createElement("div");
    line.className = "cut-line";
    line.style.top = `${top}px`;
    line.dataset.index = String(i);
    line.innerHTML = `<span>分页线 ${i + 1}</span>`;
    line.addEventListener("pointerdown", onLinePointerDown);
    els.lineLayer.appendChild(line);
  }
}

function renderPreview(cfg) {
  els.previewGrid.innerHTML = "";
  if (!state.pages.length) {
    closeSheetPreview();
    return;
  }

  const totalSheets = Math.ceil(state.pages.length / cfg.segmentsPerSheet);
  Object.keys(state.sheetDateOverrides).forEach((key) => {
    const idx = Number(key);
    if (!Number.isFinite(idx) || idx < 0 || idx >= totalSheets) {
      delete state.sheetDateOverrides[key];
    }
  });

  for (let sheet = 0; sheet < totalSheets; sheet += 1) {
    const sheetItems = getSheetItems(sheet, cfg);
    const card = document.createElement("div");
    card.className = "preview-card";

    const title = document.createElement("div");
    title.className = "title";
    title.textContent = getSheetTitle(sheet, cfg, sheetItems.length);

    const canvas = document.createElement("canvas");
    canvas.width = 220;
    canvas.height = Math.round((A4.heightMm / A4.widthMm) * 220);
    drawSheetToCanvas(canvas, cfg, sheet);

    card.appendChild(title);
    card.appendChild(canvas);
    card.addEventListener("click", () => openSheetPreview(sheet, cfg));
    els.previewGrid.appendChild(card);
  }

  if (state.modalSheet >= totalSheets) {
    closeSheetPreview();
  } else if (state.modalSheet >= 0 && !els.previewModal.classList.contains("hidden")) {
    state.modalCfg = { ...cfg };
    drawModalSheet();
  }
}

function getSheetItems(sheetIndex, cfg) {
  const startIdx = sheetIndex * cfg.segmentsPerSheet;
  const endIdx = Math.min(startIdx + cfg.segmentsPerSheet, state.pages.length);
  return state.pages.slice(startIdx, endIdx);
}

function getSheetTitle(sheetIndex, cfg, count) {
  const layout = cfg.layoutMode === "horizontal" ? `左右${cfg.cols}列` : "上下单列";
  return `A4第${sheetIndex + 1}张 | 共${count}段 | ${layout}`;
}

function drawSheetToCanvas(canvas, cfg, sheetIndex) {
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sheetItems = getSheetItems(sheetIndex, cfg);
  if (!sheetItems.length || !state.image) return;
  const crop = getCropRect();

  const pxPerMm = canvas.width / A4.widthMm;
  const x = cfg.contentLeft + (cfg.drawMaxW - cfg.drawW) / 2;
  const contentTop = cfg.top + cfg.headerReserve;

  if (cfg.headerReserve > 0) {
    const headerY = (cfg.top + cfg.headerReserve * 0.65) * pxPerMm;
    ctx.fillStyle = "#334155";
    ctx.font = `${Math.max(11, Math.round(12 * (canvas.width / 220)))}px sans-serif`;
    ctx.fillText(`日期: ${getHeaderDateText(cfg, sheetIndex)}`, cfg.contentLeft * pxPerMm, headerY);
    ctx.fillStyle = "#9aa4b2";
    ctx.fillRect(
      cfg.contentLeft * pxPerMm,
      (cfg.top + cfg.headerReserve) * pxPerMm,
      (A4.widthMm - cfg.contentLeft - cfg.right) * pxPerMm,
      Math.max(1, Math.round(canvas.width / 420))
    );
  }

  for (let localIdx = 0; localIdx < sheetItems.length; localIdx += 1) {
    const page = sheetItems[localIdx];
    const cropH = page.end - page.start;
    const col = cfg.layoutMode === "horizontal" ? localIdx % cfg.cols : 0;
    const row = Math.floor(localIdx / cfg.cols);
    const slotX = x + col * (cfg.slotW + cfg.segmentGap);
    const slotY = contentTop + row * (cfg.slotH + cfg.segmentGap);
    const slotXpx = slotX * pxPerMm;
    const slotYpx = slotY * pxPerMm;
    const slotWpx = cfg.slotW * pxPerMm;
    const slotHpx = cfg.slotH * pxPerMm;
    const drawHpx = Math.min(slotHpx, slotWpx * (cropH / crop.width));

    ctx.strokeStyle = "#dce6f6";
    ctx.strokeRect(slotXpx, slotYpx, slotWpx, slotHpx);
    ctx.drawImage(
      state.image,
      crop.x,
      crop.y + page.start,
      crop.width,
      cropH,
      slotXpx,
      slotYpx,
      slotWpx,
      drawHpx
    );
  }
}

function openSheetPreview(sheetIndex, cfg) {
  state.modalSheet = sheetIndex;
  state.modalCfg = { ...cfg };
  els.previewModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  syncModalDateInput();
  drawModalSheet();
}

function closeSheetPreview() {
  if (!els.previewModal || els.previewModal.classList.contains("hidden")) return;
  els.previewModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  state.modalSheet = -1;
  state.modalCfg = null;
}

function drawModalSheet() {
  if (state.modalSheet < 0 || !state.modalCfg) return;
  const cfg = state.modalCfg;
  const canvas = els.previewModalCanvas;
  const width = clamp(window.innerWidth - 110, 460, 920);
  canvas.width = width;
  canvas.height = Math.round((A4.heightMm / A4.widthMm) * width);
  drawSheetToCanvas(canvas, cfg, state.modalSheet);

  const count = getSheetItems(state.modalSheet, cfg).length;
  els.previewModalTitle.textContent = getSheetTitle(state.modalSheet, cfg, count);
}

function syncModalDateInput() {
  if (state.modalSheet < 0 || !state.modalCfg) return;
  const dateText = getHeaderDateText(state.modalCfg, state.modalSheet);
  els.previewModalDateInput.value = dateText;
}

function saveModalDateToCurrentSheet() {
  if (state.modalSheet < 0) return;
  const normalized = normalizeDateString(els.previewModalDateInput.value);
  if (!normalized) {
    alert("请输入有效日期，例如 2026-02-12");
    return;
  }
  els.dateMode.value = "manual";
  updateDateControlsState();
  state.sheetDateOverrides[state.modalSheet] = normalized;
  recomputePagesAndRender();
  drawModalSheet();
}

function applyModalDateToAllSheets() {
  const normalized = normalizeDateString(els.previewModalDateInput.value);
  if (!normalized) {
    alert("请输入有效日期，例如 2026-02-12");
    return;
  }
  els.dateMode.value = "manual";
  updateDateControlsState();
  els.manualDate.value = normalized;
  state.sheetDateOverrides = {};
  recomputePagesAndRender();
  drawModalSheet();
}

function onLinePointerDown(event) {
  event.preventDefault();
  const line = event.currentTarget;
  state.dragIndex = Number(line.dataset.index);
  line.setPointerCapture(event.pointerId);
  line.addEventListener("pointermove", onLinePointerMove);
  line.addEventListener("pointerup", onLinePointerUp, { once: true });
  line.addEventListener("pointercancel", onLinePointerUp, { once: true });
}

function onLinePointerMove(event) {
  if (state.dragIndex < 0 || !state.image) return;

  const rect = els.sourceImage.getBoundingClientRect();
  const yOnImage = clamp(event.clientY - rect.top, 0, rect.height);
  const absY = Math.round((yOnImage / rect.height) * state.image.naturalHeight);
  const crop = getCropRect();
  const newY = clamp(absY - crop.y, 0, crop.height);

  const idx = state.dragIndex;
  const prev = idx === 0 ? 0 : state.cuts[idx - 1];
  const next = idx === state.cuts.length - 2 ? crop.height : state.cuts[idx + 1];
  const minGap = Math.max(80, Math.round(state.segmentPx * 0.2));
  state.cuts[idx] = clamp(newY, prev + minGap, next - minGap);

  recomputePagesAndRender();
}

function onLinePointerUp(event) {
  const line = event.currentTarget;
  line.releasePointerCapture(event.pointerId);
  line.removeEventListener("pointermove", onLinePointerMove);
  state.dragIndex = -1;
}

async function detectDateFromImage() {
  if (!state.image || !window.Tesseract || !window.Tesseract.recognize) {
    state.detectedDate = "";
    state.dateDetecting = false;
    recomputePagesAndRender();
    return;
  }

  state.dateDetecting = true;
  recomputePagesAndRender();

  try {
    const crop = getCropRect();
    const scanHeight = clamp(Math.round(crop.height * 0.18), 300, 2400);
    const scale = Math.min(1, 1200 / crop.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(crop.width * scale));
    canvas.height = Math.max(1, Math.round(scanHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.drawImage(
      state.image,
      crop.x,
      crop.y,
      crop.width,
      scanHeight,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const result = await window.Tesseract.recognize(canvas, "chi_sim+eng");
    state.detectedDate = extractDateFromText(result?.data?.text || "");
  } catch (error) {
    state.detectedDate = "";
    console.warn("日期识别失败:", error);
  } finally {
    state.dateDetecting = false;
    recomputePagesAndRender();
  }
}

async function exportPdf() {
  if (!state.image || !state.pages.length) return;
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert("PDF 组件未加载，请检查网络后重试。");
    return;
  }

  let cfg;
  try {
    cfg = readLayoutConfig();
  } catch (error) {
    alert(error.message);
    return;
  }

  const mode = els.presetMode.value;
  const isHd = mode === "hd";
  const renderScale = isHd ? 2.2 : 1.5;
  const crop = getCropRect();
  const pdf = new window.jspdf.jsPDF({
    unit: "mm",
    format: "a4",
    orientation: "portrait",
    compress: true
  });

  const x = cfg.contentLeft + (cfg.drawMaxW - cfg.drawW) / 2;
  const contentTop = cfg.top + cfg.headerReserve;
  const totalSheets = Math.ceil(state.pages.length / cfg.segmentsPerSheet);

  for (let i = 0; i < state.pages.length; i += 1) {
    const sheetIndex = Math.floor(i / cfg.segmentsPerSheet);
    const slotIndex = i % cfg.segmentsPerSheet;

    if (i > 0 && slotIndex === 0) {
      pdf.addPage("a4", "p");
    }

    if (slotIndex === 0) {
      if (cfg.headerReserve > 0) {
        const headerText = getHeaderDateText(cfg, sheetIndex);
        pdf.setFontSize(10);
        pdf.setTextColor(40);
        pdf.text(`聊天记录日期：${headerText}`, cfg.contentLeft, cfg.top + cfg.headerReserve * 0.62);
        pdf.setTextColor(85);
        pdf.text(`A4 ${sheetIndex + 1} / ${totalSheets}`, A4.widthMm - cfg.right, cfg.top + cfg.headerReserve * 0.62, {
          align: "right"
        });
        pdf.setDrawColor(200);
        pdf.line(cfg.contentLeft, cfg.top + cfg.headerReserve, A4.widthMm - cfg.right, cfg.top + cfg.headerReserve);
      }
    }

    const page = state.pages[i];
    const cropH = page.end - page.start;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(crop.width * renderScale);
    canvas.height = Math.max(1, Math.round(cropH * renderScale));
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      state.image,
      crop.x,
      crop.y + page.start,
      crop.width,
      cropH,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const fmt = isHd ? "PNG" : "JPEG";
    const dataUrl = isHd
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.92);

    const col = cfg.layoutMode === "horizontal" ? slotIndex % cfg.cols : 0;
    const row = Math.floor(slotIndex / cfg.cols);
    const slotX = x + col * (cfg.slotW + cfg.segmentGap);
    const slotY = contentTop + row * (cfg.slotH + cfg.segmentGap);
    const drawHmm = Math.min(cfg.slotH, cfg.slotW * (cropH / crop.width));
    pdf.addImage(dataUrl, fmt, slotX, slotY, cfg.slotW, drawHmm, undefined, "FAST");

    const isSheetEnd = slotIndex === cfg.segmentsPerSheet - 1 || i === state.pages.length - 1;
    if (isSheetEnd) {
      pdf.setFontSize(9);
      pdf.setTextColor(95);
      pdf.text(`第 ${sheetIndex + 1} / ${totalSheets} 张`, A4.widthMm / 2, A4.heightMm - 6, { align: "center" });
    }
  }

  const now = new Date();
  const fileName = `聊天记录证据分页_${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}.pdf`;
  pdf.save(fileName);
}

function loadImageFromFile(file) {
  if (!file) return;
  if (state.capture?.running) {
    stopCaptureAndStitch(true);
  }
  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
  closeSheetPreview();

  state.detectedDate = "";
  state.dateDetecting = false;
  state.sheetDateOverrides = {};

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    state.image = img;
    state.imageUrl = url;
    resetCropRect();
    els.sourceImage.src = url;
    els.sourceImage.style.display = "block";
    els.sourceWrap.classList.remove("empty");
    autoPaginate();
    detectDateFromImage();
  };
  img.onerror = () => {
    alert("图片加载失败，请换一张图片重试。");
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

function bindEvents() {
  els.fileInput.addEventListener("change", (event) => {
    loadImageFromFile(event.target.files?.[0]);
  });

  els.presetMode.addEventListener("change", () => {
    applyPreset();
    autoPaginate();
  });

  [
    els.scalePercent,
    els.overlapPercent,
    els.segmentsPerSheet,
    els.segmentGap,
    els.horizontalCols,
    els.safeCutMode,
    els.cropEnabled,
    els.marginTop,
    els.marginBottom,
    els.marginLeft,
    els.marginRight,
    els.bindingLeft,
    els.headerHeight
  ].forEach((input) => {
    input.addEventListener("change", autoPaginate);
  });

  els.dateMode.addEventListener("change", () => {
    updateDateControlsState();
    autoPaginate();
  });

  els.layoutMode.addEventListener("change", () => {
    updateLayoutControlsState();
    autoPaginate();
  });

  els.cropEnabled.addEventListener("change", () => {
    if (els.cropEnabled.value === "on" && state.image && !state.crop) {
      resetCropRect();
    }
    autoPaginate();
    detectDateFromImage();
  });
  els.resetCropBtn.addEventListener("click", () => {
    if (!state.image) return;
    resetCropRect();
    autoPaginate();
    detectDateFromImage();
  });

  els.manualDate.addEventListener("change", autoPaginate);
  els.autoScrollMode.addEventListener("change", updateAutoScrollControlsState);
  els.captureToggleBtn.addEventListener("click", onCaptureToggle);
  els.autoPaginateBtn.addEventListener("click", autoPaginate);
  els.exportPdfBtn.addEventListener("click", exportPdf);

  els.previewModalClose.addEventListener("click", closeSheetPreview);
  els.previewModalDateSheet.addEventListener("click", saveModalDateToCurrentSheet);
  els.previewModalDateAll.addEventListener("click", applyModalDateToAllSheets);
  els.previewModal.addEventListener("click", (event) => {
    if (event.target === els.previewModal) {
      closeSheetPreview();
    }
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeSheetPreview();
    }
  });

  window.addEventListener("resize", () => {
    if (state.image) renderLines();
    if (state.modalSheet >= 0 && !els.previewModal.classList.contains("hidden")) {
      drawModalSheet();
    }
  });

  [
    els.cropEdgeLeft,
    els.cropEdgeRight,
    els.cropEdgeTop,
    els.cropEdgeBottom
  ].forEach((edge) => {
    edge.addEventListener("pointerdown", onCropEdgePointerDown);
  });
  els.cropBox.addEventListener("pointerdown", onCropBoxPointerDown);
}

applyPreset();
updateDateControlsState();
updateLayoutControlsState();
updateAutoScrollControlsState();
setCaptureButtonState(false);
updateCaptureAvailabilityUI();
bindEvents();
