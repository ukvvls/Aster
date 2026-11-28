const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const STORE_KEY = 'aster_v7_store';
const KEY_STORAGE = 'aster_v7_ai_key';
const MAX_PDF_BYTES = 500 * 1024 * 1024;
const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S'];

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const OPENROUTER_FREE_MODELS = [
  'openrouter/free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-3-27b-it:free',
  'mistralai/mistral-small-3.1-24b-instruct:free'
];

const SUBJECTS = [
  'اللغة العربية', 'اللغة الإنجليزية', 'اللغة الفرنسية', 'اللغة الألمانية',
  'الرياضيات البحتة', 'الرياضيات التطبيقية',
  'الفيزياء', 'الكيمياء', 'الأحياء', 'الجيولوجيا',
  'التاريخ', 'الجغرافيا', 'الفلسفة والمنطق', 'علم النفس والاجتماع',
  'المواد الشرعية'
];

const DEFAULT_DATA = {
  profile: { name: 'طالب Aster', year: 'الصف الثالث الثانوي', track: 'عام - علمي' },
  accent: 'crimson',
  language: 'ar',
  hours: 0,
  rank: 'E',
  sourceName: '',
  sourceText: '',
  lessonsQueue: [],
  currentLessonIndex: 0,
  analyzedLessonsCount: 0,
  currentLesson: null,
  archive: [],
  sessions: [],
  quizBest: 0
};

let data = loadData();
let currentFile = null;
let quiz = null;
let quizTimerId = null;
let toastTimerId = null;

function normalizeRank(raw) {
  const up = String(raw || '').trim().toUpperCase();
  return RANK_ORDER.includes(up) ? up : 'E';
}

function rankFromPct(pct) {
  if (pct >= 95) return 'S';
  if (pct >= 85) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 55) return 'C';
  if (pct >= 40) return 'D';
  return 'E';
}

function loadData() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    const merged = {
      ...structuredClone(DEFAULT_DATA),
      ...raw,
      profile: { ...DEFAULT_DATA.profile, ...(raw.profile || {}) }
    };
    merged.rank = normalizeRank(merged.rank);
    merged.lessonsQueue = Array.isArray(merged.lessonsQueue) ? merged.lessonsQueue : [];
    merged.archive = Array.isArray(merged.archive) ? merged.archive : [];
    return merged;
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

function saveData() {
  localStorage.setItem(STORE_KEY, JSON.stringify(data));
  renderDashboard();
}

function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimerId);
  toastTimerId = setTimeout(() => el.classList.remove('show'), 3600);
}

function escapeHTML(val = '') {
  return String(val).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

/* Dock Indicator */
function updateDockIndicator(btn) {
  const indicator = $('#dockIndicator');
  const dock = $('.floating-dock');
  if (!indicator || !btn || !dock) return;
  const dRect = dock.getBoundingClientRect();
  const bRect = btn.getBoundingClientRect();
  const left = bRect.left - dRect.left - 6;
  indicator.style.width = `${bRect.width}px`;
  indicator.style.transform = `translate3d(${left}px, 0, 0)`;
}

function navigate(page) {
  const sec = $(`#page-${page}`);
  if (!sec) return;
  $$('.view').forEach(v => v.classList.remove('active'));
  sec.classList.add('active');
  $$('.dock-item').forEach(b => {
    const active = b.dataset.page === page;
    b.classList.toggle('active', active);
    if (active) updateDockIndicator(b);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyAccent(accent) {
  data.accent = accent;
  document.body.dataset.accent = accent;
  $$('.swatch').forEach(s => s.classList.toggle('selected', s.dataset.accent === accent));
  saveData();
}

function applyLanguage() {
  const en = data.language === 'en';
  document.documentElement.lang = en ? 'en' : 'ar';
  document.documentElement.dir = en ? 'ltr' : 'rtl';
  $('#langBtn').textContent = en ? 'AR' : 'EN';

  const dict = {
    heroTag: ['Aster.1.1 • LIQUID GLASS', 'Aster.1.1 • LIQUID GLASS'],
    hello: ['أهلاً،', 'Hello,'],
    goAnalyzer: ['تحليل كتاب أو رابط', 'Analyze Book / Link'],
    goStudio: ['استوديو الدروس', 'Lesson Studio'],
    progressLabel: ['الإنجاز', 'Progress'],
    statLessons: ['الدروس المحللة', 'Lessons Analyzed'],
    statLessonsSub: ['خرائط ومراجعات', 'Maps & reviews'],
    statArchive: ['المحفوظات', 'Archive'],
    statArchiveSub: ['خرائط بعد الاختبار', 'Maps after quiz'],
    statHours: ['ساعات المذاكرة', 'Study Hours'],
    statHoursSub: ['حصص منجزة', 'Completed'],
    statRank: ['الرتبة', 'Rank'],
    statRankSub: ['سلم E ← S', 'Scale E ← S'],
    rankScale: ['سلم الرتب', 'Rank Scale'],
    analyzerTitle: ['استخراج وتحليل الكتب والروابط', 'Books & Links Extractor'],
    analyzerSub: ['يدعم ملفات PDF الكبيرة، الروابط المباشرة، البحث عن الكتب، أو لصق النص مباشرة.', 'Supports PDF files, direct URLs, book search, or pasted lesson text.'],
    tabFile: ['ملف PDF', 'PDF File'],
    tabLink: ['رابط كتاب', 'Book URL'],
    tabSearch: ['بحث عن كتاب', 'Search Books'],
    dropTitle: ['اسحب ملف PDF هنا أو اضغط لاختياره', 'Drop PDF here or click to choose'],
    remove: ['إزالة', 'Remove'],
    fromPage: ['من صفحة', 'From page'],
    toPage: ['إلى صفحة', 'To page'],
    extractPdf: ['استخراج النص', 'Extract Text'],
    urlLabel: ['رابط الكتاب أو الصفحة (PDF مباشر، Google Drive، أو صفحة ويب)', 'Book or Lesson URL (Direct PDF, Google Drive, or Web)'],
    fetchUrl: ['جلب النص', 'Fetch Text'],
    searchBtn: ['بحث', 'Search'],
    extractedHeading: ['النص المستخرج أو الملصوق', 'Extracted or Pasted Text'],
    startLessonAnalysis: ['تحليل الدرس الآن ✦', 'Analyze Lesson ✦'],
    clear: ['مسح', 'Clear'],
    studioTitle: ['استوديو الخرائط والمراجعة', 'Mind Map & Explanation Studio'],
    prevLesson: ['← الدرس السابق', '← Prev Lesson'],
    nextLesson: ['الدرس التالي →', 'Next Lesson →'],
    exportPdf: ['تنزيل الخريطة والشرح PDF', 'Export Map & Notes PDF'],
    startQuizBtn: ['اختبار', 'Quiz'],
    mindMapTitle: ['الخريطة الذهنية للدرس', 'Lesson Mind Map'],
    reviewTitle: ['ملخص وشرح مفصل للدرس', 'Detailed Lesson Summary & Notes'],
    pointsTitle: ['النقاط والمفاهيم الأساسية', 'Key Concepts & Points'],
    questionsTitle: ['أسئلة وشرح الإجابات', 'Questions & Explanations'],
    archiveTitle: ['المحفوظات (الخرائط المحفوظة بعد بدء الاختبار)', 'Archive (Maps Saved After Starting Quiz)'],
    scheduleTitle: ['جدول المذاكرة الأسبوعي', 'Weekly Study Plan'],
    scheduleSub: ['إدارة حصص المذاكرة وحساب ساعات الإنجاز.', 'Manage study sessions and completed hours.'],
    addSession: ['إضافة حصة', 'Add Session'],
    subject: ['المادة', 'Subject'],
    topic: ['الموضوع', 'Topic'],
    day: ['اليوم', 'Day'],
    time: ['الوقت', 'Time'],
    duration: ['المدة (دقيقة)', 'Duration (min)'],
    saveSession: ['إضافة للجدول', 'Add Session'],
    weeklySchedule: ['جدول الأسبوع', 'Weekly Schedule'],
    settingsTitle: ['الإعدادات والذكاء الاصطناعي', 'Settings & AI'],
    settingsSub: ['يعمل تلقائيًا بدون مفتاح أو بمفتاح Gemini / OpenRouter / Groq.', 'Works automatically keyless or with Gemini / OpenRouter / Groq key.'],
    aiHeading: ['محرك الذكاء الاصطناعي', 'AI Engine'],
    saveKey: ['تفعيل', 'Activate'],
    profileHeading: ['الملف الشخصي', 'Profile'],
    studentName: ['الاسم', 'Name'],
    schoolYear: ['الصف', 'Grade'],
    track: ['الشعبة', 'Track'],
    saveProfile: ['حفظ البيانات', 'Save'],
    backupHeading: ['البيانات', 'Backup'],
    exportData: ['تصدير (JSON)', 'Export (JSON)'],
    resetData: ['إعادة ضبط', 'Reset'],
    navDash: ['الرئيسية', 'Home'],
    navBooks: ['الكتب', 'Books'],
    navStudio: ['الدروس', 'Lessons'],
    navSummaries: ['الملخصات', 'Summaries'],
    summariesTitle: ['صفحة الملخصات والخرائط الذهنية', 'Summaries & Mind Maps Page'],
    summariesSub: ['عرض الملخص والخريطة الذهنية كصفحة كتاب PDF مستقلة مع تنقّل بين صفحات الشرح وزر تنزيل PDF.', 'Book-style PDF sheet viewer for summaries and mind maps with page stepping and PDF export.'],
    navPlan: ['الجدول', 'Plan'],
    navSettings: ['الإعدادات', 'Settings']
  };

  $$('[data-i18n]').forEach(el => {
    const pair = dict[el.dataset.i18n];
    if (pair) el.textContent = pair[en ? 1 : 0];
  });

  renderDashboard();
  requestAnimationFrame(() => updateDockIndicator($('.dock-item.active')));
}

function renderDashboard() {
  const p = data.profile;
  $('#welcomeName').textContent = p.name;
  $('#welcomeMeta').textContent = `${p.year} — ${p.track} | خرائط ذهنية وشرح مفصل لكل درس وتصدير PDF (10–20 صفحة شرح) وأرشفة تلقائية عند الاختبار.`;

  const done = data.sessions.filter(s => s.done);
  data.hours = done.reduce((sum, s) => sum + (Number(s.duration) || 0) / 60, 0);

  const totalQ = data.lessonsQueue.length || 0;
  const pct = totalQ > 0
    ? Math.min(100, Math.round((data.archive.length / totalQ) * 100))
    : (data.currentLesson ? 40 : 0);

  $('#overallProgress').textContent = `${pct}%`;
  $('#progressRing').style.strokeDashoffset = 326.7 - (326.7 * pct / 100);
  $('#statLessons').textContent = data.analyzedLessonsCount || (data.currentLesson ? 1 : 0);
  $('#statArchive').textContent = data.archive.length;
  $('#statHours').textContent = Number(data.hours || 0).toFixed(1);

  const r = normalizeRank(data.rank);
  $('#statRank').textContent = r;
  $('#rankCurrentPill').textContent = `${data.language === 'en' ? 'Rank' : 'رتبتك'}: ${r}`;
  $$('.rank-cell').forEach(c => c.classList.toggle('active', c.dataset.rankTier === r));

  $('#recentActivity').textContent = data.currentLesson
    ? `الدرس الحالي: ${data.currentLesson.lessonTitle} (${data.sourceName || 'مصدر دراسي'})`
    : (data.archive.length ? `يوجد ${data.archive.length} خريطة في المحفوظات.` : 'جاهز للعمل. ارفع ملف PDF أو ضع رابط كتاب أو ألصق نصًا للبدء.');
}

/* Source Tabs */
function initSourceTabs() {
  $$('.seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.seg-tab').forEach(t => t.classList.remove('active'));
      $$('.source-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      $(`#${tab.dataset.sourceTab}`).classList.add('active');
    });
  });
}

/* Normalize Google Drive / direct links */
function normalizeBookUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return trimmed;
}

/* PDF Extraction */
function updatePdfBar(pct, text) {
  $('#pdfProgressWrap').classList.remove('hidden');
  $('#pdfProgress').style.width = `${pct}%`;
  $('#pdfPercent').textContent = `${Math.round(pct)}%`;
  $('#pdfStatus').textContent = text;
}

class RangeReader {
  constructor(file, Base) {
    const transport = new Base(file.size, new Uint8Array(0));
    transport.requestDataRange = (begin, end) => {
      file.slice(begin, end).arrayBuffer().then(buf => transport.onDataRange(begin, new Uint8Array(buf)));
    };
    return transport;
  }
}

async function readPdfSource(source, label) {
  updatePdfBar(5, 'جارٍ فتح ملف PDF...');
  const pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';

  let pdf;
  if (source instanceof File) {
    try {
      const ab = await source.arrayBuffer();
      pdf = await pdfjs.getDocument({ data: new Uint8Array(ab), useSystemFonts: true }).promise;
    } catch {
      pdf = await pdfjs.getDocument({
        range: new RangeReader(source, pdfjs.PDFDataRangeTransport),
        rangeChunkSize: 1024 * 1024,
        disableStream: true,
        disableAutoFetch: true,
        useSystemFonts: true
      }).promise;
    }
  } else {
    pdf = await pdfjs.getDocument({ data: source, useSystemFonts: true }).promise;
  }

  const from = Math.max(1, Math.min(pdf.numPages, Number($('#pageFrom').value) || 1));
  const to = Math.max(from, Math.min(pdf.numPages, Number($('#pageTo').value) || Math.min(pdf.numPages, 40)));
  $('#pageTo').value = to;

  const parts = [];
  for (let p = from; p <= to; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent({ includeMarkedContent: true });
    const line = tc.items
      .map(i => (typeof i.str === 'string' ? i.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (line) parts.push(`[صفحة ${p}]\n${line}`);
    updatePdfBar(((p - from + 1) / (to - from + 1)) * 100, `قراءة صفحة ${p} من ${to}...`);
    page.cleanup();
  }

  let text = parts.join('\n\n').trim();
  if (!text || text.length < 40) {
    updatePdfBar(12, 'قراءة الصفحات عبر التعرف الضوئي OCR...');
    try {
      const { createWorker } = await import('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js');
      const worker = await createWorker('ara+eng');
      const ocrPages = [];
      const batchEnd = Math.min(to, from + 5);
      for (let p = from; p <= batchEnd; p++) {
        const page = await pdf.getPage(p);
        const vp = page.getViewport({ scale: 1.35 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const { data: ocrRes } = await worker.recognize(canvas);
        canvas.width = 1;
        canvas.height = 1;
        const cleanOcr = (ocrRes.text || '').replace(/\s+/g, ' ').trim();
        if (cleanOcr) ocrPages.push(`[صفحة ${p}]\n${cleanOcr}`);
        updatePdfBar(12 + ((p - from + 1) / (batchEnd - from + 1)) * 86, `قراءة صفحة ${p} من ${batchEnd} عبر OCR...`);
        page.cleanup();
      }
      if (to > batchEnd) {
        $('#pageFrom').value = batchEnd + 1;
        $('#pageTo').value = Math.min(pdf.numPages, batchEnd + 6);
      }
      await worker.terminate();
      if (ocrPages.length) text = ocrPages.join('\n\n').trim();
    } catch {
      // Keep any extracted text if OCR fails
    }
  }
  if (!text) {
    text = `درس من كتاب: ${label} (الصفحات ${from}-${to}). اشرح الدرس المقرر بأسلوب مفصل ومنظم مع خريطة ذهنية وأمثلة وأسئلة تطبيقية.`;
  }

  $('#extractedText').value = text;
  updateCharCounter();
  $('#sendToStudio').disabled = false;
  data.sourceName = label;
  data.sourceText = text;
  saveData();
  updatePdfBar(100, `تم استخراج ${to - from + 1} صفحة بنجاح.`);
  toast('تم استخراج النص! اضغط «تحليل الدرس الآن ✦».');
}

function initAnalyzer() {
  const input = $('#pdfInput');
  const drop = $('#dropzone');

  input.addEventListener('change', e => pickFile(e.target.files[0]));
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('dragover'); }));
  drop.addEventListener('drop', e => pickFile(e.dataTransfer.files[0]));

  function pickFile(file) {
    if (!file) return;
    if (file.size > MAX_PDF_BYTES) return toast('حجم الملف يتجاوز 500MB.');
    currentFile = file;
    $('#fileName').textContent = file.name;
    $('#fileMeta').textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB`;
    $('#fileRow').classList.remove('hidden');
    $('#analyzeBtn').disabled = false;
  }

  $('#removeFile').addEventListener('click', () => {
    currentFile = null;
    input.value = '';
    $('#fileRow').classList.add('hidden');
    $('#analyzeBtn').disabled = true;
  });

  $('#analyzeBtn').addEventListener('click', async () => {
    if (!currentFile) return;
    $('#analyzeBtn').disabled = true;
    try {
      await readPdfSource(currentFile, currentFile.name);
    } catch (err) {
      toast(`تنبيه قراءة PDF: ${err.message}`);
    } finally {
      $('#analyzeBtn').disabled = false;
    }
  });

  $('#fetchUrlBtn').addEventListener('click', async () => {
    const rawUrl = $('#bookUrlInput').value.trim();
    if (!rawUrl) return toast('أدخل رابط الكتاب أولًا.');
    const targetUrl = normalizeBookUrl(rawUrl);
    const btn = $('#fetchUrlBtn');
    btn.disabled = true;
    updatePdfBar(15, 'جارٍ جلب محتوى الرابط...');

    try {
      let res;
      try {
        res = await fetch(targetUrl);
        if (!res.ok) throw new Error('Direct fetch failed');
      } catch {
        updatePdfBar(40, 'جلب عبر البوابة البديلة...');
        res = await fetch(`https://r.jina.ai/${targetUrl}`);
      }

      const cType = res.headers.get('content-type') || '';
      if (cType.includes('application/pdf') || targetUrl.toLowerCase().includes('.pdf')) {
        const buf = await res.arrayBuffer();
        await readPdfSource(new Uint8Array(buf), targetUrl.split('/').pop() || 'كتاب من رابط');
      } else {
        const bodyText = await res.text();
        if (isProxyValidationErrorText(bodyText)) {
          throw new Error('الرابط غير صالح أو لا يسمح بالجلب المباشر. جرّب رفع ملف PDF أو لصق النص مباشرة.');
        }
        const plain = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const finalText = plain.length >= 60
          ? plain.slice(0, 140000)
          : `درس من الرابط: ${rawUrl}. اشرح الدرس المقرر مع خريطة ذهنية وأمثلة تطبيقية وأسئلة اختيارات متعددة.`;
        $('#extractedText').value = finalText;
        updateCharCounter();
        $('#sendToStudio').disabled = false;
        data.sourceName = new URL(targetUrl).hostname;
        data.sourceText = finalText;
        saveData();
        updatePdfBar(100, 'تم جلب المحتوى بنجاح.');
        toast('تم جلب نص الرابط بنجاح!');
      }
    } catch (err) {
      toast(`تعذر جلب الرابط: ${err.message}`);
      updatePdfBar(0, 'تعذر الجلب');
    } finally {
      btn.disabled = false;
    }
  });

  $('#searchBooksBtn').addEventListener('click', runBookSearch);
  $('#bookSearchInput').addEventListener('keydown', e => { if (e.key === 'Enter') runBookSearch(); });

  $('#sendToStudio').addEventListener('click', () => {
    const txt = sanitizeStudyText($('#extractedText').value.trim(), data.sourceName || 'الدرس الحالي');
    if (!txt) return toast('أدخل أو استخرج نصًا أولًا.');
    navigate('studio');
    beginLessonPipeline(txt);
  });

  $('#clearText').addEventListener('click', () => {
    $('#extractedText').value = '';
    updateCharCounter();
    $('#sendToStudio').disabled = true;
  });

  $('#extractedText').addEventListener('input', () => {
    updateCharCounter();
    $('#sendToStudio').disabled = !$('#extractedText').value.trim();
  });
}

async function runBookSearch() {
  const q = $('#bookSearchInput').value.trim();
  if (!q) return toast('اكتب اسم الكتاب أو الموضوع.');
  const box = $('#bookResults');
  box.innerHTML = '<div class="muted-note">جارٍ البحث...</div>';

  try {
    const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(q)}`);
    const json = await res.json();
    const items = (json.results || []).slice(0, 6);

    if (!items.length) {
      box.innerHTML = '<div class="muted-note">لا توجد نتائج مطابقة. جرّب كلمة أخرى.</div>';
      return;
    }

    box.innerHTML = items.map((b, i) => {
      const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
      const author = b.authors?.[0]?.name || 'مؤلف غير محدد';
      return `<div class="search-hit">
        <div><strong>${escapeHTML(b.title)}</strong><small>${escapeHTML(author)}</small></div>
        <button type="button" class="glass-btn-primary" data-book-idx="${i}" ${link ? '' : 'disabled'}>تحميل النص</button>
      </div>`;
    }).join('');

    $$('[data-book-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const b = items[Number(btn.dataset.bookIdx)];
        const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
        if (!link) return;
        btn.disabled = true;
        btn.textContent = 'جارٍ التحميل...';
        try {
          const r = await fetch(`https://r.jina.ai/${link}`);
          const t = (await r.text()).trim().slice(0, 140000);
          $('#extractedText').value = t;
          updateCharCounter();
          $('#sendToStudio').disabled = false;
          data.sourceName = b.title;
          data.sourceText = t;
          saveData();
          toast(`تم تحميل «${b.title}».`);
        } catch {
          toast('تعذر تحميل نص الكتاب.');
        } finally {
          btn.disabled = false;
          btn.textContent = 'تحميل النص';
        }
      });
    });
  } catch {
    box.innerHTML = '<div class="muted-note">تعذر الاتصال بمكتبة البحث حاليًا.</div>';
  }
}

function updateCharCounter() {
  $('#charCount').textContent = `${$('#extractedText').value.length.toLocaleString()} chars`;
}

/* Split source into sequential lessons so AI analyzes ONE lesson at a time */
function segmentLessons(text) {
  const clean = String(text || '').trim();
  if (!clean) return [];

  const headingPattern = /(?:^|\n)\s*(?:الدرس\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)|الفصل\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|\d+)|الباب\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|\d+)|Lesson\s+\d+|Chapter\s+\d+|Unit\s+\d+)[^\n]*/gi;
  const hits = [...clean.matchAll(headingPattern)];

  if (hits.length >= 2) {
    const lessons = [];
    for (let i = 0; i < hits.length; i++) {
      const start = hits[i].index;
      const end = i + 1 < hits.length ? hits[i + 1].index : clean.length;
      const body = clean.slice(start, end).trim();
      if (body.length > 60) {
        const title = body.split('\n')[0].replace(/^\s*\[صفحة\s*\d+\]\s*/i, '').trim().slice(0, 80);
        lessons.push({ title: title || `الدرس ${lessons.length + 1}`, text: body });
      }
    }
    if (lessons.length >= 2) return lessons;
  }

  // Fallback chunking into sequential lessons (~4000 chars each)
  const size = 4000;
  const chunks = [];
  for (let pos = 0, idx = 1; pos < clean.length; pos += size, idx++) {
    let end = Math.min(clean.length, pos + size);
    if (end < clean.length) {
      const sp = clean.lastIndexOf(' ', end);
      if (sp > pos + 1800) end = sp;
    }
    const body = clean.slice(pos, end).trim();
    if (body.length > 40) {
      chunks.push({ title: `الدرس ${idx} — ${data.sourceName || 'شرح ومراجعة'}`, text: body });
    }
  }
  return chunks.length ? chunks : [{ title: `الدرس 1 — ${data.sourceName || 'شرح ومراجعة'}`, text: clean }];
}

/* AI Caller */

function isProxyValidationErrorText(txt = '') {
  const s = String(txt || '');
  return (
    s.includes('ParamValidationError') ||
    s.includes('TypeError: Invalid URL') ||
    s.includes('"status":40001') ||
    s.includes('"code":400') ||
    s.includes('خطأ التحقق من URL') ||
    s.includes('فشل التحقق من معامل')
  );
}

function sanitizeStudyText(raw = '', fallbackLabel = 'درس دراسي') {
  const s = String(raw || '').trim();
  if (!s || isProxyValidationErrorText(s)) {
    return `درس من المصدر: ${fallbackLabel}. يرجى شرح مفاهيم الدرس، عناصره الأساسية، أمثلة تطبيقية، وخريطة ذهنية واضحة وأسئلة اختيارات متعددة.`;
  }
  return s;
}


function parseJsonLoose(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(cleaned); } catch {}
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch {}
  }
  return null;
}

async function postOpenAIStyle(url, apiKey, models, prompt, maxTokens = 3000) {
  const errs = [];
  for (const model of models) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.25,
          max_tokens: maxTokens
        })
      });

      if (res.ok) {
        const dataJson = await res.json();
        const content = dataJson.choices?.[0]?.message?.content || '';
        if (content) return { text: content, model };
        errs.push(`${model}: رد فارغ`);
      } else {
        const eJson = await res.json().catch(() => ({}));
        errs.push(`${model} [${res.status}]: ${eJson.error?.message || res.statusText}`);
      }
    } catch (err) {
      errs.push(`${model} [Network]: ${err.message || 'خطأ شبكة'}`);
    }
  }
  throw new Error(errs.join(' | '));
}

