const cardInput = document.getElementById("card-input");
const selfieInput = document.getElementById("selfie-input");
const cardDropzone = document.getElementById("card-dropzone");
const selfieDropzone = document.getElementById("selfie-dropzone");
const verifyBtn = document.getElementById("verify-btn");
const resetBtn = document.getElementById("reset-btn");
const fileMeta = document.getElementById("file-meta");

let cardFile = null;
let selfieFile = null;
let lastResult = null;
let activeStream = null;
let activeCamTarget = null;
let livenessTimer = null;
let livenessSteps = [];
let livenessIndex = 0;
let livenessPassed = false;
let privacyMode = false;
let registryCache = [];

// --- Privacy Masking Helpers ---
function maskIdNumber(val) {
    if (!val || val === "Not detected") return val;
    if (val.length <= 6) return "*".repeat(val.length);
    return `${val.slice(0, 4)}${"*".repeat(val.length - 7)}${val.slice(-3)}`;
}

function maskDob(val) {
    if (!val || val === "Not detected") return val;
    return val.replace(/^\d{2}([/-])\d{2}([/-])(\d{4})$/, "**$1**$2$3");
}

function maskName(val) {
    if (!val || val === "Not detected") return val;
    const parts = val.trim().split(/\s+/);
    if (parts.length <= 1) return `${val[0]}***`;
    if (parts.length === 2) return `${parts[0]} ****`;
    return `${parts[0]} ${parts.slice(1, -1).map((p) => "*".repeat(p.length)).join(" ")} ${parts[parts.length - 1]}`;
}

function applyPrivacyDisplay() {
    const alignedImg = document.getElementById("aligned-output");
    alignedImg.classList.toggle("masked-img", privacyMode);

    if (lastResult) {
        const f = lastResult.document_ai.fields;
        document.getElementById("res-name").textContent = privacyMode ? maskName(f.full_name) : f.full_name;
        document.getElementById("res-id").textContent = privacyMode ? maskIdNumber(f.id_number) : f.id_number;
        document.getElementById("res-dob").textContent = privacyMode ? maskDob(f.dob) : f.dob;
        document.getElementById("res-raw").textContent = privacyMode
            ? "[Đã ẩn trong chế độ che dữ liệu nhạy cảm]"
            : (lastResult.document_ai.raw_lines.join("\n") || "Không nhận diện được chữ");

        const dupInfo = lastResult.identity_check;
        if (dupInfo && dupInfo.status === "duplicate" && dupInfo.matched_record) {
            const m = dupInfo.matched_record;
            const mName = privacyMode ? maskName(m.full_name) : m.full_name;
            const mId = privacyMode ? maskIdNumber(m.id_number) : m.id_number;
            document.getElementById("dup-desc").textContent =
                `Cảnh báo: Khuôn mặt trùng với hồ sơ "${mName}" (${mId}, sim=${m.similarity}).`;
        }
    }

    renderRegistryList();
}

const privacyToggleBtn = document.getElementById("privacy-toggle-btn");
privacyToggleBtn.addEventListener("click", () => {
    privacyMode = !privacyMode;
    privacyToggleBtn.classList.toggle("is-active", privacyMode);
    privacyToggleBtn.textContent = privacyMode ? "Che dữ liệu: Bật" : "Che dữ liệu: Tắt";
    applyPrivacyDisplay();
});

// --- Topbar Tabs ---
const tabMap = {
    studio: document.getElementById("tab-studio"),
    registry: document.getElementById("tab-registry"),
    benchmark: document.getElementById("tab-benchmark")
};

document.querySelectorAll(".nav-tab").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
        const target = tabBtn.dataset.tab;
        document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
        tabBtn.classList.add("active");
        Object.entries(tabMap).forEach(([k, el]) => {
            el.classList.toggle("hidden", k !== target);
        });
        if (target === "registry") loadRegistry();
    });
});

