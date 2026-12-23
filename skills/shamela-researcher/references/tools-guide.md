# دليل الأدوات (shamela-researcher) — v2.0.0

الدليل الكامل لأدوات المكتبة الشاملة الـ21 — بادئة الأسماء حسب مضيفك (OpenClaw/OpenCode/Claude Desktop: `shamela_*`، DSH: `mcp__shamela__shamela_*`).
(وُحِّدت أوضاع البحث والقراءة والفهارس والقرآن والتفسير والحديث في ثماني أدوات بلا تداخل: `shamela_search`، `shamela_read`، `shamela_find`، `shamela_list_books`، `shamela_get_book`، `shamela_quran`، `shamela_tafsir`، `shamela_hadith`.)

## أدوات البحث

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 1 | shamela_search | البحث الموحَّد في نصوص الكتب بمعامل mode: pages (العام) / phrase (العبارة) / near (التقارب) / exact (التشكيل والهمزات والأرقام) / boolean (و/أو/دون) |
| 2 | shamela_search_titles | بحث في عناوين الفصول والأبواب |
| 3 | shamela_find | البحث الموحَّد في الفهارس بمعامل target: all (تعيين اسم عربي جزئي إلى معرّف بدرجة ثقة) / books (فهرس الكتب كاملاً) / authors (فهرس المؤلفين كاملاً) |
| 4 | shamela_root_stats | انتشار جذر عربي في المكتبة بتوزيع (تصنيف/قرن/كتاب/مؤلف) |

## أدوات القراءة

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 5 | shamela_read | القراءة الموحَّدة: صفحة (page_id) أو بالرقم المطبوع (printed_page + part عند تعدد الأجزاء، ويُصرَّح بكل المطابقات إن تعددت) مع body_part وaround_phrase وinclude_services؛ أو نطاق متتابع (start_page_id + count)؛ أو باب كامل (title_id)؛ أو دفعة حتى ٨ صفحات غير متتابعة عبر pages |
| 6 | shamela_get_toc | فهرس كتاب (شجرة بأعماق أو سلسلة أبواب تحتوي صفحة) |
| 7 | shamela_get_book | بيانات كتاب كاملة (مؤلف، تصنيف، نوع، سنة، حالة التنزيل والمحتوى)؛ وبـ include_parts=true أجزاء الكتاب وعدد صفحات كل جزء |

## أدوات المعلومات

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 8 | shamela_get_author | بيانات مؤلف وقائمة كتبه وحال تنزيلها |
| 9 | shamela_list_categories | جميع التصنيفات مع عدد الكتب والمنزَّل منها في كل تصنيف |
| 10 | shamela_list_books | قائمة الكتب الموحَّدة: بلا قيد زمني تعرض المنزَّلة وتوزيعها على التصنيفات؛ وبقيد زمني (composed_from/to أو died_from/to) تصفي الفهرس كاملًا (وbook_date ليست سنة التأليف) |
| 11 | shamela_suggest_download | حال كتاب في الفهرس الكامل: منزَّل / متاح للتنزيل / بلا إتاحة |

## أدوات القرآن والتفسير والحديث

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 12 | shamela_quran | القرآن الموحَّد: query للبحث، أو aya_id / (surah + aya) لجلب آية بالرسمين الإملائي والعثماني، أو aya_from/aya_to لمدى قصير (حتى ١٠ آيات) |
| 13 | shamela_tafsir | التفسير الموحَّد بمعامل mode: texts (الافتراضي: نصوص التفاسير المعزوَّة) / coverage (تغطية التفاسير المنزَّلة لكل كتاب بحالة صريحة) / curated (فهرس الشاملة المنتقى وحده) |
| 14 | shamela_hadith | الحديث الموحَّد: query للبحث عن حديث بنصه مع التخريج، أو hadith_key لجلب الكتب التي ترويه |