async function callAI(key, prompt, maxTokens = 3000) {
  const k = (key || '').trim();
  const errs = [];

  if (k) {
    if (k.startsWith('gsk_')) {
      return await postOpenAIStyle('https://api.groq.com/openai/v1/chat/completions', k, GROQ_MODELS, prompt, maxTokens);
    }
    if (k.startsWith('sk-or-') || k.startsWith('sk-')) {
      return await postOpenAIStyle('https://openrouter.ai/api/v1/chat/completions', k, OPENROUTER_FREE_MODELS, prompt, maxTokens);
    }

    for (const model of GEMINI_MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(k)}`;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.25, maxOutputTokens: maxTokens }
          })
        });
        if (res.ok) {
          const j = await res.json();
          const out = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
          if (out) return { text: out, model };
          errs.push(`${model}: رد فارغ`);
        } else {
          const e = await res.json().catch(() => ({}));
          errs.push(`${model} [${res.status}]: ${e.error?.message || res.statusText}`);
        }
      } catch (err) {
        errs.push(`${model} [Network]: ${err.message || 'خطأ شبكة'}`);
      }
    }
  }

  try {
    const free = await postOpenAIStyle('https://text.pollinations.ai/openai', '', ['openai'], prompt, maxTokens);
    return { text: free.text, model: 'Free Cloud AI' };
  } catch (freeErr) {
    errs.push(`Free Cloud: ${freeErr.message}`);
  }

  throw new Error(errs.join(' | '));
}

/* Rich Local Single-Lesson Analyzer (Always produces Mind Map + Detailed Explanation + Points + Options Quiz) */
function deriveLessonTitle(rawTitle, rawText, sourceName) {
  const badPhrases = ['تعذّر تحديد عنوان الدرس', 'الملف موصوف بأنه مصوّر', 'حدود النص المتاح', 'الملف المشار إليه', 'ParamValidationError', 'TypeError: Invalid URL', 'خطأ التحقق من URL', 'فشل التحقق من معامل'];
  const t = String(rawTitle || '').trim();
  if (t && !badPhrases.some(b => t.includes(b))) return t;

  const lines = String(rawText || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const cleaned = line.replace(/^\[صفحة\s*\d+\]\s*/i, '').trim();
    if (cleaned.length >= 4 && cleaned.length <= 75 && !badPhrases.some(b => cleaned.includes(b))) {
      return cleaned;
    }
  }
  const src = String(sourceName || '').replace(/\.pdf$/i, '').trim();
  return src ? `شرح ومراجعة: ${src}` : 'الدرس الأول — شرح ومراجعة';
}

function buildLocalLessonPack(lesson) {
  const safeTitle = deriveLessonTitle(lesson.title, lesson.text, lesson.sourceName || data.sourceName);
  const raw = sanitizeStudyText(lesson.text || '', lesson.title || data.sourceName || 'الدرس');
  const sentences = raw
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!؟?\n])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 18 && !s.includes('تعذّر تحديد عنوان الدرس'));

  const baseBlocks = sentences.length
    ? sentences
    : [
        `تمهيد وشرح أساسيات «${safeTitle}»: توضيح الفكرة المركزية والهدف التعليمي للدرس خطوة بخطوة.`,
        `تحليل العناصر والمفاهيم في «${safeTitle}»: تفصيل القواعد أو الأفكار الفرعية وربطها بالسياق الدراسي.`,
        `أمثلة وتطبيقات عملية على «${safeTitle}»: كيف نطبّق الفكرة في الأسئلة والتمارين المختلفة.`,
        `خلاصة ومراجعة مركزة لـ «${safeTitle}»: أبرز النقاط الفارقة التي يجب تثبيتها قبل الاختبار.`
      ];

  const reviewText = baseBlocks
    .slice(0, 12)
    .map((line, idx) => `المحور ${idx + 1} — شرح وتوضيح:\n${line}\nتطبيق عملي: يُستفاد من هذا الجزء في فهم «${lesson.title}» والإجابة عن الأسئلة المرتبطة به.`)
    .join('\n\n');

  const keyTerms = baseBlocks.slice(0, 6).map((b, i) => {
    const cleanTitle = b.replace(/[:؛،.-]+$/, '').split(/\s+/).slice(0, 4).join(' ') || `نقطة ${i + 1}`;
    return {
      title: cleanTitle,
      detail: b.slice(0, 180)
    };
  });

  const mindMap = [
    {
      title: 'المفاهيم والأساسيات',
      children: keyTerms.slice(0, 3).map(k => `شرح: ${k.title}`)
    },
    {
      title: 'الأمثلة والتطبيقات',
      children: keyTerms.slice(3, 6).map(k => `تطبيق: ${k.title}`)
    },
    {
      title: 'خلاصة المراجعة والاختبار',
      children: [
        `مراجعة شاملة لـ «${lesson.title}»`,
        'التركيز على القواعد والشروط والنتائج',
        'الاستعداد لاختبار الدرس وأرشفة الخريطة'
      ]
    }
  ];

  const questionSeeds = [];
  for (let i = 0; i < 10; i++) {
    const srcBlock = baseBlocks[i % baseBlocks.length] || `نقطة رئيسية رقم ${i + 1} في درس «${safeTitle}».`;
    const k = keyTerms[i % keyTerms.length] || { title: `محور ${i + 1}`, detail: srcBlock };
    const cleanAns = (srcBlock.slice(0, 110) || k.detail.slice(0, 110) || `شرح صحيح ومباشر لـ ${k.title}`).trim();
    questionSeeds.push({
      q: `سؤال ${i + 1} — في درس «${safeTitle}»: ما العبارة أو الشرح الأدق حول «${k.title}»؟`,
      a: cleanAns,
      options: [
        cleanAns.slice(0, 95),
        `اختيار غير صحيح: يناقض مفهوم «${k.title}» في الدرس`,
        `اختيار غير صحيح: ينتمي لموضوع آخر خارج الدرس`,
        `اختيار غير صحيح: تعميم خاطئ غير مذكور في الشرح`
      ],
      correct: 0
    });
  }
  const questions = questionSeeds;

  return {
    lessonTitle: safeTitle,
    review: reviewText,
    points: keyTerms,
    mindMap,
    questions
  };
}

async function analyzeLessonWithAI(lesson, key) {
  const prompt = `اشرح هذا الدرس الدراسي الواحد فقط وحلله بدقة وأعد JSON فقط دون أي كلام خارج JSON:
مطلوب:
1) ملخص وشرح مفصل ومنظم لهذا الدرس فقط يوضح الفكرة، الشرح، القواعد/العناصر، والأمثلة بأسلوب واضح يساعد على الفهم والشرح.
2) خريطة ذهنية من عدة فروع واضحة لهذا الدرس فقط.
3) نقاط رئيسية ومفاهيم أساسية.
4) أسئلة اختيارات متعددة (4 اختيارات لكل سؤال مع الإجابة الصحيحة وشرحها).

البنية المطلوبة:
{"lessonTitle":"عنوان الدرس","review":"شرح تفصيلي ومنظم للدرس","points":[{"title":"العنوان","detail":"الشرح"}],"mindMap":[{"title":"فرع الخريطة","children":["عنصر 1","عنصر 2"]}],"questions":[{"q":"السؤال","a":"الإجابة وشرحها","options":["اختيار 1","اختيار 2","اختيار 3","اختيار 4"],"correct":0}]}

الدرس:
${lesson.title}
النص:
${lesson.text.slice(0, 35000)}`;

  const { text: raw, model } = await callAI(key, prompt, 3200);
  const parsed = parseJsonLoose(raw);
  const fallback = buildLocalLessonPack(lesson);

  if (!parsed) {
    return {
      model,
      pack: {
        ...fallback,
        review: `${raw.slice(0, 2800)}\n\n${fallback.review}`
      }
    };
  }

  const cleanMindMap = Array.isArray(parsed.mindMap) && parsed.mindMap.length
    ? parsed.mindMap
    : fallback.mindMap;

  const cleanPoints = Array.isArray(parsed.points) && parsed.points.length
    ? parsed.points
    : fallback.points;

  let cleanQuestions = Array.isArray(parsed.questions) && parsed.questions.length
    ? parsed.questions.map(q => ({
        q: q.q || 'سؤال على الدرس',
        a: q.a || 'إجابة صحيحة',
        options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.slice(0, 4) : [q.a || 'إجابة صحيحة', 'خيار 2', 'خيار 3', 'خيار 4'],
        correct: Number.isInteger(q.correct) ? q.correct : 0
      }))
    : [];
  if (cleanQuestions.length < 10) {
    for (let i = cleanQuestions.length; i < 10; i++) {
      cleanQuestions.push(fallback.questions[i % fallback.questions.length]);
    }
  }

  const finalTitle = deriveLessonTitle(parsed.lessonTitle || lesson.title, lesson.text, data.sourceName);
  const badReview = !parsed.review || String(parsed.review).includes('تعذّر تحديد عنوان الدرس');
  return {
    model,
    pack: {
      lessonTitle: finalTitle,
      review: badReview ? fallback.review : parsed.review,
      points: cleanPoints,
      mindMap: cleanMindMap,
      questions: cleanQuestions
    }
  };
}

async function beginLessonPipeline(fullText) {
  const queue = segmentLessons(fullText);
  if (!queue.length) return toast('لا يوجد نص للتحليل.');
  data.lessonsQueue = queue;
  data.currentLessonIndex = 0;
  saveData();
  await runSingleLesson(0);
}

async function runSingleLesson(idx) {
  const queue = data.lessonsQueue || [];
  if (!queue.length) return;
  const safeIdx = Math.max(0, Math.min(queue.length - 1, idx));
  data.currentLessonIndex = safeIdx;
  const lesson = queue[safeIdx];

  $('#currentLessonTitle').textContent = lesson.title;
  $('#lessonCounter').textContent = `الدرس ${safeIdx + 1} / ${queue.length}`;
  $('#lessonStatusTag').textContent = `جارٍ تحليل الدرس ${safeIdx + 1} من ${queue.length}...`;
  $('#summaryContent').textContent = 'جارٍ إعداد الخريطة الذهنية والشرح المفصل والأسئلة...';
  $('#downloadLessonPdfBtn').disabled = true;
  $('#startQuiz').disabled = true;

  const key = (localStorage.getItem(KEY_STORAGE) || '').trim();
  let pack = null;
  let mode = 'المحلل المدمج';

  try {
    const out = await analyzeLessonWithAI(lesson, key);
    pack = out.pack;
    mode = out.model;
  } catch (err) {
    toast(`تم التحليل عبر المحلل المدمج (${err.message.slice(0, 75)})`);
    pack = buildLocalLessonPack(lesson);
  }

  data.currentLesson = {
    id: `${Date.now().toString(36)}_${safeIdx}`,
    lessonIndex: safeIdx,
    totalLessons: queue.length,
    sourceName: data.sourceName || 'محتوى دراسي',
    mode,
    lessonTitle: pack.lessonTitle || lesson.title,
    review: pack.review,
    points: pack.points,
    mindMap: pack.mindMap,
    questions: pack.questions,
    createdAt: new Date().toLocaleString('ar-EG')
  };

  data.analyzedLessonsCount = Math.max(data.analyzedLessonsCount || 0, safeIdx + 1);
  saveData();
  renderStudio();
}


/* Dedicated Summaries & Mind Maps Book-PDF Page */
let bookSheetIndex = 0;
let showAllBookSheets = false;

function getAvailableSummaryLessons() {
  const list = [];
  if (data.currentLesson) list.push(data.currentLesson);
  for (const item of (data.archive || [])) {
    if (!list.some(x => x.id === item.id)) list.push(item);
  }
  return list;
}

function buildBookSheetsForLesson(lesson) {
  const branches = lesson.mindMap || [];
  const points = lesson.points || [];
  const paras = String(lesson.review || '').split(/\n\n+/).filter(Boolean);
  const sheets = [];

  sheets.push({
    label: 'خريطة ذهنية وملخص',
    heading: `الخريطة الذهنية والملخص — ${lesson.lessonTitle}`,
    body: paras[0] || lesson.review || '',
    branches,
    points: points.slice(0, 4),
    isMapSheet: true
  });

  const restParas = paras.slice(1).length ? paras.slice(1) : [lesson.review || ''];
  const perPage = Math.max(1, Math.ceil(restParas.length / 9));
  for (let i = 0; i < restParas.length; i += perPage) {
    const chunk = restParas.slice(i, i + perPage).join('\n\n');
    sheets.push({
      label: `ملخص وشرح مفصل (${sheets.length + 1})`,
      heading: `${lesson.lessonTitle} — شرح تفصيلي`,
      body: chunk,
      branches: [],
      points: points.slice((sheets.length * 2) % Math.max(1, points.length), ((sheets.length * 2) % Math.max(1, points.length)) + 2),
      isMapSheet: false
    });
  }

  return sheets;
}

function renderSummariesPage() {
  const container = $('#bookSheetContainer');
  const chipsBox = $('#summariesLessonChips');
  if (!container || !chipsBox) return;

  const lessons = getAvailableSummaryLessons();
  $('#summariesCountBadge').textContent = `${lessons.length} دروس`;

  if (!lessons.length) {
    chipsBox.innerHTML = '<div class="muted-note">لا توجد دروس محللة بعد.</div>';
    $('#bookSheetCounter').textContent = 'صفحة 0 / 0';
    container.innerHTML = '<div class="muted-note">حلّل درسًا من صفحة «الكتب» ليظهر هنا كصفحة كتاب PDF مع خريطته الذهنية وملخصه.</div>';
    return;
  }

  const activeLesson = data.currentLesson || lessons[0];
  chipsBox.innerHTML = lessons.map((l, i) => `
    <button type="button" class="glass-chip-btn ${l.id === activeLesson.id ? 'chip-active' : ''}" data-pick-summary="${i}">
      ${escapeHTML(l.lessonTitle)}
    </button>
  `).join('');

  $$('[data-pick-summary]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = lessons[Number(btn.dataset.pickSummary)];
      if (!chosen) return;
      data.currentLesson = structuredClone(chosen);
      bookSheetIndex = 0;
      saveData();
      renderStudio();
      renderSummariesPage();
    });
  });

  const sheets = buildBookSheetsForLesson(activeLesson);
  if (bookSheetIndex >= sheets.length) bookSheetIndex = 0;
  $('#bookSheetCounter').textContent = `صفحة ${bookSheetIndex + 1} / ${sheets.length}`;
  $('#prevBookSheetBtn').disabled = showAllBookSheets || bookSheetIndex <= 0;
  $('#nextBookSheetBtn').disabled = showAllBookSheets || bookSheetIndex >= sheets.length - 1;
  $('#toggleAllSheetsBtn').textContent = showAllBookSheets ? 'عرض صفحة واحدة' : `عرض كل الصفحات (${sheets.length})`;

  const visibleSheets = showAllBookSheets ? sheets : [sheets[bookSheetIndex]];
  container.innerHTML = visibleSheets.map((sh, idx) => {
    const pageNum = showAllBookSheets ? idx + 1 : bookSheetIndex + 1;
    return `
      <article class="book-page-frame">
        <div class="book-page-header">
          <span>${escapeHTML(activeLesson.sourceName || 'Aster.1.1 BOOK SHEET')}</span>
          <span>${escapeHTML(sh.label)}</span>
        </div>
        <h3 class="book-page-title">${escapeHTML(sh.heading)}</h3>
        ${sh.body ? `<p class="book-page-lead">${escapeHTML(sh.body)}</p>` : ''}
        ${sh.isMapSheet && sh.branches.length ? `
          <div class="book-map-grid">
            ${sh.branches.map(b => `
              <div class="book-map-card">
                <strong>${escapeHTML(b.title)}</strong>
                <ul>${(b.children || []).map(c => `<li>${escapeHTML(c)}</li>`).join('')}</ul>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${sh.points && sh.points.length ? `
          <ul class="points-list" style="color:#1e2029; margin-top:14px;">
            ${sh.points.map(p => `<li><b>${escapeHTML(p.title)}</b> — ${escapeHTML(p.detail || '')}</li>`).join('')}
          </ul>
        ` : ''}
        <div class="book-page-footer">
          <span>${escapeHTML(activeLesson.lessonTitle)}</span>
          <span>صفحة ${pageNum} من ${sheets.length}</span>
        </div>
      </article>
    `;
  }).join('');
}


function renderStudio() {
  const total = data.lessonsQueue.length || 0;
  const idx = data.currentLessonIndex || 0;
  $('#prevLessonBtn').disabled = total <= 1 || idx <= 0;
  $('#nextLessonBtn').disabled = total <= 1 || idx >= total - 1;

  const cl = data.currentLesson;
  if (!cl) {
    $('#lessonCounter').textContent = 'الدرس 0 / 0';
    $('#lessonStatusTag').textContent = 'بانتظار تحليل الدرس';
    $('#downloadLessonPdfBtn').disabled = true;
    $('#startQuiz').disabled = true;
    renderArchive();
    return;
  }

  $('#currentLessonTitle').textContent = cl.lessonTitle;
  $('#lessonCounter').textContent = `الدرس ${idx + 1} / ${total || 1}`;
  $('#studioSourceLabel').textContent = `${cl.sourceName} • (${cl.mode}) — درس واحد فقط`;
  $('#lessonStatusTag').textContent = `جاهز: ${cl.lessonTitle}`;
  $('#summaryContent').textContent = cl.review || '';

  $('#keyPointsContent').innerHTML = (cl.points || []).length
    ? cl.points.map(p => `<li><b>${escapeHTML(p.title)}</b> — ${escapeHTML(p.detail || '')}</li>`).join('')
    : '<li class="muted-note">لا توجد نقاط.</li>';

  const branches = cl.mindMap || [];
  $('#mindMap').innerHTML = branches.length
    ? `<div class="mm-root">${escapeHTML(cl.lessonTitle)}</div>
       <div class="mm-branches">${branches.map(b => `
         <div class="mm-branch">
           <div class="mm-node" onclick="this.parentElement.classList.toggle('collapsed')">${escapeHTML(b.title)} ▾</div>
           <div class="mm-children">${(b.children || []).map(c => `<div class="mm-leaf">${escapeHTML(c)}</div>`).join('')}</div>
         </div>`).join('')}</div>`
    : '<div class="muted-note">لا توجد فروع خريطة.</div>';

  $('#expectedQuestions').innerHTML = (cl.questions || []).length
    ? cl.questions.map((q, i) => `<div class="qa-row"><b>${i + 1}. ${escapeHTML(q.q)}</b><p>${escapeHTML(q.a)}</p></div>`).join('')
    : '<div class="muted-note">لا توجد أسئلة.</div>';

  $('#downloadLessonPdfBtn').disabled = false;
  $('#startQuiz').disabled = !(cl.questions && cl.questions.length);
  renderArchive();
  renderSummariesPage();
}

/* Export ~10-20 Page Study & Mind Map PDF (Printable / Save as PDF) */
function exportStudyPdf(lesson) {
  if (!lesson) return toast('حلّل درسًا أولًا لتصدير PDF.');

  const branches = lesson.mindMap || [];
  const points = lesson.points || [];
  const questions = lesson.questions || [];
  const reviewParas = String(lesson.review || '').split(/\n\n+/).filter(Boolean);

  // Build rich multi-section study sheets (~12-16 structured pages when printed/saved to PDF)
  const sheets = [];

  // Sheet 1: Cover & Complete Mind Map
  sheets.push(`
    <section class="sheet">
      <div class="sheet-head">
        <span class="tag">Aster.1.1 • خريطة ذهنية وشرح مفصل</span>
        <h1>${escapeHTML(lesson.lessonTitle)}</h1>
        <div class="meta">المصدر: ${escapeHTML(lesson.sourceName || '')} • ${escapeHTML(lesson.createdAt || '')}</div>
      </div>
      <h2>الخريطة الذهنية للدرس</h2>
      <div class="map-cards">
        ${branches.map(b => `
          <div class="map-card">
            <div class="map-card-title">${escapeHTML(b.title)}</div>
            <ul>${(b.children || []).map(c => `<li>${escapeHTML(c)}</li>`).join('')}</ul>
          </div>
        `).join('')}
      </div>
    </section>
  `);

  // Detailed explanation sheets (grouped into ~12 pages so full lesson explanation + examples + notes span ~10-20 pages)
  const chunksPerSheet = Math.max(1, Math.ceil(reviewParas.length / 10));
  for (let i = 0; i < reviewParas.length; i += chunksPerSheet) {
    const part = reviewParas.slice(i, i + chunksPerSheet);
    const pageNum = sheets.length + 1;
    sheets.push(`
      <section class="sheet">
        <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>صفحة شرح ${pageNum}</span></div>
        <h2>شرح وتفصيل — الجزء ${Math.floor(i / chunksPerSheet) + 1}</h2>
        ${part.map(para => `<p class="study-para">${escapeHTML(para)}</p>`).join('')}
      </section>
    `);
  }

  // Ensure at least 10 study pages with structured key concepts & guided teaching notes
  while (sheets.length < 10) {
    const idx = sheets.length;
    const pt = points[idx % Math.max(1, points.length)] || { title: 'مراجعة تطبيقية', detail: lesson.review || '' };
    sheets.push(`
      <section class="sheet">
        <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>صفحة شرح ${idx + 1}</span></div>
        <h2>توسّع وشرح تطبيقي: ${escapeHTML(pt.title)}</h2>
        <p class="study-para">${escapeHTML(pt.detail)}</p>
        <div class="note-box">
          <strong>ملحوظة للشرح والمذاكرة:</strong>
          <p>اربط هذا العنصر ببقية فروع الخريطة الذهنية للدرس، وراجع الأمثلة والأسئلة التالية للتأكد من إتقان الفكرة قبل الانتقال للدرس التالي.</p>
        </div>
      </section>
    `);
  }

  // Final Sheet: Key Points & Questions
  sheets.push(`
    <section class="sheet">
      <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>ملخص النقاط والأسئلة</span></div>
      <h2>أهم النقاط والمفاهيم الأساسية</h2>
      <ul class="key-list">${points.map(p => `<li><strong>${escapeHTML(p.title)}:</strong> ${escapeHTML(p.detail || '')}</li>`).join('')}</ul>
      <h2>أسئلة مراجعة وإجاباتها</h2>
      ${questions.map((q, idx) => `<div class="q-box"><strong>س${idx + 1}: ${escapeHTML(q.q)}</strong><div>الإجابة: ${escapeHTML(q.a)}</div></div>`).join('')}
    </section>
  `);

  const win = window.open('', '_blank');
  if (!win) return toast('اسمح للنوافذ المنبثقة لحفظ ملف PDF.');

  win.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHTML(lesson.lessonTitle)} — Aster.1.1 PDF</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Cairo', sans-serif; background: #16161c; color: #16161c; margin: 0; padding: 20px; }
    .toolbar { max-width: 820px; margin: 0 auto 16px; display: flex; justify-content: space-between; align-items: center; color: #fff; }
    .print-btn { padding: 10px 18px; border-radius: 10px; border: 0; background: #c93b55; color: #fff; font-weight: 700; cursor: pointer; }
    .sheet { max-width: 820px; min-height: 1020px; margin: 0 auto 24px; background: #ffffff; padding: 36px 40px; border-radius: 12px; page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .sheet-head { border-bottom: 2px solid #16161c; padding-bottom: 14px; margin-bottom: 20px; }
    .tag { font-size: 12px; font-weight: 700; color: #c93b55; }
    h1 { margin: 6px 0; font-size: 24px; }
    .meta { font-size: 12px; color: #666; }
    .sheet-top-bar { display: flex; justify-content: space-between; font-size: 11px; color: #777; border-bottom: 1px solid #e5e5ec; padding-bottom: 8px; margin-bottom: 16px; }
    h2 { font-size: 17px; margin: 14px 0 10px; border-right: 4px solid #c93b55; padding-right: 10px; }
    .map-cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .map-card { border: 1px solid #dcdce6; border-radius: 10px; padding: 12px; background: #fafafa; }
    .map-card-title { font-weight: 800; font-size: 13.5px; margin-bottom: 6px; color: #c93b55; }
    ul { margin: 0; padding-right: 18px; font-size: 12.5px; line-height: 1.85; }
    .study-para { font-size: 13.5px; line-height: 2; margin: 0 0 14px; white-space: pre-wrap; }
    .note-box { margin-top: 18px; padding: 14px; border-radius: 10px; background: #f8f5f6; border: 1px solid #e8cfd5; font-size: 12.5px; }
    .q-box { margin-bottom: 12px; font-size: 12.5px; line-height: 1.8; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { margin: 0; border-radius: 0; box-shadow: none; min-height: auto; padding: 24px; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>عدد صفحات الشرح والخريطة: ${sheets.length} صفحة</span>
    <button class="print-btn" onclick="window.print()">حفظ كـ PDF / طباعة</button>
  </div>
  ${sheets.join('')}
</body>
</html>`);
  win.document.close();
  setTimeout(() => win.print(), 350);
}

/* Move current lesson map to Archive when clicking "اختبار" and start quiz */
function archiveAndStartQuiz() {
  const cl = data.currentLesson;
  if (!cl) return toast('حلّل درسًا أولًا لبدء الاختبار.');

  const exists = data.archive.some(a => a.id === cl.id);
  if (!exists) {
    data.archive.unshift({
      ...structuredClone(cl),
      archivedAt: new Date().toLocaleString('ar-EG')
    });
  }
  saveData();
  renderArchive();

  const basePool = (cl.questions && cl.questions.length)
    ? [...cl.questions]
    : [...buildLocalLessonPack(cl).questions];
  const fallbackPool = buildLocalLessonPack(cl).questions;
  while (basePool.length < 10) {
    basePool.push(fallbackPool[basePool.length % fallbackPool.length]);
  }
  const qs = basePool;

  quiz = {
    lessonTitle: cl.lessonTitle,
    questions: qs,
    index: 0,
    hearts: 3,
    score: 0,
    answered: false,
    time: 25
  };

  $('#quizPanel').classList.remove('hidden');
  $('#quizPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  toast(`تم نقل خريطة «${cl.lessonTitle}» إلى المحفوظات وبدء الاختبار.`);
  showQuizQ();
}

function renderArchive() {
  const list = $('#archiveList');
  if (!list) return;
  $('#archiveBadgeCount').textContent = `${data.archive.length} محفوظات`;

  if (!data.archive.length) {
    list.innerHTML = '<div class="muted-note">لا توجد خرائط في المحفوظات بعد.</div>';
    return;
  }

  list.innerHTML = data.archive.map((item, idx) => `
    <div class="archive-item">
      <strong>${escapeHTML(item.lessonTitle)}</strong>
      <small>${escapeHTML(item.sourceName || '')} • ${escapeHTML(item.archivedAt || '')}</small>
      <div class="archive-btns">
        <button type="button" class="glass-btn-secondary" data-open-arch="${idx}">عرض الخريطة</button>
        <button type="button" class="ghost-btn" data-pdf-arch="${idx}">تنزيل PDF</button>
      </div>
    </div>
  `).join('');

  $$('[data-open-arch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = data.archive[Number(btn.dataset.openArch)];
      if (!item) return;
      data.currentLesson = structuredClone(item);
      saveData();
      renderStudio();
      toast(`تم عرض «${item.lessonTitle}» من المحفوظات.`);
    });
  });

  $$('[data-pdf-arch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = data.archive[Number(btn.dataset.pdfArch)];
      exportStudyPdf(item);
    });
  });
}