function updateFileMeta() {
    const files = [cardFile, selfieFile].filter(Boolean);
    if (files.length === 0) {
        fileMeta.textContent = "Chưa chọn ảnh";
        return;
    }
    const totalMb = files.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024);
    fileMeta.textContent = `${files.length}/2 ảnh (${totalMb.toFixed(2)} MB)`;
}

function setupUpload(dropzone, input, previewId, placeholderId, onSelect) {
    dropzone.addEventListener("click", () => input.click());

    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "#f59e0b";
    });

    dropzone.addEventListener("dragleave", () => {
        dropzone.style.borderColor = "rgba(255, 255, 255, 0.14)";
    });

    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "rgba(255, 255, 255, 0.14)";
        if (e.dataTransfer.files.length > 0) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    input.addEventListener("change", () => {
        if (input.files.length > 0) {
            handleFile(input.files[0]);
        }
    });

    function handleFile(file) {
        onSelect(file);
        updateFileMeta();
        const reader = new FileReader();
        reader.onload = (e) => {
            const preview = document.getElementById(previewId);
            const placeholder = document.getElementById(placeholderId);
            preview.src = e.target.result;
            preview.classList.remove("hidden");
            placeholder.classList.add("hidden");
            verifyBtn.disabled = !(cardFile && selfieFile);
            resetBtn.classList.remove("hidden");
        };
        reader.readAsDataURL(file);
    }
    return handleFile;
}

const applyCardFile = setupUpload(cardDropzone, cardInput, "card-preview", "card-placeholder", (f) => (cardFile = f));
const applySelfieFile = setupUpload(selfieDropzone, selfieInput, "selfie-preview", "selfie-placeholder", (f) => (selfieFile = f));

resetBtn.addEventListener("click", () => {
    cardFile = null;
    selfieFile = null;
    lastResult = null;
    cardInput.value = "";
    selfieInput.value = "";
    updateFileMeta();

    document.getElementById("card-preview").classList.add("hidden");
    document.getElementById("selfie-preview").classList.add("hidden");
    document.getElementById("card-placeholder").classList.remove("hidden");
    document.getElementById("selfie-placeholder").classList.remove("hidden");

    document.getElementById("aligned-output").classList.add("hidden");
    document.getElementById("stage-empty").classList.remove("hidden");
    document.getElementById("result-section").classList.add("hidden");
    document.getElementById("status-banner").classList.add("hidden");
    document.getElementById("verified-pill").classList.add("hidden");
    document.getElementById("rejected-pill").classList.add("hidden");
    document.getElementById("dup-banner").classList.add("hidden");
    document.getElementById("liveness-badge").classList.add("hidden");
    document.getElementById("contour-tag").textContent = "CHỜ XỬ LÝ";
    document.getElementById("res-latency").textContent = "0 ms";
    livenessPassed = false;

    verifyBtn.disabled = true;
    resetBtn.classList.add("hidden");
});

verifyBtn.addEventListener("click", async () => {
    verifyBtn.disabled = true;
    verifyBtn.textContent = "Đang xử lý AI Pipeline...";

    const formData = new FormData();
    formData.append("card_image", cardFile);
    formData.append("selfie_image", selfieFile);

    try {
        const res = await fetch("/api/verify", {
            method: "POST",
            body: formData
        });
        if (!res.ok) throw new Error("Server error");
        const data = await res.json();
        renderResults(data);
    } catch (err) {
        const banner = document.getElementById("status-banner");
        const statusText = document.getElementById("status-text");
        banner.classList.remove("hidden", "toast-pass");
        banner.classList.add("toast-fail");
        statusText.textContent = "Xác minh thất bại. Vui lòng kiểm tra server log.";
    } finally {
        verifyBtn.disabled = false;
        verifyBtn.textContent = "Chạy xác minh eKYC";
    }
});

