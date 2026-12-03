import warnings
warnings.filterwarnings("ignore", category=FutureWarning)

import random
import threading
import logging
import google.generativeai as genai
from backend.app.core.config import settings

logger = logging.getLogger("designdoc")

GENERATION_CONFIG = {"response_mime_type": "application/json", "temperature": 0.2}


def get_api_keys() -> list[str]:
    if not settings.GEMINI_API_KEY:
        return []
    return [k.strip() for k in settings.GEMINI_API_KEY.split(",") if k.strip()]


_keys = get_api_keys()
model = genai.GenerativeModel(settings.GEMINI_MODEL, generation_config=GENERATION_CONFIG)

# google-generativeai only supports a process-global API key. With a single key
# we configure it once and requests run fully in parallel. Rotating between
# several keys requires re-configuring the global, so only then do we take a
# lock (which serialises Gemini calls).
_rotate_lock = threading.Lock() if len(_keys) > 1 else None
if len(_keys) == 1:
    genai.configure(api_key=_keys[0])


def _generate(prompt: str) -> str:
    response = model.generate_content(prompt, request_options={"timeout": 120})
    return response.text


def call_gemini(prompt: str) -> str:
    if not _keys:
        raise Exception("Gemini API key not configured")

    if _rotate_lock is None:
        return _generate(prompt)

    keys_to_try = list(_keys)
    random.shuffle(keys_to_try)
    last_error = None
    for key in keys_to_try:
        try:
            with _rotate_lock:
                genai.configure(api_key=key)
                return _generate(prompt)
        except Exception as e:
            last_error = e
            masked_key = f"...{key[-5:]}" if len(key) > 5 else "short_key"
            logger.warning(f"Gemini API request failed using key ({masked_key}): {str(e)}. Trying next key...")
    raise Exception(f"All configured Gemini API keys failed. Last error: {str(last_error)}")
