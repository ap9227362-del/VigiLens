
const $ = (id) => document.getElementById(id);

let currentSection = "dashboard";
let webcamRunning = false;

// =====================================
// NAVIGATION
// =====================================

function showSection(section) {
    if (!$(section)) return;

    if (webcamRunning && section !== "webcam") {
        stopWebcam();
    }

    currentSection = section;

    document.querySelectorAll(".page-section").forEach(page => {
        page.classList.toggle("active-section", page.id === section);
    });

    document.querySelectorAll(".nav-link").forEach(link => {
        const active = link.dataset.section === section;
        link.classList.toggle("active", active);
    });

    const titles = {
        dashboard: "Dashboard",
        scanner: "AI Image Scanner",
        webcam: "Live Webcam",
        history: "Detection History",
        analytics: "Security Analytics",
        about: "About VigiLens"
    };

    $("page-title").textContent = titles[section] || "Dashboard";
    window.location.hash = section;

    if (section === "dashboard" || section === "analytics" || section === "history") {
        updateDashboard();
    }
}

document.querySelectorAll(".nav-link").forEach(link => {
    link.addEventListener("click", event => {
        event.preventDefault();
        showSection(link.dataset.section);
    });
});

document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.go);
    });
});

// =====================================
// HISTORY
// =====================================

function getHistory() {
    try {
        const data = JSON.parse(
            localStorage.getItem("vigilens_history") || "[]"
        );

        return Array.isArray(data) ? data : [];

    } catch (error) {
        console.error("History error:", error);
        return [];
    }
}

function saveHistory(data) {
    try {
        const history = getHistory();

        history.unshift({
            date: new Date().toLocaleString(),

            objects: data.detections.map(d => ({
                name: d.label,
                confidence: d.confidence
            })),

            risk: data.summary.level
        });

        localStorage.setItem(
            "vigilens_history",
            JSON.stringify(history.slice(0, 30))
        );

        updateDashboard();

    } catch (error) {
        console.error("Could not save history:", error);
        $("err").textContent =
            "Scan completed, but history could not be saved.";
    }
}

// =====================================
// UPDATE DASHBOARD AND ANALYTICS
// =====================================

function updateDashboard() {
    const history = getHistory();

    const totalScans = history.length;

    const totalObjects = history.reduce((sum, item) => {
        return sum + (
            Array.isArray(item.objects) ? item.objects.length : 0
        );
    }, 0);

    const highRisk = history.filter(
        item => item.risk === "high"
    ).length;

    const clearScans = history.filter(
        item => item.risk === "clear"
    ).length;

    $("total-scans").textContent = totalScans;
    $("total-objects").textContent = totalObjects;
    $("high-risk").textContent = highRisk;
    $("clear-scans").textContent = clearScans;

    $("analytics-scans").textContent = totalScans;
    $("analytics-objects").textContent = totalObjects;
    $("analytics-high").textContent = highRisk;
    $("analytics-clear").textContent = clearScans;

    updateRecentActivity(history);
    updateHistoryDisplay(history);
    updateRiskChart(history);
}

function updateRecentActivity(history) {
    const container = $("recent-activity");
    container.replaceChildren();

    if (!history.length) {
        const message = document.createElement("p");
        message.className = "empty-text";
        message.textContent = "No scans recorded yet.";
        container.appendChild(message);
        return;
    }

    history.slice(0, 4).forEach(item => {
        const card = document.createElement("div");
        card.className = "history-card";

        const heading = document.createElement("strong");
        heading.textContent = item.date || "Unknown date";

        const detail = document.createElement("p");
        const objects = Array.isArray(item.objects)
            ? item.objects : [];

        detail.textContent = objects.length
            ? objects.length + " object(s) detected"
            : "No camera-like objects found";

        const risk = document.createElement("p");
        risk.className = "history-risk";
        risk.textContent =
            "Risk: " + String(item.risk || "unknown").toUpperCase();

        card.append(heading, detail, risk);
        container.appendChild(card);
    });
}