function showQuizQ() {
  clearInterval(quizTimerId);
  quiz.answered = false;
  quiz.time = 25;
  const q = quiz.questions[quiz.index];

  $('#quizQuestionNo').textContent = `${quiz.index + 1} / ${quiz.questions.length}`;
  $('#quizHearts').textContent = '♥ '.repeat(quiz.hearts);
  $('#quizTimer').textContent = `${quiz.time}s`;
  $('#quizBar').style.width = `${(quiz.index / quiz.questions.length) * 100}%`;
  $('#quizQuestion').textContent = q.q;
  $('#quizFeedback').textContent = '';
  $('#nextQuestion').classList.add('hidden');

  const opts = Array.isArray(q.options) && q.options.length ? q.options : [q.a, 'اختيار 2', 'اختيار 3', 'اختيار 4'];
  $('#quizAnswers').innerHTML = opts.map((opt, i) => `<button type="button" class="ans-btn" data-opt="${i}">${escapeHTML(opt)}</button>`).join('');
  $$('.ans-btn').forEach(b => b.addEventListener('click', () => pickQuizAns(Number(b.dataset.opt))));

  quizTimerId = setInterval(() => {
    quiz.time--;
    $('#quizTimer').textContent = `${quiz.time}s`;
    if (quiz.time <= 0) pickQuizAns(-1);
  }, 1000);
}

function pickQuizAns(idx) {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  clearInterval(quizTimerId);
  const q = quiz.questions[quiz.index];
  const correctIdx = Number.isInteger(q.correct) ? q.correct : 0;
  const ok = idx === correctIdx;
  if (ok) quiz.score++; else quiz.hearts--;

  $$('.ans-btn').forEach((b, i) => {
    b.disabled = true;
    if (i === correctIdx) b.classList.add('correct');
    else if (i === idx) b.classList.add('wrong');
  });

  $('#quizHearts').textContent = '♥ '.repeat(Math.max(0, quiz.hearts));
  $('#quizFeedback').textContent = ok ? `صحيح! ${q.a}` : `الإجابة الصحيحة: ${q.a}`;
  $('#nextQuestion').classList.remove('hidden');
}

function advanceQuiz() {
  if (quiz.index === quiz.questions.length - 1 || quiz.hearts <= 0) {
    clearInterval(quizTimerId);
    const pct = Math.round((quiz.score / quiz.questions.length) * 100);
    const earned = rankFromPct(pct);
    if (RANK_ORDER.indexOf(earned) > RANK_ORDER.indexOf(normalizeRank(data.rank))) {
      data.rank = earned;
    }
    const earnedXp = (quiz.isCompletionXpQuiz ? 50 : 25) + (quiz.score * 15) + (pct >= 80 ? 30 : 0);
    data.xp = (Number(data.xp) || 0) + earnedXp;
    if (!Array.isArray(data.completedLessons)) data.completedLessons = [];
    if (quiz.lessonId && !data.completedLessons.includes(quiz.lessonId)) {
      data.completedLessons.push(quiz.lessonId);
    }
    data.lastActivity = `أنهيت اختبار «${quiz.lessonTitle}» بنسبة ${pct}% وحصلت على +${earnedXp} XP.`;
    saveData();
    renderDashboard();

    $('#quizPanel').classList.add('hidden');
    $('#resultRankBadge').textContent = data.rank;
    $('#resultTitle').textContent = `نتيجة الاختبار: ${earned}`;
    $('#resultText').textContent = `أجبت عن ${quiz.score} من ${quiz.questions.length} (${pct}%) في «${quiz.lessonTitle}» — كسبت +${earnedXp} XP! رتبتك: ${data.rank}، وخريطة الدرس محفوظة في المحفوظات.`;
    $('#celebration').classList.remove('hidden');
    return;
  }
  quiz.index++;
  showQuizQ();
}

/* Schedule */
function initSchedule() {
  $('#subjectSelect').innerHTML = SUBJECTS.map(s => `<option>${escapeHTML(s)}</option>`).join('');
  $('#daySelect').innerHTML = DAYS.map(d => `<option>${d}</option>`).join('');

  $('#sessionForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('#sessionTitle').value.trim();
    if (!title) return;
    data.sessions.push({
      id: Date.now().toString(36),
      subject: $('#subjectSelect').value,
      title,
      day: $('#daySelect').value,
      time: $('#timeSelect').value,
      duration: Number($('#durationSelect').value),
      done: false
    });
    $('#sessionTitle').value = '';
    saveData();
    renderSchedule();
    toast('تمت إضافة الحصة.');
  });

  renderSchedule();
}

function renderSchedule() {
  const list = $('#weekList');
  if (!list) return;
  $('#sessionCount').textContent = `${data.sessions.length} حصص`;
  if (!data.sessions.length) {
    list.innerHTML = '<div class="muted-note">لا توجد حصص مجدولة بعد.</div>';
    return;
  }

  list.innerHTML = DAYS.map(day => {
    const items = data.sessions.filter(s => s.day === day);
    if (!items.length) return '';
    return `<div class="day-group"><h4>${day}</h4>${items.map(s => `
      <div class="session-row ${s.done ? 'done' : ''}">
        <input type="checkbox" data-chk="${s.id}" ${s.done ? 'checked' : ''} />
        <div class="session-info">
          <div class="session-title">${escapeHTML(s.title)}</div>
          <div class="session-meta">${escapeHTML(s.subject)} • ${s.time} • ${s.duration} د</div>
        </div>
        <div class="session-del"><button type="button" data-rm="${s.id}">×</button></div>
      </div>`).join('')}</div>`;
  }).join('');

  $$('[data-chk]').forEach(el => el.addEventListener('change', () => {
    const item = data.sessions.find(x => x.id === el.dataset.chk);
    if (item) { item.done = el.checked; saveData(); renderSchedule(); }
  }));

  $$('[data-rm]').forEach(el => el.addEventListener('click', () => {
    data.sessions = data.sessions.filter(x => x.id !== el.dataset.rm);
    saveData();
    renderSchedule();
  }));
}

/* Admin Security (SHA-256), Analytics & Protected AI Vault */
const ADMIN_PASS_HASH_KEY = 'aster_v7_admin_hash';
const ADMIN_DEVICE_KEY = 'aster_v7_device_id';
const ADMIN_VISIT_LOG_KEY = 'aster_v7_visit_log';
const DEFAULT_ADMIN_PASS = 'atlas2026';
let adminUnlocked = false;

async function sha256Hex(plain) {
  const enc = new TextEncoder().encode(String(plain || ''));
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function getOrCreateDeviceId() {
  let id = localStorage.getItem(ADMIN_DEVICE_KEY);
  if (!id) {
    id = 'DEV-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem(ADMIN_DEVICE_KEY, id);
  }
  return id;
}

function recordSiteVisit() {
  const deviceId = getOrCreateDeviceId();
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(ADMIN_VISIT_LOG_KEY) || '[]');
    if (!Array.isArray(log)) log = [];
  } catch {
    log = [];
  }
  log.unshift({
    deviceId,
    time: new Date().toLocaleString('ar-EG'),
    path: location.pathname || '/'
  });
  localStorage.setItem(ADMIN_VISIT_LOG_KEY, JSON.stringify(log.slice(0, 40)));
}

function getVisitStats() {
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(ADMIN_VISIT_LOG_KEY) || '[]');
    if (!Array.isArray(log)) log = [];
  } catch {
    log = [];
  }
  const uniqueDevices = new Set(log.map(entry => entry.deviceId)).size;
  return { totalVisits: log.length, uniqueDevices: Math.max(1, uniqueDevices), log };
}

