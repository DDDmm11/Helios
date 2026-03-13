# 百度 OCR 接入 - 命令行脚本与本地 API 服务
# 依赖: pip install requests flask

import base64
import json
import os
import sys
import urllib.parse
import requests

# 百度 OCR 密钥（生产环境建议改用环境变量 BAIDU_API_KEY / BAIDU_SECRET_KEY）
# API_KEY = "Bn6dYwr2XVsyYJFrtE47vA6Q"
# SECRET_KEY = "5SdieFxo75MuQ8rMhuORS3h4zw462HOi"
API_KEY  = "Bn6dYwr2XVsyYJFrtE47vA6Q"
SECRET_KEY = "5SdieFxo75MuQ8rMhuORS3h4zw462HOi"


def get_access_token(api_key: str, secret_key: str) -> str:
    """获取百度 access_token（client_credentials）"""
    # url = "https://aip.baidubce.com/oauth/2.0/token"
    url="https://aip.baidubce.com/oauth/2.0/token"

    params = {
        "grant_type": "client_credentials",
        "client_id": api_key,
        "client_secret": secret_key,
    }
    resp = requests.post(url, params=params)
    resp.raise_for_status()
    data = resp.json()
    if "error" in data:
        raise RuntimeError(data.get("error_description", data.get("error", "未知错误")))
    return data["access_token"]


def get_file_content_as_base64(path: str, urlencoded: bool = False) -> str:
    """
    获取文件 base64 编码
    :param path: 文件路径
    :param urlencoded: 是否对结果进行 urlencoded（百度 OCR 用 form 时一般不需要）
    :return: base64 编码
    """
    with open(path, "rb") as f:
        content = base64.b64encode(f.read()).decode("utf-8")
        if urlencoded:
            content = urllib.parse.quote_plus(content)
    return content


def ocr_general_basic(access_token: str, image_base64: str) -> dict:
    """
    调用百度通用文字识别（标准版）
    :param access_token: 从 get_access_token 获取
    :param image_base64: 图片 base64 字符串（不含 data:image/xxx;base64, 前缀）
    :return: 百度 API 返回的 json
    """
    # url = "https://aip.baidubce.com/rest/2.0/ocr/v1/general_basic"
    url = "https://aip.baidubce.com/rest/2.0/ocr/v1/accurate"
    params = {"access_token": access_token}
    headers = {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
    }
    # 表单格式：image=base64 字符串
    payload = "image=" + urllib.parse.quote_plus(image_base64)
    resp = requests.post(url, params=params, headers=headers, data=payload.encode("utf-8"))
    resp.encoding = "utf-8"
    resp.raise_for_status()
    return resp.json()


def ocr_result_to_text(ocr_result: dict) -> str:
    """将 general_basic 返回的 words_result 拼成整段文本"""
    if ocr_result.get("error_code"):
        raise RuntimeError(ocr_result.get("error_msg", "OCR 错误"))
    words = [item.get("words", "") for item in ocr_result.get("words_result", [])]
    return "\n".join(words)


def ocr_result_to_json(ocr_result: dict) -> dict:
    """
    将百度 OCR 识别结果转为结构化 JSON。
    :param ocr_result: general_basic 返回的原始结果
    :return: 包含 full_text、lines、words_result 的字典
    """
    if ocr_result.get("error_code"):
        return {
            "success": False,
            "error_code": ocr_result.get("error_code"),
            "error_msg": ocr_result.get("error_msg", "OCR 错误"),
            "full_text": "",
            "lines": [],
            "words_result": [],
        }
    words_result = ocr_result.get("words_result", [])
    lines = [item.get("words", "") for item in words_result]
    full_text = "\n".join(lines)
    return {
        "success": True,
        "full_text": full_text,
        "lines": lines,
        "words_result": words_result,
    }


def main():
    api_key = os.environ.get("BAIDU_API_KEY") or API_KEY
    secret_key = os.environ.get("BAIDU_SECRET_KEY") or SECRET_KEY
    if not api_key or not secret_key:
        print("请设置环境变量: BAIDU_API_KEY, BAIDU_SECRET_KEY 或在代码中填写 API_KEY, SECRET_KEY")
        return

    # 图片路径：命令行参数 > 环境变量 OCR_IMAGE > 默认 receipt.png
    if len(sys.argv) >= 2:
        image_path = sys.argv[1]
    else:
        image_path = os.environ.get("OCR_IMAGE", "receipt.png")

    if not os.path.isfile(image_path):
        print(f"图片不存在: {image_path}")
        print("用法: python baidu_ocr.py <图片路径>")
        print("  或设置环境变量 OCR_IMAGE=你的图片路径")
        return

    token = get_access_token(api_key, secret_key)
    image_base64 = get_file_content_as_base64(image_path)
    result = ocr_general_basic(token, image_base64)

    # 将识别结果转为结构化 JSON 并输出
    json_result = ocr_result_to_json(result)
    print("========== 识别结果（JSON） ==========")
    print(json.dumps(json_result, ensure_ascii=False, indent=2))

    if not json_result.get("success"):
        return

    # 可选：同时打印原始 API 返回（调试用）
    if os.environ.get("OCR_DEBUG"):
        print("\n========== OCR 原始 API 返回 ==========")
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