function updateHistoryDisplay(history) {
    const container = $("historyList");
    container.replaceChildren();

    if (!history.length) {
        const empty = document.createElement("p");
        empty.className = "empty-text";
        empty.textContent = "No scan history yet.";
        container.appendChild(empty);
        return;
    }

    history.forEach((item, index) => {
        const card = document.createElement("div");
        card.className = "history-card";

        const heading = document.createElement("strong");
        heading.textContent =
            `${index + 1}. ${item.date || "Unknown date"}`;

        const objects = Array.isArray(item.objects)
            ? item.objects : [];

        const details = document.createElement("p");

        details.textContent = objects.length
            ? objects.map(obj =>
                `${obj.name} (${(Number(obj.confidence) * 100).toFixed(0)}%)`
            ).join(", ")
            : "No camera-like objects found";

        const risk = document.createElement("p");
        risk.className = "history-risk";
        risk.textContent =
            "Risk: " + String(item.risk || "unknown").toUpperCase();

        card.append(heading, details, risk);
        container.appendChild(card);
    });
}

function updateRiskChart(history) {
    const container = $("risk-chart");
    container.replaceChildren();

    if (!history.length) {
        const empty = document.createElement("p");
        empty.className = "empty-text";
        empty.textContent = "Complete some scans to view analytics.";
        container.appendChild(empty);
        return;
    }

    const categories = [
        { key: "clear", label: "Clear Scans", css: "" },
        { key: "medium", label: "Medium Risk", css: "medium" },
        { key: "high", label: "High Risk", css: "high" }
    ];

    categories.forEach(category => {
        const count = history.filter(
            item => item.risk === category.key
        ).length;

        const percentage = (count / history.length) * 100;

        const row = document.createElement("div");
        row.className = "chart-row";

        const label = document.createElement("div");
        label.className = "chart-label";

        const name = document.createElement("span");
        name.textContent = category.label;

        const value = document.createElement("strong");
        value.textContent = `${count} (${percentage.toFixed(0)}%)`;

        label.append(name, value);

        const track = document.createElement("div");
        track.className = "chart-track";

        const fill = document.createElement("div");
        fill.className = `chart-fill ${category.css}`;
        fill.style.width = percentage + "%";

        track.appendChild(fill);
        row.append(label, track);
        container.appendChild(row);
    });
}

// =====================================
// IMAGE CONFIDENCE
// =====================================

$("conf").addEventListener("input", () => {
    $("conf-val").textContent =
        Number($("conf").value).toFixed(2);
});

// =====================================
// IMAGE UPLOAD AND PREVIEW
// =====================================

$("file").addEventListener("change", () => {
    const file = $("file").files[0];

    $("err").textContent = "";

    if (!file) return;

    if (!file.type.startsWith("image/")) {
        $("err").textContent = "Please select a valid image.";
        $("file").value = "";
        return;
    }

    const imageURL = URL.createObjectURL(file);

    const preview = document.createElement("img");
    preview.src = imageURL;
    preview.alt = "Selected room image";

    const view = $("view");
    view.replaceChildren(preview);

    preview.onload = () => URL.revokeObjectURL(imageURL);
    preview.onerror = () => URL.revokeObjectURL(imageURL);

    $("banner").hidden = true;
    $("found").replaceChildren();
});

// =====================================
// AI IMAGE DETECTION
// =====================================

