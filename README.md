<p align="center">
  <img src="docs/assets/shamela-mcp-icon.png" alt="شعار shamela-mcp" width="128" height="128">
</p>

# shamela-mcp — بحث ودراسة في المكتبة الشاملة ٤

**إضافة MCP** توصل المساعد إلى آلاف كتب المكتبة الشاملة المثبَّتة محلياً — قراءةً فقط وبدون خادم وسيط. العدد الدقيق للكتب والمؤلفين يخص جهازك وينمو شهرياً؛ أداة `shamela_health` تعطيك أرقام اللحظة.

- الإصدار **٢٫٠٫١** — **٢١ أداة** بحث وقراءة وتوثيق
- **التوافق:** OpenCode + OpenClaw (WSL2 أو Windows) + DSH + Claude Desktop + أي عميل MCP

## 🧭 هوية المشروع

**امتدادٌ مُعلن لا منافسٌ** لـ [alhoqbani/shamela-mcp](https://github.com/alhoqbani/shamela-mcp) — الشكر كله له. نحمل كامل كوده ومزامنته مع المنبع، ونضيف فوقه طبقة **agents**: مهارة الباحث المدمجة، وأداة `shamela_skill`، وتوثيقاً محمولاً لكل البيئات — مع توافقٍ كاملٍ مع الشاملة 4 وClaude Desktop. تفاصيل نقطة المزامنة وكل اختلاف عن المنبع موثّقة في [UPSTREAM.md](UPSTREAM.md).

## ✨ القدرات

- بحث في نصوص آلاف الكتب (متن + حواشي + تعليقات) مع بحث صرفي وبدائل
- تصفية النطاق: كتب، مؤلفون، تصنيفات، فترات هجرية
- قراءة صفحات وأبواب وفهارس كاملة
- قرآن كريم (بحث + آيات بالرسم الإملائي والعثماني) + ربط بالتفاسير
- تخريج أحاديث وربطها بمصادرها عبر فهارس الشاملة
- صياغة إحالات جاهزة للنشر بنمط الشاملة
- أدوات جديدة: `shamela_verify_quote` (تحقق من نص منقول)، `shamela_scan_consensus` (مسح الإجماع/الخلاف)، `shamela_research_scope` (تغطية المذاهب)، `shamela_suggest_download` (إرشاد الكتب)

## 🚀 التركيب

### OpenCode

أضف `shamela` إلى `opencode.json` في جذر مشروعك (أو إعداد OpenCode العام)، ثم أعد فتح الجلسة. استبدل المسار بمسار `dist/index.js` الفعلي:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "shamela": {
      "type": "local",
      "command": ["node", "/absolute/path/to/shamela-mcp/dist/index.js"],
      "enabled": true
    }
  }
}
```

### OpenClaw (WSL2 أو Windows)

```bash
git clone https://github.com/SMSMy/shamela-mcp.git
cd shamela-mcp
npm install && npm run build

openclaw mcp set shamela '{
  "command": "node",
  "args": ["'$(pwd)'/dist/index.js"],
  "cwd": "'$(pwd)'"
}'

openclaw mcp reload
```

### DSH (DeepSeek Harness)

أضف صفاً إلى ملف الـ preset النشط (`~/.dsh/.agent-presets/<preset>/agent.cordis.yml`):

```yaml
- id: mcp-shamela
  name: '@deepseek-ai/dsh-mcp-client'
  config:
    serverName: shamela
    transport: stdio
    command: node
    args: ['<مسار المشروع>/dist/index.js']
