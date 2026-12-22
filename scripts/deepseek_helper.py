#!/usr/bin/env python3
"""Zero-dependency DeepSeek API helper for collaborative development.

Reads DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL, and DEEPSEEK_MODEL from the project
.env file (or OS environment variables) without ever printing the API key.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path


def load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def call_deepseek(
    prompt: str,
    system: str = "You are a senior software engineer assisting with modular implementation.",
    model: str | None = None,
    temperature: float = 0.2,
    max_tokens: int | None = None,
    timeout: int = 180,
) -> dict:
    project_root = Path(__file__).resolve().parent.parent
    load_dotenv(project_root / ".env")

    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key or "请在这里填入" in api_key or "your-deepseek-api-key" in api_key:
        raise RuntimeError(
            "DEEPSEEK_API_KEY is not configured. Please fill it in .env."
        )

    base_url = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/")
    chosen_model = model or os.environ.get("DEEPSEEK_MODEL", "deepseek-chat").strip() or "deepseek-chat"

    if base_url.endswith("/chat/completions"):
        url = base_url
    else:
        url = f"{base_url}/chat/completions"

    payload: dict = {
        "model": chosen_model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        "stream": False,
    }
    if chosen_model != "deepseek-reasoner":
        payload["temperature"] = temperature
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens

    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body)
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"DeepSeek API HTTP {e.code}: {err_body}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"Network error calling DeepSeek API: {e.reason}") from e


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Call DeepSeek API for dev assistance")
    parser.add_argument("--ping", action="store_true", help="Run a lightweight connectivity check")
    parser.add_argument("--prompt", type=str, help="User prompt text")
    parser.add_argument("--prompt-file", type=Path, help="Read user prompt from file")
    parser.add_argument("--system", type=str, default="You are a senior software engineer.", help="System prompt")
    parser.add_argument("--model", type=str, default=None, help="Override DEEPSEEK_MODEL")
    parser.add_argument("--temperature", type=float, default=0.2, help="Sampling temperature")
    parser.add_argument("--max-tokens", type=int, default=None, help="Optional max_tokens")
    parser.add_argument("--out", type=Path, default=None, help="Write response content to file")
    args = parser.parse_args()

    if args.ping:
        result = call_deepseek(
            prompt="Reply with exactly: OK",
            system="You are a connectivity test endpoint.",
            model=args.model,
            max_tokens=16,
            timeout=30,
        )
        content = result["choices"][0]["message"].get("content", "").strip()
        used_model = result.get("model", args.model or "unknown")
        print(f"DeepSeek API OK (model={used_model}, reply={content})")
        return 0

    prompt = args.prompt
    if args.prompt_file:
        prompt = args.prompt_file.read_text(encoding="utf-8")
    if not prompt:
        parser.error("Provide --ping, --prompt, or --prompt-file")

    result = call_deepseek(
        prompt=prompt,
        system=args.system,
        model=args.model,
        temperature=args.temperature,
        max_tokens=args.max_tokens,
    )
    content = result["choices"][0]["message"].get("content", "")
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(content, encoding="utf-8")
        print(f"Wrote output to {args.out}")
    else:
        print(content)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