function renderResults(data) {
    lastResult = data;
    const alignedImg = document.getElementById("aligned-output");
    alignedImg.src = data.alignment.image;
    alignedImg.classList.remove("hidden");
    document.getElementById("stage-empty").classList.add("hidden");

    document.getElementById("contour-tag").textContent = data.alignment.contour_detected
        ? "4-POINT WARPED"
        : "FULL FRAME";

    const fields = data.document_ai.fields;
    document.getElementById("ocr-conf-tag").textContent = `CONF ${(fields.ocr_confidence * 100).toFixed(1)}%`;

    const ekyc = data.ekyc;
    if (ekyc.annotated_selfie) {
        document.getElementById("selfie-preview").src = ekyc.annotated_selfie;
    }

    const banner = document.getElementById("status-banner");
    const statusText = document.getElementById("status-text");
    const verifiedPill = document.getElementById("verified-pill");
    const rejectedPill = document.getElementById("rejected-pill");
    const scoreBar = document.getElementById("score-bar");

    banner.classList.remove("hidden", "toast-pass", "toast-fail");
    verifiedPill.classList.add("hidden");
    rejectedPill.classList.add("hidden");

    if (ekyc.error) {
        banner.classList.add("toast-fail");
        statusText.textContent = ekyc.error;
        rejectedPill.classList.remove("hidden");
        document.getElementById("res-score").textContent = "0.0000";
        scoreBar.style.width = "0%";
    } else {
        const scoreStr = ekyc.similarity.toFixed(4);
        document.getElementById("res-score").textContent = scoreStr;
        const pct = Math.min(Math.max(ekyc.similarity * 100, 0), 100);
        scoreBar.style.width = `${pct}%`;

        if (ekyc.matched) {
            banner.classList.add("toast-pass");
            statusText.textContent = `IDENTITY VERIFIED — Khớp khuôn mặt (${scoreStr})`;
            verifiedPill.classList.remove("hidden");
            scoreBar.style.background = "#22c55e";
        } else {
            banner.classList.add("toast-fail");
            statusText.textContent = `VERIFICATION REJECTED — Không khớp (${scoreStr})`;
            rejectedPill.classList.remove("hidden");
            scoreBar.style.background = "#ef4444";
        }
    }

    document.getElementById("res-latency").textContent = `${ekyc.latency_ms} ms`;

    // 1:N Identity Check display
    const dupInfo = data.identity_check;
    const dupBanner = document.getElementById("dup-banner");
    if (dupInfo) {
        dupBanner.classList.remove("hidden");
        const dupTag = document.getElementById("dup-tag");
        const dupDesc = document.getElementById("dup-desc");
        document.getElementById("registry-count").textContent = dupInfo.total_registered;

        if (dupInfo.status === "duplicate" && dupInfo.matched_record) {
            dupTag.textContent = "TRÙNG LẶP 1:N";
            dupTag.className = "w-pill w-red";
            dupDesc.textContent = `Cảnh báo: Khuôn mặt trùng với hồ sơ "${dupInfo.matched_record.full_name}" (${dupInfo.matched_record.id_number}, sim=${dupInfo.matched_record.similarity}).`;
        } else if (dupInfo.status === "reverified" && dupInfo.matched_record) {
            dupTag.textContent = "ĐÃ TỒN TẠI";
            dupTag.className = "w-pill w-muted";
            dupDesc.textContent = `Người dùng đã đăng ký trước đó lúc ${dupInfo.matched_record.created_at}.`;
        } else {
            dupTag.textContent = dupInfo.registered_now ? "ĐÃ LƯU MỚI" : "DANH TÍNH MỚI";
            dupTag.className = "w-pill w-green";
            dupDesc.textContent = dupInfo.registered_now
                ? `Chưa từng đăng ký — đã lưu vào kho 1:N (Tổng: ${dupInfo.total_registered}).`
                : `Chưa có trong kho 1:N (Tổng hiện tại: ${dupInfo.total_registered}).`;
        }
    }

    document.getElementById("result-section").classList.remove("hidden");
    applyPrivacyDisplay();
}