```

ثم أعد تشغيل المضيف أو افتح جلسة جديدة (الجلسات الحية تبقى على الجيل القديم). مهارة `shamela-researcher` (انظر أدناه) تُحمَّل عبر أداة `skill`.

### Claude Desktop

ثبّت ملف `shamela-mcp-<الإصدار>.mcpb` من صفحة الإصدارات (Releases).

### المتغيرات البيئية (اختيارية)

| المتغير | الوصف |
|---|---|
| `SHAMELA_INSTALL_ROOT` | مسار مجلد الشاملة ٤ (يحتوي `database/` و`app/`) — **اختياري**: الإضافة تكتشف المسار تلقائياً (سجل النظام على ويندوز + المسارات الشائعة) |
| `SHAMELA_JRE` | مسار Java — **اختياري**: تُستخدم جافا المرفقة مع الشاملة تلقائياً. في WSL2 اضبطه على جافا لينكس (مثل `/usr/bin/java`) |

> ⚠️ الشرط: الشاملة ٤ مثبّتة على جهازك مع كتاب منزَّل واحد على الأقل.

### الأوضاع والرايات الاختيارية

الوضع الافتراضي `full` يعرض الأدوات الـ21 موحَّدة، مع سطرَي تعليمات تهيئة فقط. الخيارات التالية اختيارية للمتقدمين:

| الخيار | المتغير البيئي | الأثر |
|---|---|---|
| `--mode=compact` | `SHAMELA_MODE=compact` | وضع Lazy مختصر يعرض أداتين فقط (`shamela_describe` و`shamela_call`) للعملاء الذين لا يدعمون التحميل عند الطلب، مع دعم الأسماء القديمة كـ aliases عبر `shamela_call`. |
| `--no-instructions` | `SHAMELA_NO_INSTRUCTIONS=1` | يحذف `initialize.instructions` كليًّا من رد التهيئة. |
| `--lazy` / `--no-warmup` / `--warmup` | `SHAMELA_WARMUP=0` أو `1` | يؤجّل تشغيل JVM وفهارس البحث حتى أول استدعاء أداة (الافتراضي `1` / إحماء استباقي بعد المصافحة). |
| `--idle-timeout <ms>` | `SHAMELA_IDLE_TIMEOUT_MS` | يغلق عملية Java بعد خمولها بالمللي ثانية ويعيد تشغيلها تلقائيًّا عند الطلب التالي (الافتراضي `900000` = 15 دقيقة؛ `0` يُعطّله). |
| — | `SHAMELA_JVM_ARGS` | رايات JVM إضافية مفصولة بمسافات تُمرَّر قبل `-cp` (مثل `-Xmx256m -XX:+UseSerialGC`). |
| — | `SHAMELA_QUERY_LOG=1` أو `SHAMELA_LOG_QUERIES=1` | تسجيل اختياري محلي للاستعلامات فقط (معطَّل افتراضيًّا) في `~/.shamela-mcp/queries.jsonl` أو المسار المحدد بـ `SHAMELA_QUERY_LOG_PATH`؛ بلا أي إرسال للشبكة وبلا تسجيل لنصوص الصفحات. |

### الترحيل من v1.x إلى v2.0.0

وحّد الإصدار `v2.0.0` سطح الأدوات من 35 أداة إلى **21 أداة موحَّدة** (ثماني أدوات دمجت 21 اسمًا قديمًا). في وضع `full` الافتراضي لا تظهر الأسماء القديمة ولا تُستدعى؛ أما في `--mode=compact` فيقبل `shamela_call` (و`shamela_describe`) الأسماء القديمة كـ aliases تحوِّلها إلى الأداة الموحَّدة ومعاملها الصحيح:

| الأداة الموحَّدة | الأسماء القديمة المدموجة (21) | المعامل الجديد |
|---|---|---|
| `shamela_search` | `shamela_search_pages`، `shamela_search_phrase`، `shamela_search_exact`، `shamela_search_boolean` | `mode="pages"` أو `"phrase"` أو `"near"` أو `"exact"` أو `"boolean"` |
| `shamela_read` | `shamela_get_page`، `shamela_get_pages_range`، `shamela_get_book_section`، `shamela_get_page_services` | `book_id`+`page_id` أو `start_page_id`+`count` أو `title_id` أو `include_services=true` |
| `shamela_find` | `shamela_resolve`، `shamela_search_books`، `shamela_search_authors` | `target="all"` أو `"books"` أو `"authors"` |
| `shamela_list_books` | `shamela_list_downloaded_books`، `shamela_books_by_period` | بلا قيود أو قيود زمنية |
| `shamela_get_book` | `shamela_get_book_parts` | `include_parts=true` |
| `shamela_quran` | `shamela_search_quran`، `shamela_get_aya` | `query` أو `aya_id` أو `surah`+`aya` |
| `shamela_tafsir` | `shamela_get_tafseer_texts`، `shamela_list_tafsirs_for_aya`، `shamela_get_tafseer_of_aya` | `mode="texts"` أو `"coverage"` أو `"curated"` |
| `shamela_hadith` | `shamela_search_hadith`، `shamela_get_books_for_hadith` | `query` أو `hadith_key` |

## 📚 توثيق للمساعد (الأجنت) والمطوّر

- **[AGENTS.md](AGENTS.md)** — تعليمات الاستخدام الإلزامية، محمولة لكل البيئات (اقرأها قبل أول بحث)
- **[skills/shamela-researcher/](skills/shamela-researcher/SKILL.md)** — مهارة قواعد البحث التفصيلية (تضييق/توسيع، صفر النتائج، النسبة والأمانة، دليل الأدوات الـ21)
- **[CLAUDE.md](CLAUDE.md)** — دليل المطوّر/الصيانة (بناء، اختبار، حماية main، الإصدار)

## ✅ جرّب

> «ابحث في المكتبة الشاملة عن «الكلام» وأخبرني في أي الكتب وردت ومع من.»

إذا ظهر اسم الكتاب والمؤلف ورقم الصفحة ومقتطف — تعمل.

## 🔧 ملاحظات البناء (WSL2)

تحت WSL2 مع `javac.exe` من ويندوز، سكربت البناء يحوّل الـ classpath تلقائياً لمسارات Windows:

```bash
SHAMELA_INSTALL_ROOT=/mnt/d/shamela4 npm run build
```

## 🧭 لماذا مهارة الباحث؟ (بغير لغة المطوّرين)

المساعد الذكي إن تُرك بلا منهج يبحث عشوائياً وقد يجزم بما لا يثبت. مهارة `shamela-researcher` المدمجة تفرض عليه منهجاً مرحلياً قابلاً للتدقيق:

- **يبحث على مراحل**: يحدد السؤال ← يضيّق النطاق ← يبحث ← يقرأ الشاهد كاملاً ← يصوغ العزو.
- **يعرض حدود نتيجته**: كم كتاباً فُحص، وماذا لم يُفحص أو لم يُنزَّل — فلا يتحول بحثٌ محدود إلى حكمٍ قطعي («لا تجزم»).
- **يعطي عزواً قابلاً للمراجعة**: الكتاب والمؤلف والصفحة المطبوعة، مع تمييز المتن عن حاشية المحقق.

وهي متاحة بطريقتين: ملفات في [skills/](skills/shamela-researcher/SKILL.md)، أو من داخل أي محادثة عبر أداة `shamela_skill` (مضمّنة في الحزمة منذ v1.4.0).

## 🔒 الأمان والخصوصية

- **قراءة فقط**: الإضافة تقرأ ملفات الشاملة من جهازك ولا تكتب فيها شيئاً.
- **بلا شبكة**: لا تُرسل نصوص كتبك أو فهارسك إلى أي خادم؛ السيرفر يعمل محلياً بالكامل، ولا يفتح إلا الروابط التي تنقرها أنت بنفسك.
- **بلا أحكام من عندها**: نتيجة البحث أدلة ونصوص وعزو، وليست فتوى ولا حكماً نهائياً.
- **تحقق من التنزيل**: كل إصدار ينشر بصمة SHA-256 لحزمته، فتقارن ما حمّلته بما نُشر.

## 📦 الترخيص

MIT — [راجع LICENSE](LICENSE). الإضافة تقرأ بيانات الشاملة قراءةً فقط ولا تعدّل شيئًا.
