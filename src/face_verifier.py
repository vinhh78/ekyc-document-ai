import base64
import time
import cv2
import numpy as np
from insightface.app import FaceAnalysis

class FaceVerifier:
    def __init__(self, threshold=0.45):
        self.threshold = threshold
        self.app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
        self.app.prepare(ctx_id=0, det_size=(640, 640))

    def get_embedding(self, image):
        faces = self.app.get(image)
        if not faces:
            return None, None
        largest_face = max(
            faces,
            key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])
        )
        return largest_face.normed_embedding, largest_face.bbox.astype(int)

    def check_liveness_pose(self, image, challenge="center"):
        """Check head yaw from 5-point facial landmarks for active liveness."""
        faces = self.app.get(image)
        if not faces:
            return {
                "face_detected": False,
                "passed": False,
                "yaw_ratio": 0.0,
                "message": "Không phát hiện khuôn mặt",
            }

        face = max(
            faces,
            key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])
        )
        kps = face.kps  # [left_eye, right_eye, nose, left_mouth, right_mouth]
        eye_mid_x = float(kps[0][0] + kps[1][0]) / 2.0
        eye_dist = float(abs(kps[1][0] - kps[0][0]))
        yaw_ratio = float(kps[2][0] - eye_mid_x) / max(eye_dist, 1.0)

        if challenge == "turn_left":
            passed = yaw_ratio <= -0.18
            msg = "Đạt: đã quay trái" if passed else "Hãy quay nhẹ đầu sang trái"
        elif challenge == "turn_right":
            passed = yaw_ratio >= 0.18
            msg = "Đạt: đã quay phải" if passed else "Hãy quay nhẹ đầu sang phải"
        else:
            passed = abs(yaw_ratio) <= 0.14
            msg = "Đạt: đang nhìn thẳng" if passed else "Hãy nhìn thẳng vào camera"

        return {
            "face_detected": True,
            "passed": passed,
            "yaw_ratio": round(yaw_ratio, 3),
            "message": msg,
        }

    def draw_face_box(self, image, bbox, color):
        annotated = image.copy()
        x1, y1, x2, y2 = bbox
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)
        _, buffer = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
        b64_str = base64.b64encode(buffer).decode("utf-8")
        return f"data:image/jpeg;base64,{b64_str}"

    def verify(self, card_img, selfie_img):
        t0 = time.perf_counter()
        emb1, bbox1 = self.get_embedding(card_img)
        emb2, bbox2 = self.get_embedding(selfie_img)
        latency_ms = (time.perf_counter() - t0) * 1000

        if emb1 is None or emb2 is None:
            return {
                "matched": False,
                "similarity": 0.0,
                "threshold": self.threshold,
                "latency_ms": round(latency_ms, 2),
                "annotated_card": None,
                "annotated_selfie": None,
                "error": "Face not detected in one or both images"
            }

        similarity = float(np.dot(emb1, emb2))
        is_matched = similarity >= self.threshold
        box_color = (16, 185, 129) if is_matched else (68, 68, 239)

        card_boxed_b64 = self.draw_face_box(card_img, bbox1, box_color)
        selfie_boxed_b64 = self.draw_face_box(selfie_img, bbox2, box_color)

        return {
            "matched": is_matched,
            "similarity": round(similarity, 4),
            "threshold": self.threshold,
            "latency_ms": round(latency_ms, 2),
            "annotated_card": card_boxed_b64,
            "annotated_selfie": selfie_boxed_b64,
            "selfie_embedding": emb2,
            "error": None
        }