// --- Option 1 + Active Liveness: Webcam Capture ---
const cameraModal = document.getElementById("camera-modal");
const cameraVideo = document.getElementById("camera-video");
const cameraGuide = document.getElementById("camera-guide");
const cameraTitle = document.getElementById("camera-title");
const cameraError = document.getElementById("camera-error");
const cameraCaptureBtn = document.getElementById("camera-capture-btn");
const cameraCloseBtn = document.getElementById("camera-close-btn");
const livenessControls = document.getElementById("liveness-controls");
const livenessPrompt = document.getElementById("liveness-prompt");
const yawDot = document.getElementById("yaw-dot");

const CHALLENGE_LABELS = {
    turn_left: "Thử thách 1/2: Quay nhẹ đầu sang TRÁI",
    turn_right: "Thử thách 1/2: Quay nhẹ đầu sang PHẢI",
    center: "Thử thách 2/2: Nhìn THẲNG vào camera để tự chụp"
};

function stopCamera() {
    if (livenessTimer) {
        clearInterval(livenessTimer);
        livenessTimer = null;
    }
    if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
        activeStream = null;
    }
    cameraVideo.srcObject = null;
    cameraModal.classList.add("hidden");
}

function captureCurrentFrame(isLivenessAuto = false) {
    if (!activeStream || !cameraVideo.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = cameraVideo.videoWidth;
    canvas.height = cameraVideo.videoHeight;
    const ctx = canvas.getContext("2d");

    if (activeCamTarget === "selfie") {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
    }
    ctx.drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
        (blob) => {
            if (!blob) return;
            const fileName = `${activeCamTarget}_${Date.now()}.jpg`;
            const capturedFile = new File([blob], fileName, { type: "image/jpeg" });
            if (activeCamTarget === "selfie") {
                livenessPassed = isLivenessAuto;
                document.getElementById("liveness-badge").classList.toggle("hidden", !isLivenessAuto);
                applySelfieFile(capturedFile);
            } else {
                applyCardFile(capturedFile);
            }
            stopCamera();
        },
        "image/jpeg",
        0.95
    );
}

async function pollLivenessFrame() {
    if (!activeStream || !cameraVideo.videoWidth || livenessIndex >= livenessSteps.length) return;
    const challenge = livenessSteps[livenessIndex];

    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = Math.round((480 * cameraVideo.videoHeight) / cameraVideo.videoWidth);
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
        if (!blob || !activeStream) return;
        const fd = new FormData();
        fd.append("image", blob, "frame.jpg");
        fd.append("challenge", challenge);
        try {
            const res = await fetch("/api/liveness-check", { method: "POST", body: fd });
            if (!res.ok) return;
            const data = await res.json();
            const pct = Math.min(Math.max(50 + data.yaw_ratio * 120, 8), 92);
            yawDot.style.left = `${pct}%`;

            if (data.passed) {
                livenessIndex += 1;
                if (livenessIndex >= livenessSteps.length) {
                    livenessPrompt.textContent = "Đã xác thực Liveness! Đang chụp...";
                    captureCurrentFrame(true);
                } else {
                    livenessPrompt.textContent = CHALLENGE_LABELS[livenessSteps[livenessIndex]];
                }
            }
        } catch (_) {
            // Ignore transient frame errors
        }
    }, "image/jpeg", 0.8);
}

