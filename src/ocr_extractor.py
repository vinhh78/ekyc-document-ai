import re
from paddleocr import PaddleOCR

class DocumentExtractor:
    def __init__(self):
        self.ocr = PaddleOCR(use_angle_cls=True, lang="vi", show_log=False)

    def extract(self, aligned_card_img):
        result = self.ocr.ocr(aligned_card_img, cls=True)
        raw_lines = []
        confidences = []

        if result and result[0]:
            for line in result[0]:
                text = line[1][0].strip()
                conf = float(line[1][1])
                if text and conf > 0.55:
                    raw_lines.append(text)
                    confidences.append(conf)

        avg_conf = round(sum(confidences) / len(confidences), 4) if confidences else 0.0
        parsed_data = self._parse_fields(raw_lines)
        parsed_data["ocr_confidence"] = avg_conf
        return parsed_data, raw_lines

    def _parse_fields(self, lines):
        data = {
            "id_number": "Not detected",
            "dob": "Not detected",
            "full_name": "Not detected"
        }

        name_triggers = ["ho va ten", "họ và tên", "full name", "sinh vien", "sinh viên"]

        for idx, line in enumerate(lines):
            id_match = re.search(r"\b\d{8,12}\b", line)
            if id_match and data["id_number"] == "Not detected":
                data["id_number"] = id_match.group(0)

            dob_match = re.search(r"\b\d{2}[/-]\d{2}[/-]\d{4}\b", line)
            if dob_match and data["dob"] == "Not detected":
                data["dob"] = dob_match.group(0)

            lower_line = line.lower()
            if any(k in lower_line for k in name_triggers) and data["full_name"] == "Not detected":
                clean_name = re.sub(
                    r"(?i)(họ và tên|ho va ten|full name|sinh viên|sinh vien)[:\s]*",
                    "",
                    line
                ).strip()
                if len(clean_name) > 2:
                    data["full_name"] = clean_name.upper()
                elif idx + 1 < len(lines):
                    data["full_name"] = lines[idx + 1].upper()

        return data