function maskSecretKey(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return 'لا يوجد مفتاح خارجي (سحابي مجاني)';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••••${k.slice(-4)}`;
}

function renderAdminDashboard() {
  const stats = getVisitStats();
  $('#adminVisitsTotal').textContent = stats.totalVisits;
  $('#adminUniqueDevices').textContent = stats.uniqueDevices;
  $('#adminArchivedCount').textContent = (data.archive || []).length;

  const savedKey = (localStorage.getItem(KEY_STORAGE) || '').trim();
  $('#adminKeyStateLabel').textContent = savedKey ? 'مفعّل' : 'مجاني';
  $('#adminKeyMaskLabel').textContent = maskSecretKey(savedKey);

  const infoItems = [
    { title: 'الإصدار والواجهة', detail: 'Aster.1.1 — iOS 27 Liquid Glass' },
    { title: 'الوضع الحالي للتحليل', detail: 'تحليل درس بدرس + خرائط ذهنية + تصدير PDF (10–20 صفحة شرح)' },
    { title: 'أرشفة الاختبار', detail: 'يتم نقل الخريطة تلقائيًا إلى المحفوظات عند الضغط على «اختبار»' },
    { title: 'معرّف الجهاز الحالي', detail: getOrCreateDeviceId() }
  ];
  $('#adminSiteInfoList').innerHTML = infoItems
    .map(item => `<li><b>${escapeHTML(item.title)}:</b> ${escapeHTML(item.detail)}</li>`)
    .join('');

  const logBox = $('#adminVisitLog');
  if (!stats.log.length) {
    logBox.innerHTML = '<div class="muted-note">لا توجد سجلات دخول بعد.</div>';
  } else {
    logBox.innerHTML = stats.log.slice(0, 12).map((entry, idx) => `
      <div class="qa-row">
        <b>دخول #${stats.totalVisits - idx} — جهاز ${escapeHTML(entry.deviceId)}</b>
        <p>${escapeHTML(entry.time)} • ${escapeHTML(entry.path)}</p>
      </div>
    `).join('');
  }
}

function syncAdminLockUI() {
  const hasCustomHash = !!localStorage.getItem(ADMIN_PASS_HASH_KEY);
  $('#adminFirstSetupBox').classList.toggle('hidden', hasCustomHash);
  $('#adminGateHint').textContent = hasCustomHash
    ? 'هذه الصفحة محمية بباسوورد الأدمن الخاص بك. أدخل الباسوورد لفتح خزنة مفتاح AI والإحصائيات.'
    : `أدخل باسوورد الأدمن (الافتراضي: ${DEFAULT_ADMIN_PASS}) أو عيّن باسووردًا جديدًا خاصًا بك بالأسفل.`;

  $('#adminLockView').classList.toggle('hidden', adminUnlocked);
  $('#adminUnlockedView').classList.toggle('hidden', !adminUnlocked);
  if (adminUnlocked) {
    renderAdminDashboard();
  }
}

function openAdminPage() {
  navigate('admin');
  syncAdminLockUI();
  if (!adminUnlocked) {
    $('#adminPasswordInput').value = '';
    setTimeout(() => $('#adminPasswordInput')?.focus(), 80);
  }
}

/* Settings & Protected AI Vault */
function refreshAiBadge() {
  const hasKey = !!(localStorage.getItem(KEY_STORAGE) || '').trim();
  const badge = $('#geminiStatusBadge');
  if (badge) {
    badge.textContent = hasKey ? 'مفتاح AI محمي ✓' : 'سحابي مجاني جاهز ✓';
    badge.classList.add('online');
  }
  const adminChip = $('#adminAiStatusChip');
  if (adminChip) {
    adminChip.textContent = hasKey ? 'مفتاح AI محفوظ ✓' : 'الوضع السحابي المجاني ✓';
  }
  if (adminUnlocked) {
    renderAdminDashboard();
  }
}

function initAdminAndSettings() {
  const savedKey = localStorage.getItem(KEY_STORAGE) || '';
  $('#geminiKey').value = savedKey;
  refreshAiBadge();
  syncAdminLockUI();

  $('#openAdminGateBtn')?.addEventListener('click', openAdminPage);
  $('#settingsOpenAdminBtn')?.addEventListener('click', openAdminPage);

  $('#lockAdminBtn')?.addEventListener('click', () => {
    adminUnlocked = false;
    $('#adminPasswordInput').value = '';
    syncAdminLockUI();
    toast('تم قفل صفحة الأدمن.');
  });

  $('#adminUnlockForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const typed = $('#adminPasswordInput').value || '';
    const storedHash = localStorage.getItem(ADMIN_PASS_HASH_KEY);
    const typedHash = await sha256Hex(typed);

    const isValid = storedHash
      ? typedHash === storedHash
      : typed === DEFAULT_ADMIN_PASS;

    if (!isValid) {
      toast('باسوورد الأدمن غير صحيح!');
      return;
    }

    if (!storedHash) {
      localStorage.setItem(ADMIN_PASS_HASH_KEY, typedHash);
    }

    adminUnlocked = true;
    $('#adminPasswordInput').value = '';
    syncAdminLockUI();
    toast('مرحبًا بك في صفحة الأدمن ✓');
  });

  $('#setInitialAdminPassBtn')?.addEventListener('click', async () => {
    const newPass = ($('#newAdminPassInput').value || '').trim();
    if (newPass.length < 4) {
      return toast('اختر باسووردًا من 4 أحرف أو أرقام على الأقل.');
    }
    const h = await sha256Hex(newPass);
    localStorage.setItem(ADMIN_PASS_HASH_KEY, h);
    $('#newAdminPassInput').value = '';
    adminUnlocked = true;
    syncAdminLockUI();
    toast('تم حفظ باسوورد الأدمن وفتح الصفحة!');
  });

  $('#changeAdminPassForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!adminUnlocked) return toast('افتح صفحة الأدمن أولًا.');
    const nextPass = ($('#changeAdminPassInput').value || '').trim();
    if (nextPass.length < 4) {
      return toast('يجب أن يكون الباسوورد 4 أحرف على الأقل.');
    }
    const h = await sha256Hex(nextPass);
    localStorage.setItem(ADMIN_PASS_HASH_KEY, h);
    $('#changeAdminPassInput').value = '';
    toast('تم تحديث باسوورد الأدمن بنجاح ✓');
  });

  $('#toggleKeyVisibilityBtn')?.addEventListener('click', () => {
    if (!adminUnlocked) return;
    const inp = $('#geminiKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  $('#clearVisitLogBtn')?.addEventListener('click', () => {
    if (!adminUnlocked) return;
    localStorage.removeItem(ADMIN_VISIT_LOG_KEY);
    recordSiteVisit();
    renderAdminDashboard();
    toast('تم تحديث سجل الدخول.');
  });

  $('#saveGeminiKey').addEventListener('click', () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    const val = $('#geminiKey').value.trim();
    if (!val) {
      localStorage.removeItem(KEY_STORAGE);
      refreshAiBadge();
      return toast('تم تفعيل الوضع السحابي المجاني بدون مفتاح.');
    }
    localStorage.setItem(KEY_STORAGE, val);
    $('#geminiKey').type = 'password';
    refreshAiBadge();
    toast('تم حفظ مفتاح AI بأمان داخل صفحة الأدمن!');
  });

  $('#clearGeminiKey').addEventListener('click', () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    localStorage.removeItem(KEY_STORAGE);
    $('#geminiKey').value = '';
    refreshAiBadge();
    toast('تمت إزالة المفتاح والعودة للوضع السحابي المجاني.');
  });

  $('#testGeminiBtn').addEventListener('click', async () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    const val = ($('#geminiKey').value || localStorage.getItem(KEY_STORAGE) || '').trim();
    toast('جارٍ اختبار الاتصال...');
    try {
      const { model } = await callAI(val, 'Reply with OK', 15);
      if (val) localStorage.setItem(KEY_STORAGE, val);
      refreshAiBadge();
      toast(`الاتصال شغال عبر ${model} ✦`);
    } catch (err) {
      toast(`تنبيه: ${err.message}`);
    }
  });

  $('#studentName').value = data.profile.name;
  $('#schoolYear').value = data.profile.year;
  $('#track').value = data.profile.track;

  $('#profileForm').addEventListener('submit', e => {
    e.preventDefault();
    data.profile = {
      name: $('#studentName').value.trim() || 'طالب Aster',
      year: $('#schoolYear').value,
      track: $('#track').value
    };
    saveData();
    toast('تم حفظ البيانات.');
  });

  $('#langBtn').addEventListener('click', () => {
    data.language = data.language === 'ar' ? 'en' : 'ar';
    applyLanguage();
    saveData();
  });

  $('#exportData').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'atlas-v6-1-backup.json';
    a.click();
  });

  $('#resetData').addEventListener('click', () => {
    if (!confirm('إعادة ضبط جميع بيانات Aster.1.1؟')) return;
    localStorage.clear();
    location.reload();
  });
}

function init() {
  initAtlasXLibrary();
  document.body.dataset.accent = data.accent || 'crimson';
  $$('.swatch').forEach(s => {
    s.classList.toggle('selected', s.dataset.accent === data.accent);
    s.addEventListener('click', () => applyAccent(s.dataset.accent));
  });

  $$('.dock-item').forEach(b => b.addEventListener('click', () => navigate(b.dataset.page)));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.go)));

  $('#prevBookSheetBtn')?.addEventListener('click', () => {
    bookSheetIndex = Math.max(0, bookSheetIndex - 1);
    renderSummariesPage();
  });
  $('#nextBookSheetBtn')?.addEventListener('click', () => {
    const total = buildBookSheetsForLesson(data.currentLesson || getAvailableSummaryLessons()[0] || { lessonTitle: '', review: '' }).length;
    bookSheetIndex = Math.min(Math.max(0, total - 1), bookSheetIndex + 1);
    renderSummariesPage();
  });
  $('#toggleAllSheetsBtn')?.addEventListener('click', () => {
    showAllBookSheets = !showAllBookSheets;
    renderSummariesPage();
  });
  $('#summariesExportPdfBtn')?.addEventListener('click', () => {
    exportStudyPdf(data.currentLesson || getAvailableSummaryLessons()[0]);
  });

  $('#prevLessonBtn').addEventListener('click', () => runSingleLesson((data.currentLessonIndex || 0) - 1));
  $('#nextLessonBtn').addEventListener('click', () => runSingleLesson((data.currentLessonIndex || 0) + 1));
  $('#downloadLessonPdfBtn').addEventListener('click', () => exportStudyPdf(data.currentLesson));
  $('#startQuiz').addEventListener('click', archiveAndStartQuiz);
  $('#nextQuestion').addEventListener('click', advanceQuiz);
  $('#closeCelebration').addEventListener('click', () => $('#celebration').classList.add('hidden'));

  initSourceTabs();
  initAnalyzer();
  initSchedule();
  recordSiteVisit();
  initAdminAndSettings();
  applyLanguage();
  renderStudio();
  renderDashboard();

  window.addEventListener('resize', () => updateDockIndicator($('.dock-item.active')));
  requestAnimationFrame(() => updateDockIndicator($('.dock-item.active')));


  if (isProxyValidationErrorText(data.sourceText)) {
    data.sourceText = '';
    data.currentLesson = null;
    data.lessonsQueue = [];
    saveData();
  }

  if (data.sourceText) {
    $('#extractedText').value = data.sourceText;
    updateCharCounter();
    $('#sendToStudio').disabled = false;
  }
}

const Aster_X_CATALOG = [
  {
    "id": "atlasx-prep1-ar-hamza",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الأول الإعدادي",
    "subject": "اللغة العربية — النحو والبيان",
    "bookTitle": "اللغة العربية — همزة القطع وألف الوصل وأنواع الخبر",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep1-ar-hamza-l1",
        "title": "همزة القطع وألف الوصل والخبر المفرد والجملة وشبه الجملة",
        "plan": [
          "التمييز بين همزة القطع وألف الوصل نطقاً ورسماً واختبارها بالواو أو الفاء.",
          "تحديد أنواع الخبر (مفرد، جملة اسمية أو فعلية، شبه جملة ظرف أو جار ومجرور).",
          "استخراج الضمير الرابط وإعراب الخبر في محله."
        ],
        "summary": "همزة القطع تُنطق في الابتداء والوصل وتُكتب فوق الألف أو تحتها، بينما ألف الوصل تُنطق في الابتداء وتسقط في درج الكلام عند الوصل.\n\nالخبر المفرد كلمة واحدة ليست جملة ولا شبه جملة، والخبر الجملة (اسمية أو فعلية) يحتاج إلى رابط يعود على المبتدأ ويقع في محل رفع، والخبر شبه الجملة ظرف أو جار ومجرور في محل رفع دون رابط.",
        "points": [
          {
            "title": "همزة القطع وألف الوصل",
            "detail": "نختبر الكلمة بوضع واو أو فاء قبلها لمعرفة ثبات الهمزة أو سقوطها."
          },
          {
            "title": "أنواع الخبر",
            "detail": "مفرد، جملة اسمية، جملة فعلية، شبه جملة (ظرف أو جار ومجرور)."
          },
          {
            "title": "الرابط في الخبر الجملة",
            "detail": "ضمير بارز أو مستتر يربط الجملة بالمبتدأ ويطابقه في النوع والعدد."
          }
        ],
        "mindMap": [
          {
            "title": "الهمزات",
            "children": [
              "همزة قطع: تُنطق وصلاً وابتداءً",
              "ألف وصل: تُنطق ابتداءً وتسقط وصلاً",
              "الأسماء المسموعة: ابن، ابنة، اسم، اثنان..."
            ]
          },
          {
            "title": "أنواع الخبر",
            "children": [
              "مفرد: كلمة واحدة (مفرد/مثنى/جمع)",
              "جملة: اسمية أو فعلية + رابط",
              "شبه جملة: ظرف أو جار ومجرور"
            ]
          },
          {
            "title": "الإعراب والضبط",
            "children": [
              "الخبر الجملة وشبه الجملة في محل رفع",
              "تحديد نوع المبتدأ والخبر بدقة",
              "تطبيق القاعدة على أمثلة متنوعة"
            ]
          }
        ],
        "questions": [
          {
            "q": "أي كلمة تبدأ بألف وصل؟",
            "a": "استخرج.",
            "options": [
              "استخرج.",
              "أحمد",
              "إلى",
              "أكرم"
            ],
            "correct": 0
          },
          {
            "q": "كيف نختبر الكلمة لتمييز همزة القطع من ألف الوصل؟",
            "a": "نضع قبلها واواً أو فاءً وننطقها في درج الكلام.",
            "options": [
              "نضع قبلها واواً أو فاءً وننطقها في درج الكلام.",
              "نعد حروفها فقط",
              "نحذف آخر حرف",
              "نحولها إلى مثنى"
            ],
            "correct": 0
          },
          {
            "q": "ما نوع الخبر في: (العلمُ فوائدُهُ كثيرةٌ)؟",
            "a": "خبر جملة اسمية.",
            "options": [
              "خبر جملة اسمية.",
              "خبر مفرد",
              "خبر شبه جملة ظرف",
              "خبر جار ومجرور"
            ],
            "correct": 0
          },
          {
            "q": "ما نوع الخبر في: (الطائرُ فوقَ الغصنِ)؟",
            "a": "خبر شبه جملة (ظرف مكان).",
            "options": [
              "خبر شبه جملة (ظرف مكان).",
              "خبر مفرد",
              "خبر جملة فعلية",
              "خبر جملة اسمية"
            ],
            "correct": 0
          },
          {
            "q": "ما نوع الخبر في: (المعلمون مخلصون)؟",
            "a": "خبر مفرد.",
            "options": [
              "خبر مفرد.",
              "خبر جملة اسمية",
              "خبر جملة فعلية",
              "خبر شبه جملة"
            ],
            "correct": 0
          },
          {
            "q": "أين يقع الرابط في جملة: (الحديقةُ أزهارُها متفتحةٌ)؟",
            "a": "الهاء المتصلة بـ (أزهارُها).",
            "options": [
              "الهاء المتصلة بـ (أزهارُها).",
              "كلمة الحديقة فقط",
              "كلمة متفتحة فقط",
              "لا رابط فيها"
            ],
            "correct": 0
          },
          {
            "q": "كلمة (اسم) تبدأ بألف وصل لأنها:",
            "a": "من الأسماء المسموعة لألف الوصل.",
            "options": [
              "من الأسماء المسموعة لألف الوصل.",
              "فعل ماضٍ رباعي",
              "حرف جر",
              "فعل أمر ثلاثي"
            ],
            "correct": 0
          },
          {
            "q": "كيف نُعرب خبر الجملة الاسمية؟",
            "a": "في محل رفع خبر المبتدأ.",
            "options": [
              "في محل رفع خبر المبتدأ.",
              "مرفوع بالضمة الظاهرة دائماً",
              "منصوب بالفتحة دائماً",
              "مجرور بالكسرة دائماً"
            ],
            "correct": 0
          },
          {
            "q": "الفعل (اكتب) يبدأ بألف وصل لأنه:",
            "a": "أمر الفعل الثلاثي.",
            "options": [
              "أمر الفعل الثلاثي.",
              "ماضي الرباعي",
              "حرف قطع",
              "مصدر سداسي"
            ],
            "correct": 0
          },
          {
            "q": "ما نوع الخبر في: (الطلابُ يذاكرون دروسَهم)؟",
            "a": "خبر جملة فعلية.",
            "options": [
              "خبر جملة فعلية.",
              "خبر مفرد",
              "خبر شبه جملة",
              "خبر جملة اسمية"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep1-math-alg",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الأول الإعدادي",
    "subject": "الرياضيات — الجبر والهندسة",
    "bookTitle": "الرياضيات — الحدود والمقادير الجبرية والأسس",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep1-math-alg-l1",
        "title": "الحدود والمقادير الجبرية ودرجتها وجمع وطرح الحدود المتشابهة",
        "plan": [
          "تحديد درجة الحد الجبري ودرجة المقدار الجبري.",
          "التمييز بين الحدود المتشابهة والحدود غير المتشابهة.",
          "إجراء جمع وطرح المقادير الجبرية بدقة."
        ],
        "summary": "درجة الحد الجبري هي مجموع أسس الرموز الجبرية الداخلة فيه، والحد المطلق درجته صفر، ودرجة المقدار الجبري هي أعلى درجة بين حدوده.\n\nتُجمع وتُطرح الحدود الجبرية المتشابهة فقط بجمع أو طرح معاملاتها مع بقاء الرموز والأسس كما هي.",
        "points": [
          {
            "title": "درجة الحد والمقدار",
            "detail": "الحد: مجموع أسس الرموز؛ المقدار: أعلى درجة لأي حد فيه."
          },
          {
            "title": "الحدود المتشابهة",
            "detail": "تتشابه إذا اتفقت الرموز والأسس معاً."
          },
          {
            "title": "الجمع والطرح",
            "detail": "نجمع أو نطرح المعاملات العددية للحدود المتشابهة فقط."
          }
        ],
        "mindMap": [
          {
            "title": "الحد الجبري",
            "children": [
              "معامل × رموز بأُسس",
              "درجة الحد = مجموع الأسس",
              "الحد المطلق درجته (0)"
            ]
          },
          {
            "title": "المقدار الجبري",
            "children": [
              "مجموع أو فرق حدود",
              "درجة المقدار = أعلى درجة",
              "ترتيب الحدود"
            ]
          },
          {
            "title": "العمليات",
            "children": [
              "تجميع المتشابه فقط",
              "ثبات الرموز والأسس",
              "التحقق من الإشارات"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما درجة الحد الجبري 4 س³ ص²؟",
            "a": "الدرجة الخامسة.",
            "options": [
              "الدرجة الخامسة.",
              "الدرجة الثالثة",
              "الدرجة الثانية",
              "الدرجة الرابعة"
            ],
            "correct": 0
          },
          {
            "q": "ما درجة الحد المطلق (7)؟",
            "a": "الدرجة الصفرية.",
            "options": [
              "الدرجة الصفرية.",
              "الدرجة الأولى",
              "الدرجة السابعة",
              "غير محدد"
            ],
            "correct": 0
          },
          {
            "q": "أي حد يشبه الحد الجبري 3 أ² ب؟",
            "a": "-5 أ² ب.",
            "options": [
              "-5 أ² ب.",
              "3 أ ب²",
              "3 أ² ب²",
              "3 أ³ ب"
            ],
            "correct": 0
          },
          {
            "q": "ما ناتج جمع 6 س + 4 س؟",
            "a": "10 س.",
            "options": [
              "10 س.",
              "10 س²",
              "24 س",
              "2 س"
            ],
            "correct": 0
          },
          {
            "q": "ما درجة المقدار الجبري 2 س² + 5 س⁴ - 9؟",
            "a": "الدرجة الرابعة.",
            "options": [
              "الدرجة الرابعة.",
              "الدرجة الثانية",
              "الدرجة الصفرية",
              "الدرجة التاسعة"
            ],
            "correct": 0
          },
          {
            "q": "ما ناتج طرح (8 ص - 3 ص)؟",
            "a": "5 ص.",
            "options": [
              "5 ص.",
              "11 ص",
              "5 ص²",
              "24 ص"
            ],
            "correct": 0
          },
          {
            "q": "في الحد الجبري -7 س²، ما المعامل العددي؟",
            "a": "-7.",
            "options": [
              "-7.",
              "2",
              "س²",
              "7"
            ],
            "correct": 0
          },
          {
            "q": "لماذا لا نجمع 3 س + 2 ص كحد واحد؟",
            "a": "لأنهما غير متشابهين لاختلاف الرمز.",
            "options": [
              "لأنهما غير متشابهين لاختلاف الرمز.",
              "لأن الأعداد زوجية",
              "لأن الأس 1",
              "لأن الجمع ممنوع"
            ],
            "correct": 0
          },
          {
            "q": "ما درجة الحد الجبري 9 أ؟",
            "a": "الدرجة الأولى.",
            "options": [
              "الدرجة الأولى.",
              "الدرجة التاسعة",
              "الدرجة الصفرية",
              "الدرجة الثانية"
            ],
            "correct": 0
          },
          {
            "q": "عند جمع الحدود المتشابهة، ماذا نفعل للرموز والأسس؟",
            "a": "نبقيها كما هي ونجمع المعاملات فقط.",
            "options": [
              "نبقيها كما هي ونجمع المعاملات فقط.",
              "نجمع الأسس دائماً",
              "نحذف الرموز",
              "نضرب الأسس"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep1-sci-atom",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الأول الإعدادي",
    "subject": "العلوم",
    "bookTitle": "علوم الصف الأول الإعدادي — الذرة والعدد الذري والكتلي والتوزيع",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep1-sci-atom-l1",
        "title": "تركيب الذرة والعدد الذري والعدد الكتلي ومستويات الطاقة",
        "plan": [
          "تحديد مكونات الذرة وشحنة كل جسيم.",
          "حساب العدد الذري والعدد الكتلي وعدد النيوترونات.",
          "توزيع الإلكترونات في مستويات الطاقة الرئيسية."
        ],
        "summary": "تتكوّن الذرة من نواة موجبة تضم بروتونات موجبة ونيوترونات متعادلة، وتدور حولها إلكترونات سالبة في مستويات الطاقة.\n\nالعدد الذري هو عدد البروتونات، والعدد الكتلي هو مجموع البروتونات والنيوترونات، ويتشبع كل مستوى طاقة رئيسي (حتى الرابع) بـ 2n² إلكتروناً.",
        "points": [
          {
            "title": "العدد الذري والكتلي",
            "detail": "الذري = البروتونات؛ الكتلي = البروتونات + النيوترونات."
          },
          {
            "title": "التعادل الكهربائي",
            "detail": "تتساوى البروتونات الموجبة والإلكترونات السالبة في الذرة المتعادلة."
          },
          {
            "title": "مستويات الطاقة",
            "detail": "تتشبع وفق 2n² حيث n رقم المستوى."
          }
        ],
        "mindMap": [
          {
            "title": "مكونات الذرة",
            "children": [
              "النواة: بروتونات (+) ونيوترونات (متعادلة)",
              "الإلكترونات (-)",
              "الكتلة في النواة"
            ]
          },
          {
            "title": "الأعداد",
            "children": [
              "العدد الذري = البروتونات",
              "العدد الكتلي = البروتونات + النيوترونات",
              "النيوترونات = الكتلي - الذري"
            ]
          },
          {
            "title": "التوزيع الإلكتروني",
            "children": [
              "مستويات K, L, M, N",
              "القاعدة 2n²",
              "الأقل طاقة أولاً"
            ]
          }
        ],
        "questions": [
          {
            "q": "بماذا يساوي العدد الذري في الذرة المتعادلة؟",
            "a": "بعدد البروتونات الموجبة.",
            "options": [
              "بعدد البروتونات الموجبة.",
              "بمجموع البروتونات والنيوترونات",
              "بعدد النيوترونات فقط",
              "بعدد المدارات"
            ],
            "correct": 0
          },
          {
            "q": "عنصر عدده الذري 11 ونيوتروناته 12، ما عدده الكتلي؟",
            "a": "23.",
            "options": [
              "23.",
              "1",
              "12",
              "22"
            ],
            "correct": 0
          },
          {
            "q": "بأقصى عدد من الإلكترونات يتشبع مستوى الطاقة الثاني (L)؟",
            "a": "8 إلكترونات.",
            "options": [
              "8 إلكترونات.",
              "2 إلكترون",
              "18 إلكتروناً",
              "32 إلكتروناً"
            ],
            "correct": 0
          },
          {
            "q": "أي جسيم متعادل الشحنة داخل الذرة؟",
            "a": "النيوترون.",
            "options": [
              "النيوترون.",
              "البروتون",
              "الإلكترون",
              "الأيون"
            ],
            "correct": 0
          },
          {
            "q": "كيف نحسب عدد النيوترونات؟",
            "a": "العدد الكتلي - العدد الذري.",
            "options": [
              "العدد الكتلي - العدد الذري.",
              "الكتلي + الذري",
              "الذري × 2",
              "الكتلي ÷ 2"
            ],
            "correct": 0
          },
          {
            "q": "ما التوزيع الإلكتروني لذرة عددها الذري 12؟",
            "a": "2، 8، 2.",
            "options": [
              "2، 8، 2.",
              "2، 10",
              "8، 4",
              "2، 8، 1، 1"
            ],
            "correct": 0
          },
          {
            "q": "لماذا الذرة متعادلة كهربائياً؟",
            "a": "لتساوي البروتونات الموجبة والإلكترونات السالبة.",
            "options": [
              "لتساوي البروتونات الموجبة والإلكترونات السالبة.",
              "لعدم وجود إلكترونات",
              "لأن النيوترونات موجبة",
              "لأن النواة سالبة"
            ],
            "correct": 0
          },
          {
            "q": "أي مستوى طاقة هو الأقل طاقة؟",
            "a": "المستوى الأول (K).",
            "options": [
              "المستوى الأول (K).",
              "المستوى الثالث (M)",
              "المستوى الرابع (N)",
              "المستوى الأخير"
            ],
            "correct": 0
          },
          {
            "q": "عنصر عدده الكتلي 27 والذري 13، كم نيوتروناً فيه؟",
            "a": "14 نيوتروناً.",
            "options": [
              "14 نيوتروناً.",
              "40",
              "13",
              "27"
            ],
            "correct": 0
          },
          {
            "q": "ما قاعدة تشبع مستوى الطاقة (حتى الرابع)؟",
            "a": "2n².",
            "options": [
              "2n².",
              "n²",
              "2n + 1",
              "n / 2"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep1-geo-earth",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الأول الإعدادي",
    "subject": "الدراسات الاجتماعية — الجغرافيا والتاريخ",
    "bookTitle": "الدراسات الاجتماعية — شكل الأرض وخطوط الطول ودوائر العرض وعصور مصر",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep1-geo-earth-l1",
        "title": "شكل الأرض وخطوط الطول ودوائر العرض وفروق التوقيت",
        "plan": [
          "تفسير الشكل شبه الكروي للأرض وأثره على الحرارة والمناخ.",
          "التمييز بين خطوط الطول ودوائر العرض.",
          "حساب فروق التوقيت (4 دقائق لكل خط طول)."
        ],
        "summary": "الأرض شبه كروية مما يسبب اختلاف زاوية سقوط أشعة الشمس وتنوع المناخ؛ وخطوط الطول (360 خطاً) تحدد الشرق والغرب والزمن (4 دقائق لكل خط طول)، بينما دوائر العرض تحدد الشمال والجنوب والمناطق الحرارية.",
        "points": [
          {
            "title": "الفرق الزمني",
            "detail": "كل خط طول يفرق 4 دقائق؛ التوقيت يتقدم شرقاً ويتأخر غرباً."
          },
          {
            "title": "دوائر العرض",
            "detail": "تحدد الشمال والجنوب وتقسّم المناطق الحرارية."
          },
          {
            "title": "الشكل شبه الكروي",
            "detail": "ينوّع زاوية سقوط الشمس والمناخ والبيئات."
          }
        ],
        "mindMap": [
          {
            "title": "شكل الأرض",
            "children": [
              "شبه كروية",
              "اختلاف زاوية الشمس",
              "تنوع المناخ"
            ]
          },
          {
            "title": "خطوط الطول",
            "children": [
              "360 خطاً (جرينتش 0°)",
              "تحديد الشرق والغرب",
              "4 دقائق لكل خط طول"
            ]
          },
          {
            "title": "دوائر العرض",
            "children": [
              "موازية للاستواء (0°)",
              "تحديد الشمال والجنوب",
              "المناطق الحرارية"
            ]
          }
        ],
        "questions": [
          {
            "q": "كم يبلغ فرق الزمن بين كل خط طول والذي يليه؟",
            "a": "4 دقائق.",
            "options": [
              "4 دقائق.",
              "10 دقائق",
              "60 دقيقة",
              "دقيقة واحدة"
            ],
            "correct": 0
          },
          {
            "q": "ما وظيفة خطوط الطول؟",
            "a": "تحديد الموقع شرقاً وغرباً وحساب فروق التوقيت.",
            "options": [
              "تحديد الموقع شرقاً وغرباً وحساب فروق التوقيت.",
              "تحديد المناطق الحرارية فقط",
              "قياس ارتفاع الجبال",
              "تحديد عمق البحار"
            ],
            "correct": 0
          },
          {
            "q": "ما وظيفة دوائر العرض؟",
            "a": "تحديد الموقع شمالاً وجنوباً وتقسيم المناطق الحرارية.",
            "options": [
              "تحديد الموقع شمالاً وجنوباً وتقسيم المناطق الحرارية.",
              "حساب الزمن فقط",
              "تحديد الرياح فقط",
              "قياس المحيطات"
            ],
            "correct": 0
          },
          {
            "q": "لماذا يتنوع المناخ على سطح الأرض؟",
            "a": "بسبب الشكل شبه الكروي واختلاف زاوية سقوط الشمس.",
            "options": [
              "بسبب الشكل شبه الكروي واختلاف زاوية سقوط الشمس.",
              "لأن الأرض مسطحة",
              "لثبات زاوية الشمس",
              "لانعدام الغلاف الجوي"
            ],
            "correct": 0
          },
          {
            "q": "إذا كانت الساعة 12:00 ظهراً عند جرينتش (0°)، فكم تكون عند 15° شرقاً؟",
            "a": "1:00 ظهراً.",
            "options": [
              "1:00 ظهراً.",
              "11:00 صباحاً",
              "12:15 ظهراً",
              "3:00 عصراً"
            ],
            "correct": 0
          },
          {
            "q": "أي عبارة تصف دوائر العرض؟",
            "a": "دوائر أفقية متوازية تصغر نحو القطبين.",
            "options": [
              "دوائر أفقية متوازية تصغر نحو القطبين.",
              "أنصاف دوائر متساوية",
              "خطوط رأسية",
              "دائرة واحدة"
            ],
            "correct": 0
          },
          {
            "q": "كيف يتغير التوقيت شرقاً بالنسبة لجرينتش؟",
            "a": "يزداد التوقيت.",
            "options": [
              "يزداد التوقيت.",
              "يقل التوقيت",
              "يبقى صفراً",
              "يتحول لليل فوراً"
            ],
            "correct": 0
          },
          {
            "q": "ما درجة خط الاستواء؟",
            "a": "0°.",
            "options": [
              "0°.",
              "90°",
              "23.5°",
              "66.5°"
            ],
            "correct": 0
          },
          {
            "q": "كم عدد خطوط الطول الكلي؟",
            "a": "360 خطاً.",
            "options": [
              "360 خطاً.",
              "180 خطاً",
              "90 خطاً",
              "120 خطاً"
            ],
            "correct": 0
          },
          {
            "q": "ماذا يحدث لطول دوائر العرض نحو القطبين؟",
            "a": "تصغر حتى تصبح نقطة عند القطبين.",
            "options": [
              "تصغر حتى تصبح نقطة عند القطبين.",
              "تكبر للضعف",
              "تبقى ثابتة",
              "تختفي عند 30°"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep1-en-grammar",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الأول الإعدادي",
    "subject": "اللغة الإنجليزية — القواعد والتركيب",
    "bookTitle": "English Prep 1 — Present Simple, Present Continuous & Pronouns",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep1-en-tenses-l1",
        "title": "Present Simple, Present Continuous & Subject/Object Pronouns",
        "plan": [
          "Differentiate Present Simple (routines, facts) and Present Continuous (actions now).",
          "Use correct verb forms, negatives, and questions.",
          "Apply subject and object pronouns accurately."
        ],
        "summary": "Present Simple expresses habits, routines, and general facts. Present Continuous (am/is/are + verb-ing) expresses actions happening right now. Subject pronouns precede verbs while object pronouns follow verbs or prepositions.",
        "points": [
          {
            "title": "Present Simple",
            "detail": "Routines, habits, and facts; uses do/does in questions and negatives."
          },
          {
            "title": "Present Continuous",
            "detail": "am/is/are + verb-ing for actions happening right now."
          },
          {
            "title": "Pronouns",
            "detail": "Subject pronouns before verbs; object pronouns after verbs/prepositions."
          }
        ],
        "mindMap": [
          {
            "title": "Present Simple",
            "children": [
              "Habits, routines, facts",
              "+s/-es/-ies with he/she/it",
              "don't / doesn't"
            ]
          },
          {
            "title": "Present Continuous",
            "children": [
              "am / is / are + verb-ing",
              "Happening now",
              "now, look, listen"
            ]
          },
          {
            "title": "Pronouns",
            "children": [
              "Subject: I, he, she, it, we, you, they",
              "Object: me, him, her, it, us, you, them",
              "After verb/preposition -> object"
            ]
          }
        ],
        "questions": [
          {
            "q": "Which fits 'He ___ to school every morning'?",
            "a": "goes.",
            "options": [
              "goes.",
              "is going",
              "went",
              "go"
            ],
            "correct": 0
          },
          {
            "q": "Complete: 'Listen! The birds ___ in the garden.'",
            "a": "are singing.",
            "options": [
              "are singing.",
              "sing",
              "sang",
              "sings"
            ],
            "correct": 0
          },
          {
            "q": "Choose the object pronoun: 'Please give ___ the book.'",
            "a": "me.",
            "options": [
              "me.",
              "I",
              "he",
              "they"
            ],
            "correct": 0
          },
          {
            "q": "Which word signals Present Continuous?",
            "a": "now.",
            "options": [
              "now.",
              "always",
              "every day",
              "usually"
            ],
            "correct": 0
          },
          {
            "q": "How do we negate Present Simple with 'she'?",
            "a": "she doesn't + base verb.",
            "options": [
              "she doesn't + base verb.",
              "she don't + verb",
              "she isn't + base verb always",
              "she not + verb"
            ],
            "correct": 0
          },
          {
            "q": "Choose the subject pronoun: '___ are studying science.'",
            "a": "We.",
            "options": [
              "We.",
              "Me",
              "Him",
              "Her"
            ],
            "correct": 0
          },
          {
            "q": "Which expresses a general fact?",
            "a": "Water boils at 100°C.",
            "options": [
              "Water boils at 100°C.",
              "Ali is running now.",
              "We went yesterday.",
              "They are watching now."
            ],
            "correct": 0
          },
          {
            "q": "What is the object pronoun for 'they'?",
            "a": "them.",
            "options": [
              "them.",
              "they",
              "we",
              "he"
            ],
            "correct": 0
          },
          {
            "q": "Why use 'is writing' in 'She is writing now'?",
            "a": "The action is happening at the moment of speaking.",
            "options": [
              "The action is happening at the moment of speaking.",
              "Past habit",
              "Plural subject",
              "Passive form"
            ],
            "correct": 0
          },
          {
            "q": "Complete: 'Do you ___ English weekly?'",
            "a": "study.",
            "options": [
              "study.",
              "studies",
              "studying",
              "studied"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep2-sci-wave",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثاني الإعدادي",
    "subject": "العلوم",
    "bookTitle": "علوم الصف الثاني الإعدادي — الحركة الموجية والصوت والضوء",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep2-sci-wave-l1",
        "title": "الموجات الميكانيكية والكهرومغناطيسية والمستعرضة والطولية وسرعة الموجة",
        "plan": [
          "التمييز بين الموجات الميكانيكية والكهرومغناطيسية.",
          "التمييز بين الموجات المستعرضة والطولية.",
          "تطبيق قانون انتشار الموجة وحساب التردد والزمن الدوري."
        ],
        "summary": "الموجات الميكانيكية تحتاج إلى وسط مادي ولا تنتشر في الفراغ (كالصوت)، والكهرومغناطيسية تنتشر في الفراغ والأوساط (كالضوء)؛ وسرعة انتشار الموجة تساوي التردد × الطول الموجي.",
        "points": [
          {
            "title": "ميكانيكية وكهرومغناطيسية",
            "detail": "الميكانيكية تحتاج وسطاً مادياً، والكهرومغناطيسية تنتشر في الفراغ."
          },
          {
            "title": "مستعرضة وطولية",
            "detail": "المستعرضة (قمة وقاع)، والطولية (تضاغط وتخلخل)."
          },
          {
            "title": "سرعة الموجة",
            "detail": "السرعة = التردد × الطول الموجي."
          }
        ],
        "mindMap": [
          {
            "title": "تصنيف الموجات",
            "children": [
              "ميكانيكية (تحتاج وسطاً)",
              "كهرومغناطيسية (تنتشر في الفراغ)",
              "نقل الطاقة"
            ]
          },
          {
            "title": "أنواع الموجات",
            "children": [
              "مستعرضة: قمم وقيعان",
              "طولية: تضاغطات وتخلخلات",
              "الطول الموجي والتردد"
            ]
          },
          {
            "title": "القوانين",
            "children": [
              "السرعة = التردد × الطول الموجي",
              "التردد = عدد الاهتزازات / الزمن",
              "الزمن الدوري = 1 / التردد"
            ]
          }
        ],
        "questions": [
          {
            "q": "أي موجة تُعد موجة ميكانيكية؟",
            "a": "موجات الصوت.",
            "options": [
              "موجات الصوت.",
              "موجات الضوء",
              "موجات الراديو",
              "الأشعة تحت الحمراء"
            ],
            "correct": 0
          },
          {
            "q": "تتكوّن الموجة المستعرضة من:",
            "a": "قمم وقيعان.",
            "options": [
              "قمم وقيعان.",
              "تضاغطات وتخلخلات",
              "شحنات ساكنة",
              "نقاط ثابتة"
            ],
            "correct": 0
          },
          {
            "q": "تتكوّن الموجة الطولية من:",
            "a": "تضاغطات وتخلخلات.",
            "options": [
              "تضاغطات وتخلخلات.",
              "قمم وقيعان فقط",
              "مجالات مغناطيسية",
              "أشعة ضوئية"
            ],
            "correct": 0
          },
          {
            "q": "ما قانون سرعة انتشار الموجة؟",
            "a": "التردد × الطول الموجي.",
            "options": [
              "التردد × الطول الموجي.",
              "التردد ÷ الطول الموجي",
              "الزمن ÷ المسافة",
              "السعة + التردد"
            ],
            "correct": 0
          },
          {
            "q": "موجة ترددها 50 هرتز وطولها الموجي 2 متر، ما سرعتها؟",
            "a": "100 متر / ثانية.",
            "options": [
              "100 متر / ثانية.",
              "25 م/ث",
              "52 م/ث",
              "0.04 م/ث"
            ],
            "correct": 0
          },
          {
            "q": "لماذا لا نسمع صوت انفجارات الفضاء في الفراغ؟",
            "a": "لأن الصوت موجة ميكانيكية تحتاج وسطاً مادياً.",
            "options": [
              "لأن الصوت موجة ميكانيكية تحتاج وسطاً مادياً.",
              "لأن الصوت يساوي سرعة الضوء",
              "لأن الفراغ يضاعف الصوت",
              "لعدم وجود عيون"
            ],
            "correct": 0
          },
          {
            "q": "إذا كان الزمن الدوري 0.2 ثانية، فما التردد؟",
            "a": "5 هرتز.",
            "options": [
              "5 هرتز.",
              "0.2 هرتز",
              "2 هرتز",
              "10 هرتز"
            ],
            "correct": 0
          },
          {
            "q": "وحدة قياس التردد هي:",
            "a": "الهرتز.",
            "options": [
              "الهرتز.",
              "المتر",
              "الثانية",
              "الأمبير"
            ],
            "correct": 0
          },
          {
            "q": "ما الفرق بين الكهرومغناطيسية والميكانيكية؟",
            "a": "الكهرومغناطيسية تنتشر في الفراغ والميكانيكية تحتاج وسطاً.",
            "options": [
              "الكهرومغناطيسية تنتشر في الفراغ والميكانيكية تحتاج وسطاً.",
              "الميكانيكية أسرع من الضوء",
              "الكهرومغناطيسية لا تنقل طاقة",
              "لا فرق"
            ],
            "correct": 0
          },
          {
            "q": "ماذا تنقل الموجة؟",
            "a": "الطاقة في اتجاه انتشارها.",
            "options": [
              "الطاقة في اتجاه انتشارها.",
              "جزيئات الوسط لمسافات بعيدة",
              "الكتلة الثابتة فقط",
              "توقف الحركة"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep2-math-factor",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثاني الإعدادي",
    "subject": "الرياضيات — الجبر والهندسة",
    "bookTitle": "الرياضيات — تحليل المقادير الجبرية وتطابق المثلثات",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep2-math-factor-l1",
        "title": "تحليل الفرق بين مربعين والمقدار الثلاثي وحالات تطابق المثلثات",
        "plan": [
          "تحليل الفرق بين مربعين.",
          "تحليل المقدار الثلاثي البسيط.",
          "تطبيق حالات تطابق المثلثات ونتائجها."
        ],
        "summary": "أ² - ب² = (أ - ب)(أ + ب)، وفي المقدار الثلاثي البسيط نبحث عن عددين حاصل ضربهما الحد الثالث ومجموعهما معامل الحد الأوسط؛ وينتج عن تطابق المثلثات تساوي الأضلاع والزوايا المتناظرة.",
        "points": [
          {
            "title": "الفرق بين مربعين",
            "detail": "أ² - ب² = (أ - ب)(أ + ب)."
          },
          {
            "title": "المقدار الثلاثي البسيط",
            "detail": "عددان حاصل ضربهما الحد الثالث ومجموعهما معامل الأوسط."
          },
          {
            "title": "تطابق المثلثات",
            "detail": "تتساوى الأضلاع المتناظرة والزوايا المتناظرة."
          }
        ],
        "mindMap": [
          {
            "title": "الفرق بين مربعين",
            "children": [
              "أ² - ب² = (أ - ب)(أ + ب)",
              "جذر تربيعي للحدين",
              "إشارة طرح"
            ]
          },
          {
            "title": "المقدار الثلاثي",
            "children": [
              "عاملا الحد المطلق",
              "مجموعهما يساوي معامل الأوسط",
              "مراعاة الإشارات"
            ]
          },
          {
            "title": "تطابق المثلثات",
            "children": [
              "ضلعان وزاوية محصورة",
              "زاويتان وضلع / وتر وضلع في قائم",
              "ثلاثة أضلاع"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما تحليل المقدار (س² - 9)؟",
            "a": "(س - 3)(س + 3).",
            "options": [
              "(س - 3)(س + 3).",
              "(س - 9)(س + 1)",
              "(س - 3)²",
              "(س + 9)(س + 9)"
            ],
            "correct": 0
          },
          {
            "q": "ما تحليل المقدار الثلاثي (س² + 5س + 6)؟",
            "a": "(س + 2)(س + 3).",
            "options": [
              "(س + 2)(س + 3).",
              "(س + 1)(س + 6)",
              "(س - 2)(س - 3)",
              "(س + 5)(س + 1)"
            ],
            "correct": 0
          },
          {
            "q": "عددان حاصل ضربهما (+8) ومجموعهما (-6)؟",
            "a": "-2 و -4.",
            "options": [
              "-2 و -4.",
              "+2 و +4",
              "-8 و +1",
              "+6 و +2"
            ],
            "correct": 0
          },
          {
            "q": "إذا تطابق مثلثان، فكل زاوية في الأول تساوي:",
            "a": "الزاوية المناظرة في الثاني.",
            "options": [
              "الزاوية المناظرة في الثاني.",
              "نصفها دائماً",
              "ضعفها دائماً",
              "مكملتها دائماً"
            ],
            "correct": 0
          },
          {
            "q": "أي حالة لا تكفي وحدها للتطابق؟",
            "a": "تطابق الزوايا الثلاث فقط.",
            "options": [
              "تطابق الزوايا الثلاث فقط.",
              "الأضلاع الثلاثة",
              "ضلعان وزاوية محصورة",
              "وتر وضلع في قائم"
            ],
            "correct": 0
          },
          {
            "q": "ما تحليل المقدار (4ص² - 1)؟",
            "a": "(2ص - 1)(2ص + 1).",
            "options": [
              "(2ص - 1)(2ص + 1).",
              "(4ص - 1)(ص + 1)",
              "(2ص - 1)²",
              "(ص - 4)(ص + 1)"
            ],
            "correct": 0
          },
          {
            "q": "في (س² - 7س + 10)، إشارتا القوسين تكونان:",
            "a": "متشابهتين وسالبتين.",
            "options": [
              "متشابهتين وسالبتين.",
              "مختلفتين دائماً",
              "موجبتين دائماً",
              "أحدهما صفر"
            ],
            "correct": 0
          },
          {
            "q": "إذا طابق الضلع أ ب الضلع س ص وكان أ ب = 7 سم، فـ س ص يساوي:",
            "a": "7 سم.",
            "options": [
              "7 سم.",
              "14 سم",
              "3.5 سم",
              "غير معروف"
            ],
            "correct": 0
          },
          {
            "q": "أي مقدار يُعد فرقاً بين مربعين؟",
            "a": "س² - 16.",
            "options": [
              "س² - 16.",
              "س² + 16",
              "س³ - 8",
              "س + 16"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نضرب القوسين بعد التحليل؟",
            "a": "للتحقق من صحة التحليل والإشارات.",
            "options": [
              "للتحقق من صحة التحليل والإشارات.",
              "لتغيير المتغيرات",
              "لحذف الأوسط",
              "لإضافة ثابت"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep2-hist-madina",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثاني الإعدادي",
    "subject": "الدراسات الاجتماعية — التاريخ والجغرافيا",
    "bookTitle": "الدراسات الاجتماعية — بناء الدولة في المدينة وموقع الوطن العربي",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep2-hist-madina-l1",
        "title": "دعائم المجتمع في المدينة المنورة وأهمية الموقع والمناخ العربي",
        "plan": [
          "دراسة دعائم بناء المجتمع (المسجد، المؤاخاة، صحيفة المدينة).",
          "تحديد أهمية موقع الوطن العربي ومظاهر السطح.",
          "ربط الموقع والتضاريس بتنوع المناخ."
        ],
        "summary": "قام بناء المجتمع في المدينة على المسجد والمؤاخاة وصحيفة المدينة؛ ويتميز الوطن العربي بموقع متوسط وممرات مائية مهمة وتنوع في الجبال والهضاب والسهول والمناخ.",
        "points": [
          {
            "title": "دعائم المجتمع",
            "detail": "المسجد للعبادة والشورى والتعليم، والمؤاخاة للتكافل، والصحيفة لتنظيم الحقوق."
          },
          {
            "title": "الأهمية الاستراتيجية",
            "detail": "الموقع المتوسط والتحكم في الممرات المائية وقناة السويس."
          },
          {
            "title": "تنوع السطح والمناخ",
            "detail": "جبال التوائية وانكسارية وهضاب وسهول وتنوع مناخي."
          }
        ],
        "mindMap": [
          {
            "title": "بناء الدولة في المدينة",
            "children": [
              "بناء المسجد",
              "المؤاخاة",
              "صحيفة المدينة"
            ]
          },
          {
            "title": "الوطن العربي",
            "children": [
              "موقع متوسط وممرات مائية",
              "جبال أطلس والبحر الأحمر",
              "سهول فيضية وساحلية"
            ]
          },
          {
            "title": "المناخ",
            "children": [
              "دوائر العرض",
              "المسطحات المائية",
              "التضاريس والارتفاع"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما أولى دعائم بناء المجتمع في المدينة المنورة؟",
            "a": "بناء المسجد والمؤاخاة وصحيفة المدينة.",
            "options": [
              "بناء المسجد والمؤاخاة وصحيفة المدينة.",
              "بناء السدود",
              "إلغاء التجارة",
              "عزل المدينة"
            ],
            "correct": 0
          },
          {
            "q": "ماذا حققت المؤاخاة بين المهاجرين والأنصار؟",
            "a": "التكافل والتآخي والتعاون.",
            "options": [
              "التكافل والتآخي والتعاون.",
              "انقسام المجتمع",
              "إضعاف الروابط",
              "إيقاف العمل"
            ],
            "correct": 0
          },
          {
            "q": "أي جبال تُعد انكسارية في الوطن العربي؟",
            "a": "جبال البحر الأحمر وجبال الشام.",
            "options": [
              "جبال البحر الأحمر وجبال الشام.",
              "جبال أطلس",
              "جبال زاجروس",
              "جبال كردستان"
            ],
            "correct": 0
          },
          {
            "q": "أي جبال تُعد التوائية؟",
            "a": "جبال أطلس.",
            "options": [
              "جبال أطلس.",
              "جبال البحر الأحمر",
              "جبال الشام",
              "جبال الحجاز"
            ],
            "correct": 0
          },
          {
            "q": "ما الممر المائي الذي يربط الأحمر بالمتوسط؟",
            "a": "قناة السويس.",
            "options": [
              "قناة السويس.",
              "مضيق جبل طارق",
              "مضيق هرمز",
              "مضيق باب المندب"
            ],
            "correct": 0
          },
          {
            "q": "تتميز السهول الفيضية بـ:",
            "a": "تربة خصبة وتركز السكان.",
            "options": [
              "تربة خصبة وتركز السكان.",
              "انعدام المياه",
              "صخور بركانية فقط",
              "خلوها من الزراعة"
            ],
            "correct": 0
          },
          {
            "q": "أي عامل يؤثر في مناخ الوطن العربي؟",
            "a": "دوائر العرض والقرب من المسطحات والتضاريس.",
            "options": [
              "دوائر العرض والقرب من المسطحات والتضاريس.",
              "عدد السكان فقط",
              "لون التربة فقط",
              "طول السواحل دون حرارة"
            ],
            "correct": 0
          },
          {
            "q": "أكبر هضبة في الجناح الأفريقي العربي هي:",
            "a": "هضبة أفريقيا الشمالية.",
            "options": [
              "هضبة أفريقيا الشمالية.",
              "هضبة بادية الشام",
              "هضبة نجد",
              "هضبة حضرموت"
            ],
            "correct": 0
          },
          {
            "q": "لماذا اكتسب الوطن العربي أهمية استراتيجية؟",
            "a": "لتوسطه القارات وتحكمه في طرق التجارة والممرات.",
            "options": [
              "لتوسطه القارات وتحكمه في طرق التجارة والممرات.",
              "لعزلته عن البحار",
              "لمناخه القطبي",
              "لعدم وجود مضائق"
            ],
            "correct": 0
          },
          {
            "q": "تنخفض الحرارة كلما:",
            "a": "ارتفعنا عن مستوى سطح البحر.",
            "options": [
              "ارتفعنا عن مستوى سطح البحر.",
              "اقتربنا من الاستواء فقط",
              "زاد عدد السكان",
              "جفّ النهر"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep3-math-trig",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثالث الإعدادي",
    "subject": "الرياضيات — الجبر وحساب المثلثات والهندسة",
    "bookTitle": "الرياضيات — النسب المثلثية وحساب المثلثات والهندسة الدائرية",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep3-trig-l1",
        "title": "النسب المثلثية الأساسية للزاوية الحادة وزوايا الدائرة",
        "plan": [
          "تحديد المقابل والمجاور والوتر في المثلث القائم.",
          "حساب الجيب وجيب التمام والظل.",
          "ربط الزاوية المركزية والمحيطية في الدائرة."
        ],
        "summary": "في المثلث القائم: الجيب = المقابل ÷ الوتر، جيب التمام = المجاور ÷ الوتر، الظل = المقابل ÷ المجاور؛ وفي الدائرة قياس الزاوية المحيطية يساوي نصف قياس المركزية المشتركة معها في القوس.",
        "points": [
          {
            "title": "النسب المثلثية",
            "detail": "الجيب وجيب التمام والظل لزاوية حادة في مثلث قائم."
          },
          {
            "title": "الظل والجيب وجيب التمام",
            "detail": "الظل = الجيب ÷ جيب التمام."
          },
          {
            "title": "المحيطية والمركزية",
            "detail": "المحيطية تساوي نصف المركزية المشتركة معها في القوس."
          }
        ],
        "mindMap": [
          {
            "title": "المثلث القائم",
            "children": [
              "الوتر مقابل للقائمة",
              "المقابل والمجاور للزاوية الحادة",
              "نسب ثلاث"
            ]
          },
          {
            "title": "النسب الثلاث",
            "children": [
              "الجيب = المقابل / الوتر",
              "جيب التمام = المجاور / الوتر",
              "الظل = المقابل / المجاور"
            ]
          },
          {
            "title": "الدائرة",
            "children": [
              "المركزية = قياس القوس",
              "المحيطية = نصف المركزية",
              "المحيطية في نصف دائرة قائمة"
            ]
          }
        ],
        "questions": [
          {
            "q": "يُعرّف جيب الزاوية الحادة بأنه:",
            "a": "المقابل ÷ الوتر.",
            "options": [
              "المقابل ÷ الوتر.",
              "المجاور ÷ الوتر",
              "المقابل ÷ المجاور",
              "الوتر ÷ المقابل"
            ],
            "correct": 0
          },
          {
            "q": "يُعرّف جيب تمام الزاوية الحادة بأنه:",
            "a": "المجاور ÷ الوتر.",
            "options": [
              "المجاور ÷ الوتر.",
              "المقابل ÷ الوتر",
              "المقابل ÷ المجاور",
              "المجاور ÷ المقابل"
            ],
            "correct": 0
          },
          {
            "q": "يُعرّف ظل الزاوية الحادة بأنه:",
            "a": "المقابل ÷ المجاور.",
            "options": [
              "المقابل ÷ المجاور.",
              "المقابل ÷ الوتر",
              "المجاور ÷ الوتر",
              "الوتر ÷ المجاور"
            ],
            "correct": 0
          },
          {
            "q": "يساوي ظل الزاوية الحادة أيضاً:",
            "a": "الجيب ÷ جيب التمام.",
            "options": [
              "الجيب ÷ جيب التمام.",
              "الجيب × جيب التمام",
              "1 ÷ الجيب",
              "جيب التمام ÷ الجيب"
            ],
            "correct": 0
          },
          {
            "q": "إذا كانت الزاوية المركزية 80°، فالمحيطية المشتركة معها في القوس تساوي:",
            "a": "40°.",
            "options": [
              "40°.",
              "80°",
              "160°",
              "100°"
            ],
            "correct": 0
          },
          {
            "q": "قياس الزاوية المحيطية في نصف دائرة يساوي:",
            "a": "90°.",
            "options": [
              "90°.",
              "45°",
              "180°",
              "60°"
            ],
            "correct": 0
          },
          {
            "q": "إذا كان المقابل 3 سم والوتر 5 سم، فالجيب يساوي:",
            "a": "3/5.",
            "options": [
              "3/5.",
              "4/5",
              "3/4",
              "5/3"
            ],
            "correct": 0
          },
          {
            "q": "إذا تساوى المقابل والمجاور لزاوية حادة، فظلها يساوي:",
            "a": "1.",
            "options": [
              "1.",
              "0",
              "2",
              "غير معرفة"
            ],
            "correct": 0
          },
          {
            "q": "زاويتان محيطيتان على قوس واحد تكونان:",
            "a": "متساويتان في القياس.",
            "options": [
              "متساويتان في القياس.",
              "مجموعهما 180° دائماً",
              "إحداهما ضعف الأخرى",
              "لا علاقة"
            ],
            "correct": 0
          },
          {
            "q": "أين يقع الوتر في المثلث القائم؟",
            "a": "مقابلاً للزاوية القائمة.",
            "options": [
              "مقابلاً للزاوية القائمة.",
              "مقابلاً لحادة فقط",
              "أقصر ضلع",
              "خارج المثلث"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep3-sci-motion",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثالث الإعدادي",
    "subject": "العلوم",
    "bookTitle": "علوم الصف الثالث الإعدادي — الحركة والسرعة والعجلة",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep3-sci-motion-l1",
        "title": "السرعة المنتظمة والسرعة المتوسطة والعجلة",
        "plan": [
          "التمييز بين السرعة المنتظمة والسرعة المتوسطة.",
          "حساب السرعة والعجلة وتحديد إشارتها.",
          "تطبيق وحدات القياس."
        ],
        "summary": "السرعة = المسافة ÷ الزمن، والسرعة المتوسطة = المسافة الكلية ÷ الزمن الكلي، والعجلة = التغير في السرعة ÷ الزمن وتكون موجبة بزيادة السرعة وسالبة بتناقصها وصفرية في الحركة المنتظمة.",
        "points": [
          {
            "title": "السرعة والمتوسطة",
            "detail": "السرعة = المسافة ÷ الزمن؛ والمتوسطة = المسافة الكلية ÷ الزمن الكلي."
          },
          {
            "title": "العجلة",
            "detail": "معدل تغير السرعة في وحدة الزمن."
          },
          {
            "title": "إشارة العجلة",
            "detail": "موجبة عند التزايد، سالبة عند التناقص، صفر في السرعة المنتظمة."
          }
        ],
        "mindMap": [
          {
            "title": "السرعة",
            "children": [
              "المسافة / الزمن",
              "سرعة منتظمة",
              "السرعة المتوسطة"
            ]
          },
          {
            "title": "العجلة",
            "children": [
              "التغير في السرعة / الزمن",
              "عجلة موجبة",
              "عجلة سالبة"
            ]
          },
          {
            "title": "حالات خاصة",
            "children": [
              "عجلة = 0 في المنتظمة",
              "سكون ابتدائي = 0",
              "توقف نهائي = 0"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما قانون السرعة؟",
            "a": "المسافة ÷ الزمن.",
            "options": [
              "المسافة ÷ الزمن.",
              "الزمن ÷ المسافة",
              "المسافة × الزمن دائماً",
              "الزمن - المسافة"
            ],
            "correct": 0
          },
          {
            "q": "سيارة تقطع 120 متراً في 6 ثوانٍ بسرعة منتظمة، فما سرعتها؟",
            "a": "20 متر / ثانية.",
            "options": [
              "20 متر / ثانية.",
              "720 م/ث",
              "0.05 م/ث",
              "126 م/ث"
            ],
            "correct": 0
          },
          {
            "q": "تكون العجلة صفراً عندما يتحرك الجسم بـ:",
            "a": "سرعة منتظمة.",
            "options": [
              "سرعة منتظمة.",
              "عجلة موجبة ثابتة",
              "تباطؤ مستمر",
              "سقوط حر"
            ],
            "correct": 0
          },
          {
            "q": "بدأ جسم من السكون ووصل لـ 16 م/ث في 4 ثوانٍ، ما عجلته؟",
            "a": "4 م/ث².",
            "options": [
              "4 م/ث².",
              "64 م/ث²",
              "12 م/ث²",
              "0.25 م/ث²"
            ],
            "correct": 0
          },
          {
            "q": "تكون العجلة سالبة عندما:",
            "a": "تقل السرعة بمرور الزمن.",
            "options": [
              "تقل السرعة بمرور الزمن.",
              "تزداد السرعة",
              "تثبت السرعة",
              "الجسم ساكن"
            ],
            "correct": 0
          },
          {
            "q": "كيف تُعرّف السرعة المتوسطة؟",
            "a": "المسافة الكلية ÷ الزمن الكلي.",
            "options": [
              "المسافة الكلية ÷ الزمن الكلي.",
              "مجموع السرعات ÷ 2 دائماً",
              "السرعة النهائية فقط",
              "المسافة الأولى فقط"
            ],
            "correct": 0
          },
          {
            "q": "بدأ جسم من السكون يعني أن:",
            "a": "السرعة الابتدائية تساوي صفراً.",
            "options": [
              "السرعة الابتدائية تساوي صفراً.",
              "الزمن يساوي صفراً",
              "المسافة تساوي صفراً",
              "السرعة النهائية صفراً"
            ],
            "correct": 0
          },
          {
            "q": "وحدة قياس العجلة هي:",
            "a": "متر / ثانية².",
            "options": [
              "متر / ثانية².",
              "متر / ثانية",
              "ثانية / متر",
              "نيوتن"
            ],
            "correct": 0
          },
          {
            "q": "إذا توقف جسم متحرك تماماً، فسرعته النهائية تساوي:",
            "a": "صفراً.",
            "options": [
              "صفراً.",
              "ضعف الابتدائية",
              "100 م/ث",
              "قيمة موجبة"
            ],
            "correct": 0
          },
          {
            "q": "لتحويل (كم/س) إلى (م/ث) نضرب في:",
            "a": "5 ÷ 18.",
            "options": [
              "5 ÷ 18.",
              "18 ÷ 5",
              "1000",
              "3600"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-prep3-hist-egypt",
    "stage": "المرحلة الإعدادية (1 - 3 إعدادي)",
    "stageCode": "PREP",
    "grade": "الصف الثالث الإعدادي",
    "subject": "الدراسات الاجتماعية — التاريخ والجغرافيا",
    "bookTitle": "الدراسات الاجتماعية — تاريخ مصر الحديث وقارات العالم",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "prep3-hist-egypt-l1",
        "title": "مصر تحت الحكم العثماني والحملة الفرنسية وبناء الدولة الحديثة وقارات العالم",
        "plan": [
          "تحليل أحوال مصر تحت الحكم العثماني وآثار الحملة الفرنسية.",
          "تتبع خطوات بناء الدولة الحديثة.",
          "مقارنة قارات العالم وتضاريسها ومناخها."
        ],
        "summary": "اتسمت أواخر الحكم العثماني بتراجع الحرف والجمود الإداري، ولفتت الحملة الفرنسية الأنظار لأهمية موقع مصر، وشمل بناء الدولة الحديثة تطوير التعليم والإدارة والري والزراعة والصناعة؛ وفي الجغرافيا تُعد آسيا أكبر القارات مساحة وأستراليا أصغر القارات المأهولة.",
        "points": [
          {
            "title": "الحكم العثماني والحملة الفرنسية",
            "detail": "جمود إداري وتراجع اقتصادي، ثم لفت الأنظار لموقع مصر والنشاط العلمي."
          },
          {
            "title": "بناء الدولة الحديثة",
            "detail": "الاهتمام بالتعليم والبعثات والإدارة والري والزراعة والصناعة."
          },
          {
            "title": "قارات العالم",
            "detail": "آسيا هي الأكبر مساحة، وتتركز الزراعة والسكان غالباً في السهول الفيضية."
          }
        ],
        "mindMap": [
          {
            "title": "تاريخ مصر الحديث",
            "children": [
              "الحكم العثماني",
              "الحملة الفرنسية",
              "بناء الدولة الحديثة"
            ]
          },
          {
            "title": "أسس النهضة",
            "children": [
              "التعليم والبعثات",
              "الزراعة والري والصناعة",
              "تنظيم الإدارة"
            ]
          },
          {
            "title": "قارات العالم",
            "children": [
              "آسيا الأكبر وأستراليا الأصغر",
              "السهول الفيضية والأنهار",
              "تنوع المناخ والتضاريس"
            ]
          }
        ],
        "questions": [
          {
            "q": "بماذا اتسمت أحوال مصر في أواخر الحكم العثماني؟",
            "a": "بتراجع الحرف والصناعة وجمود النظم الإدارية.",
            "options": [
              "بتراجع الحرف والصناعة وجمود النظم الإدارية.",
              "بنهضة صناعية كبرى",
              "بازدهار تجاري دون عوائق",
              "استقرار إداري كامل"
            ],
            "correct": 0
          },
          {
            "q": "ما أبرز ما لفتت إليه الحملة الفرنسية أنظار العالم؟",
            "a": "أهمية موقع مصر الجغرافي والاستراتيجي.",
            "options": [
              "أهمية موقع مصر الجغرافي والاستراتيجي.",
              "قلة أهمية قناة السويس",
              "انعدام الموارد",
              "عزلة مصر"
            ],
            "correct": 0
          },
          {
            "q": "ما دور البعثات والتعليم في بناء الدولة الحديثة؟",
            "a": "إعداد كوادر متخصصة ونقل العلوم الحديثة.",
            "options": [
              "إعداد كوادر متخصصة ونقل العلوم الحديثة.",
              "إغلاق المدارس",
              "إيقاف الترجمة",
              "تقليل المهارات"
            ],
            "correct": 0
          },
          {
            "q": "ما أكبر قارات العالم مساحة؟",
            "a": "قارة آسيا.",
            "options": [
              "قارة آسيا.",
              "قارة أفريقيا",
              "قارة أوروبا",
              "قارة أستراليا"
            ],
            "correct": 0
          },
          {
            "q": "ما أصغر قارات العالم المأهولة مساحة؟",
            "a": "قارة أستراليا.",
            "options": [
              "قارة أستراليا.",
              "قارة أمريكا الجنوبية",
              "قارة أوروبا",
              "قارة آسيا"
            ],
            "correct": 0
          },
          {
            "q": "لماذا تتركز الزراعة والسكان في السهول الفيضية؟",
            "a": "لتوافر التربة الخصبة ومياه الأنهار.",
            "options": [
              "لتوافر التربة الخصبة ومياه الأنهار.",
              "لأنها قمم جبلية",
              "لأنها صحارٍ جليدية",
              "لانعدام المياه"
            ],
            "correct": 0
          },
          {
            "q": "أي عبارة تصف أثر التنظيم الإداري؟",
            "a": "توحيد القرار ورفع كفاءة إدارة الموارد.",
            "options": [
              "توحيد القرار ورفع كفاءة إدارة الموارد.",
              "تشتيت السلطة",
              "إلغاء القوانين",
              "تعطيل الخدمات"
            ],
            "correct": 0
          },
          {
            "q": "لماذا اهتمت مشروعات التحديث بالصناعة والزراعة؟",
            "a": "لتوفير السلع وتنويع الاقتصاد.",
            "options": [
              "لتوفير السلع وتنويع الاقتصاد.",
              "لإهمال الأرض",
              "لزيادة الاستيراد فقط",
              "لتقليل العمل"
            ],
            "correct": 0
          },
          {
            "q": "ما العلاقة بين التعليم الحديث والتنمية؟",
            "a": "يرفع كفاءة الإنسان ويدعم التقدم العلمي والاقتصادي.",
            "options": [
              "يرفع كفاءة الإنسان ويدعم التقدم العلمي والاقتصادي.",
              "يعطل الابتكار",
              "لا علاقة",
              "حفظ فقط"
            ],
            "correct": 0
          },
          {
            "q": "تنخفض الحرارة عند الارتفاع الكبير على الجبال بسبب:",
            "a": "الارتفاع عن مستوى سطح البحر.",
            "options": [
              "الارتفاع عن مستوى سطح البحر.",
              "زيادة السكان",
              "تغير اسم القارة",
              "انعدام الجاذبية"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec1-math-mat",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الأول الثانوي / البكالوريا",
    "subject": "الرياضيات — الجبر وحساب المثلثات",
    "bookTitle": "الرياضيات — المصفوفات والزاوية الموجهة وقياسها الدائري ودائرة الوحدة",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec1-mat-l1",
        "title": "المصفوفات والعمليات عليها والزاوية الموجهة والقياس الدائري",
        "plan": [
          "تحديد نظم المصفوفة وإجراء الجمع والطرح والضرب في عدد حقيقي.",
          "تحديد إشارة الزاوية الموجهة والوضع القياسي.",
          "التحويل بين القياس الستيني والدائري واستخدام دائرة الوحدة."
        ],
        "summary": "تُجمع وتُطرح المصفوفات المتساوية في النظم فقط، وعند الضرب في عدد حقيقي يُضرب كل عنصر فيه؛ وفي الزاوية الموجهة القياس عكس عقارب الساعة موجب ومعها سالب، ولتحويل الدرجات إلى راديان نضرب في (π ÷ 180) والراديان إلى درجات نضرب في (180 ÷ π).",
        "points": [
          {
            "title": "نظم المصفوفة",
            "detail": "صفوف × أعمدة؛ والجمع والطرح يتطلبان تساوي النظم."
          },
          {
            "title": "الزاوية الموجهة",
            "detail": "موجبة عكس عقارب الساعة وسالبة مع عقارب الساعة."
          },
          {
            "title": "القياس الدائري",
            "detail": "طول القوس ÷ نصف القطر؛ وتحويل الدرجات لراديان بـ (π ÷ 180)."
          }
        ],
        "mindMap": [
          {
            "title": "المصفوفات",
            "children": [
              "نظم (صفوف × أعمدة)",
              "جمع وطرح بنفس النظم",
              "ضرب في عدد حقيقي"
            ]
          },
          {
            "title": "الزاوية الموجهة",
            "children": [
              "وضع قياسي",
              "موجبة عكس الساعة",
              "سالبة مع الساعة"
            ]
          },
          {
            "title": "القياس الدائري",
            "children": [
              "طول القوس / نصف القطر",
              "تحويل لراديان × (π / 180)",
              "تحويل لدرجات × (180 / π)"
            ]
          }
        ],
        "questions": [
          {
            "q": "مصفوفة بها 3 صفوف وعمودان، ما نظمها؟",
            "a": "3 × 2.",
            "options": [
              "3 × 2.",
              "2 × 3",
              "3 × 3",
              "2 × 2"
            ],
            "correct": 0
          },
          {
            "q": "ما شرط جمع مصفوفتين؟",
            "a": "تساوي النظم.",
            "options": [
              "تساوي النظم.",
              "أن تكونا مربعتين فقط",
              "عناصر صحيحة فقط",
              "لا شرط"
            ],
            "correct": 0
          },
          {
            "q": "يكون قياس الزاوية الموجهة موجباً عندما يدور الضلع النهائي:",
            "a": "عكس اتجاه عقارب الساعة.",
            "options": [
              "عكس اتجاه عقارب الساعة.",
              "مع عقارب الساعة",
              "بمقدار صفر",
              "عمودياً فقط"
            ],
            "correct": 0
          },
          {
            "q": "ما القياس الدائري لزاوية 180°؟",
            "a": "π راديان.",
            "options": [
              "π راديان.",
              "π/2 راديان",
              "2π راديان",
              "π/4 راديان"
            ],
            "correct": 0
          },
          {
            "q": "القياس الدائري يساوي:",
            "a": "طول القوس ÷ نصف القطر.",
            "options": [
              "طول القوس ÷ نصف القطر.",
              "طول القوس × نصف القطر",
              "نصف القطر ÷ طول القوس",
              "طول القوس + نصف القطر"
            ],
            "correct": 0
          },
          {
            "q": "لتحويل زاوية من راديان إلى درجات نضرب في:",
            "a": "180 ÷ π.",
            "options": [
              "180 ÷ π.",
              "π ÷ 180",
              "360 ÷ π",
              "π ÷ 90"
            ],
            "correct": 0
          },
          {
            "q": "على دائرة الوحدة، نقطة الضلع النهائي تمثل:",
            "a": "(جيب التمام ، الجيب).",
            "options": [
              "(جيب التمام ، الجيب).",
              "(الظل ، القاطع)",
              "(نصف القطر ، القوس)",
              "(1 ، 0) دائماً"
            ],
            "correct": 0
          },
          {
            "q": "في مصفوفة نظمها 2 × 4، كم عنصراً فيها؟",
            "a": "8 عناصر.",
            "options": [
              "8 عناصر.",
              "6 عناصر",
              "2 عنصر",
              "4 عناصر"
            ],
            "correct": 0
          },
          {
            "q": "مصفوفة الوحدة المربعة عناصر قطرها الرئيسي تساوي:",
            "a": "1 وبقية العناصر 0.",
            "options": [
              "1 وبقية العناصر 0.",
              "0 لجميع العناصر",
              "2 لجميع العناصر",
              "سالبة دائماً"
            ],
            "correct": 0
          },
          {
            "q": "ما القياس الستيني لزاوية (π/2) راديان؟",
            "a": "90°.",
            "options": [
              "90°.",
              "45°",
              "180°",
              "360°"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec1-phy-meas",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الأول الثانوي / البكالوريا",
    "subject": "الفيزياء — القياس الفيزيائي والحركة",
    "bookTitle": "الفيزياء — القياس الفيزيائي وصيغة الأبعاد والخطأ في القياس",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec1-phy-meas-l1",
        "title": "الكميات الأساسية والمشتقة وصيغة الأبعاد وحساب الخطأ",
        "plan": [
          "التمييز بين الكميات الأساسية والمشتقة.",
          "استنتاج صيغة الأبعاد والتحقق من إمكانية الجمع والطرح.",
          "حساب الخطأ المطلق والنسبي وجمع الأخطاء."
        ],
        "summary": "تُجمع أو تُطرح الكميات الفيزيائية ذات صيغة الأبعاد نفسها فقط، والثوابت العددية ليس لها أبعاد؛ وفي الجمع والطرح نجمع الأخطاء المطلقة، وفي الضرب والقسمة نجمع الأخطاء النسبية أولاً.",
        "points": [
          {
            "title": "صيغة الأبعاد",
            "detail": "شرط الجمع والطرح تساوي الأبعاد، والثوابت العددية بلا أبعاد."
          },
          {
            "title": "الخطأ النسبي",
            "detail": "الخطأ المطلق ÷ القيمة الحقيقية، وليس له وحدة قياس."
          },
          {
            "title": "جمع الأخطاء",
            "detail": "جمع/طرح: نجمع الأخطاء المطلقة؛ ضرب/قسمة: نجمع الأخطاء النسبية أولاً."
          }
        ],
        "mindMap": [
          {
            "title": "القياس",
            "children": [
              "أساسية ومشتقة",
              "النظام الدولي",
              "الدقة والوحدات"
            ]
          },
          {
            "title": "صيغة الأبعاد",
            "children": [
              "بدلالة الكتلة والطول والزمن",
              "شرط الجمع والطرح",
              "الثوابت بلا أبعاد"
            ]
          },
          {
            "title": "الخطأ",
            "children": [
              "المطلق والنسبي",
              "جمع/طرح: جمع المطلق",
              "ضرب/قسمة: جمع النسبي"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما صيغة أبعاد السرعة؟",
            "a": "طول ÷ زمن.",
            "options": [
              "طول ÷ زمن.",
              "كتلة × طول ÷ زمن²",
              "طول ÷ زمن²",
              "كتلة × طول² ÷ زمن³"
            ],
            "correct": 0
          },
          {
            "q": "متى يمكن جمع أو طرح كميتين فيزيائيتين؟",
            "a": "إذا كان لهما صيغة الأبعاد نفسها والوحدة نفسها.",
            "options": [
              "إذا كان لهما صيغة الأبعاد نفسها والوحدة نفسها.",
              "إذا اختلفتا في الأبعاد",
              "دائماً",
              "إحداهما كتلة والأخرى زمن"
            ],
            "correct": 0
          },
          {
            "q": "لماذا لا تثبت الأبعاد صحة القانون عددياً؟",
            "a": "لأن الثوابت العددية ليس لها صيغة أبعاد.",
            "options": [
              "لأن الثوابت العددية ليس لها صيغة أبعاد.",
              "لأن الزمن بلا وحدة",
              "لأن الطول بالكيلوجرام",
              "لأن الضرب ممنوع"
            ],
            "correct": 0
          },
          {
            "q": "ما قانون الخطأ النسبي؟",
            "a": "الخطأ المطلق ÷ القيمة الحقيقية.",
            "options": [
              "الخطأ المطلق ÷ القيمة الحقيقية.",
              "الحقيقية ÷ المطلق",
              "الحقيقية + المطلق",
              "الحقيقية × المطلق"
            ],
            "correct": 0
          },
          {
            "q": "عند ضرب أو قسمة كميتين، نجمع أولاً:",
            "a": "الأخطاء النسبية.",
            "options": [
              "الأخطاء النسبية.",
              "الأخطاء المطلقة بضربها",
              "القيمتين فقط",
              "نهمل الخطأ"
            ],
            "correct": 0
          },
          {
            "q": "ما صيغة أبعاد العجلة؟",
            "a": "طول ÷ زمن².",
            "options": [
              "طول ÷ زمن².",
              "طول ÷ زمن",
              "كتلة × طول ÷ زمن²",
              "طول² ÷ زمن"
            ],
            "correct": 0
          },
          {
            "q": "الخطأ النسبي يتميز بأنه:",
            "a": "ليس له وحدة قياس.",
            "options": [
              "ليس له وحدة قياس.",
              "يُقاس بالمتر دائماً",
              "يُقاس بالثانية دائماً",
              "يساوي 100 دائماً"
            ],
            "correct": 0
          },
          {
            "q": "قيمة حقيقية 50 سم ومقاسة 49.8 سم، الخطأ المطلق؟",
            "a": "0.2 سم.",
            "options": [
              "0.2 سم.",
              "99.8 سم",
              "2490 سم",
              "50 سم"
            ],
            "correct": 0
          },
          {
            "q": "في الجمع أو الطرح، الخطأ المطلق الكلي يساوي:",
            "a": "مجموع الخطأين المطلقين.",
            "options": [
              "مجموع الخطأين المطلقين.",
              "الفرق دائماً",
              "الخطأ النسبي مباشرة",
              "صفراً دائماً"
            ],
            "correct": 0
          },
          {
            "q": "أي كمية تُعد أساسية؟",
            "a": "الزمن.",
            "options": [
              "الزمن.",
              "السرعة",
              "القوة",
              "العجلة"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec1-chem-mole",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الأول الثانوي / البكالوريا",
    "subject": "الكيمياء — الحساب الكيميائي والمول",
    "bookTitle": "الكيمياء — المول وعدد أفوجادرو والكتلة المولية والصيغ الكيميائية",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec1-chem-mole-l1",
        "title": "المول وعدد أفوجادرو وحجم الغاز في الظروف القياسية والصيغ",
        "plan": [
          "ربط المول بعدد أفوجادرو والكتلة المولية وحجم الغاز القياسي.",
          "حساب عدد المولات بطرق مختلفة.",
          "التمييز بين الصيغة الأولية والجزيئية."
        ],
        "summary": "المول يحتوي على 6.02 × 10²³ من وحدات البناء، ويشغل مول أي غاز في الظروف القياسية 22.4 لتر، والصيغة الأولية أبسط نسبة عددية صحيحة للذرات بينما الجزيئية تمثل العدد الفعلي للذرات في الجزيء.",
        "points": [
          {
            "title": "عدد أفوجادرو",
            "detail": "1 مول = 6.02 × 10²³ وحدة بناء."
          },
          {
            "title": "حجم الغاز القياسي",
            "detail": "1 مول من أي غاز يشغل 22.4 لتر في الظروف القياسية."
          },
          {
            "title": "الصيغ الكيميائية",
            "detail": "الجزيئية = مضاعف صحيح للأولية."
          }
        ],
        "mindMap": [
          {
            "title": "المول وأفوجادرو",
            "children": [
              "6.02 × 10²³ جسيم/مول",
              "ذرات أو جزيئات أو أيونات",
              "ربط العدد بالمول"
            ]
          },
          {
            "title": "الكتلة والحجم",
            "children": [
              "الكتلة المولية (جم/مول)",
              "حجم الغاز = 22.4 لتر/مول",
              "عدد المولات"
            ]
          },
          {
            "title": "الصيغ",
            "children": [
              "صيغة أولية",
              "صيغة جزيئية",
              "المضاعف الصحيح"
            ]
          }
        ],
        "questions": [
          {
            "q": "كم يبلغ عدد أفوجادرو في المول الواحد؟",
            "a": "6.02 × 10²³ وحدة بناء.",
            "options": [
              "6.02 × 10²³ وحدة بناء.",
              "6.02 × 10²²",
              "22.4 × 10²³",
              "1.6 × 10⁻¹⁹"
            ],
            "correct": 0
          },
          {
            "q": "ما حجم مول واحد من أي غاز في الظروف القياسية؟",
            "a": "22.4 لتر.",
            "options": [
              "22.4 لتر.",
              "1 لتر",
              "11.2 لتر",
              "44.8 لتر"
            ],
            "correct": 0
          },
          {
            "q": "عدد المولات من الكتلة يساوي:",
            "a": "الكتلة بالجرام ÷ الكتلة المولية.",
            "options": [
              "الكتلة بالجرام ÷ الكتلة المولية.",
              "الكتلة × المولية",
              "المولية ÷ الكتلة",
              "الكتلة + المولية"
            ],
            "correct": 0
          },
          {
            "q": "الكتلة المولية للماء 18 جم/مول، فكم مولاً في 36 جراماً؟",
            "a": "2 مول.",
            "options": [
              "2 مول.",
              "18 مول",
              "0.5 مول",
              "54 مول"
            ],
            "correct": 0
          },
          {
            "q": "ما الصيغة الأولية؟",
            "a": "أبسط نسبة عددية صحيحة لذرات العناصر.",
            "options": [
              "أبسط نسبة عددية صحيحة لذرات العناصر.",
              "العدد الفعلي فقط",
              "كتلة المول",
              "حجم الغاز"
            ],
            "correct": 0
          },
          {
            "q": "ما حجم 0.5 مول غاز في الظروف القياسية؟",
            "a": "11.2 لتر.",
            "options": [
              "11.2 لتر.",
              "22.4 لتر",
              "44.8 لتر",
              "0.5 لتر"
            ],
            "correct": 0
          },
          {
            "q": "عدد الجزيئات في 3 مول يساوي:",
            "a": "3 × 6.02 × 10²³ جزيئاً.",
            "options": [
              "3 × 6.02 × 10²³ جزيئاً.",
              "6.02 × 10²³ ÷ 3",
              "3 + 6.02 × 10²³",
              "22.4 ÷ 3"
            ],
            "correct": 0
          },
          {
            "q": "وحدة الكتلة المولية هي:",
            "a": "جرام / مول.",
            "options": [
              "جرام / مول.",
              "لتر / مول",
              "مول / لتر",
              "كولوم / ثانية"
            ],
            "correct": 0
          },
          {
            "q": "العلاقة بين الجزيئية والأولية:",
            "a": "الجزيئية = عدد صحيح × الأولية.",
            "options": [
              "الجزيئية = عدد صحيح × الأولية.",
              "الأولية تساوي 1 دائماً",
              "لا علاقة",
              "الجزيئية أصغر دائماً"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نستخدم المول؟",
            "a": "للتعامل مع أعداد هائلة من الجسيمات بوحدة عملية.",
            "options": [
              "للتعامل مع أعداد هائلة من الجسيمات بوحدة عملية.",
              "لإلغاء الكتل",
              "لتغيير العدد الذري",
              "لإيقاف التفاعل"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec1-lit-hist",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الأول الثانوي / البكالوريا",
    "subject": "الأدب واللغة والتاريخ — البلاغة والتاريخ",
    "bookTitle": "الأدب والبلاغة والتاريخ — التشبيه والاستعارة وبناء الحضارات",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec1-lit-l1",
        "title": "أركان التشبيه وعناصر بناء الحضارات الإنسانية",
        "plan": [
          "تحديد أركان التشبيه (المشبه، المشبه به، الأداة، وجه الشبه).",
          "التمييز بين التشبيه التام والبليغ وأثرهما في المعنى.",
          "فهم مقومات قيام الحضارات وتواصلها."
        ],
        "summary": "يتكون التشبيه من مشبه ومشبه به وأداة ووجه شبه، وكلما اختصرت الأداة ووجه الشبه ازدادت البلاغة وتكثف المعنى؛ وتقوم الحضارات وتتواصل بفضل الموقع والبيئة والجهد الإنساني وتبادل العلوم والمعارف.",
        "points": [
          {
            "title": "أركان التشبيه",
            "detail": "المشبه والمشبه به هما الطرفان الأساسيان، وتضاف الأداة ووجه الشبه."
          },
          {
            "title": "الأثر البلاغي",
            "detail": "تقريب المعنى وتوضيحه وإبراز الصفة المشتركة."
          },
          {
            "title": "تواصل الحضارات",
            "detail": "تنتقل العلوم والخبرات بين الشعوب وتثري التقدم الإنساني."
          }
        ],
        "mindMap": [
          {
            "title": "التشبيه",
            "children": [
              "المشبه والمشبه به",
              "الأداة ووجه الشبه",
              "توضيح المعنى وتقويته"
            ]
          },
          {
            "title": "مقومات الحضارة",
            "children": [
              "البيئة والموقع",
              "العمل والتنظيم",
              "العلم والابتكار"
            ]
          },
          {
            "title": "التواصل الحضاري",
            "children": [
              "تبادل المعارف",
              "الترجمة والعلوم",
              "تكامل الثقافات"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما الركنان الأساسيان اللذان لا يستغني عنهما أي تشبيه؟",
            "a": "المشبه والمشبه به.",
            "options": [
              "المشبه والمشبه به.",
              "الأداة فقط",
              "وجه الشبه فقط",
              "السجع والجناس"
            ],
            "correct": 0
          },
          {
            "q": "ما وظيفة وجه الشبه في التشبيه؟",
            "a": "بيان الصفة المشتركة التي تجمع بين المشبه والمشبه به.",
            "options": [
              "بيان الصفة المشتركة التي تجمع بين المشبه والمشبه به.",
              "حذف المشبه",
              "إلغاء المعنى",
              "تغيير نوع الكلمة"
            ],
            "correct": 0
          },
          {
            "q": "ما أثر الصورة البيانية الجيدة في النص الأدبي؟",
            "a": "توضيح المعنى وتقويته وجذب ذهن القارئ.",
            "options": [
              "توضيح المعنى وتقويته وجذب ذهن القارئ.",
              "إبهام الفكرة دون فائدة",
              "إطالة الكلام بلا معنى",
              "إلغاء الدلالة"
            ],
            "correct": 0
          },
          {
            "q": "كيف تتواصل الحضارات الإنسانية عبر التاريخ؟",
            "a": "بتبادل العلوم والخبرات والثقافات والمصالح.",
            "options": [
              "بتبادل العلوم والخبرات والثقافات والمصالح.",
              "بالقطيعة التامة",
              "بإخفاء المعرفة",
              "بتوقف الحركة"
            ],
            "correct": 0
          },
          {
            "q": "ما دور الموقع الجغرافي في الحضارات؟",
            "a": "يسهّل الاتصال والتجارة والتفاعل الثقافي.",
            "options": [
              "يسهّل الاتصال والتجارة والتفاعل الثقافي.",
              "يمنع التواصل دائماً",
              "يلغي العمل",
              "يحدد اللغة فقط"
            ],
            "correct": 0
          },
          {
            "q": "في قولنا: (العلمُ نورٌ يهدي العقولَ)، يُشبَّه العلم بـ:",
            "a": "النور.",
            "options": [
              "النور.",
              "العقول",
              "الهداية",
              "الظلام"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نحدد المشبه والمشبه به بدقة قبل الحكم البلاغي؟",
            "a": "لفهم العلاقة الحقيقية التي أرادها الكاتب.",
            "options": [
              "لفهم العلاقة الحقيقية التي أرادها الكاتب.",
              "لعدّ الكلمات فقط",
              "لتغيير الإعراب",
              "لحذف الجملة"
            ],
            "correct": 0
          },
          {
            "q": "أي عبارة تصف التواصل الحضاري بدقة؟",
            "a": "أخذ وعطاء وتطوير مستمر للمعارف الإنسانية.",
            "options": [
              "أخذ وعطاء وتطوير مستمر للمعارف الإنسانية.",
              "نسخ أعمى دون تطوير",
              "انعزال كامل",
              "رفض كل جديد"
            ],
            "correct": 0
          },
          {
            "q": "ما أهمية ربط النص الأدبي بسياقه وفكرته؟",
            "a": "إدراك المعنى الكلي والرسالة بوضوح.",
            "options": [
              "إدراك المعنى الكلي والرسالة بوضوح.",
              "حفظ مفردات منفصلة",
              "تجاهل الفكرة",
              "إهمال الأسلوب"
            ],
            "correct": 0
          },
          {
            "q": "أي عنصر يُعد من مقومات نهوض الحضارة؟",
            "a": "العلم والعمل والتنظيم.",
            "options": [
              "العلم والعمل والتنظيم.",
              "الإهمال والجمود",
              "الفوضى",
              "تعطيل الموارد"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec2-chem-qn",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثاني الثانوي / البكالوريا",
    "subject": "الكيمياء — بنية الذرة والجدول الدوري",
    "bookTitle": "الكيمياء — أعداد الكم ومبادئ التوزيع الإلكتروني",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec2-chem-qn-l1",
        "title": "أعداد الكم ومبدأ البناء التصاعدي وقاعدة هوند ومبدأ باولي",
        "plan": [
          "تحديد دلالة أعداد الكم الأربعة.",
          "تطبيق البناء التصاعدي وقاعدة هوند ومبدأ باولي.",
          "معرفة سعة المستويات الفرعية."
        ],
        "summary": "تُملأ المستويات الفرعية الأقل طاقة أولاً، وتُشغل الأوربيتالات فرادى أولاً حسب قاعدة هوند قبل الازدواج، ولا يتفق إلكترونان في ذرة واحدة في أعداد الكم الأربعة جميعاً حسب مبدأ باولي.",
        "points": [
          {
            "title": "أعداد الكم",
            "detail": "الرئيسي، الثانوي، المغناطيسي، والمغزلي."
          },
          {
            "title": "قاعدة هوند",
            "detail": "الإشغال الفردي للأوربيتالات أولاً قبل الازدواج."
          },
          {
            "title": "مبدأ باولي",
            "detail": "كل أوربيتال يتسع لإلكترونين كحد أقصى بدوران متعاكس."
          }
        ],
        "mindMap": [
          {
            "title": "أعداد الكم",
            "children": [
              "الرئيسي",
              "الثانوي",
              "المغناطيسي والمغزلي"
            ]
          },
          {
            "title": "قواعد التوزيع",
            "children": [
              "البناء التصاعدي",
              "قاعدة هوند",
              "مبدأ باولي"
            ]
          },
          {
            "title": "المستويات الفرعية",
            "children": [
              "s (2 إلكترون)",
              "p (6 إلكترونات)",
              "d (10 إلكترونات)"
            ]
          }
        ],
        "questions": [
          {
            "q": "أي عدد كم يحدد رتبة مستوى الطاقة الرئيسي؟",
            "a": "عدد الكم الرئيسي.",
            "options": [
              "عدد الكم الرئيسي.",
              "المغزلي",
              "عدد الكتلة",
              "العدد الذري"
            ],
            "correct": 0
          },
          {
            "q": "بأقصى عدد من الإلكترونات يتشبع المستوى (p)؟",
            "a": "6 إلكترونات.",
            "options": [
              "6 إلكترونات.",
              "2 إلكترون",
              "10 إلكترونات",
              "14 إلكتروناً"
            ],
            "correct": 0
          },
          {
            "q": "تنص قاعدة هوند على توزيع الإلكترونات:",
            "a": "فرادى أولاً قبل الازدواج.",
            "options": [
              "فرادى أولاً قبل الازدواج.",
              "مزدوجة أولاً",
              "عشوائياً",
              "في الأول فقط"
            ],
            "correct": 0
          },
          {
            "q": "قيمة عدد الكم المغزلي لإلكترون واحد هي:",
            "a": "+1/2 أو -1/2.",
            "options": [
              "+1/2 أو -1/2.",
              "3",
              "0 فقط",
              "2"
            ],
            "correct": 0
          },
          {
            "q": "يحتوي المستوى الفرعي (d) على كم أوربيتال؟",
            "a": "5 أوربيتالات.",
            "options": [
              "5 أوربيتالات.",
              "1 أوربيتال",
              "3 أوربيتالات",
              "7 أوربيتالات"
            ],
            "correct": 0
          },
          {
            "q": "وفق البناء التصاعدي، تُملأ المستويات ذات الطاقة:",
            "a": "الأقل أولاً ثم الأعلى.",
            "options": [
              "الأقل أولاً ثم الأعلى.",
              "الأعلى أولاً",
              "عشوائياً",
              "دون اعتبار للطاقة"
            ],
            "correct": 0
          },
          {
            "q": "مبدأ الاستبعاد لباولي ينص على:",
            "a": "عدم اتفاق إلكترونين في أعداد الكم الأربعة جميعاً.",
            "options": [
              "عدم اتفاق إلكترونين في أعداد الكم الأربعة جميعاً.",
              "تطابق كل إلكترونين",
              "انعدام الإلكترونات",
              "العدد المغناطيسي سالب دائماً"
            ],
            "correct": 0
          },
          {
            "q": "يتشبع المستوى الفرعي (s) بكم إلكترون؟",
            "a": "2 إلكترون.",
            "options": [
              "2 إلكترون.",
              "6 إلكترونات",
              "10 إلكترونات",
              "8 إلكترونات"
            ],
            "correct": 0
          },
          {
            "q": "العلاقة (2n²) تعطي غالباً أقصى تشبع في:",
            "a": "مستوى الطاقة الرئيسي (حتى الرابع).",
            "options": [
              "مستوى الطاقة الرئيسي (حتى الرابع).",
              "النواة",
              "الجدول كاملاً",
              "الرابطة الأيونية"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نرتب المستويات حسب الطاقة؟",
            "a": "لتحديد التوزيع الصحيح وخواص العنصر.",
            "options": [
              "لتحديد التوزيع الصحيح وخواص العنصر.",
              "لتغيير الاسم",
              "لإلغاء الأوربيتالات",
              "لتقليل البروتونات"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec2-phy-refract",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثاني الثانوي / البكالوريا",
    "subject": "الفيزياء — الحركة الموجية والضوء",
    "bookTitle": "الفيزياء — انكسار الضوء ومعامل الانكسار وقانون سنل",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec2-phy-refract-l1",
        "title": "انكسار الضوء ومعامل الانكسار المطلق وقانون سنل",
        "plan": [
          "فهم سبب انكسار الضوء وتغير سرعته.",
          "حساب معامل الانكسار المطلق وتطبيق قانون سنل.",
          "تحديد اتجاه الانكسار بالنسبة للعمود المقام."
        ],
        "summary": "ينكسر الضوء بسبب تغير سرعته بين وسطين مختلفين في الكثافة الضوئية؛ ومعامل الانكسار المطلق = سرعة الفراغ ÷ سرعة الوسط وهو أكبر من 1 للوسط المادي، ومن أقل كثافة إلى أكبر كثافة ينكسر مقترباً من العمود المقام.",
        "points": [
          {
            "title": "سبب الانكسار",
            "detail": "تغير سرعة الضوء لاختلاف الكثافة الضوئية بين الوسطين."
          },
          {
            "title": "معامل الانكسار",
            "detail": "سرعة الفراغ ÷ سرعة الوسط، وعلاقته عكسية مع السرعة في الوسط."
          },
          {
            "title": "اتجاه الانكسار",
            "detail": "مقترباً من العمود المقام عند زيادة معامل الانكسار، ومبتعداً عند نقصه."
          }
        ],
        "mindMap": [
          {
            "title": "الانكسار",
            "children": [
              "تغير السرعة",
              "اختلاف الكثافة الضوئية",
              "سقوط مائل"
            ]
          },
          {
            "title": "معامل الانكسار",
            "children": [
              "سرعة الفراغ / سرعة الوسط",
              "أكبر من 1",
              "عكسي مع السرعة"
            ]
          },
          {
            "title": "قانون سنل",
            "children": [
              "معامل الأول × جيب السقوط = معامل الثاني × جيب الانكسار",
              "مقترب أو مبتعد عن العمود",
              "السقوط العمودي ينفذ دون انكسار"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما السبب المباشر لانكسار الضوء؟",
            "a": "تغير سرعة الضوء لاختلاف الكثافة الضوئية.",
            "options": [
              "تغير سرعة الضوء لاختلاف الكثافة الضوئية.",
              "تغير اللون تلقائياً",
              "اختفاء الطاقة",
              "انعدام العمود المقام"
            ],
            "correct": 0
          },
          {
            "q": "من الهواء إلى الزجاج (معامل أكبر)، ينكسر الضوء:",
            "a": "مقترباً من العمود المقام.",
            "options": [
              "مقترباً من العمود المقام.",
              "مبتعداً عن العمود",
              "دون انحراف",
              "مرتداً"
            ],
            "correct": 0
          },
          {
            "q": "تعريف معامل الانكسار المطلق:",
            "a": "سرعة الضوء في الفراغ ÷ سرعة الضوء في الوسط.",
            "options": [
              "سرعة الضوء في الفراغ ÷ سرعة الضوء في الوسط.",
              "سرعة الوسط ÷ الفراغ",
              "الفراغ × الوسط",
              "مجموع الزاويتين"
            ],
            "correct": 0
          },
          {
            "q": "لماذا معامل الانكسار أكبر من 1 للوسط المادي؟",
            "a": "لأن سرعة الضوء في الوسط أقل من سرعته في الفراغ.",
            "options": [
              "لأن سرعة الضوء في الوسط أقل من سرعته في الفراغ.",
              "لأنها أكبر",
              "لأن الضوء يتوقف",
              "لأنه سالب"
            ],
            "correct": 0
          },
          {
            "q": "مضمون قانون سنل:",
            "a": "حاصل ضرب معامل الانكسار في جيب الزاوية ثابت في الوسطين.",
            "options": [
              "حاصل ضرب معامل الانكسار في جيب الزاوية ثابت في الوسطين.",
              "مجموع الزاويتين ثابت",
              "السرعة = التردد ÷ الزاوية",
              "زاوية الانكسار > 90° دائماً"
            ],
            "correct": 0
          },
          {
            "q": "بزيادة معامل الانكسار لوسط، ماذا يحدث للسرعة؟",
            "a": "تقل سرعة الضوء.",
            "options": [
              "تقل سرعة الضوء.",
              "تزداد السرعة",
              "تساوي الفراغ",
              "تصبح سالبة"
            ],
            "correct": 0
          },
          {
            "q": "سقوط عمودي على السطح الفاصل يؤدي إلى:",
            "a": "نفاذ الشعاع مستقيماً دون انكسار.",
            "options": [
              "نفاذ الشعاع مستقيماً دون انكسار.",
              "زاوية 90° دائماً",
              "انعكاس كلي دائماً",
              "تشتت ألوان"
            ],
            "correct": 0
          },
          {
            "q": "سرعة في وسط 2 × 10⁸ م/ث وفي الفراغ 3 × 10⁸ م/ث، معامل الانكسار؟",
            "a": "1.5.",
            "options": [
              "1.5.",
              "0.67",
              "6",
              "1"
            ],
            "correct": 0
          },
          {
            "q": "من أكبر كثافة ضوئية إلى أقل كثافة، ينكسر الشعاع:",
            "a": "مبتعداً عن العمود المقام.",
            "options": [
              "مبتعداً عن العمود المقام.",
              "مقترباً من العمود",
              "منطبقاً على العمود",
              "في الفراغ فقط"
            ],
            "correct": 0
          },
          {
            "q": "من الهواء إلى الماء، زاوية السقوط بالنسبة للانكسار:",
            "a": "أكبر من زاوية الانكسار.",
            "options": [
              "أكبر من زاوية الانكسار.",
              "أصغر من زاوية الانكسار",
              "مساوية دائماً",
              "لا توجد"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec2-bio-nutrition",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثاني الثانوي / البكالوريا",
    "subject": "الأحياء — التغذية والتنفس الخلوي والهضم",
    "bookTitle": "الأحياء — البناء الضوئي والتنفس الخلوي وإنتاج ATP والهضم",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec2-bio-photo-l1",
        "title": "البناء الضوئي والهضم والتنفس الخلوي الهوائي واللاهوائي",
        "plan": [
          "التمييز بين التغذية الذاتية وغير الذاتية وفهم البناء الضوئي.",
          "فهم دور الإنزيمات في الهضم.",
          "تتبع مراحل التنفس الخلوي وإنتاج ATP."
        ],
        "summary": "في البناء الضوئي تُبنى المواد العضوية عالية الطاقة بوجود الضوء والكلوروفيل ويتصاعد الأكسجين؛ وتهضم الإنزيمات المواد المعقدة إلى بسيطة؛ وفي التنفس الخلوي يبدأ الانشطار السكري في السيتوسول وتتم دورة كريبس وسلسلة نقل الإلكترون في الميتوكوندريا لإنتاج ATP.",
        "points": [
          {
            "title": "البناء الضوئي",
            "detail": "يحدث في البلاستيدة الخضراء وينتج مواد عضوية ويتصاعد الأكسجين."
          },
          {
            "title": "الإنزيمات",
            "detail": "عوامل مساعدة متخصصة تتأثر بالحرارة والأس الهيدروجيني."
          },
          {
            "title": "التنفس الخلوي",
            "detail": "الانشطار السكري في السيتوسول، ودورة كريبس ونقل الإلكترون في الميتوكوندريا."
          }
        ],
        "mindMap": [
          {
            "title": "البناء الضوئي",
            "children": [
              "البلاستيدة والكلوروفيل",
              "تفاعلات ضوئية ولا ضوئية",
              "تكوين الجلوكوز والأكسجين"
            ]
          },
          {
            "title": "الهضم والإنزيمات",
            "children": [
              "تفكيك المعقد لبسيط",
              "تخصص الإنزيم",
              "الامتصاص والتمثيل"
            ]
          },
          {
            "title": "التنفس الخلوي",
            "children": [
              "انشطار سكري (السيتوسول)",
              "كريبس ونقل الإلكترون (الميتوكوندريا)",
              "إنتاج ATP"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما التغذية الذاتية؟",
            "a": "بناء مواد عضوية عالية الطاقة من مواد بسيطة منخفضة الطاقة.",
            "options": [
              "بناء مواد عضوية عالية الطاقة من مواد بسيطة منخفضة الطاقة.",
              "التهام كائنات أخرى",
              "تحليل دون إنزيمات",
              "فقد الماء"
            ],
            "correct": 0
          },
          {
            "q": "أين يحدث البناء الضوئي؟",
            "a": "داخل البلاستيدات الخضراء.",
            "options": [
              "داخل البلاستيدات الخضراء.",
              "الجدار الخلوي",
              "الفجوة العصارية",
              "خارج الخلية"
            ],
            "correct": 0
          },
          {
            "q": "ما الغاز المنطلق في التفاعلات الضوئية للبناء الضوئي؟",
            "a": "الأكسجين.",
            "options": [
              "الأكسجين.",
              "ثاني أكسيد الكربون",
              "الميثان",
              "أول أكسيد الكربون"
            ],
            "correct": 0
          },
          {
            "q": "أين يحدث الانشطار السكري؟",
            "a": "في السيتوسول.",
            "options": [
              "في السيتوسول.",
              "النواة فقط",
              "الغشاء الخارجي",
              "الفجوة"
            ],
            "correct": 0
          },
          {
            "q": "ما الجزيء الرئيسي المختزن للطاقة في الخلية؟",
            "a": "ATP.",
            "options": [
              "ATP.",
              "DNA",
              "الكيوتين",
              "السليلوز"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نحتاج للهضم؟",
            "a": "لتحويل الجزيئات الكبيرة إلى بسيطة يسهل امتصاصها.",
            "options": [
              "لتحويل الجزيئات الكبيرة إلى بسيطة يسهل امتصاصها.",
              "لزيادة الوزن",
              "لمنع الامتصاص",
              "لتحويلها لصلبة"
            ],
            "correct": 0
          },
          {
            "q": "بماذا تتميز الإنزيمات؟",
            "a": "بالتخصص وحساسيتها للحرارة والأس الهيدروجيني.",
            "options": [
              "بالتخصص وحساسيتها للحرارة والأس الهيدروجيني.",
              "تعمل في أي حرارة",
              "تُستهلك بالكامل",
              "لا توجد في الكائنات"
            ],
            "correct": 0
          },
          {
            "q": "ما دور الأكسجين في التنفس الهوائي؟",
            "a": "مستقبل نهائي للإلكترونات في سلسلة نقل الإلكترون.",
            "options": [
              "مستقبل نهائي للإلكترونات في سلسلة نقل الإلكترون.",
              "يحول الجلوكوز لنشا",
              "يوقف ATP",
              "يمنع الإنزيمات"
            ],
            "correct": 0
          },
          {
            "q": "أي عضية تتم فيها دورة كريبس وسلسلة نقل الإلكترون؟",
            "a": "الميتوكوندريا.",
            "options": [
              "الميتوكوندريا.",
              "الريبوسوم",
              "جهاز جولجي",
              "الجدار"
            ],
            "correct": 0
          },
          {
            "q": "لماذا ينتج التنفس الهوائي طاقة أكبر من اللاهوائي؟",
            "a": "لأكسدة نواتج الجلوكوز بصورة أكمل بوجود الأكسجين.",
            "options": [
              "لأكسدة نواتج الجلوكوز بصورة أكمل بوجود الأكسجين.",
              "لا يستخدم جلوكوز",
              "خارج الخلية",
              "يستهلك الطاقة فقط"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec3-phy-ohm",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثالث الثانوي / البكالوريا",
    "subject": "الفيزياء — التيار الكهربي والدوائر",
    "bookTitle": "الفيزياء — التيار الكهربي وقانون أوم والمقاومة الكهربية",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec3-phy-ohm-l1",
        "title": "شدة التيار وفرق الجهد وقانون أوم وعوامل المقاومة",
        "plan": [
          "فهم شدة التيار وفرق الجهد ووحدات القياس.",
          "تطبيق قانون أوم.",
          "تحديد العوامل المؤثرة في المقاومة."
        ],
        "summary": "شدة التيار تُقاس بالأمبير وفرق الجهد بالفولت والمقاومة بالأوم؛ وتتوقف مقاومة الموصل عند ثبوت الحرارة على الطول والمساحة ونوع المادة.",
        "points": [
          {
            "title": "الوحدات",
            "detail": "التيار بالأمبير، الجهد بالفولت، المقاومة بالأوم."
          },
          {
            "title": "قانون أوم",
            "detail": "تناسب طردي بين فرق الجهد وشدة التيار لموصل أومي عند ثبوت الحرارة."
          },
          {
            "title": "عوامل المقاومة",
            "detail": "طول الموصل ومساحة المقطع ونوع المادة ودرجة الحرارة."
          }
        ],
        "mindMap": [
          {
            "title": "التيار والجهد",
            "children": [
              "أمبير (كولوم/ثانية)",
              "فولت (جول/كولوم)",
              "حاجة لدائرة مغلقة"
            ]
          },
          {
            "title": "قانون أوم",
            "children": [
              "المقاومة بالأوم",
              "تناسب طردي",
              "الميل يمثل المقاومة"
            ]
          },
          {
            "title": "المقاومة",
            "children": [
              "الطول",
              "المساحة",
              "نوع المادة والحرارة"
            ]
          }
        ],
        "questions": [
          {
            "q": "وحدة قياس شدة التيار هي:",
            "a": "الأمبير.",
            "options": [
              "الأمبير.",
              "الفولت",
              "الأوم",
              "الجول"
            ],
            "correct": 0
          },
          {
            "q": "حسب قانون أوم عند ثبوت الحرارة، العلاقة بين الجهد والتيار:",
            "a": "تناسب طردي.",
            "options": [
              "تناسب طردي.",
              "تناسب عكسي",
              "لا علاقة",
              "تعتمد على الزمن فقط"
            ],
            "correct": 0
          },
          {
            "q": "شحنة 10 كولوم في ثانيتين، شدة التيار؟",
            "a": "5 أمبير.",
            "options": [
              "5 أمبير.",
              "20 أمبير",
              "2 أمبير",
              "12 أمبير"
            ],
            "correct": 0
          },
          {
            "q": "وحدة قياس فرق الجهد هي:",
            "a": "الفولت.",
            "options": [
              "الفولت.",
              "الأمبير",
              "الأوم",
              "الواط"
            ],
            "correct": 0
          },
          {
            "q": "وحدة قياس المقاومة هي:",
            "a": "الأوم.",
            "options": [
              "الأوم.",
              "الفولت",
              "الأمبير",
              "الكولوم"
            ],
            "correct": 0
          },
          {
            "q": "أي عامل لا يغير مقاومة سلك عند ثبوت الحرارة؟",
            "a": "شدة التيار المار فيه ذاتها.",
            "options": [
              "شدة التيار المار فيه ذاتها.",
              "الطول",
              "المساحة",
              "نوع المادة"
            ],
            "correct": 0
          },
          {
            "q": "زيادة طول سلك للضعف مع ثبوت المساحة والحرارة تجعل المقاومة:",
            "a": "تزداد للضعف.",
            "options": [
              "تزداد للضعف.",
              "تقل للنصف",
              "تنعدم",
              "لا تتغير"
            ],
            "correct": 0
          },
          {
            "q": "زيادة مساحة المقطع مع ثبوت الطول والحرارة تجعل المقاومة:",
            "a": "تقل.",
            "options": [
              "تقل.",
              "تزداد دائماً",
              "تتحول لجهد",
              "تتوقف"
            ],
            "correct": 0
          },
          {
            "q": "الشغل لنقل 1 كولوم يرتبط بـ:",
            "a": "فرق الجهد.",
            "options": [
              "فرق الجهد.",
              "المقاومة فقط",
              "الكتلة",
              "الكثافة"
            ],
            "correct": 0
          },
          {
            "q": "في رسم الجهد على الرأسي والتيار على الأفقي، الميل يمثل:",
            "a": "المقاومة الكهربية.",
            "options": [
              "المقاومة الكهربية.",
              "الزمن",
              "الكتلة",
              "الحرارة"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec3-bio-support",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثالث الثانوي / البكالوريا",
    "subject": "الأحياء — الدعامة في النبات والإنسان",
    "bookTitle": "الأحياء — الدعامة الفسيولوجية والتركيبية والعمود الفقري",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec3-bio-support-l1",
        "title": "الدعامة الفسيولوجية والتركيبية والهيكل المحوري والعمود الفقري",
        "plan": [
          "التمييز بين الدعامة الفسيولوجية والتركيبية.",
          "دراسة أمثلة الدعامة التركيبية.",
          "معرفة تركيب العمود الفقري."
        ],
        "summary": "الدعامة الفسيولوجية مؤقتة بالماء والأسموزية وتتناول الخلية ككل، والتركيبية دائمة بترسيب مواد كاللجنين والكيوتين؛ والعمود الفقري يتكون من 33 فقرة.",
        "points": [
          {
            "title": "فسيولوجية مقابل تركيبية",
            "detail": "الفسيولوجية مؤقتة بالماء، والتركيبية دائمة بترسيب المواد."
          },
          {
            "title": "العمود الفقري",
            "detail": "33 فقرة مقسمة إلى 7 عنقية، 12 ظهرية، 5 قطنية، 5 عجزية ملتحمة، 4 عصعصية ملتحمة."
          },
          {
            "title": "الأقراص الغضروفية",
            "detail": "تمنع احتكاك الفقرات وتساعد في الحركة."
          }
        ],
        "mindMap": [
          {
            "title": "دعامة النبات",
            "children": [
              "فسيولوجية (مؤقتة بالماء)",
              "تركيبية (دائمة بالترسيب)",
              "قوة ومرونة"
            ]
          },
          {
            "title": "الهيكل المحوري",
            "children": [
              "الجمجمة",
              "العمود الفقري",
              "القفص الصدري"
            ]
          },
          {
            "title": "العمود الفقري",
            "children": [
              "33 فقرة",
              "24 متمفصلة و9 ملتحمة",
              "أقراص غضروفية"
            ]
          }
        ],
        "questions": [
          {
            "q": "تعتمد الدعامة الفسيولوجية على:",
            "a": "دخول الماء بالخاصية الأسموزية وانتفاخ الخلية.",
            "options": [
              "دخول الماء بالخاصية الأسموزية وانتفاخ الخلية.",
              "ترسيب اللجنين فقط",
              "انقسام ميوزي",
              "تبخر الماء"
            ],
            "correct": 0
          },
          {
            "q": "أي مما يلي دعامة تركيبية دائمة؟",
            "a": "ترسيب اللجنين أو الكيوتين.",
            "options": [
              "ترسيب اللجنين أو الكيوتين.",
              "انتفاخ مؤقت بالماء",
              "ذبول عند العطش",
              "زيادة النتح"
            ],
            "correct": 0
          },
          {
            "q": "كم عدد فقرات العمود الفقري الكلي؟",
            "a": "33 فقرة.",
            "options": [
              "33 فقرة.",
              "24 فقرة",
              "29 فقرة",
              "36 فقرة"
            ],
            "correct": 0
          },
          {
            "q": "كم عدد الفقرات الظهرية؟",
            "a": "12 فقرة.",
            "options": [
              "12 فقرة.",
              "7 فقرات",
              "5 فقرات",
              "4 فقرات"
            ],
            "correct": 0
          },
          {
            "q": "لماذا الدعامة الفسيولوجية مؤقتة؟",
            "a": "لأنها تزول إذا فقدت الخلية الماء.",
            "options": [
              "لأنها تزول إذا فقدت الخلية الماء.",
              "لأنها داخل النواة",
              "لأنها كيوتين فقط",
              "لا تتأثر بالماء"
            ],
            "correct": 0
          },
          {
            "q": "وظيفة الأقراص الغضروفية بين الفقرات:",
            "a": "منع الاحتكاك وتسهيل الحركة.",
            "options": [
              "منع الاحتكاك وتسهيل الحركة.",
              "إنتاج كرات الدم",
              "تحيط بالقلب",
              "تصل الفخذ بالقدم"
            ],
            "correct": 0
          },
          {
            "q": "مادة تترسب على البشرة لتقليل فقد الماء:",
            "a": "الكيوتين.",
            "options": [
              "الكيوتين.",
              "النشا الحيواني",
              "الكولاجين",
              "الهيموجلوبين"
            ],
            "correct": 0
          },
          {
            "q": "عدد الفقرات العجزية الملتحمة:",
            "a": "5 فقرات.",
            "options": [
              "5 فقرات.",
              "4 فقرات",
              "7 فقرات",
              "12 فقرة"
            ],
            "correct": 0
          },
          {
            "q": "الفرق الأساسي بين التركيبية والفسيولوجية:",
            "a": "التركيبية دائمة بترسيب مواد والفسيولوجية مؤقتة بالماء.",
            "options": [
              "التركيبية دائمة بترسيب مواد والفسيولوجية مؤقتة بالماء.",
              "الفسيولوجية أصلب من اللجنين",
              "التركيبية تزول بالجفاف",
              "لا فرق"
            ],
            "correct": 0
          },
          {
            "q": "وظيفة القفص الصدري:",
            "a": "حماية القلب والرئتين والمساعدة في التنفس.",
            "options": [
              "حماية القلب والرئتين والمساعدة في التنفس.",
              "تخزين الدهون فقط",
              "ربط الحوض بالجمجمة",
              "إفراز الصفراء"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec3-chem-galvanic",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثالث الثانوي / البكالوريا",
    "subject": "الكيمياء — الكيمياء الكهربية والاتزان الكيميائي",
    "bookTitle": "الكيمياء — الخلايا الجلفانية والقوة الدافعة والاتزان الكيميائي",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec3-chem-galvanic-l1",
        "title": "الخلايا الجلفانية والاتزان الكيميائي وقاعدة لوشاتيليه",
        "plan": [
          "فهم الخلية الجلفانية والأنود والكاثود وحساب القوة الدافعة.",
          "فهم الاتزان الديناميكي وثابت الاتزان.",
          "تطبيق قاعدة لوشاتيليه."
        ],
        "summary": "في الخلية الجلفانية الأنود قطب سالب تحدث عنده الأكسدة والكاثود قطب موجب تحدث عنده الاختزال وتكون القوة الدافعة موجبة للتفاعل التلقائي؛ وفي الاتزان الكيميائي تتساوى سرعتا التفاعل الطردي والعكسي وثابت الاتزان يتغير بتغير درجة الحرارة فقط.",
        "points": [
          {
            "title": "الخلية الجلفانية",
            "detail": "كيميائية ← كهربية؛ الأنود سالب (أكسدة) والكاثود موجب (اختزال)."
          },
          {
            "title": "القوة الدافعة",
            "detail": "جهد أكسدة الأنود + جهد اختزال الكاثود، وتُقاس بالفولت."
          },
          {
            "title": "الاتزان ولوشاتيليه",
            "detail": "ثابت الاتزان يتغير بالحرارة فقط، والنظام يقاوم التغير الخارجي."
          }
        ],
        "mindMap": [
          {
            "title": "الخلية الجلفانية",
            "children": [
              "كيميائية ← كهربية",
              "الأنود (-) والكاثود (+)",
              "القوة الدافعة بالفولت"
            ]
          },
          {
            "title": "الاتزان الكيميائي",
            "children": [
              "تساوي السرعتين",
              "ثبات التركيزات في نظام مغلق",
              "ثابت الاتزان بالحرارة فقط"
            ]
          },
          {
            "title": "قاعدة لوشاتيليه",
            "children": [
              "التركيز",
              "الضغط",
              "درجة الحرارة"
            ]
          }
        ],
        "questions": [
          {
            "q": "تحول الطاقة في الخلية الجلفانية:",
            "a": "من طاقة كيميائية إلى طاقة كهربية.",
            "options": [
              "من طاقة كيميائية إلى طاقة كهربية.",
              "كهربية إلى كيميائية فقط",
              "حرارية إلى نووية",
              "لا تحول"
            ],
            "correct": 0
          },
          {
            "q": "العملية التي تحدث عند الأنود في الجلفانية:",
            "a": "الأكسدة.",
            "options": [
              "الأكسدة.",
              "الاختزال فقط",
              "الترسيب الحراري",
              "التعادل دون إلكترونات"
            ],
            "correct": 0
          },
          {
            "q": "إشارة قطب الأنود في الجلفانية:",
            "a": "سالب.",
            "options": [
              "سالب.",
              "موجب",
              "متعادل صفراً",
              "متغير"
            ],
            "correct": 0
          },
          {
            "q": "العملية التي تحدث عند الكاثود في الجلفانية:",
            "a": "الاختزال.",
            "options": [
              "الاختزال.",
              "الأكسدة",
              "ذوبان السالب",
              "إيقاف التيار"
            ],
            "correct": 0
          },
          {
            "q": "اتجاه الإلكترونات في السلك الخارجي في الجلفانية:",
            "a": "من الأنود إلى الكاثود.",
            "options": [
              "من الأنود إلى الكاثود.",
              "من الكاثود إلى الأنود",
              "من القنطرة للبطارية",
              "ساكنة"
            ],
            "correct": 0
          },
          {
            "q": "القوة الدافعة لخلية جلفانية تساوي:",
            "a": "جهد أكسدة الأنود + جهد اختزال الكاثود.",
            "options": [
              "جهد أكسدة الأنود + جهد اختزال الكاثود.",
              "الفرق دائماً",
              "حاصل الضرب",
              "مجموع الكتلتين"
            ],
            "correct": 0
          },
          {
            "q": "متى يصل التفاعل الانعكاسي للاتزان؟",
            "a": "عندما تتساوى سرعتا الطردي والعكسي وتثبت التركيزات.",
            "options": [
              "عندما تتساوى سرعتا الطردي والعكسي وتثبت التركيزات.",
              "عندما تتوقف الجزيئات",
              "عند انتهاء متفاعل",
              "عند الصفر المطلق"
            ],
            "correct": 0
          },
          {
            "q": "أي عامل يغيّر قيمة ثابت الاتزان؟",
            "a": "تغير درجة الحرارة.",
            "options": [
              "تغير درجة الحرارة.",
              "إضافة عامل حفاز",
              "زيادة تركيز فقط",
              "تقليل الحجم دون حرارة"
            ],
            "correct": 0
          },
          {
            "q": "ماذا ينص مبدأ لوشاتيليه؟",
            "a": "ينشط النظام في الاتجاه الذي يقلل أو يلاشي التغير.",
            "options": [
              "ينشط النظام في الاتجاه الذي يقلل أو يلاشي التغير.",
              "يزيد أثر التغير",
              "يتوقف التفاعل",
              "يصبح تاماً فوراً"
            ],
            "correct": 0
          },
          {
            "q": "تُقاس القوة الدافعة الكهربية بوحدة:",
            "a": "الفولت.",
            "options": [
              "الفولت.",
              "الأمبير",
              "الأوم",
              "الكولوم"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec3-math-calc",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثالث الثانوي / البكالوريا",
    "subject": "الرياضيات — التفاضل والتكامل",
    "bookTitle": "الرياضيات — الاشتقاق وقواعده وتطبيقاته والتكامل",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec3-math-calc-l1",
        "title": "قواعد الاشتقاق والتزايد والتناقص والقيم القصوى والتكامل",
        "plan": [
          "تطبيق قواعد الاشتقاق.",
          "ربط المشتقة الأولى بميل المماس وتزايد وتناقص الدالة والقيم القصوى.",
          "فهم التكامل غير المحدد والمحدد."
        ],
        "summary": "مشتقة الثابت صفر، ومشتقة القوى تنزل الأس وتنقص منه واحداً؛ المشتقة الموجبة تدل على التزايد والسالبة على التناقص؛ وفي التكامل غير المحدد نضيف ثابت التكامل لأن مشتقة الثابت صفر.",
        "points": [
          {
            "title": "الاشتقاق",
            "detail": "مشتقة الثابت صفر، وميل المماس يساوي قيمة المشتقة الأولى."
          },
          {
            "title": "التزايد والتناقص",
            "detail": "مشتقة موجبة تعني التزايد والسالبة تعني التناقص."
          },
          {
            "title": "التكامل",
            "detail": "عكس التفاضل ونضيف ثابت التكامل في التكامل غير المحدد."
          }
        ],
        "mindMap": [
          {
            "title": "الاشتقاق",
            "children": [
              "مشتقة الثابت = 0",
              "إنزال الأس وطرح 1",
              "ميل المماس"
            ]
          },
          {
            "title": "سلوك الدالة",
            "children": [
              "مشتقة موجبة: تزايدية",
              "مشتقة سالبة: تناقصية",
              "القيم القصوى المحلية"
            ]
          },
          {
            "title": "التكامل",
            "children": [
              "عكس التفاضل",
              "ثابت التكامل في غير المحدد",
              "زيادة الأس 1 والقسمة عليه"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما مشتقة الدالة س⁴؟",
            "a": "4 س³.",
            "options": [
              "4 س³.",
              "س³",
              "4 س⁴",
              "3 س⁴"
            ],
            "correct": 0
          },
          {
            "q": "ما مشتقة الثابت مثل 9؟",
            "a": "0.",
            "options": [
              "0.",
              "9",
              "1",
              "9 س"
            ],
            "correct": 0
          },
          {
            "q": "هندسياً، تمثل المشتقة الأولى عند نقطة:",
            "a": "ميل المماس للمنحنى عند تلك النقطة.",
            "options": [
              "ميل المماس للمنحنى عند تلك النقطة.",
              "مساحة تحت المنحنى",
              "طول القوس فقط",
              "قيمة الثابت"
            ],
            "correct": 0
          },
          {
            "q": "إذا كانت المشتقة الأولى موجبة على فترة، فالدالة:",
            "a": "تزايدية.",
            "options": [
              "تزايدية.",
              "تناقصية دائماً",
              "ثابتة صفراً",
              "غير متصلة"
            ],
            "correct": 0
          },
          {
            "q": "لماذا نضيف ثابت التكامل في غير المحدد؟",
            "a": "لأن مشتقة أي ثابت تساوي صفراً.",
            "options": [
              "لأن مشتقة أي ثابت تساوي صفراً.",
              "لزيادة الأس",
              "لتحويله لاشتقاق",
              "لأنه يساوي 1"
            ],
            "correct": 0
          },
          {
            "q": "التكامل غير المحدد لـ س² يساوي:",
            "a": "(1/3) س³ + ثابت التكامل.",
            "options": [
              "(1/3) س³ + ثابت التكامل.",
              "2 س + ثابت التكامل",
              "س³ فقط",
              "3 س² + ثابت التكامل"
            ],
            "correct": 0
          },
          {
            "q": "مشتقة (5 س³ - 2 س + 7) تساوي:",
            "a": "15 س² - 2.",
            "options": [
              "15 س² - 2.",
              "15 س³ - 2 س",
              "5 س² + 7",
              "15 س² + 7"
            ],
            "correct": 0
          },
          {
            "q": "تكامل قوة س^ن (ن ≠ -1):",
            "a": "إضافة 1 للأس والقسمة على الأس الجديد + ثابت التكامل.",
            "options": [
              "إضافة 1 للأس والقسمة على الأس الجديد + ثابت التكامل.",
              "ضرب في ن وطرح 1",
              "حذف الأس",
              "القسمة على س"
            ],
            "correct": 0
          },
          {
            "q": "النقطة الحرجة تكون عظمى محلية إذا تغيرت إشارة المشتقة الأولى من:",
            "a": "موجب إلى سالب.",
            "options": [
              "موجب إلى سالب.",
              "سالب إلى موجب",
              "موجب إلى موجب",
              "صفر إلى سالب دون تغير"
            ],
            "correct": 0
          },
          {
            "q": "مشتقة (6 س + 1) تساوي:",
            "a": "6.",
            "options": [
              "6.",
              "6 س",
              "1",
              "7"
            ],
            "correct": 0
          }
        ]
      }
    ]
  },
  {
    "id": "atlasx-sec3-lit-hist",
    "stage": "الثانوية العامة والبكالوريا (1 - 3 ثانوي)",
    "stageCode": "SEC",
    "grade": "الثالث الثانوي / البكالوريا",
    "subject": "التاريخ واللغة — التاريخ الحديث والمعاصر والأدب",
    "bookTitle": "التاريخ واللغة — التطورات الحديثة والقومية والأساليب الأدبية",
    "sourceRef": "studentbooks.moe.gov.eg / EKB",
    "lessons": [
      {
        "id": "sec3-lit-l1",
        "title": "التحولات السياسية والاقتصادية الحديثة والأساليب البيانية والإنشائية",
        "plan": [
          "تحليل العوامل المؤثرة في التحولات الحديثة والمعاصرة.",
          "ربط الأحداث التاريخية بالنتائج الاقتصادية والاجتماعية.",
          "التمييز بين الأساليب الخبرية والإنشائية وأثرها في النص."
        ],
        "summary": "تتشابك العوامل الاقتصادية والسياسية والاجتماعية في تشكيل التحولات الحديثة، وفهم تسلسل السبب والنتيجة يساعد على قراءة التاريخ بدقة؛ وفي البلاغة يوظف الكاتب الخبر لتقرير الحقائق والإنشاء لإثارة الذهن وتنويع الأسلوب.",
        "points": [
          {
            "title": "السبب والنتيجة في التاريخ",
            "detail": "كل تحول سياسي أو اقتصادي يرتبط بعوامل سابقة ويولّد آثاراً لاحقة."
          },
          {
            "title": "تنوع المصادر والمقارنة",
            "detail": "المقارنة بين الظروف والنتائج تمنح فهماً أعمق للتطورات."
          },
          {
            "title": "الخبر والإنشاء",
            "detail": "الخبر لتقرير المعنى والإنشاء للتنويع والتأثير."
          }
        ],
        "mindMap": [
          {
            "title": "التحولات الحديثة",
            "children": [
              "عوامل اقتصادية وسياسية",
              "تسلسل السبب والنتيجة",
              "الآثار الاجتماعية"
            ]
          },
          {
            "title": "منهج الدراسة",
            "children": [
              "الربط والتحليل",
              "المقارنة والاستنتاج",
              "فهم السياق"
            ]
          },
          {
            "title": "الأسلوب الأدبي",
            "children": [
              "الأسلوب الخبري",
              "الأسلوب الإنشائي",
              "الأثر النفسي والفكري"
            ]
          }
        ],
        "questions": [
          {
            "q": "ما أهمية تتبع علاقة السبب والنتيجة في دراسة التاريخ؟",
            "a": "فهم لماذا وقعت الأحداث وما الآثار التي ترتبت عليها.",
            "options": [
              "فهم لماذا وقعت الأحداث وما الآثار التي ترتبت عليها.",
              "حفظ تواريخ بلا معنى",
              "تجاهل العوامل الاقتصادية",
              "الاعتماد على التخمين"
            ],
            "correct": 0
          },
          {
            "q": "بماذا يفيد الأسلوب الخبري في السرد والتحليل؟",
            "a": "بتقرير الحقائق وعرض الوقائع بأسلوب واضح.",
            "options": [
              "بتقرير الحقائق وعرض الوقائع بأسلوب واضح.",
              "بالأمر المباشر دائماً",
              "بالاستفهام فقط",
              "بحذف المعنى"
            ],
            "correct": 0
          },
          {
            "q": "ما الفائدة من مقارنة الظروف قبل وبعد تحول تاريخي؟",
            "a": "إبراز حجم التغير وأسبابه الحقيقية.",
            "options": [
              "إبراز حجم التغير وأسبابه الحقيقية.",
              "إخفاء الفروق",
              "تعقيد الفكرة",
              "إلغاء الحدث"
            ],
            "correct": 0
          },
          {
            "q": "كيف نختار الإجابة الأدق في أسئلة الفهم والتحليل؟",
            "a": "بالرجوع إلى المعطى المباشر في السؤال واستبعاد الاختيارات المخالفة.",
            "options": [
              "بالرجوع إلى المعطى المباشر في السؤال واستبعاد الاختيارات المخالفة.",
              "باختيار أطول جملة عشوائياً",
              "بتجاهل السؤال",
              "بالعكس دائماً"
            ],
            "correct": 0
          },
          {
            "q": "ما أثر تنوع الأساليب في النص؟",
            "a": "منع الملل وإبراز المعاني بأكثر من صورة.",
            "options": [
              "منع الملل وإبراز المعاني بأكثر من صورة.",
              "إضعاف النص",
              "إخفاء الفكرة",
              "قطع السياق"
            ],
            "correct": 0
          },
          {
            "q": "لماذا تُعد المصالح الاقتصادية عاملاً مهماً في العلاقات الدولية؟",
            "a": "لارتباط الموارد والتجارة والطاقة بقرارات الدول.",
            "options": [
              "لارتباط الموارد والتجارة والطاقة بقرارات الدول.",
              "لأن الاقتصاد بلا أثر",
              "لعدم وجود تجارة",
              "لأنها ثابتة دائماً"
            ],
            "correct": 0
          },
          {
            "q": "ما الخطوة الأولى لفهم أي فقرة تحليلية؟",
            "a": "تحديد الفكرة المحورية والربط بين جملها.",
            "options": [
              "تحديد الفكرة المحورية والربط بين جملها.",
              "حفظها حرفياً دون فهم",
              "تخطيها",
              "حذف كلماتها"
            ],
            "correct": 0
          },
          {
            "q": "أي عبارة تعبّر عن دقة القراءة التاريخية؟",
            "a": "التمييز بين السبب المباشر والنتيجة والظرف العام.",
            "options": [
              "التمييز بين السبب المباشر والنتيجة والظرف العام.",
              "الخلط بين الأحداث",
              "إطلاق أحكام دون دليل",
              "تجاهل الزمن"
            ],
            "correct": 0
          },
          {
            "q": "ما دور الوعي التاريخي في الحاضر؟",
            "a": "استخلاص الدروس وتجنب تكرار الأخطاء.",
            "options": [
              "استخلاص الدروس وتجنب تكرار الأخطاء.",
              "الانغلاق على الماضي",
              "تجاهل الواقع",
              "إلغاء التخطيط"
            ],
            "correct": 0
          },
          {
            "q": "كيف نتحقق من صحة تحليلنا لفقرة أو قضية؟",
            "a": "بمراجعة مدى اتساق الاستنتاج مع المعطيات.",
            "options": [
              "بمراجعة مدى اتساق الاستنتاج مع المعطيات.",
              "بالتسرع",
              "بإهمال الدليل",
              "بالتخمين"
            ],
            "correct": 0
          }
        ]
      }
    ]
  }
];

let selectedAtlasXStage = 'ALL';

function getFlatAtlasXLessons() {
  const out = [];
  for (const book of Aster_X_CATALOG) {
    for (const les of (book.lessons || [])) {
      out.push({ book, lesson: les });
    }
  }
  return out;
}

function buildLessonObjFromCatalog(book, les) {
  const planLines = Array.isArray(les.plan) && les.plan.length
    ? les.plan.map((p, i) => `خطوة ${i + 1} في خطة الدرس: ${p}`).join('\n')
    : '';
  const fullReview = [
    `المرحلة: ${book.grade} (${book.stage}) — المادة: ${book.subject} — الكتاب: ${book.bookTitle}`,
    planLines ? `خطة سير الدرس:\n${planLines}` : '',
    les.summary || ''
  ].filter(Boolean).join('\n\n');

  const qs = Array.isArray(les.questions) ? [...les.questions] : [];
  while (qs.length < 10) {
    qs.push({
      q: `سؤال إضافي ${qs.length + 1} حول درس «${les.title}»: ما الفكرة المحورية للدرس؟`,
      a: (les.points && les.points[0]?.detail) || les.title,
      options: [
        (les.points && les.points[0]?.detail) || les.title,
        'خيار غير مرتبط بموضوع الدرس',
        'معلومة خاطئة تخالف شرح الدرس',
        'صياغة ناقصة غير دقيقة'
      ],
      correct: 0
    });
  }

  return {
    id: les.id,
    lessonTitle: les.title,
    sourceName: `${book.bookTitle} • ${book.grade}`,
    stage: book.stage,
    grade: book.grade,
    subject: book.subject,
    plan: les.plan || [],
    mode: 'Aster جاهز',
    createdAt: new Date().toLocaleDateString('ar-EG'),
    review: fullReview,
    points: les.points || [],
    mindMap: les.mindMap || [],
    questions: qs.slice(0, 10)
  };
}

function initAtlasXLibrary() {
  const stageChips = $('#atlasXStageChips');
  const bookSel = $('#atlasXBookSelect');
  const lessonSel = $('#atlasXLessonSelect');
  const preview = $('#atlasXLessonPreview');
  if (!stageChips || !bookSel || !lessonSel || !preview) return;

  const stages = ['ALL', ...Array.from(new Set(Aster_X_CATALOG.map(b => b.stage)))];
  $('#atlasXStageCount').textContent = `${Aster_X_CATALOG.length} كتب • ${getFlatAtlasXLessons().length} دروس جاهزة`;

  stageChips.innerHTML = stages.map(st => `
    <button type="button" class="glass-chip-btn ${selectedAtlasXStage === st ? 'chip-active' : ''}" data-ax-stage="${escapeHTML(st)}">
      ${st === 'ALL' ? 'كل المراحل' : escapeHTML(st)}
    </button>
  `).join('');

  $$('[data-ax-stage]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedAtlasXStage = btn.dataset.axStage;
      initAtlasXLibrary();
    });
  });

  const filteredBooks = selectedAtlasXStage === 'ALL'
    ? Aster_X_CATALOG
    : Aster_X_CATALOG.filter(b => b.stage === selectedAtlasXStage);

  bookSel.innerHTML = filteredBooks.map((b, i) => `
    <option value="${i}">${escapeHTML(b.grade)} — ${escapeHTML(b.bookTitle)}</option>
  `).join('');

  const populateLessons = () => {
    const book = filteredBooks[Number(bookSel.value)] || filteredBooks[0];
    if (!book) return;
    lessonSel.innerHTML = (book.lessons || []).map((l, idx) => `
      <option value="${idx}">${escapeHTML(l.title)}</option>
    `).join('');
    renderPreview(book, (book.lessons || [])[0]);
  };

  const renderPreview = (book, les) => {
    if (!book || !les) {
      preview.innerHTML = '<div class="muted-note">لا يوجد درس محدد.</div>';
      return;
    }
    const planHtml = (les.plan || []).map(item => `<li>${escapeHTML(item)}</li>`).join('');
    const mapBranches = (les.mindMap || []).map(m => `<b>${escapeHTML(m.title)}</b> (${(m.children || []).length} فروع)`).join(' • ');
    preview.innerHTML = `
      <div class="row-between wrap-gap">
        <strong>${escapeHTML(les.title)}</strong>
        <span class="mono-pill">${escapeHTML(book.grade)} • ${(les.questions || []).length} أسئلة</span>
      </div>
      <p class="helper-text top-gap">${escapeHTML(book.subject)} — المرجع: ${escapeHTML(book.sourceRef || 'EKB / MOE')}</p>
      ${planHtml ? `<div class="top-gap"><b>خطة الدرس:</b><ul class="points-list" style="margin-top:6px;">${planHtml}</ul></div>` : ''}
      ${mapBranches ? `<div class="helper-text top-gap"><b>الخريطة الذهنية:</b> ${mapBranches}</div>` : ''}
    `;
  };

  bookSel.onchange = populateLessons;
  lessonSel.onchange = () => {
    const book = filteredBooks[Number(bookSel.value)] || filteredBooks[0];
    const les = book?.lessons?.[Number(lessonSel.value)] || book?.lessons?.[0];
    renderPreview(book, les);
  };

  populateLessons();

  const getActiveCatalogPair = () => {
    const book = filteredBooks[Number(bookSel.value)] || filteredBooks[0];
    const les = book?.lessons?.[Number(lessonSel.value)] || book?.lessons?.[0];
    return { book, les };
  };

  $('#openAtlasXLessonBtn')?.addEventListener('click', () => {
    const { book, les } = getActiveCatalogPair();
    if (!book || !les) return;
    const built = buildLessonObjFromCatalog(book, les);
    data.currentLesson = built;
    data.lessonsQueue = [built];
    data.currentLessonIndex = 0;
    data.lastActivity = `فتح درس «${built.lessonTitle}» من مكتبة Aster الجاهزة.`;
    saveData();
    renderDashboard();
    renderStudio();
    renderSummariesPage();
    navigate('summaries');
    toast(`تم فتح «${built.lessonTitle}» في صفحة الملخصات والخريطة الذهنية.`);
  });

  $('#completeAtlasXLessonBtn')?.addEventListener('click', async () => {
    const { book, les } = getActiveCatalogPair();
    if (!book || !les) return;
    const built = buildLessonObjFromCatalog(book, les);
    data.currentLesson = built;
    data.lessonsQueue = [built];
    data.currentLessonIndex = 0;
    saveData();
    renderStudio();
    navigate('studio');
    await triggerAiLessonCompletionQuiz(built);
  });

  $('#completeLessonCheckBtn')?.addEventListener('click', async () => {
    const cl = data.currentLesson;
    if (!cl) return toast('اختر أو حلّل درساً أولاً.');
    await triggerAiLessonCompletionQuiz(cl);
  });
}

async function generateTenAiQuestionsForLesson(lesson) {
  const fallback = Array.isArray(lesson.questions) && lesson.questions.length >= 10
    ? lesson.questions.slice(0, 10)
    : buildLocalLessonPack(lesson).questions.slice(0, 10);

  const key = getActiveAiKey ? getActiveAiKey() : '';
  if (!key) return fallback;

  try {
    const prompt = `بناءً على فهمك الكامل لهذا الدرس فقط، أنشئ بالضبط 10 أسئلة اختيارات متعددة (4 خيارات لكل سؤال مع تحديد الإجابة الصحيحة وشرحها) لقياس استيعاب الطالب للدرس بعد الضغط على إكمال الدرس. أعد JSON فقط بالشكل التالي:
{"questions":[{"q":"نص السؤال","a":"شرح الإجابة الصحيحة","options":["خيار 1","خيار 2","خيار 3","خيار 4"],"correct":0}]}

عنوان الدرس: ${lesson.lessonTitle}
الملخص والشرح:
${String(lesson.review || '').slice(0, 6000)}`;

    const { text: raw } = await callAI(key, prompt, 2400);
    const parsed = parseJsonLoose(raw);
    const arr = Array.isArray(parsed?.questions) ? parsed.questions : (Array.isArray(parsed) ? parsed : []);
    const valid = arr
      .filter(q => q && q.q && Array.isArray(q.options) && q.options.length >= 2)
      .slice(0, 10)
      .map((q, i) => {
        const opts = q.options.slice(0, 4);
        while (opts.length < 4) opts.push(`بديل إضافي ${opts.length + 1}`);
        const corr = Number.isInteger(q.correct) && q.correct >= 0 && q.correct < opts.length ? q.correct : 0;
        return {
          q: String(q.q),
          a: String(q.a || opts[corr]),
          options: opts.map(String),
          correct: corr
        };
      });

    if (valid.length === 10) return valid;
    while (valid.length < 10) {
      valid.push(fallback[valid.length % fallback.length]);
    }
    return valid;
  } catch (_) {
    return fallback;
  }
}

async function triggerAiLessonCompletionQuiz(lesson) {
  toast(`جارٍ تجهيز اختبار AI السريع (10 أسئلة) لدرس «${lesson.lessonTitle}»...`);
  const qs = await generateTenAiQuestionsForLesson(lesson);
  lesson.questions = qs;
  lesson.completedCheck = true;
  data.currentLesson = structuredClone(lesson);

  const exists = data.archive.some(a => a.id === lesson.id);
  if (!exists) {
    data.archive.unshift({
      ...structuredClone(lesson),
      archivedAt: new Date().toLocaleString('ar-EG')
    });
  }
  saveData();
  renderArchive();

  quiz = {
    lessonTitle: lesson.lessonTitle,
    lessonId: lesson.id,
    isCompletionXpQuiz: true,
    questions: qs,
    index: 0,
    hearts: 3,
    score: 0,
    answered: false,
    time: 25
  };

  $('#quizPanel').classList.remove('hidden');
  $('#quizPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  showQuizQ();
}


// Aster Built-in Interactive AI Study Engine & Interactive Mind Map
const Aster_X_AI = {
  buildMindMap(lesson, book, mode = 'interactive') {
    const branches = Array.isArray(lesson.mindMap) ? lesson.mindMap : [];
    const points = Array.isArray(lesson.points) ? lesson.points : [];
    const questions = Array.isArray(lesson.questions) ? lesson.questions : [];
    return branches.map((br, idx) => {
      const pt = points[idx % Math.max(points.length, 1)];
      const q = questions[idx % Math.max(questions.length, 1)];
      const extra = [];
      if (pt) extra.push(`نقطة مهمة: ${pt.detail}`);
      if (mode === 'questions' && q) extra.push(`سؤال مرتبط: ${q.q} ← الإجابة: ${q.a}`);
      if (mode === 'summary') extra.push(`خلاصة (${book.grade} - ${book.subject}): ربط الفكرة الرئيسية بتطبيقاتها.`);
      return {
        id: `${lesson.id}-mm-${idx}`,
        title: br.title,
        items: [...(br.children || []), ...extra]
      };
    });
  },
  askAI(questionText, lesson, book) {
    const qTrim = (questionText || '').trim();
    const qList = Array.isArray(lesson.questions) ? lesson.questions : [];
    const found = qTrim ? qList.find(item => item.q.includes(qTrim) || item.a.includes(qTrim)) : null;
    if (found) {
      return `شرح من درس (${lesson.title}):
• السؤال: ${found.q}
• الإجابة الصحيحة: ${found.a}
• خطوات الحل: اقرأ المطلوب بدقة، حدّد القاعدة أو التعريف المرتبط، ثم استبعد الاختيارات المخالفة.`;
    }
    const pts = (lesson.points || []).map((p, i) => `${i + 1}) ${p.title}: ${p.detail}`).join('\n');
    const firstQ = qList[0] ? `
