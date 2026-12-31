import re

EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_PATTERN = re.compile(r"(?:\+91[\-\s]?)?[6-9]\d{9}\b")
PAN_PATTERN = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")
AADHAAR_PATTERN = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")


def mask_pii(text: str) -> str:
    """Masks common PII before sending text to an external LLM."""
    if not text:
        return text
    text = EMAIL_PATTERN.sub("[REDACTED_EMAIL]", text)
    text = PAN_PATTERN.sub("[REDACTED_PAN]", text)
    text = AADHAAR_PATTERN.sub("[REDACTED_AADHAAR]", text)
    text = PHONE_PATTERN.sub("[REDACTED_PHONE]", text)
    return text