async function openCamera(target) {
    activeCamTarget = target;
    cameraError.classList.add("hidden");
    cameraCaptureBtn.disabled = true;
    cameraTitle.textContent = target === "selfie" ? "CHỤP SELFIE + ACTIVE LIVENESS" : "CHỤP ẢNH THẺ (CCCD / SV)";
    cameraGuide.className = target === "selfie" ? "camera-guide guide-selfie" : "camera-guide guide-card";
    cameraVideo.classList.toggle("mirrored", target === "selfie");
    livenessControls.classList.toggle("hidden", target !== "selfie");
    cameraCaptureBtn.textContent = target === "selfie" ? "Chụp ngay (Bỏ qua Liveness)" : "Chụp ảnh";
    cameraModal.classList.remove("hidden");

    if (target === "selfie") {
        const firstDir = Math.random() < 0.5 ? "turn_left" : "turn_right";
        livenessSteps = [firstDir, "center"];
        livenessIndex = 0;
        livenessPrompt.textContent = CHALLENGE_LABELS[livenessSteps[0]];
        yawDot.style.left = "50%";
    }

    try {
        activeStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: target === "selfie" ? "user" : "environment",
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });
        cameraVideo.srcObject = activeStream;
        cameraCaptureBtn.disabled = false;

        if (target === "selfie") {
            livenessTimer = setInterval(pollLivenessFrame, 550);
        }
    } catch (err) {
        cameraError.textContent = "Không thể truy cập camera. Vui lòng cấp quyền camera trên trình duyệt.";
        cameraError.classList.remove("hidden");
    }
}

document.querySelectorAll(".cam-chip").forEach((btn) => {
    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCamera(btn.dataset.camTarget);
    });
});

cameraCloseBtn.addEventListener("click", stopCamera);
cameraModal.addEventListener("click", (e) => {
    if (e.target === cameraModal) stopCamera();
});

cameraCaptureBtn.addEventListener("click", () => captureCurrentFrame(false));

// --- 1:N Registry Tab ---
function renderRegistryList() {
    const container = document.getElementById("registry-list");
    if (!registryCache || registryCache.length === 0) {
        container.innerHTML = '<div class="empty-note">Chưa có danh tính nào được lưu.</div>';
        return;
    }
    container.innerHTML = registryCache
        .map((r) => {
            const name = privacyMode ? maskName(r.full_name) : r.full_name;
            const idNum = privacyMode ? maskIdNumber(r.id_number) : r.id_number;
            const dob = privacyMode ? maskDob(r.dob) : r.dob;
            return `<div class="registry-row">
                <strong>${name}</strong>
                <span class="mono">${idNum}</span>
                <span class="mono">${dob}</span>
                <span class="panel-meta mono">${r.created_at}</span>
            </div>`;
        })
        .join("");
}

async function loadRegistry() {
    try {
        const res = await fetch("/api/identities");
        const data = await res.json();
        document.getElementById("registry-count").textContent = data.total;
        registryCache = data.records || [];
        renderRegistryList();
    } catch (_) {
        // Ignore
    }
}

document.getElementById("refresh-registry-btn").addEventListener("click", loadRegistry);
document.getElementById("clear-registry-btn").addEventListener("click", async () => {
    await fetch("/api/identities", { method: "DELETE" });
    loadRegistry();
});

loadRegistry();

// --- Benchmark ONNX vs PyTorch Tab ---
const runBenchBtn = document.getElementById("run-bench-btn");
runBenchBtn.addEventListener("click", async () => {
    const runs = document.getElementById("bench-runs").value;
    runBenchBtn.disabled = true;
    runBenchBtn.textContent = "Đang đo...";
    try {
        const res = await fetch(`/api/benchmark?runs=${runs}`, { method: "POST" });
        if (!res.ok) throw new Error("Benchmark failed");
        const b = await res.json();

        document.getElementById("bench-empty").classList.add("hidden");
        document.getElementById("bench-results").classList.remove("hidden");

        document.getElementById("bench-pt-ms").textContent = `${b.pytorch_ms} ms`;
        document.getElementById("bench-pt-fps").textContent = `${b.pytorch_fps} FPS`;
        document.getElementById("bench-ort-ms").textContent = `${b.onnx_ms} ms`;
        document.getElementById("bench-ort-fps").textContent = `${b.onnx_fps} FPS`;
        document.getElementById("bench-speedup").textContent = `${b.speedup}x`;

        const maxMs = Math.max(b.pytorch_ms, b.onnx_ms, 1);
        document.getElementById("bar-pt").style.width = `${(b.pytorch_ms / maxMs) * 100}%`;
        document.getElementById("bar-ort").style.width = `${(b.onnx_ms / maxMs) * 100}%`;
        document.getElementById("bar-pt-label").textContent = `${b.pytorch_ms} ms`;
        document.getElementById("bar-ort-label").textContent = `${b.onnx_ms} ms`;
    } catch (err) {
        alert("Lỗi khi chạy benchmark. Vui lòng kiểm tra log server.");
    } finally {
        runBenchBtn.disabled = false;
        runBenchBtn.textContent = "Chạy Benchmark";
    }
});

