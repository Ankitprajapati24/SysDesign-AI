from groq import Groq
from backend.app.core.config import settings


def call_groq(prompt: str) -> str:
    if not settings.GROQ_API_KEY:
        raise Exception("Groq API key not configured")
    try:
        client = Groq(api_key=settings.GROQ_API_KEY, timeout=120)
        chat_completion = client.chat.completions.create(
            messages=[{"role": "user", "content": prompt}],
            # Configurable because Groq retires models (llama-3.3-70b-versatile
            # was removed and silently broke the fallback).
            model=settings.GROQ_MODEL,
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        return chat_completion.choices[0].message.content
    except Exception as e:
        raise Exception(f"Groq API error: {str(e)}")
