# 收据自动分类 - 成品说明

本目录为 **Helios AI 助手 - 收据自动分类** 的可运行成品，对应 PRD 功能需求 FR-01、FR-02（收据自动分类 + 写入/预填清单）。

## 功能

- **上传**：支持点击或拖拽上传收据/发票图片，支持多张（批量）。
- **识别**：对每张图片进行 OCR 识别。**优先使用百度 OCR**（需启动本地代理并配置 Key），否则使用浏览器端 Tesseract.js；识别失败时回退到模拟数据。输出金额、日期、商户、品名等结构化字段。
- **费用类型推荐**：根据品名/商户关键词，从「业务语言 → Helios 费用类型」映射表中推荐费用类型，并带「推荐」标签。
- **确认/修改**：用户可修改任意识别字段和费用类型下拉框（业务语言 → Helios 科目）。
- **提交**：
  - **确认并提交**：模拟写入 Helios（实际可对接 Helios API），并展示预填数据。
  - **生成预填清单**：生成 Tab 分隔的文本，可复制到 Excel 或用于 Helios 批量导入。

## 如何运行

### 方式一：仅前端（Tesseract 或模拟数据）

用浏览器直接打开 `index.html`，或使用任意静态服务器打开。识别使用 Tesseract.js（需加载 CDN）或失败时使用模拟数据。

### 方式二：使用百度 OCR（推荐，识别更准）

本仓库已内置百度 OCR 密钥，可直接启动服务即可使用 OCR：

**Windows 一键启动：** 双击 `run.bat`，会自动打开浏览器并启动服务（Node 端口 3000）。

**或手动启动：**

```bash
# Node 后端（端口 3000）
node server.js

# 或 Python 后端（端口 5000）
pip install -r requirements.txt
python server_ocr.py
```

浏览器打开 **http://localhost:3000**（Node）或 **http://localhost:5000**（Python）。页面上会显示「当前识别：百度 OCR（已连接）」即表示 OCR 已启用；上传发票后会自动识别金额、日期、商户、品名等。

若需更换密钥，可设置环境变量 `BAIDU_API_KEY`、`BAIDU_SECRET_KEY`，或在 `server.js` / `server_ocr.py` 中修改。

## 文件说明

| 文件 | 说明 |
|------|------|
| `index.html` | 页面结构：上传区、识别结果卡片、预填清单展示 |
| `styles.css` | 样式 |
| `app.js` | 逻辑：上传、OCR（百度代理 / Tesseract / 模拟）、映射推荐、确认、导出预填清单 |
| `server.js` | 本地代理：获取百度 access_token、转发 `/api/ocr` 请求（需配置环境变量） |
| `baidu_ocr.py` | 百度 OCR 命令行示例：读图 → base64 → 通用文字识别，可直接运行验证 Key |
| `server_ocr.py` | Python 版本地服务：Flask 提供 `/api/ocr`，与 server.js 二选一，端口 5000 |
| `requirements.txt` | Python 依赖：requests, flask |

## 与 PRD 的对应关系

- **FR-01**：收据/发票上传、OCR 输出结构化字段、自动推荐费用类型（映射至 Helios）、用户可确认或修改 ✅
- **FR-02**：识别结果可写入 Helios 或生成预填清单供用户一步提交 ✅
- **FR-08**：使用「业务术语 ↔ Helios 费用类型」映射表，界面使用业务语言 ✅

## 生产环境接入说明

- **OCR**：已支持百度 OCR（通过 `server.js` 代理）与 Tesseract.js；未配置或失败时回退到 `mockOcrResult()`。生产环境可继续使用百度或替换为其他厂商接口。
- **Helios 写入**：在「确认并提交」处调用 Helios 单据创建/更新或批量导入 API，并将当前用户身份与 Helios 账号绑定后传参。
- **映射表**：当前映射表写在前端常量 `EXPENSE_TYPE_MAP`，生产环境建议从后端或配置中心读取，由财务/管理员维护。

---

*Helios AI 助手 · 收据自动分类*