$("go").addEventListener("click", async () => {

    $("err").textContent = "";

    const file = $("file").files[0];

    if (!file) {
        $("err").textContent = "Please upload an image first.";
        return;
    }

    if (!file.type.startsWith("image/")) {
        $("err").textContent = "Invalid image format.";
        return;
    }

    const formData = new FormData();

    formData.append("image", file);
    formData.append("conf", $("conf").value);

    $("go").disabled = true;
    $("go").textContent = "Analyzing image...";

    try {
        const response = await fetch("/detect", {
            method: "POST",
            body: formData
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Detection failed.");
        }

        if (!data.image || !Array.isArray(data.detections) || !data.summary) {
            throw new Error("Invalid response from AI server.");
        }

        // SHOW ANNOTATED IMAGE

        const resultImage = document.createElement("img");
        resultImage.src = data.image;
        resultImage.alt = "AI detection result";

        $("view").replaceChildren(resultImage);

        // SHOW RISK SUMMARY

        const banner = $("banner");

        banner.hidden = false;
        banner.className = "risk-banner " + data.summary.level;
        banner.textContent = data.summary.message;

        // SHOW OBJECTS

        const list = $("found");
        list.replaceChildren();

        if (data.detections.length === 0) {
            const empty = document.createElement("li");
            empty.textContent = "No camera-like objects found.";
            list.appendChild(empty);
        }

        data.detections.forEach(detection => {
            const item = document.createElement("li");

            const name = document.createElement("span");
            name.textContent = detection.label;

            const confidence = document.createElement("strong");
            confidence.textContent =
                (detection.confidence * 100).toFixed(0) + "%";

            item.append(name, confidence);
            list.appendChild(item);
        });

        saveHistory(data);

    } catch (error) {
        $("err").textContent =
            error.message || "Something went wrong.";
    } finally {
        $("go").disabled = false;
        $("go").textContent = "Analyze Image →";
    }
});

// =====================================
// LIVE WEBCAM
// =====================================

function startWebcam() {
    if (webcamRunning) return;

    const confidence = $("conf").value;

    const image = document.createElement("img");
    image.alt = "Live webcam AI detection stream";

    image.src =
        `/video_feed?conf=${encodeURIComponent(confidence)}&t=${Date.now()}`;

    image.onerror = () => {
        if (webcamRunning) {
            $("webcam-status").textContent =
                "Unable to receive webcam stream. Check camera connection.";
            stopWebcam();
        }
    };

    $("webcam-view").replaceChildren(image);

    webcamRunning = true;

    $("webcam-status").textContent =
        "Live webcam stream requested. Check camera permissions and connection.";
}

function stopWebcam() {
    if (!webcamRunning) return;

    webcamRunning = false;

    const image = $("webcam-view").querySelector("img");

    if (image) {
        image.src = "";
    }

    const message = document.createElement("p");
    message.textContent = "Webcam stopped.";

    $("webcam-view").replaceChildren(message);

    $("webcam-status").textContent =
        "Camera stream stopped.";
}

$("webcam-start").addEventListener("click", startWebcam);
$("webcam-stop").addEventListener("click", stopWebcam);

// =====================================
// CLEAR HISTORY
// =====================================

$("clearHistory").addEventListener("click", () => {
    if (!confirm("Are you sure you want to clear all scan history?")) {
        return;
    }

    localStorage.removeItem("vigilens_history");
    updateDashboard();
});

// =====================================
// PDF REPORT
// =====================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

$("downloadReport").addEventListener("click", () => {

    const history = getHistory();

    if (!history.length) {
        alert("No scan history available.");
        return;
    }

    const reportWindow = window.open("", "_blank");

    if (!reportWindow) {
        alert("Please allow pop-ups to generate your report.");
        return;
    }

    const records = history.map((item, index) => {
        const objects = Array.isArray(item.objects)
            ? item.objects : [];

        const rows = objects.length
            ? objects.map(obj => `
                <tr>
                    <td>${escapeHTML(obj.name)}</td>
                    <td>${(Number(obj.confidence) * 100).toFixed(0)}%</td>
                </tr>
            `).join("")
            : `<tr><td colspan="2">No objects detected</td></tr>`;

        return `
            <section class="scan">
                <h3>Scan ${index + 1}</h3>
                <p><strong>Date:</strong> ${escapeHTML(item.date || "Unknown")}</p>
                <p><strong>Risk:</strong> ${escapeHTML(item.risk || "Unknown").toUpperCase()}</p>
                <table>
                    <thead>
                        <tr><th>Detected Object</th><th>Confidence</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </section>
        `;
    }).join("");

    const report = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>VigiLens Detection Report</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 25px;
                    color: #17252a;
                }
                h1 { color: #087a55; }
                .scan {
                    border: 1px solid #ccc;
                    padding: 15px;
                    margin: 20px 0;
                    break-inside: avoid;
                }
                table {
                    border-collapse: collapse;
                    width: 100%;
                }
                th, td {
                    border: 1px solid #ccc;
                    padding: 10px;
                    text-align: left;
                }
                @media print {
                    .scan { break-inside: avoid; }
                }
            </style>
        </head>
        <body>
            <h1>VigiLens</h1>
            <h2>AI Hidden Camera Detection Report</h2>
            <p>Generated: ${escapeHTML(new Date().toLocaleString())}</p>
            <p>Total scans: ${history.length}</p>
            ${records}
            <p>AI predictions are not proof that a room is safe or unsafe.</p>
            <script>
                window.onload = function() {
                    setTimeout(() => window.print(), 500);
                };
            <\/script>
        </body>
        </html>
    `;

    reportWindow.document.open();
    reportWindow.document.write(report);
    reportWindow.document.close();
});

// =====================================
// INITIALIZE
// =====================================

updateDashboard();

const initialSection = window.location.hash.replace("#", "");

if ($(initialSection)) {
    showSection(initialSection);
} else {
    showSection("dashboard");
}

window.addEventListener("beforeunload", () => {
    stopWebcam();
});