## أدوات البحث العلمي

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 15 | shamela_verify_quote | تحقق من نص منقول: أفي موضعه بحروفه أم بفروق أم غير موجود، متن أم حاشية |
| 16 | shamela_scan_consensus | مسح صيغ الإجماع والخلاف حول مسألة بالتقارب — بلا حكم جاهز |
| 17 | shamela_research_scope | إيصال تغطية المذاهب الأربعة لمصطلح: وجد/سكوت/لا يُدرى — لضبط دعاوى السكوت |

## أدوات الإخراج والتشخيص

| # | الأداة | الوظيفة |
| --- | --- | --- |
| 18 | shamela_get_citation | إحالة بثلاثة أنماط: الشاملة (الافتراضي) / مختصر / موسع |
| 19 | shamela_health | فحص ذاتي: نسخة الخادم، عدد الكتب، قابلية القراءة — أول أداة عند الخلل |
| 20 | shamela_guide | دليل الإضافة المدمج يُعرض في المحادثة (كله أو قسم: القواعد/الأدوات/النصائح) |
| 21 | shamela_skill | مهارة الباحث المدمجة (تعليمات منهجية للمساعد): كاملة أو قسم — المهارة/القواعد/الأدوات |

## أمثلة عملية (محدَّثة)

**البحث عن بيت شعر:**

```
shamela_search(mode="phrase", query="وأفجع من فقدنا من وجدنا")   // العبارة الحرفية أولاً
→ shamela_read(book_id=754, page_id=198)                  // شرح الواحدي
→ shamela_get_citation(book_id=754, page_id=198)          // إحالة جاهزة
```

**مقارنة روايتين لبيت (مثال واقعي):**

```
shamela_search(mode="phrase", query="فليس لأمر حاول الله جمعه")   // ٣ كتب (أمالي القالي، الدر الفريد، تزيين الأسواق)
shamela_search(mode="phrase", query="فليس لأمر قدر الله جمعه")    // صفر — ثم توسيع AND ونصف العبارة للتثبت
```

**البحث عن كتاب وقراءة باب منه:**

```
shamela_find(target="books", query="الفوائد")
أو shamela_find(target="all", query="الفوائد", type="book")
→ shamela_get_book(book_id=212, include_parts=true)  // التحقق من التنزيل والأجزاء
→ shamela_get_toc(book_id=212, depth=1)              // الفهرس
→ shamela_read(book_id=212, title_id=7, max_pages=10) // باب (10 لا 30!)
```

**القراءة بالرقم المطبوع والدفعات:**

```
shamela_read(book_id=212, printed_page=120, part="1")
shamela_read(pages=[{book_id: 212, page_id: 17}, {book_id: 9942, page_id: 63}])
```

**جلب آية وتفاسيرها:**

```
shamela_quran(aya_id=262)                                    // آية الكرسي (2:255)
→ shamela_tafsir(mode="coverage", surah=2, aya=255)          // التغطية الحقيقية (حالة لكل كتاب)
→ shamela_tafsir(mode="texts", surah=2, aya=255, max_sources=5)  // النصوص معزوَّة لكتبها
```

**تخريج حديث:**

```
shamela_hadith(query="إنما الأعمال بالنيات")
→ shamela_hadith(hadith_key=1)                               // الكتب التي ترويه بمفتاحه
```

**التحقق من اقتباس قبل اعتماده:**

```
shamela_verify_quote(quote="إنما الأعمال بالنيات", book_id=9942, page_id=17)
// أحكام: verbatim / differs / partial / not_found / unverifiable
// ويكشف الخلط بين page_id والصفحة المطبوعة
```

**قبل دعوى الإجماع أو السكوت:**

```
shamela_scan_consensus(question="المسح على الخفين")        // مواضع الإجماع والخلاف وشواهدها
shamela_research_scope(term="الاستصناع",
                       synonyms=["بيع الاستصناع"])        // صف لكل مذهب: وجد/سكوت/لا يُدرى
```

**كتاب غير موجود في نتائج البحث:**

```
shamela_suggest_download(query="مغني المحتاج")
// منزَّل عندك؟ متاح للتنزيل (برقمه ورابط صفحته)؟ في الفهرس بلا إتاحة؟
```