• مثال سؤال من الدرس: ${qList[0].q}
  الإجابة: ${qList[0].a}` : '';
    return `المساعد الذكي لدرس "${lesson.title}" (${book.grade} — ${book.subject}):
${pts}${firstQ}`;
  }
};
window.Aster_X_AI = Aster_X_AI;

(function mountAtlasXAIControls() {
  function getCurrentContext() {
    const list = (typeof Aster_X_CATALOG !== 'undefined' && Array.isArray(Aster_X_CATALOG)) ? Aster_X_CATALOG : [];
    const book = list[0] || null;
    const lesson = (book && book.lessons && book.lessons[0]) || null;
    return { book, lesson };
  }
  function renderTree(mode = 'interactive') {
    const box = document.getElementById('atlasx-ai-mindmap-box');
    if (!box || !window.Aster_X_AI) return;
    const { book, lesson } = getCurrentContext();
    if (!book || !lesson) return;
    const nodes = window.Aster_X_AI.buildMindMap(lesson, book, mode);
    box.innerHTML = '';
    nodes.forEach(node => {
      const card = document.createElement('div');
      card.className = 'atlasx-ai-node-card';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'atlasx-ai-node-btn';
      btn.textContent = `▾ ${node.title}`;
      const ul = document.createElement('ul');
      node.items.forEach(txt => {
        const li = document.createElement('li');
        li.textContent = txt;
        ul.appendChild(li);
      });
      btn.addEventListener('click', () => {
        const isHidden = ul.style.display === 'none';
        ul.style.display = isHidden ? 'block' : 'none';
        btn.textContent = `${isHidden ? '▾' : '▸'} ${node.title}`;
      });
      card.appendChild(btn);
      card.appendChild(ul);
      box.appendChild(card);
    });
  }
  document.addEventListener('DOMContentLoaded', () => {
    renderTree('interactive');
    document.querySelectorAll('.atlasx-ai-mode-btn').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.atlasx-ai-mode-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        renderTree(b.getAttribute('data-mode') || 'interactive');
      });
    });
    const sendBtn = document.getElementById('atlasx-ai-send');
    const inp = document.getElementById('atlasx-ai-prompt');
    const out = document.getElementById('atlasx-ai-answer');
    if (sendBtn && inp && out && window.Aster_X_AI) {
      sendBtn.addEventListener('click', () => {
        const { book, lesson } = getCurrentContext();
        if (!book || !lesson) return;
        out.textContent = window.Aster_X_AI.askAI(inp.value, lesson, book);
      });
    }
  });
})();

// Start only after the curriculum catalog and all feature modules are initialized.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
