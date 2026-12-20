
import base64
import os
import time

import cv2
import numpy as np
from flask import Flask, Response, jsonify, render_template, request
from ultralytics import YOLO

app = Flask(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


# ------------------------- MODEL -------------------------

# Always load our trained VigiLens model
WEIGHTS = os.path.join(BASE_DIR, "models", "best.pt")

if not os.path.isfile(WEIGHTS):
    raise FileNotFoundError(
        f"Trained VigiLens model not found: {WEIGHTS}"
    )

print(f"[INFO] Loading VigiLens model: {WEIGHTS}")

model = YOLO(WEIGHTS)

print("[INFO] VigiLens model loaded successfully.")

IGNORED = {
    name for name in model.names.values()
    if name.strip().startswith("---")
}

HIGH_RISK = {
    "hidden camera",
    "hidden-camera",
    "hidden_camera",
    "spy camera"
}


# ------------------------- DETECTION -------------------------

def run_detection(frame, conf):
    result = model.predict(
        frame,
        conf=conf,
        imgsz=320,
        verbose=False
    )[0]

    detections = []

    for box in result.boxes:
        name = model.names[int(box.cls[0])]

        if name in IGNORED:
            continue

        x1, y1, x2, y2 = [
            int(v) for v in box.xyxy[0]
        ]

        detections.append({
            "label": name,
            "confidence": round(float(box.conf[0]), 3),
            "box": [x1, y1, x2, y2],
            "high_risk": name.lower() in HIGH_RISK
        })

    annotated = frame.copy()

    for detection in detections:
        x1, y1, x2, y2 = detection["box"]

        color = (
            (0, 0, 255)
            if detection["high_risk"]
            else (0, 165, 255)
        )

        cv2.rectangle(
            annotated,
            (x1, y1),
            (x2, y2),
            color,
            2
        )

        label = (
            f'{detection["label"]} '
            f'{detection["confidence"]:.2f}'
        )

        cv2.putText(
            annotated,
            label,
            (x1, max(y1 - 8, 20)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            color,
            2
        )

    return annotated, detections


def risk_summary(detections):
    if not detections:
        return {
            "level": "clear",
            "message": (
                "No camera-like objects found. "
                "This does not prove the room is safe."
            )
        }

    if any(d["high_risk"] for d in detections):
        return {
            "level": "high",
            "message": (
                "Possible hidden camera detected. "
                "Inspect the highlighted area."
            )
        }

    return {
        "level": "medium",
        "message": (
            f"{len(detections)} camera-like object(s) found. "
            "Check whether they are expected."
        )
    }


# ------------------------- DASHBOARD -------------------------

@app.route("/")
def index():
    classes = [
        name for name in model.names.values()
        if name not in IGNORED
    ]

    return render_template(
        "index.html",
        classes=classes
    )


# ------------------------- IMAGE DETECTION -------------------------

@app.route("/detect", methods=["POST"])
def detect_image():
    file = request.files.get("image")

    if file is None or file.filename == "":
        return jsonify({
            "error": "Choose an image first."
        }), 400

    try:
        conf = float(request.form.get("conf", 0.20))
        conf = max(0.05, min(conf, 1.0))

    except (ValueError, TypeError):
        return jsonify({
            "error": "Invalid confidence value."
        }), 400

    try:
        data = np.frombuffer(file.read(), np.uint8)
        frame = cv2.imdecode(data, cv2.IMREAD_COLOR)

        if frame is None:
            return jsonify({
                "error": "Please use a valid JPG or PNG image."
            }), 400

        annotated, detections = run_detection(frame, conf)

        ok, buffer = cv2.imencode(".jpg", annotated)

        if not ok:
            return jsonify({
                "error": "Could not encode detection image."
            }), 500

        img_b64 = base64.b64encode(
            buffer.tobytes()
        ).decode("utf-8")

        return jsonify({
            "image": f"data:image/jpeg;base64,{img_b64}",
            "detections": detections,
            "summary": risk_summary(detections)
        })

    except Exception as error:
        print(f"[ERROR] Image detection failed: {error}")

        return jsonify({
            "error": "Image detection failed. Please try again."
        }), 500


# ------------------------- WEBCAM -------------------------

def webcam_frames(conf):
    # Local Windows webcam
    cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)

    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    try:
        if not cap.isOpened():
            print("[ERROR] Webcam could not be opened.")
            return

        while True:
            ok, frame = cap.read()

            if not ok:
                print("[ERROR] Could not read webcam frame.")
                break

            height, width = frame.shape[:2]

            if width > 640:
                scale = 640 / width

                frame = cv2.resize(
                    frame,
                    (640, int(height * scale))
                )

            annotated, detections = run_detection(
                frame,
                conf
            )

            ok, buffer = cv2.imencode(
                ".jpg",
                annotated,
                [cv2.IMWRITE_JPEG_QUALITY, 80]
            )

            if not ok:
                continue

            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n"
                + buffer.tobytes()
                + b"\r\n"
            )

    finally:
        cap.release()
        print("[INFO] Webcam released.")


@app.route("/video_feed")
def video_feed():
    try:
        conf = float(request.args.get("conf", 0.20))
        conf = max(0.05, min(conf, 1.0))

    except (ValueError, TypeError):
        conf = 0.20

    return Response(
        webcam_frames(conf),
        mimetype="multipart/x-mixed-replace; boundary=frame"
    )


# ------------------------- RUN -------------------------

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=False,
        threaded=True
    )