// --- Option 5: Export JSON & Printable Report ---
document.getElementById("export-json-btn").addEventListener("click", () => {
    if (!lastResult) return;
    const payload = {
        timestamp: new Date().toISOString(),
        alignment: {
            contour_detected: lastResult.alignment.contour_detected
        },
        document_ai: lastResult.document_ai,
        ekyc: {
            matched: lastResult.ekyc.matched,
            similarity: lastResult.ekyc.similarity,
            threshold: lastResult.ekyc.threshold,
            latency_ms: lastResult.ekyc.latency_ms,
            error: lastResult.ekyc.error
        }
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ekyc_result_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
});

document.getElementById("print-report-btn").addEventListener("click", () => {
    if (!lastResult) return;
    const f = lastResult.document_ai.fields;
    const e = lastResult.ekyc;
    const statusLabel = e.error ? e.error : (e.matched ? "IDENTITY VERIFIED (KHỚP)" : "VERIFICATION REJECTED (KHÔNG KHỚP)");
    const statusColor = e.matched && !e.error ? "#15803d" : "#b91c1c";

    const win = window.open("", "_blank");
    if (!win) {
        alert("Trình duyệt đang chặn cửa sổ bật lên (pop-up). Vui lòng cho phép để in báo cáo.");
        return;
    }

    win.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<title>Báo cáo xác minh eKYC</title>
<style>
    body { font-family: Arial, sans-serif; color: #111827; padding: 32px; max-width: 780px; margin: 0 auto; }
    h1 { font-size: 20px; margin-bottom: 4px; }
    .meta { color: #6b7280; font-size: 12px; margin-bottom: 20px; }
    .status { padding: 10px 14px; border-radius: 6px; font-weight: bold; color: ${statusColor}; border: 1px solid ${statusColor}; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
    img { width: 100%; border: 1px solid #d1d5db; border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 8px 10px; border-bottom: 1px solid #e5e7eb; }
    td:first-child { color: #6b7280; width: 42%; }
</style>
</head>
<body>
    <h1>PHIẾU KẾT QUẢ XÁC MINH eKYC</h1>
    <div class="meta">Thời gian: ${new Date().toLocaleString("vi-VN")} &bull; Engine: InsightFace Buffalo_L + PaddleOCR</div>
    <div class="status">${statusLabel}</div>
    <div class="grid">
        <div>
            <p style="font-size:12px;color:#6b7280;margin-bottom:6px;">Ảnh thẻ sau căn chỉnh (${lastResult.alignment.contour_detected ? "4-Point Warped" : "Full Frame"})</p>
            <img src="${lastResult.alignment.image}" alt="Aligned Card">
        </div>
        <div>
            <table>
                <tr><td>Họ và tên</td><td><strong>${f.full_name}</strong></td></tr>
                <tr><td>Số thẻ / CCCD</td><td><strong>${f.id_number}</strong></td></tr>
                <tr><td>Ngày sinh</td><td><strong>${f.dob}</strong></td></tr>
                <tr><td>Độ tin cậy OCR</td><td>${(f.ocr_confidence * 100).toFixed(1)}%</td></tr>
                <tr><td>Cosine Similarity</td><td><strong>${e.similarity.toFixed(4)}</strong> (ngưỡng ${e.threshold})</td></tr>
                <tr><td>ONNX Latency</td><td>${e.latency_ms} ms</td></tr>
            </table>
        </div>
    </div>
    <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    win.document.close();
});
