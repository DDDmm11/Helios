# 收据识别 - 使用百度 OCR 的 Python 后端（与 server.js 二选一）
# 依赖: pip install requests flask
# 启动: python server_ocr.py  或设置环境变量覆盖下方密钥

import base64
import os
import urllib.parse
import requests
from flask import Flask, request, jsonify, send_from_directory

# 百度 OCR 密钥（生产环境建议改用环境变量）
API_KEY = "Bn6dYwr2XVsyYJFrtE47vA6Q"
SECRET_KEY = "5SdieFxo75MuQ8rMhuORS3h4zw462HOi"

app = Flask(__name__, static_folder=".", static_url_path="")

_token_cache = {"token": "", "expires_at": 0}


def get_access_token(api_key: str, secret_key: str) -> str:
    url = "https://aip.baidubce.com/oauth/2.0/token"
    params = {
        "grant_type": "client_credentials",
        "client_id": api_key,
        "client_secret": secret_key,
    }
    resp = requests.post(url, params=params, timeout=10)
    resp.raise_for_status()
    data = resp.json()
    if "error" in data:
        raise RuntimeError(data.get("error_description", data.get("error", "未知错误")))
    return data["access_token"]


def get_token_cached():
    api_key = os.environ.get("BAIDU_API_KEY") or API_KEY
    secret_key = os.environ.get("BAIDU_SECRET_KEY") or SECRET_KEY
    if not api_key or not secret_key:
        raise ValueError("未配置 BAIDU_API_KEY 或 BAIDU_SECRET_KEY（或代码中的 API_KEY, SECRET_KEY）")
    import time
    now = time.time()
    if _token_cache["token"] and _token_cache["expires_at"] > now:
        return _token_cache["token"]
    token = get_access_token(api_key, secret_key)
    _token_cache["token"] = token
    _token_cache["expires_at"] = now + 2592000 - 3600
    return token


def ocr_general_basic(access_token: str, image_base64: str) -> dict:
    # 使用高精度版接口，更适合收据/发票印刷体（准确率更高）
    url = "https://aip.baidubce.com/rest/2.0/ocr/v1/accurate_basic"
    params = {"access_token": access_token}
    headers = {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"}
    payload = "image=" + urllib.parse.quote_plus(image_base64)
    resp = requests.post(url, params=params, headers=headers, data=payload.encode("utf-8"), timeout=30)
    resp.encoding = "utf-8"
    resp.raise_for_status()
    return resp.json()


def ocr_result_to_text(ocr_result: dict) -> str:
    if ocr_result.get("error_code"):
        raise RuntimeError(ocr_result.get("error_msg", "OCR 错误"))
    words = [item.get("words", "") for item in ocr_result.get("words_result", [])]
    return "\n".join(words)


def ocr_result_to_json(ocr_result: dict) -> dict:
    """将百度 OCR 识别结果转为结构化 JSON，供前端接收并显示。"""
    if ocr_result.get("error_code"):
        return {
            "success": False,
            "error_code": ocr_result.get("error_code"),
            "error_msg": ocr_result.get("error_msg", "OCR 错误"),
            "text": "",
            "full_text": "",
            "lines": [],
            "words_result": [],
        }
    words_result = ocr_result.get("words_result", [])
    lines = [item.get("words", "") for item in words_result]
    full_text = "\n".join(lines)
    return {
        "success": True,
        "text": full_text,
        "full_text": full_text,
        "lines": lines,
        "words_result": words_result,
    }


@app.route("/api/ocr", methods=["POST", "OPTIONS"])
def api_ocr():
    if request.method == "OPTIONS":
        return "", 204, {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type"}
    headers = {"Access-Control-Allow-Origin": "*"}
    try:
        data = request.get_json(force=True, silent=True) or {}
        image_base64 = data.get("image")
        if not image_base64:
            return jsonify({"error": "缺少 image 字段（base64）"}), 400, headers
        # 去掉可能存在的 data:image/xxx;base64, 前缀
        if "," in image_base64 and image_base64.startswith("data:"):
            image_base64 = image_base64.split(",", 1)[1]
        # 百度接口图片约 4MB 限制，base64 约 5.3MB 会超
        if len(image_base64) > 7 * 1024 * 1024:
            return jsonify({"error": "图片过大，请压缩或裁剪后重试（建议不超过 4MB）"}), 400, headers
        token = get_token_cached()
        result = ocr_general_basic(token, image_base64)
        json_result = ocr_result_to_json(result)
        return jsonify(json_result), 200, headers
    except (ValueError, RuntimeError) as e:
        return jsonify({"error": str(e)}), 500, headers
    except Exception as e:
        return jsonify({"error": str(e)}), 500, headers


@app.route("/")
def index():
    return send_from_directory(".", "index.html")


@app.route("/<path:path>")
def static_file(path):
    return send_from_directory(".", path)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    has_key = (
        (os.environ.get("BAIDU_API_KEY") and os.environ.get("BAIDU_SECRET_KEY"))
        or (API_KEY and SECRET_KEY)
    )
    print("收据识别服务 (Python): http://localhost:%s" % port)
    if not has_key:
        print("提示: 未设置 BAIDU_API_KEY / BAIDU_SECRET_KEY，/api/ocr 将报错，前端会回退到 Tesseract。")
    else:
        if os.environ.get("BAIDU_API_KEY") and os.environ.get("BAIDU_SECRET_KEY"):
            print("已配置百度 OCR（环境变量），识别将优先使用百度接口。")
        else:
            print("已配置百度 OCR（代码内默认密钥），识别将优先使用百度接口。")
    app.run(host="0.0.0.0", port=port, debug=False)
