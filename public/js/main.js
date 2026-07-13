// ============================================================
// SMART PM v6.13 — FORMULA-DRIVEN BACKWARD SCHEDULING (SheetJS = prefix fix)
// ============================================================

// ---- DATA MODEL ----
const DEF_DATA = {
  annualPlans: [],
  templates: [],
  members: [],
  projects: [],
  productInfos: [],
  presetProductLines: ['CF产品线','毛绒产品线','灯光产品线','OWS产品线','小夜灯产品线','周边产品线','影视互动产品线'],
  presetCategories: ['OWS','TWS','耳夹耳机','头戴耳机','带屏幕耳机','键盘','灯箱']
};

let D = JSON.parse(JSON.stringify(DEF_DATA));

// ── Supabase 配置 ──
var SUPABASE_URL = 'https://thmmfglihapneiasmfdy.supabase.co';
var SUPABASE_KEY = 'sb_publishable_MLsHqoXupFHX7Hd9VJn3Pg_5V-u3ukS';
var _sbReady = false;
var _sb = null;

function initSupabase() {
  if (typeof supabase === 'undefined') { console.warn('Supabase SDK not loaded'); return; }
  if (SUPABASE_URL.startsWith('__')) { console.warn('Supabase not configured, using localStorage'); return; }
  _sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  _sbReady = true;
  console.log('Supabase connected');
}

// ── 从云端加载数据 ──
async function loadData() {
  if (_sbReady) {
    try {
      var results = await Promise.all([
        _sb.from('annual_plans').select('*'),
        _sb.from('projects').select('*'),
        _sb.from('product_infos').select('*'),
        _sb.from('templates').select('*'),
        _sb.from('members').select('*'),
        _sb.from('preset_tags').select('*')
      ]);
      if (!results[0].error) D.annualPlans = results[0].data || [];
      if (!results[1].error) D.projects = results[1].data || [];
      if (!results[2].error) D.productInfos = results[2].data || [];
      if (!results[3].error) D.templates = results[3].data || [];
      if (!results[4].error) D.members = results[4].data || [];
      if (!results[5].error && results[5].data) {
        var lines = [], cats = [];
        results[5].data.forEach(function(t) {
          if (t.tag_type === 'product_line') lines.push(t.value);
          else cats.push(t.value);
        });
        if (lines.length) D.presetProductLines = lines;
        if (cats.length) D.presetCategories = cats;
      }
      console.log('Data loaded from Supabase: annual=' + D.annualPlans.length + ' projects=' + D.projects.length + ' products=' + D.productInfos.length);
      return;
    } catch(e) { console.error('Cloud load failed, fallback to local:', e.message); }
  }
  // Fallback: localStorage
  try {
    var raw = localStorage.getItem('smartpm_v6');
    if (raw) D = Object.assign(JSON.parse(JSON.stringify(DEF_DATA)), JSON.parse(raw));
  } catch(e) { console.error('Local load failed:', e); }
}

// ── 保存数据（云端+本地双写） ──
async function saveData() {
  // Always save locally as backup
  try { localStorage.setItem('smartpm_v6', JSON.stringify(D)); } catch(e) {}

  if (_sbReady) {
    try {
      await _syncTable('annual_plans', D.annualPlans);
      await _syncTable('projects', D.projects);
      await _syncTable('product_infos', D.productInfos);
      await _syncTable('templates', D.templates);
      await _syncTable('members', D.members);
      await _syncPresetTags();
      var el = document.getElementById('lastSave');
      if (el) el.textContent = '已保存到云端 ' + new Date().toLocaleTimeString();
      return;
    } catch(e) { console.error('Cloud sync failed:', e.message); }
  }
  var el = document.getElementById('lastSave');
  if (el) el.textContent = '已保存 ' + new Date().toLocaleTimeString();
}

async function _syncTable(tableName, rows) {
  if (!rows || !rows.length) {
    await _sb.from(tableName).delete().neq('id', '__never__');
    return;
  }
  var existing = await _sb.from(tableName).select('id');
  var existingIds = (existing.data || []).map(function(r) { return r.id; });
  var currentIds = rows.map(function(r) { return r.id; });
  var toDelete = existingIds.filter(function(id) { return currentIds.indexOf(id) === -1; });
  for (var i = 0; i < toDelete.length; i++) {
    await _sb.from(tableName).delete().eq('id', toDelete[i]);
  }
  var toInsert = [], toUpdate = [];
  rows.forEach(function(row) {
    if (existingIds.indexOf(row.id) === -1) toInsert.push(row);
    else toUpdate.push(row);
  });
  if (toInsert.length) await _sb.from(tableName).insert(toInsert);
  for (var j = 0; j < toUpdate.length; j++) {
    await _sb.from(tableName).update(toUpdate[j]).eq('id', toUpdate[j].id);
  }
}

async function _syncPresetTags() {
  await _sb.from('preset_tags').delete().neq('tag_type', '__noop__');
  var inserts = [];
  D.presetProductLines.forEach(function(v) { inserts.push({tag_type:'product_line', value:v}); });
  D.presetCategories.forEach(function(v) { inserts.push({tag_type:'category', value:v}); });
  if (inserts.length) await _sb.from('preset_tags').insert(inserts);
}
function uid() { return 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2,7); }

// ── 初始化 Supabase + 异步加载数据 ──
initSupabase();
loadData().then(function() {
  alignAllData();
  initApp();
});

// ---- UTILS ----
function $(id) { return document.getElementById(id); }
function fmtDate(d) { if(!d) return '-'; const dt = new Date(d + (d.length===10?'T00:00:00':'')); return dt.toISOString().slice(0,10); }
function addDays(d, n) {
  const dt = new Date(d + (d.length===10?'T00:00:00':''));
  dt.setDate(dt.getDate() + (n||0));
  return fmtDate(dt);
}
function daysBetween(a, b) {
  if(!a||!b) return 0;
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
}
function calcTaskProgress(tk) {
  if (!tk) return 0;
  if (tk.status === '已完成') return 100;
  if (!tk.startDate || !tk.endDate) return 0;
  var today = new Date(); today.setHours(0,0,0,0);
  var start = new Date(tk.startDate+'T00:00:00');
  var end = new Date(tk.endDate+'T00:00:00');
  if (today < start) return 0;
  if (today >= end) return tk.status === '未开始' ? 0 : 99;
  var total = end.getTime() - start.getTime();
  if (total <= 0) return 0;
  var elapsed = today.getTime() - start.getTime();
  return Math.round(elapsed / total * 100);
}
// ---- EVENT DELEGATION SYSTEM ----
(function() {
  var DEBUG = false;
  function logEvt(msg) {
    if (!DEBUG) return;
    var el = document.getElementById('_debugLog');
    if (!el) { el = document.createElement('div'); el.id = '_debugLog';
      el.style.cssText = 'position:fixed;bottom:0;left:0;right:0;max-height:120px;overflow:auto;background:#111;color:#0f0;font-size:11px;padding:6px;z-index:var(--z-debug);font-family:monospace;';
      document.body.appendChild(el);
    }
    el.innerHTML += new Date().toLocaleTimeString() + ' ' + msg + '\n';
    el.scrollTop = el.scrollHeight;
  }
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) {
      // Log all clicks for debugging
      var tag = e.target.tagName;
      var cls = e.target.className;
      var txt = (e.target.textContent||'').slice(0,30);
      if (tag === 'BUTTON' || tag === 'A') {
        logEvt('Click on <'+tag+'> class="'+cls+'" text="'+txt+'", but NO data-action found');
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    var action = btn.dataset.action;
    var id = btn.dataset.id || '';
    var id2 = btn.dataset.id2 || '';
    var extra = btn.dataset.extra || '';
    logEvt('ACTION: ' + action + ' id=' + id);

    switch(action) {
      case 'showAnnualForm': showAnnualForm(id); break;
      case 'saveAnnual': saveAnnualFromModal(id); break;
      case 'deleteAnnual': confirmDelete('annual', id); break;
      case 'genProject': genProject(id); break;
      case 'switchToTasks': _unifiedSelected = id; switchTab('projects'); renderUnifiedProjectView(); break;
      case 'selectProject': _unifiedSelected = id; renderUnifiedProjectView(); break;
      case 'deleteTemplate': confirmDelete('template', id); break;
      case 'renameTemplate': renameTemplate(id); break;
      case 'duplicateTemplate': duplicateTemplate(id); break;
      case 'expandTemplate': expandTemplateCard(id); break;
      case 'collapseTemplate': collapseTemplateCard(id); break;
      case 'showMemberForm': showMemberForm(id); break;
      case 'deleteMember': confirmDelete('member', id); break;
      case 'deleteProject': confirmDelete('project', id); break;
      case 'openDailyUpdate': openDailyUpdate(id, id2); break;
      case 'saveDailyUpdate': saveDailyUpdate(id, id2); break;
      case 'deleteProductInfo': confirmDelete('productInfo', id); break;
      case 'genGanttModal': genGanttModal(id); break;
      case 'exportSchedule': exportScheduleExcel(id); break;
      case 'closeModals': closeModals(); break;
    }
  });
  logEvt('Event delegation installed');
})();

// Confirmation wrapper for all delete operations - using custom modal instead of window.confirm()
function confirmDelete(type, id) {
  var msgs = {
    annual: '确定删除该项目吗？',
    template: '删除模版不会影响已生成的项目排期。确定删除？',
    member: '确定删除该成员吗？',
    project: '确定删除该项目及其所有排期数据吗？此操作不可逆！',
    productInfo: '确定删除该产品信息表吗？'
  };
  
  // Show custom confirm modal - works in all environments including iframes
  showConfirmModal(msgs[type] || '确定删除吗？', function(confirmed) {
    if (!confirmed) return;

    switch(type) {
      case 'annual':
        // ── 年度规划 ↔ 项目管理 + 产品信息：三向同步删除 ──
        var delPlan = D.annualPlans.find(function(p){ return p.id === id; });
        if (delPlan) {
          // 删除关联的产品信息表
          if (delPlan.productId) {
            D.productInfos = D.productInfos.filter(function(x){ return x.id !== delPlan.productId; });
          }
          // 删除关联的 project 条目（项目管理页）
          if (delPlan.projectId) {
            D.projects = D.projects.filter(function(p){ return p.id !== delPlan.projectId; });
          }
        }
        D.annualPlans = D.annualPlans.filter(function(p){ return p.id !== id; });
        saveData();
        renderAllThreeViews();
        break;
      case 'template':
        D.templates = D.templates.filter(function(t){ return t.id !== id; });
        D.annualPlans.forEach(function(p){ if(p.templateId === id) p.templateId = ''; });
        saveData(); renderTemplates();
        break;
      case 'member':
        D.members = D.members.filter(function(m){ return m.id !== id; });
        saveData(); renderHRStatus();
        break;
      case 'project':
        var proj = D.projects.find(function(p){ return p.id === id; });
        if (proj) {
          var plan = D.annualPlans.find(function(p){ return p.id === proj.planId; });
          if (plan) plan.projectId = '';
        }
        D.projects = D.projects.filter(function(p){ return p.id !== id; });
        saveData(); _unifiedSelected = null; renderUnifiedProjectView();
        break;
      case 'productInfo':
        D.productInfos = D.productInfos.filter(function(x){ return x.id !== id; });
        saveData(); renderProductPage();
        break;
    }
  });
}

// Custom confirm modal - replaces window.confirm() for reliability
var _confirmCb = null;
function showConfirmModal(message, callback, okLabel, okColor) {
  _confirmCb = callback;
  var label = okLabel || '删除';
  var bg = okColor || '#dc3545';
  // Create or reuse overlay
  var ov = document.getElementById('_confirmOverlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = '_confirmOverlay';
    ov.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:calc(var(--z-toast) + 1);';
    document.body.appendChild(ov);
  }
  ov.innerHTML = '<div style="background:white;padding:24px 28px;border-radius:12px;max-width:400px;width:90%;box-shadow:0 8px 32px rgba(0,0,0,0.2);font-family:-apple-system,sans-serif;">' +
    '<p style="margin:0 0 20px;font-size:15px;color:#333;line-height:1.5;">' + message + '</p>' +
    '<div style="display:flex;gap:10px;justify-content:flex-end;">' +
      '<button id="_confirmCancel" style="padding:8px 20px;border:1px solid #ddd;border-radius:6px;background:#f5f5f5;cursor:pointer;font-size:14px;">取消</button>' +
      '<button id="_confirmOk" style="padding:8px 20px;border:none;border-radius:6px;background:'+bg+';color:#fff;cursor:pointer;font-size:14px;">'+label+'</button>' +
    '</div></div>';
  ov.style.display = 'flex';
  document.getElementById('_confirmOk').onclick = function() { ov.style.display='none'; _confirmCb(true); };
  document.getElementById('_confirmCancel').onclick = function() { ov.style.display='none'; _confirmCb(false); };
}

// ---- TAB NAVIGATION ----
function switchTab(page) {
  document.querySelectorAll('.tab').forEach(function(t){ t.classList.remove('active'); });
  var tab = document.querySelector('[data-page="'+page+'"]');
  if (tab) tab.classList.add('active');
  document.querySelectorAll('.page').forEach(function(p){ p.classList.remove('active'); });
  document.getElementById('page-' + page).classList.add('active');
}

document.getElementById('tabBar').addEventListener('click', function(e) {
  if (e.target.classList.contains('tab')) {
    switchTab(e.target.dataset.page);
    switch(e.target.dataset.page) {
      case 'annual': renderAnnual(); break;
      case 'templates': renderTemplates(); break;
      case 'hr': renderHRStatus(); break;
      case 'projects': renderUnifiedProjectView(); break;
      case 'overview': renderOverview(); break;
      case 'products': renderProductPage(); break;
    }
  }
});

// ---- MODAL HELPERS ----
function openModal(title, bodyHtml, actionsHtml) {
  var overlay = $('modalOverlay');
  var content = $('modalContent');
  content.innerHTML = '<h3>' + title + '</h3><div>' + bodyHtml + '</div>' + (actionsHtml ? '<div class="actions">'+actionsHtml+'</div>' : '');
  overlay.classList.add('show');
}
function openModalLg(title, bodyHtml, actionsHtml) {
  var overlay = $('modalOverlayLg');
  var content = $('modalContentLg');
  content.innerHTML = '<h3>' + title + '</h3><div>' + bodyHtml + '</div>' + (actionsHtml ? '<div class="actions">'+actionsHtml+'</div>' : '');
  overlay.classList.add('show');
}
function closeModals() {
  $('modalOverlay').classList.remove('show');
  $('modalOverlayLg').classList.remove('show');
  $('fsOverlay').classList.remove('show');
}
$('modalOverlay').addEventListener('click', function(e){ if(e.target===this) closeModals(); });
$('modalOverlayLg').addEventListener('click', function(e){ if(e.target===this) closeModals(); });

// ── Tag chip click delegation (fallback for .tag-chip select)
function tagChipDelegate(e) {
  if (e.target.closest('.tag-x')) return; // Inline onclick handles delete
  var tagChip = e.target.closest('.tag-chip');
  if (tagChip) {
    var container = tagChip.getAttribute('data-container');
    if (container) selectTagChip(tagChip, container);
  }
}
$('modalContent').addEventListener('click', tagChipDelegate);
$('fsContent').addEventListener('click', tagChipDelegate);

// ==============================
// MODULE 1: 年度规划
// ==============================

// ── 收集所有产品线 ──
// PRESET arrays are now part of D (D.presetProductLines / D.presetCategories)

function collectProductLines() {
  var lines = [];
  D.annualPlans.forEach(function(p){ if(lines.indexOf(p.productLine)<0 && p.productLine) lines.push(p.productLine); });
  D.presetProductLines.forEach(function(l){ if(lines.indexOf(l)<0) lines.push(l); });
  return lines;
}

function collectCategories() {
  var cats = [];
  D.annualPlans.forEach(function(p){ if(cats.indexOf(p.category)<0 && p.category) cats.push(p.category); });
  D.presetCategories.forEach(function(c){ if(cats.indexOf(c)<0) cats.push(c); });
  return cats;
}

function deleteProductLine(line, editId) {
  var usedByAnnual = D.annualPlans.some(function(p){ return p.productLine === line; });
  var usedByProject = D.projects.some(function(p){ return p.productLine === line; });
  if (usedByAnnual || usedByProject) {
    toast('⚠️ 该产品线已被项目使用，请先删除相关项目后再删除此标签');
    return;
  }
  showConfirmModal('确定删除产品线 "' + line + '" 吗？', function(confirmed) {
    if (!confirmed) return;
    var idx = D.presetProductLines.indexOf(line);
    if (idx >= 0) D.presetProductLines.splice(idx, 1);
    saveData();
    removeTagChipFromDOM('lineChips', line);
    toast('产品线 "' + line + '" 已删除');
  });
}

function deleteCategory(cat, editId) {
  var usedByAnnual = D.annualPlans.some(function(p){ return p.category === cat; });
  var usedByProject = D.projects.some(function(p){ return p.category === cat; });
  if (usedByAnnual || usedByProject) {
    toast('⚠️ 该品类已被项目使用，请先删除相关项目后再删除此标签');
    return;
  }
  showConfirmModal('确定删除品类 "' + cat + '" 吗？', function(confirmed) {
    if (!confirmed) return;
    var idx = D.presetCategories.indexOf(cat);
    if (idx >= 0) D.presetCategories.splice(idx, 1);
    saveData();
    removeTagChipFromDOM('catChips', cat);
    toast('品类 "' + cat + '" 已删除');
  });
}

// ── In-place DOM removal helper (used by deleteProductLine / deleteCategory) ──
function removeTagChipFromDOM(containerId, value) {
  var container = document.getElementById(containerId);
  if (!container) return;
  var chips = container.querySelectorAll('.tag-chip');
  for (var i = 0; i < chips.length; i++) {
    if (chips[i].getAttribute('data-value') === value) {
      chips[i].remove();
      break;
    }
  }
  var section = container.closest('.fs-section');
  if (section) {
    var cnt = section.querySelector('.fs-count');
    if (cnt) cnt.textContent = container.querySelectorAll('.tag-chip').length + ' 个';
  }
}

function showAnnualForm(editId) {
  var item = editId ? D.annualPlans.find(function(p){ return p.id === editId; }) : null;
  var lines = collectProductLines();
  var cats = collectCategories();
  var selLine = _preselectLine || (item ? item.productLine : (lines.length > 0 ? lines[0] : ''));
  var selCat = _preselectCat || (item ? item.category : (cats.length > 0 ? cats[0] : ''));
  _preselectLine = ''; _preselectCat = '';

  // ── 产品线 tag chips (no inline handlers) ──
  var lineChipsHtml = lines.map(function(l){
    return '<span class="tag-chip' + (l===selLine?' selected':'') + '" data-value="' + l.replace(/"/g,'&quot;') + '" data-container="lineChips">' +
      l + '<span class="tag-x" data-type="line" data-value="' + l.replace(/"/g,'&quot;') + '">✕</span></span>';
  }).join('');
  var lineSection =
    '<div class="fs-section">' +
      '<div class="fs-section-title"><span>🏷️ 产品线管理 <span class="fs-count">' + lines.length + ' 个</span></span><button class="fs-section-add-btn" data-add="line">+ 添加</button></div>' +
      '<div class="tag-chips" id="lineChips">' +
        lineChipsHtml +
      '</div>' +
      '<div class="tag-hint" style="margin-top:8px">点击标签选择，点 ✕ 删除（已被项目使用的标签无法删除）</div>' +
    '</div>';

  // ── 品类 tag chips (no inline handlers) ──
  var catChipsHtml = cats.map(function(c){
    return '<span class="tag-chip' + (c===selCat?' selected':'') + '" data-value="' + c.replace(/"/g,'&quot;') + '" data-container="catChips">' +
      c + '<span class="tag-x" data-type="cat" data-value="' + c.replace(/"/g,'&quot;') + '">✕</span></span>';
  }).join('');
  var catSection =
    '<div class="fs-section">' +
      '<div class="fs-section-title"><span>📦 品类管理 <span class="fs-count">' + cats.length + ' 个</span></span><button class="fs-section-add-btn" data-add="cat">+ 添加</button></div>' +
      '<div class="tag-chips" id="catChips">' +
        catChipsHtml +
      '</div>' +
      '<div class="tag-hint" style="margin-top:8px">点击标签选择，点 ✕ 删除（已被项目使用的标签无法删除）</div>' +
    '</div>';

  // ── 项目信息 ──
  var formSection =
    '<div class="fs-section">' +
      '<div class="fs-section-title">📝 项目信息</div>' +
      '<div class="fs-form-row">' +
        '<div class="fs-form-field"><label>项目名称</label><input id="afName" value="' + (item?item.name.replace(/"/g,'&quot;'):'') + '" placeholder="品牌+系列+IP+品类名称"></div>' +
        '<div class="fs-form-field"><label>上线日期</label><input type="date" id="afLaunch" value="' + (item?item.launchDate:'') + '"></div>' +
      '</div>' +
      '<div class="tag-hint">💡 命名规则：品牌+系列+IP+品类名称</div>' +
    '</div>';

  var body = lineSection + catSection + formSection;

  // Build full-screen page
  var content = $('fsContent');
  content.innerHTML =
    '<div class="fs-header">' +
      '<h2>' + (item ? '编辑项目' : '添加项目') + '</h2>' +
      '<button class="fs-close" id="fsCloseBtn">✕</button>' +
    '</div>' +
    '<div>' + body + '</div>' +
    '<div class="fs-footer">' +
      '<button class="btn" id="fsCancelBtn">取消</button>' +
      '<button class="btn btn-primary" id="fsSaveBtn" data-id="' + (editId||'') + '">保存</button>' +
    '</div>';
  $('fsOverlay').classList.add('show');

  // ── Bind events via addEventListener (bulletproof, no inline handlers) ──
  // Close / Cancel
  $('fsCloseBtn').addEventListener('click', function() { closeModals(); });
  $('fsCancelBtn').addEventListener('click', function() { closeModals(); });
  // Save
  $('fsSaveBtn').addEventListener('click', function() { saveAnnualFromModal(editId || ''); });

  // Tag chip select (click on .tag-chip but not on .tag-x)
  function bindChipSelect(containerId) {
    var chips = document.querySelectorAll('#' + containerId + ' .tag-chip');
    for (var i = 0; i < chips.length; i++) {
      (function(chip) {
        chip.addEventListener('click', function(e) {
          if (e.target.classList.contains('tag-x')) return; // let tag-x handler deal with it
          selectTagChip(chip, containerId);
        });
      })(chips[i]);
    }
  }
  bindChipSelect('lineChips');
  bindChipSelect('catChips');

  // Tag delete (click on .tag-x)
  var allTagX = content.querySelectorAll('.tag-x');
  for (var i = 0; i < allTagX.length; i++) {
    (function(tx) {
      tx.addEventListener('click', function(e) {
        e.stopPropagation();
        deleteTagChip(tx.getAttribute('data-type'), tx.getAttribute('data-value'), editId || '');
      });
    })(allTagX[i]);
  }

  // Tag add (click "+ 添加" button in section header → create editable chip)
  var addBtns = content.querySelectorAll('.fs-section-add-btn');
  for (var i = 0; i < addBtns.length; i++) {
    (function(btn) {
      btn.addEventListener('click', function() {
        startEditTag(btn.getAttribute('data-add'), editId || '');
      });
    })(addBtns[i]);
  }
}

function saveAnnualFromModal(editId) {
  var selLineChip = document.querySelector('#lineChips .tag-chip.selected');
  var line = selLineChip ? selLineChip.getAttribute('data-value') : '';
  if (!line) { toast('请选择产品线'); return; }
  var selCatChip = document.querySelector('#catChips .tag-chip.selected');
  var cat = selCatChip ? selCatChip.getAttribute('data-value') : '';
  var oldPlan = editId ? D.annualPlans.find(function(p){return p.id===editId;}) : null;
  var data = {
    id: editId || uid(),
    productLine: line,
    category: cat,
    name: $('afName').value.trim(),
    launchDate: $('afLaunch').value,
    templateId: oldPlan ? oldPlan.templateId||'' : '',
    projectId: oldPlan ? oldPlan.projectId||'' : '',
    productId: oldPlan ? oldPlan.productId||'' : ''
  };
  if (!data.name) { toast('请输入项目名称'); return; }
  if (editId) {
    var idx = D.annualPlans.findIndex(function(p){return p.id===editId;});
    if(idx>=0) D.annualPlans[idx] = data;
    // ── 同步更新 linked project stub ──
    if (data.projectId) {
      var linkedProj = D.projects.find(function(p){ return p.id === data.projectId; });
      if (linkedProj) {
        linkedProj.name = data.name;
        linkedProj.productLine = data.productLine;
        linkedProj.category = data.category;
        linkedProj.launchDate = data.launchDate;
      }
    }
    // ── 同步更新 linked productInfo ──
    if (data.productId) {
      var linkedInfo = D.productInfos.find(function(x){ return x.id === data.productId; });
      if (linkedInfo) {
        linkedInfo.projectName = data.name;
        linkedInfo.productLine = data.productLine;
        linkedInfo.category = data.category;
        var nameFv = linkedInfo.values.find(function(v){ return v.fieldName === '产品名称'; });
        if (nameFv) nameFv.value = data.name;
      }
    }
  } else {
    D.annualPlans.push(data);
    // ── 年度规划 → 项目管理：创建 project 条目，使项目管理页可见 ──
    var projId = uid();
    var projectStub = {
      id: projId, planId: data.id, name: data.name,
      productLine: data.productLine, category: data.category,
      launchDate: data.launchDate, startDate: data.launchDate, endDate: data.launchDate,
      templateId: data.templateId, tasks: [], createdAt: new Date().toISOString().slice(0,10)
    };
    D.projects.push(projectStub);
    data.projectId = projId;
    // ── 年度规划 → 产品信息：直接创建产品信息表 ──
    var info = genProductInfoFromPlan(data);
    data.productId = info.id;
    D.annualPlans[D.annualPlans.length-1].projectId = projId;
    D.annualPlans[D.annualPlans.length-1].productId = info.id;
  }
  saveData(); closeModals();
  renderAllThreeViews();
}

// ── Tag chip helpers ──
var _preselectLine = '';
var _preselectCat = '';

function selectTagChip(el, containerId) {
  var chips = document.querySelectorAll('#' + containerId + ' .tag-chip');
  for (var i = 0; i < chips.length; i++) { chips[i].classList.remove('selected'); }
  el.classList.add('selected');
}

function deleteTagChip(type, value, editId) {
  if (type === 'line') {
    deleteProductLine(value, editId);
  } else {
    deleteCategory(value, editId);
  }
}

// ── Start editing a new tag (triggered by "+ 添加" button) ──
function startEditTag(type, editId) {
  var containerId = type === 'line' ? 'lineChips' : 'catChips';
  var container = document.getElementById(containerId);
  if (!container) return;

  // Remove any existing editing tag first
  var existing = container.querySelector('.tag-chip-editing');
  if (existing) existing.remove();

  // Create editable chip
  var editChip = document.createElement('span');
  editChip.className = 'tag-chip tag-chip-editing';
  var placeholder = type === 'line' ? '产品线名称...' : '品类名称...';
  editChip.innerHTML = '<input id="editTagInput" placeholder="' + placeholder + '">';
  container.appendChild(editChip);

  var input = editChip.querySelector('input');
  input.focus();

  function confirmEdit() {
    var val = input.value.trim();
    editChip.remove(); // always remove editing chip
    if (!val) return;

    // Duplicate check
    if (type === 'line') {
      var lines = collectProductLines();
      if (lines.indexOf(val) >= 0) { toast('产品线 "' + val + '" 已存在，不能重复添加'); return; }
      D.presetProductLines.push(val);
    } else {
      var cats = collectCategories();
      if (cats.indexOf(val) >= 0) { toast('品类 "' + val + '" 已存在，不能重复添加'); return; }
      D.presetCategories.push(val);
    }
    saveData();

    // Create real chip in-place
    var chip = document.createElement('span');
    chip.className = 'tag-chip selected';
    chip.setAttribute('data-value', val);
    chip.setAttribute('data-container', containerId);
    var safeVal = val.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    chip.innerHTML = safeVal + '<span class="tag-x" data-type="' + type + '" data-value="' + safeVal + '">✕</span>';

    // Deselect existing chips
    var chips = container.querySelectorAll('.tag-chip:not(.tag-chip-editing)');
    for (var i = 0; i < chips.length; i++) chips[i].classList.remove('selected');

    container.appendChild(chip);

    // Bind click: select
    chip.addEventListener('click', function(e) {
      if (e.target.classList.contains('tag-x')) return;
      selectTagChip(chip, containerId);
    });
    // Bind ✕: delete
    var tagX = chip.querySelector('.tag-x');
    if (tagX) {
      tagX.addEventListener('click', function(e) {
        e.stopPropagation();
        deleteTagChip(type, val, editId || '');
      });
    }

    // Update count
    var section = container.closest('.fs-section');
    if (section) {
      var cnt = section.querySelector('.fs-count');
      if (cnt) cnt.textContent = container.querySelectorAll('.tag-chip:not(.tag-chip-editing)').length + ' 个';
    }

    toast((type === 'line' ? '产品线' : '品类') + ' "' + val + '" 已添加');
  }

  // Enter key confirms
  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' || e.keyCode === 13 || e.which === 13) {
      e.preventDefault();
      confirmEdit();
    }
    if (e.key === 'Escape' || e.keyCode === 27 || e.which === 27) {
      e.preventDefault();
      editChip.remove();
    }
  });

  // Blur confirms (with small delay to not conflict with Enter)
  input.addEventListener('blur', function() {
    setTimeout(function() {
      if (document.querySelector('.tag-chip-editing') === editChip) {
        confirmEdit();
      }
    }, 150);
  });
}

// ── 统一刷新年度规划 / 项目管理 / 产品信息三个视图 ──
function renderAllThreeViews() {
  renderAnnual();
  try { renderUnifiedProjectView(); } catch(e) {}
  try { renderProductPage(); } catch(e) {}
}

function renderAnnual() {
  // ── 更新视图切换按钮高亮 ──
  var btnCard = document.getElementById('viewBtnCard');
  var btnCal = document.getElementById('viewBtnCal');
  if (btnCard) { btnCard.classList.toggle('active', _annualViewMode==='card'); }
  if (btnCal) { btnCal.classList.toggle('active', _annualViewMode==='calendar'); }

  if (_annualViewMode === 'calendar') {
    renderAnnualCalendar();
    return;
  }

  var lines = {};
  D.annualPlans.forEach(function(p) {
    if (!lines[p.productLine]) lines[p.productLine] = [];
    lines[p.productLine].push(p);
  });
  var templates = D.templates;
  var today = new Date(); today.setHours(0,0,0,0);

  // ── Top stats bar ──
  var total = D.annualPlans.length;
  var withTpl = D.annualPlans.filter(function(p){ return !!p.templateId; }).length;
  var withSch = D.annualPlans.filter(function(p){ return !!p.projectId; }).length;
  var upcoming30 = D.annualPlans.filter(function(p){
    if (!p.launchDate) return false;
    var d = new Date(p.launchDate); d.setHours(0,0,0,0);
    var diff = Math.ceil((d - today) / 86400000);
    return diff >= 0 && diff <= 30;
  }).length;
  var overdue = D.annualPlans.filter(function(p){
    if (!p.launchDate || p.projectId) return false;
    var d = new Date(p.launchDate); d.setHours(0,0,0,0);
    return d < today;
  }).length;

  var html = '<div class="annual-stats">' +
    '<div class="annual-stat"><div class="val">'+total+'</div><div class="lbl">项目总数</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(withTpl>0?'var(--blue)':'var(--muted)')+'">'+withTpl+'</div><div class="lbl">已分配模版</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(withSch>0?'var(--green)':'var(--muted)')+'">'+withSch+'</div><div class="lbl">已生成排期</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(upcoming30>0||overdue>0?'var(--orange)':'var(--muted)')+'">'+(upcoming30+overdue)+'</div><div class="lbl">'+(overdue>0?'已逾期 / ':'')+'近期上线</div></div>' +
    '</div>';

  var lineKeys = Object.keys(lines);
  if (lineKeys.length === 0) {
    html += '<div class="empty-state"><div class="icon">📅</div><p>暂无规划，点击「手动添加项目」创建第一个年度规划项目</p></div>';
    document.getElementById('annualList').innerHTML = html;
    return;
  }

  for (var li=0; li<lineKeys.length; li++) {
    var line = lineKeys[li];
    var plans = lines[line];
    var lineTpl = plans.filter(function(p){ return !!p.templateId; }).length;
    var lineSch = plans.filter(function(p){ return !!p.projectId; }).length;

    html += '<div style="margin-bottom:12px">' +
      '<div class="annual-group-header" onclick="this.classList.toggle(\'collapsed\')">' +
        '<span class="arrow">▼</span>' +
        '<strong>'+line+'</strong>' +
        '<span class="badge badge-blue">'+plans.length+' 个项目</span>' +
        '<span class="group-summary">' +
          (lineTpl>0 ? '<span class="badge badge-green">'+lineTpl+' 已分配模版</span>' : '') +
          (lineSch>0 ? '<span class="badge badge-purple">'+lineSch+' 已排期</span>' : '') +
        '</span>' +
      '</div>' +
      '<div class="annual-group-body">' +
        '<div class="grid3">';

    plans.forEach(function(p) {
      var hasTemplate = !!p.templateId;
      var hasSchedule = !!p.projectId;
      var countdown = '', countdownClass = '';
      var tplName = '';
      if (hasTemplate) {
        var t = templates.find(function(x){ return x.id === p.templateId; });
        tplName = t ? t.name : '未知模版';
      }
      if (p.launchDate) {
        var d = new Date(p.launchDate); d.setHours(0,0,0,0);
        var diff = Math.ceil((d - today) / 86400000);
        if (diff < 0) {
          countdown = '已逾期 '+Math.abs(diff)+' 天';
          countdownClass = 'background:#fee2e2;color:#991b1b';
        } else if (diff === 0) {
          countdown = '今天上线';
          countdownClass = 'background:#dbeafe;color:#1e40af';
        } else if (diff <= 7) {
          countdown = '还有 '+diff+' 天';
          countdownClass = 'background:#fee2e2;color:#991b1b';
        } else if (diff <= 30) {
          countdown = '还有 '+diff+' 天';
          countdownClass = 'background:#ffedd5;color:#9a3412';
        } else {
          countdown = '还有 '+diff+' 天';
          countdownClass = 'background:#f0fdf4;color:#065f46';
        }
      }

      html += '<div class="annual-card">' +
        // Row 1: category + status badges
        '<div class="ac-head">' +
          '<span class="badge" style="background:#f3f4f6;color:#6b7280">'+(p.category||'未分类')+'</span>' +
          '<div style="display:flex;gap:4px">' +
            (hasTemplate ? '<span class="badge badge-green">📋 已分配模版</span>' : '<span class="badge badge-orange">⚠ 未分配模版</span>') +
            (hasSchedule ? '<span class="badge badge-purple">📝 已排期</span>' : '') +
          '</div>' +
        '</div>' +
        // Row 2: project name
        '<div class="ac-name">'+p.name+'</div>' +
        // Row 3: launch date + countdown
        '<div class="ac-date-row">' +
          '<input type="date" value="'+(p.launchDate||'')+'" onchange="updateAnnualField(\''+p.id+'\',\'launchDate\',this.value)" style="font-size:14px;font-weight:600;padding:4px 8px;min-width:135px">' +
          (countdown ? '<span class="ac-countdown" style="'+countdownClass+'">'+countdown+'</span>' : '<span style="font-size:10px;color:var(--muted)">未设定日期</span>') +
        '</div>' +
        // Row 4: template selector
        '<div class="ac-meta-row">' +
          '<span>模版:</span>' +
          '<select onchange="updateAnnualField(\''+p.id+'\',\'templateId\',this.value)" style="font-size:11px;min-width:130px">' +
            '<option value="">— 未选模版 —</option>' +
            templates.map(function(t){ return '<option value="'+t.id+'" '+(p.templateId===t.id?'selected':'')+'>'+t.name+'</option>'; }).join('') +
          '</select>' +
        '</div>' +
        // Row 5: actions
        '<div class="ac-actions">' +
          '<button class="btn btn-sm" data-action="showAnnualForm" data-id="'+p.id+'">✏️ 编辑</button>' +
          '<button class="btn btn-sm btn-primary" data-action="genProject" data-id="'+p.id+'">🚀 生成排期</button>' +
          (hasSchedule ? '<button class="btn btn-sm" data-action="switchToTasks" data-id="'+p.projectId+'" style="color:var(--purple);border-color:#ddd6fe">📝 查看排期</button>' : '') +
          '<button class="btn btn-sm btn-danger" data-action="deleteAnnual" data-id="'+p.id+'">🗑️ 删除</button>' +
        '</div>' +
        '</div>';
    });

    html += '</div></div></div>';
  }

  document.getElementById('annualList').innerHTML = html;
}

// ── 年度规划日历视图 ──
function renderAnnualCalendar() {
  var today = new Date(); today.setHours(0,0,0,0);
  var year = _calYear;
  var templates = D.templates;

  // ── 顶部统计条（复用卡片视图逻辑） ──
  var total = D.annualPlans.length;
  var withTpl = D.annualPlans.filter(function(p){ return !!p.templateId; }).length;
  var withSch = D.annualPlans.filter(function(p){ return !!p.projectId; }).length;
  var upcoming30 = D.annualPlans.filter(function(p){
    if (!p.launchDate) return false;
    var d = new Date(p.launchDate); d.setHours(0,0,0,0);
    var diff = Math.ceil((d - today) / 86400000);
    return diff >= 0 && diff <= 30;
  }).length;
  var overdue = D.annualPlans.filter(function(p){
    if (!p.launchDate || p.projectId) return false;
    var d = new Date(p.launchDate); d.setHours(0,0,0,0);
    return d < today;
  }).length;

  var html = '<div class="annual-stats">' +
    '<div class="annual-stat"><div class="val">'+total+'</div><div class="lbl">项目总数</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(withTpl>0?'var(--blue)':'var(--muted)')+'">'+withTpl+'</div><div class="lbl">已分配模版</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(withSch>0?'var(--green)':'var(--muted)')+'">'+withSch+'</div><div class="lbl">已生成排期</div></div>' +
    '<div class="annual-stat"><div class="val" style="color:'+(upcoming30>0||overdue>0?'var(--orange)':'var(--muted)')+'">'+(upcoming30+overdue)+'</div><div class="lbl">'+(overdue>0?'已逾期 / ':'')+'近期上线</div></div>' +
    '</div>';

  // ── 收集本年有上线日期的项目（含状态计算） ──
  var yearPlans = [];
  D.annualPlans.forEach(function(p) {
    if (!p.launchDate) return;
    var d = new Date(p.launchDate); d.setHours(0,0,0,0);
    if (d.getFullYear() !== year) return;

    var diff = Math.ceil((d - today) / 86400000);
    var statusColor, statusLabel;
    var proj = p.projectId ? D.projects.find(function(x){return x.id===p.projectId;}) : null;
    var isCompleted = proj && proj.tasks && proj.tasks.length > 0 &&
      proj.tasks.every(function(t){return t.status==='已完成';});
    if (isCompleted) { statusColor = 'var(--green)'; statusLabel = '已完成'; }
    else if (diff < 0) { statusColor = 'var(--red)'; statusLabel = '已逾期'; }
    else if (diff === 0) { statusColor = 'var(--blue)'; statusLabel = '今天上线'; }
    else if (diff <= 7) { statusColor = 'var(--red)'; statusLabel = '紧迫('+diff+'天)'; }
    else if (diff <= 30) { statusColor = 'var(--orange)'; statusLabel = '近期('+diff+'天)'; }
    else { statusColor = '#0891b2'; statusLabel = '正常('+diff+'天)'; }

    yearPlans.push({ plan: p, date: d, day: d.getDate(), month: d.getMonth(), color: statusColor, label: statusLabel, isCompleted: isCompleted });
  });

  // ── 工具栏：年份导航 + 图例 ──
  html += '<div class="cal-toolbar">' +
    '<div class="cal-left">' +
      '<button class="cal-nav-btn" onclick="_calYear--;renderAnnualCalendar()" title="上一年">‹</button>' +
      '<span class="cal-year">'+year+' 年</span>' +
      '<button class="cal-nav-btn" onclick="_calYear++;renderAnnualCalendar()" title="下一年">›</button>' +
      (year !== today.getFullYear() ? '<button class="btn btn-sm" onclick="_calYear='+today.getFullYear()+';renderAnnualCalendar()">回到今年</button>' : '') +
      '<span style="font-size:11px;color:var(--muted);margin-left:8px">本年 '+yearPlans.length+' 个上线项目 · 周视图</span>' +
    '</div>' +
    '<div class="cal-legend">' +
      '<span class="lg-item"><span class="lg-dot" style="background:var(--red)"></span>已逾期/紧迫</span>' +
      '<span class="lg-item"><span class="lg-dot" style="background:var(--orange)"></span>近期(≤30天)</span>' +
      '<span class="lg-item"><span class="lg-dot" style="background:#0891b2"></span>正常</span>' +
      '<span class="lg-item"><span class="lg-dot" style="background:var(--blue)"></span>今天上线</span>' +
      '<span class="lg-item"><span class="lg-dot" style="background:var(--green)"></span>已完成</span>' +
    '</div>' +
  '</div>';

  // ── 12 个月周视图网格 ──
  var monthNames = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];

  if (yearPlans.length === 0) {
    html += '<div class="empty-state"><div class="icon">🗓️</div><p>'+year+' 年暂无上线日期的项目</p><p style="font-size:11px;margin-top:4px">请在卡片视图中为项目设置上线日期</p></div>';
  } else {
    html += '<div class="cal-grid">';
    for (var m = 0; m < 12; m++) {
      var daysInMonth = new Date(year, m + 1, 0).getDate();
      var monthLaunches = yearPlans.filter(function(yp){ return yp.month === m; });

      html += '<div class="cal-month">' +
        '<div class="cal-month-head"><span class="cal-month-num">'+(m+1)+'</span>月 ' + monthNames[m] +
          (monthLaunches.length > 0 ? ' <span class="badge badge-blue" style="font-size:9px">'+monthLaunches.length+'</span>' : '') +
        '</div>';

      // 按周分段: 1-7, 8-14, 15-21, 22-28, 29-end
      var weekRanges = [[1,7],[8,14],[15,21],[22,28],[29,daysInMonth]];
      html += '<div class="cal-week-list">';
      weekRanges.forEach(function(wr) {
        if (wr[0] > daysInMonth) return;
        var wrEnd = Math.min(wr[1], daysInMonth);
        var wkLaunches = monthLaunches.filter(function(yp){ return yp.day >= wr[0] && yp.day <= wrEnd; });
        var isCurWeek = today.getFullYear() === year && today.getMonth() === m &&
          today.getDate() >= wr[0] && today.getDate() <= wrEnd;
        var rowClass = 'cal-wk-row' + (wkLaunches.length ? ' has-items' : '') + (isCurWeek ? ' cur-week' : '');

        var label = (m+1)+'/'+wr[0];
        if (wrEnd > wr[0]) label += ' - '+(m+1)+'/'+wrEnd;

        html += '<div class="'+rowClass+'">' +
          '<div class="cal-wk-label"><span class="wk-d">'+label+'</span></div>' +
          '<div class="cal-wk-chips">';

        if (wkLaunches.length === 0) {
          html += '<span class="cal-wk-empty">—</span>';
        } else {
          wkLaunches.forEach(function(yp) {
            var clickAct = yp.plan.projectId ?
              'onclick="_calChipClick(\''+yp.plan.projectId+'\')"' :
              'onclick="_calChipEdit()"';
            html += '<span class="cal-proj-chip" style="background:'+yp.color+'" title="'+yp.plan.productLine+' — '+yp.plan.name+' · '+yp.label+'" '+clickAct+'>'+yp.plan.name+'</span>';
          });
        }
        html += '</div></div>';
      });
      html += '</div>'; // cal-week-list

      // 月底统计
      if (monthLaunches.length > 0) {
        html += '<div class="cal-month-footer">本月 '+monthLaunches.length+' 个项目上线</div>';
      }

      html += '</div>'; // cal-month
    }
    html += '</div>'; // cal-grid
  }

  document.getElementById('annualList').innerHTML = html;
}

// 周视图 chip 点击：跳转排期 / 卡片视图
function _calChipClick(projectId) {
  switchTab('projects');
  _unifiedSelected = projectId;
  renderUnifiedProjectView();
}
function _calChipEdit() {
  _annualViewMode = 'card'; renderAnnual();
}

function updateAnnualField(id, field, value) {
  var p = D.annualPlans.find(function(x){ return x.id === id; });
  if (p) { p[field] = value; saveData(); }
}

// ==============================
// MODULE 2: 排期模版 (Card-based + Fixed Import)
// ==============================
function importTemplate() {
  var file = document.getElementById('templateFile').files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var wb = XLSX.read(e.target.result, {type:'array', cellDates:true, cellFormula:true});
      var ws = wb.Sheets[wb.SheetNames[0]];
      var rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});

      // ---- Determine the starting row in the actual Excel sheet ----
      // sheet_to_json starts from ws['!ref']'s first row; we need the 1-based row number
      var excelRowBase = 1; // default: first row in sheet = Excel row 1
      if (ws['!ref']) {
        var refMatch = ws['!ref'].match(/^\$?[A-Z]+\$?(\d+)/);
        if (refMatch) excelRowBase = parseInt(refMatch[1], 10);
      }
      console.log('[TEMPLATE IMPORT] sheet range:', ws['!ref'], 'excelRowBase:', excelRowBase);

      // ---- Collect ALL formulas from the raw worksheet (cell.f) ----
      // Keys in ws are like "D3", "E5" etc. (Excel cell refs)
      var formulaByRow = {}; // {excelRowNum: {D: '=E3', E: '=D+5', ...}}
      Object.keys(ws).forEach(function(key) {
        if (key[0] === '!') return;
        var cell = ws[key];
        if (cell && cell.f) {
          var m = key.match(/^([A-Z]+)(\d+)$/);
          if (m) {
            var col = m[1];
            var row = parseInt(m[2], 10);
            // SheetJS cell.f does NOT include the leading "=" — ensure it's always present
            // so downstream formula checks (isFormula, resolveFormula, _formulaBackwardSchedule) work
            var rawF = cell.f;
            if (rawF.charAt(0) !== '=') rawF = '=' + rawF;
            if (!formulaByRow[row]) formulaByRow[row] = {};
            formulaByRow[row][col] = rawF;
          }
        }
      });
      var formulaRowKeys = Object.keys(formulaByRow);
      console.log('[TEMPLATE IMPORT] found formulas in '+formulaRowKeys.length+' rows:', JSON.stringify(formulaRowKeys.slice(0,5)));

      // Auto-detect header row — check multiple columns for header-like text
      var headerRow = -1;
      var nameHeaders = ['任务名称','工作任务','任务','工作内容','事项','名称'];
      var ownerHeaders = ['负责人','责任人','执行人','担当'];
      var statusHeaders = ['状态'];
      for (var i=0; i<Math.min(10, rows.length); i++) {
        var r = rows[i];
        if (!r || !r.length) continue;
        var rStr = r.map(function(x){return x?String(x).trim():'';});
        // Check if this row looks like a header (has at least "任务" or "负责人" in first few cols)
        var isHeader = false;
        for (var c=0; c<Math.min(4, rStr.length); c++) {
          var val = rStr[c].toLowerCase();
          if (nameHeaders.some(function(h){return val.indexOf(h)>=0}) ||
              ownerHeaders.some(function(h){return val.indexOf(h)>=0}) ||
              statusHeaders.some(function(h){return val.indexOf(h)>=0})) {
            isHeader = true; break;
          }
        }
        if (isHeader) { headerRow = i; break; }
      }
      // Fallback: use row 0 as header
      if (headerRow < 0) headerRow = 0;

      var tasks = [];
      var colMap = detectColumns(rows[headerRow]); // Dynamic column detection

      // Diagnostic: log column mapping
      console.log('[TEMPLATE IMPORT] headerRow='+headerRow, 'headers=', rows[headerRow]);
      console.log('[TEMPLATE IMPORT] colMap=', JSON.stringify(colMap));
      console.log('[TEMPLATE IMPORT] total rows=', rows.length);

      var firstDataExcelRow = null;

      // Parse from headerRow+1 onwards
      for (var i=headerRow+1; i<rows.length; i++) {
        var r = rows[i];
        var name = colMap.name >= 0 ? (r[colMap.name] ? String(r[colMap.name]).trim() : '') : '';
        if (!name) continue;
        // Skip empty/separator rows
        if (name === '-' || name === '—' || name.length < 2) continue;

        var owner = colMap.owner >= 0 ? (r[colMap.owner] ? String(r[colMap.owner]).trim() : '') : '';
        var status = colMap.status >= 0 ? (r[colMap.status] ? String(r[colMap.status]).trim() : '') : '';
        var duration = 0;
        if (colMap.duration >= 0 && r[colMap.duration] && !isNaN(r[colMap.duration])) {
          duration = Number(r[colMap.duration]);
        } else if (colMap.duration2 >= 0 && r[colMap.duration2] && !isNaN(r[colMap.duration2])) {
          duration = Number(r[colMap.duration2]);
        }

        // Read formulas from the pre-built formulaByRow map
        var excelRowNum = excelRowBase + i; // Map JSON row index → Excel row number
        if (firstDataExcelRow === null) firstDataExcelRow = excelRowNum;
        var rowFormulas = formulaByRow[excelRowNum] || {};

        var startFormula = '', endFormula = '', predFormula = '';
        var predecessor = '';

        // Column letter mapping (0-based → Excel letter)
        var predColLetter = colMap.pred >= 0 ? indexToColLetter(colMap.pred) : '';
        var startColLetter = colMap.start >= 0 ? indexToColLetter(colMap.start) : '';
        var endColLetter = colMap.end >= 0 ? indexToColLetter(colMap.end) : '';

        if (predColLetter && rowFormulas[predColLetter]) predFormula = rowFormulas[predColLetter];
        if (startColLetter && rowFormulas[startColLetter]) startFormula = rowFormulas[startColLetter];
        if (endColLetter && rowFormulas[endColLetter]) endFormula = rowFormulas[endColLetter];

        // Predecessor from explicit column first
        if (colMap.pred >= 0 && r[colMap.pred]) {
          predecessor = String(r[colMap.pred]).trim();
        }
        // If no explicit predecessor, parse from start formula
        if (!predecessor && startFormula) {
          predecessor = parsePredecessor(startFormula, rows, headerRow, colMap.name);
        }

        // Start/End dates — normalize to YYYY-MM-DD string
        // With raw:true, dates come as Excel serial numbers (not Date objects)
        var startDate = '', endDate = '';
        if (colMap.start >= 0 && r[colMap.start] != null && r[colMap.start] !== '') {
          var sv = r[colMap.start];
          if (typeof sv === 'number') startDate = new Date((sv - 25569) * 86400 * 1000).toISOString().slice(0,10);
          else if (sv && typeof sv === 'object' && sv.getFullYear) startDate = sv.toISOString().slice(0,10);
          else { var ss = String(sv).trim(); if (/^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(ss)) startDate = ss.replace(/\//g,'-'); }
        }
        if (colMap.end >= 0 && r[colMap.end] != null && r[colMap.end] !== '') {
          var ev = r[colMap.end];
          if (typeof ev === 'number') endDate = new Date((ev - 25569) * 86400 * 1000).toISOString().slice(0,10);
          else if (ev && typeof ev === 'object' && ev.getFullYear) endDate = ev.toISOString().slice(0,10);
          else { var es = String(ev).trim(); if (/^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(es)) endDate = es.replace(/\//g,'-'); }
        }

        tasks.push({
          id: uid(), name: name, owner: owner, duration: duration,
          predecessor: predecessor, status: status || '未开始',
          startDate: startDate, endDate: endDate,
          startFormula: startFormula, endFormula: endFormula, predFormula: predFormula
        });
      }

      console.log('[TEMPLATE IMPORT] parsed '+tasks.length+' tasks, first 3:', JSON.stringify(tasks.slice(0,3)));
      var formulaCount = tasks.filter(function(t){ return t.startFormula||t.endFormula||t.predFormula; }).length;
      console.log('[TEMPLATE IMPORT] '+formulaCount+'/'+tasks.length+' tasks have Excel formulas');

      // ---- Normalize formula row references: Excel row → JS task index ----
      // Formulas reference Excel row numbers (3-43), but our tasks array uses 0-based indices.
      // Remap: =E3 → =E1 (Excel R3 = tasks[0]), =D43+F43 → =D41+F41 (Excel R43 = tasks[40])
      if (firstDataExcelRow !== null && formulaCount > 0) {
        tasks.forEach(function(tk) {
          tk.startFormula = _normalizeFormula(tk.startFormula, firstDataExcelRow);
          tk.endFormula = _normalizeFormula(tk.endFormula, firstDataExcelRow);
          tk.predFormula = _normalizeFormula(tk.predFormula, firstDataExcelRow);
        });
        console.log('[TEMPLATE IMPORT] formulas normalized (firstDataExcelRow='+firstDataExcelRow+')');
      }

      if (tasks.length === 0) { toast('未识别到任务数据，请检查Excel格式'); return; }

      // Auto-link sequential dependencies: if no explicit predecessors found, chain tasks 1→2→3→...
      var hasPredecessors = tasks.some(function(t){ return t.predecessor; });
      if (!hasPredecessors && tasks.length > 1) {
        for (var j = 1; j < tasks.length; j++) {
          tasks[j].predecessor = tasks[j-1].name;
        }
        console.log('[TEMPLATE IMPORT] auto-linked '+tasks.length+' tasks sequentially (no explicit dependencies found)');
      }

      var tplName = '排期模版_' + new Date().toLocaleDateString('zh-CN');
      D.templates.push({ id: uid(), name: tplName, tasks: tasks, createdAt: new Date().toISOString().slice(0,10) });
      saveData(); renderTemplates();
      toast('导入成功：' + tasks.length + ' 个任务');
      document.getElementById('templateFile').value = '';
    } catch(err) { toast('导入失败: ' + err.message); console.error(err); }
  };
  reader.readAsArrayBuffer(file);
}

document.getElementById('templateFile').addEventListener('change', importTemplate);

// Dynamic column detection from header row
function detectColumns(headerRow) {
  var map = { name: -1, owner: -1, status: -1, duration: -1, duration2: -1, pred: -1, start: -1, end: -1 };
  if (!headerRow || !Array.isArray(headerRow)) return map;

  for (var c=0; c<headerRow.length; c++) {
    var h = headerRow[c] ? String(headerRow[c]).trim().toLowerCase() : '';
    if (h.indexOf('任务名称')>=0 || h.indexOf('工作任务')>=0 || (h.indexOf('任务')>=0 && h.indexOf('名称')<0 && h.indexOf('工作')<0)) map.name = c;
    else if ((map.name < 0) && (h.indexOf('任务')>=0 || h.indexOf('工作')>=0 || h.indexOf('事项')>=0)) map.name = c;
    if (h.indexOf('负责人')>=0 || h.indexOf('责任人')>=0 || h.indexOf('执行人')>=0 || h.indexOf('担当')>=0) map.owner = c;
    if (h === '状态' || h.indexOf('任务状态')>=0) map.status = c;
    // LT or 工期 (but not 工作日)
    if (h === 'lt' || h === '工期' || h.indexOf('lt')>=0) map.duration = c;
    else if (h.indexOf('工期')>=0 && h.indexOf('工作日')<0) map.duration = c;
    if (h.indexOf('工期')>=0 && h.indexOf('工作日')>=0) map.duration2 = c;
    // Start date — match 预计开始时间, 开始时间, 开始日期 etc.
    if (h.indexOf('开始时间')>=0 || h.indexOf('开始日期')>=0 || (h.indexOf('开始')>=0 && h.indexOf('时间')<0)) map.start = c;
    // End date — match 预计结束时间, 结束时间, 结束日期 etc.
    if (h.indexOf('结束时间')>=0 || h.indexOf('结束日期')>=0 || (h.indexOf('结束')>=0 && h.indexOf('时间')<0)) map.end = c;
    // Predecessor / dependency
    if (h.indexOf('前置')>=0 || h.indexOf('依赖')>=0 || h.indexOf('pre')>=0 || h.indexOf('前序')>=0) map.pred = c;
  }
  // Fallback: based on actual OWS常规排期模版.xlsx structure
  // A=name(0) B=owner(1) C=status(2) D=start(3) E=end(4) F=LT(5)
  if (map.name < 0) map.name = 0;     // Column A
  if (map.owner < 0) map.owner = 1;    // Column B
  if (map.status < 0) map.status = 2;   // Column C
  if (map.start < 0) map.start = 3;     // Column D
  if (map.end < 0) map.end = 4;        // Column E
  if (map.duration < 0) map.duration = 5; // Column F (LT)

  return map;
}

// Parse predecessor from Excel formula or text
// Excel formulas: =E3 means "start from row 3's End column"
// We resolve this to the task name at that row
function parsePredecessor(raw, rows, headerRow, nameCol) {
  var val = raw;
  if (!val) return '';
  // If it's a formula like =E3 or =$E$3
  if (typeof val === 'string' && val.charAt(0) === '=') {
    var ref = val.substring(1).replace(/\$/g, '');
    var m = ref.match(/^([A-Z]+)(\d+)$/i);
    if (m) {
      // Convert column letter to 0-based index (A=0, B=1, ..., E=4)
      var refCol = colLetterToIndex(m[1]);
      var rowNum = parseInt(m[2], 10); // 1-based Excel row number
      // Convert to 0-based array index
      var arrIdx = rowNum - 1;
      // Look up the task NAME at that row
      if (arrIdx >= 0 && arrIdx < rows.length && arrIdx !== headerRow) {
        var nc = (nameCol !== undefined) ? nameCol : 0;
        var taskName = rows[arrIdx] ? (rows[arrIdx][nc] || '') : '';
        if (taskName) return String(taskName).trim();
      }
    }
    return ''; // Can't resolve formula
  }
  // Plain text — could be a task name or empty
  return String(val).trim();
}

function colLetterToIndex(letter) {
  var result = 0;
  for (var i=0; i<letter.length; i++) {
    result = result * 26 + (letter.charCodeAt(i) - 64);
  }
  return result - 1;
}

function indexToColLetter(idx) {
  var letter = '';
  var n = idx;
  while (n >= 0) {
    letter = String.fromCharCode(65 + (n % 26)) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

// Normalize Excel formula row references to JS task array indices
// E.g., =E3 → =E1 (when first data row is Excel R3 → tasks[0])
function _normalizeFormula(fStr, firstDataExcelRow) {
  if (!fStr) return '';
  return fStr.replace(/([DEF])(\d+)/g, function(_, col, rowNum) {
    var jsIndex = parseInt(rowNum, 10) - firstDataExcelRow;
    if (jsIndex < 0) return _; // Reference before data rows, keep as-is
    return col + (jsIndex + 1); // 1-based for formula engine display
  });
}

function renameTemplate(id) {
  var tpl = D.templates.find(function(t){ return t.id === id; });
  if (!tpl) return;
  var newName = prompt('请输入新的模版名称：', tpl.name);
  if (newName && newName.trim()) {
    tpl.name = newName.trim();
    saveData(); renderTemplates();
    toast('模版已重命名');
  }
}

function duplicateTemplate(id) {
  var tpl = D.templates.find(function(t){ return t.id === id; });
  if (!tpl) return;
  var newTpl = JSON.parse(JSON.stringify(tpl));
  newTpl.id = uid();
  newTpl.name = tpl.name + ' (副本)';
  newTpl.createdAt = new Date().toISOString().slice(0,10);
  newTpl.tasks.forEach(function(tk){ tk.id = uid(); });
  D.templates.push(newTpl);
  saveData(); renderTemplates();
  toast('模版已复制');
}

function renderTemplates() {
  var container = document.getElementById('templateList');
  if (D.templates.length === 0) {
    container.innerHTML = '<div class="empty-state"><div class="icon">📋</div><p>暂无排期模版，请导入Excel排期文件</p></div>';
    return;
  }

  var html = '<div class="grid3">';
  D.templates.forEach(function(t) {
    var usageCount = D.annualPlans.filter(function(p){ return p.templateId === t.id; }).length;
    var projectCount = D.projects.filter(function(p){ return p.templateId === t.id; }).length;
    var previewTasks = t.tasks.slice(0, 5);

    html += '<div class="tpl-card" id="tplCard-'+t.id+'">' +
      // Header - click to expand
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
        '<input class="tpl-name-input" value="'+escapeHtml(t.name)+'" onblur="renameTemplateDirect(\''+t.id+'\',this.value)" title="点击修改名称">' +
        '<span class="badge badge-purple">'+t.tasks.length+' 任务</span>' +
      '</div>' +
      '<div class="tpl-card-stats">' +
        '<span>📅 创建于 '+t.createdAt+'</span>' +
        '<span>📌 '+usageCount+' 个规划引用</span>' +
        '<span>🚀 '+projectCount+' 个项目已生成</span>' +
      '</div>' +
      // Preview (always visible, click to expand)
      '<div class="tpl-task-preview" data-action="expandTemplate" data-id="'+t.id+'" style="cursor:pointer;margin-top:8px;font-size:11px;color:var(--muted);max-height:120px;overflow:hidden;position:relative;">' +
        '<strong>任务预览（点击展开查看全部）：</strong><br>' +
        previewTasks.map(function(tk,i){
          var predLabel = tk.predecessor ? ' ← '+tk.predecessor : '';
          return (i+1)+'. '+escapeHtml(tk.name)+' | '+(tk.owner||'—')+' | '+(tk.status||'—')+' | LT='+(tk.duration||0)+'天'+predLabel;
        }).join('<br>') +
        (t.tasks.length > 5 ? '<div style="text-align:center;color:var(--primary);padding:4px 0;margin-top:4px;background:rgba(0,0,0,0.02);border-radius:4px;">▼ 展开全部 '+(t.tasks.length-5)+' 条任务</div>' : '') +
      '</div>' +
      // Full task detail — EDITABLE table with inline inputs
      '<div class="tpl-task-full" id="tplFull-'+t.id+'" style="display:none;margin-top:10px;padding-top:10px;border-top:1px dashed #e0e0e0;">' +
        '<div style="max-height:500px;overflow-y:auto;">' +
        '<table style="width:100%;font-size:11px;border-collapse:collapse;" id="tplEditTable-'+t.id+'">' +
          '<thead><tr style="background:linear-gradient(90deg,var(--blue),var(--purple));color:#fff;position:sticky;top:0;">' +
            '<th style="padding:6px 4px;text-align:left;border:1px solid rgba(255,255,255,0.3);min-width:130px;">任务名称</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:60px;">负责人</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:55px;">状态</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:90px;">前置任务</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:90px;">开始时间</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:90px;">结束时间</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:40px;">LT</th>' +
            '<th style="padding:6px 4px;text-align:center;border:1px solid rgba(255,255,255,0.3);min-width:36px;">操作</th>' +
          '</tr></thead>' +
          '<tbody>' +
            t.tasks.map(function(tk,i){
              // Predecessor dropdown options
              var predOpts = '<option value="">— 无 —</option>';
              t.tasks.forEach(function(otk, j){
                if (j !== i) predOpts += '<option value="'+escapeHtml(otk.name)+'"'+(tk.predecessor===otk.name?' selected':'')+'>'+escapeHtml(otk.name)+'</option>';
              });
              if (tk.predecessor && !t.tasks.some(function(otk,j){ return j!==i && otk.name===tk.predecessor; })) {
                predOpts += '<option value="'+escapeHtml(tk.predecessor)+'" selected>'+escapeHtml(tk.predecessor)+' (已删除)</option>';
              }
              var hasStartF = tk.startFormula ? ' title="Excel公式: '+escapeHtml(tk.startFormula)+'" style="border-color:var(--amber);"' : '';
              var hasEndF = tk.endFormula ? ' title="Excel公式: '+escapeHtml(tk.endFormula)+'" style="border-color:var(--amber);"' : '';
              var fBadge = (tk.startFormula||tk.endFormula) ? ' <span style="font-size:9px;color:var(--amber);" title="含Excel公式">📐</span>' : '';
              return '<tr id="tplRow-'+t.id+'-'+i+'" data-tpl-id="'+t.id+'" data-task-index="'+i+'"'+(i%2===0?' style="background:#fff"':' style="background:#fafafa"')+'>' +
                '<td style="padding:2px 4px;border:1px solid #eee;"><input value="'+escapeHtml(tk.name)+'" data-field="name" style="width:100%;border:1px solid #ddd;border-radius:3px;padding:3px 5px;font-size:11px;"></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;"><input value="'+escapeHtml(tk.owner||'')+'" data-field="owner" style="width:100%;border:1px solid #ddd;border-radius:3px;padding:3px 5px;font-size:11px;"></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;text-align:center;"><select data-field="status" style="border:1px solid #ddd;border-radius:3px;padding:3px 2px;font-size:10px;">' +
                  '<option value="未开始"'+(tk.status==='未开始'?' selected':'')+'>未开始</option>' +
                  '<option value="进行中"'+(tk.status==='进行中'?' selected':'')+'>进行中</option>' +
                  '<option value="已完成"'+(tk.status==='已完成'?' selected':'')+'>已完成</option>' +
                '</select></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;"><select data-field="predecessor" onchange="onPredecessorChange(\''+t.id+'\','+i+',this.value)" style="width:100%;border:1px solid #ddd;border-radius:3px;padding:3px 2px;font-size:10px;">'+predOpts+'</select></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;"><input value="'+(tk.startFormula||tk.startDate||'')+'" data-field="startDate" type="text" placeholder="日期 或 =E3  =E3+2"'+hasStartF+' style="width:100%;border:1px solid #ddd;border-radius:3px;padding:3px 3px;font-size:10px;"></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;"><input value="'+(tk.endFormula||tk.endDate||'')+'" data-field="endDate" type="text" placeholder="日期 或 =START+5"'+hasEndF+' style="width:100%;border:1px solid #ddd;border-radius:3px;padding:3px 3px;font-size:10px;"></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;text-align:center;"><input value="'+(tk.duration||0)+'" data-field="duration" type="number" min="0" style="width:42px;border:1px solid #ddd;border-radius:3px;padding:3px 2px;font-size:10px;text-align:center;"></td>' +
                '<td style="padding:2px 4px;border:1px solid #eee;text-align:center;">' +
                  '<button class="btn btn-sm btn-danger" style="padding:2px 6px;font-size:10px;line-height:1;" onclick="deleteTemplateTask(\''+t.id+'\','+i+')" title="删除此任务">✕</button>' +
                '</td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
          '<tfoot><tr style="background:#f0f7ff;font-weight:bold;">' +
            '<td colspan="2" style="padding:5px 8px;border:1px solid #ddd;">共 '+t.tasks.length+' 个任务</td>' +
            '<td colspan="6" style="padding:5px 8px;border:1px solid #ddd;text-align:right;">总工期：'+t.tasks.reduce(function(s,tk){return s+(tk.duration||0)},0)+' 天</td>' +
          '</tr></tfoot>' +
        '</table>' +
        '</div>' +
        '<div style="display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap;">' +
          '<button class="btn btn-sm btn-success" onclick="addTemplateTask(\''+t.id+'\')">➕ 添加任务</button>' +
          '<button class="btn btn-sm" onclick="autoLinkTemplateDates(\''+t.id+'\')" title="解析公式 + 根据前置关系连动计算日期">🔗 自动关联时间</button>' +
          '<button class="btn btn-sm btn-primary" onclick="saveTemplateEdits(\''+t.id+'\')">💾 保存修改</button>' +
          '<button class="btn btn-sm" data-action="collapseTemplate" data-id="'+t.id+'">▲ 收起</button>' +
        '</div>' +
        '<div style="margin-top:8px;font-size:9px;color:var(--muted);text-align:center;line-height:1.6;">' +
          '📐 公式: <code>=E3</code> 引用第3行结束 | <code>=E3+2</code> 推迟2天 | <code>=D4+F4</code> 开始+LT=结束 | <code>=任务名</code> 按名称引用' +
        '</div>' +
      '</div>' +
      '<div class="tpl-card-actions">' +
        '<button class="btn btn-sm" data-action="renameTemplate" data-id="'+t.id+'">✏️ 重命名</button>' +
        '<button class="btn btn-sm" data-action="duplicateTemplate" data-id="'+t.id+'">📋 复制</button>' +
        '<button class="btn btn-sm btn-danger" data-action="deleteTemplate" data-id="'+t.id+'">🗑️ 删除</button>' +
      '</div>' +
    '</div>';
  });
  html += '</div>';
  container.innerHTML = html;
}

function renameTemplateDirect(id, newName) {
  var tpl = D.templates.find(function(t){ return t.id === id; });
  if (tpl && newName && newName.trim()) {
    tpl.name = newName.trim();
    saveData();
  }
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function expandTemplateCard(id) {
  var preview = document.getElementById('tplCard-'+id).querySelector('.tpl-task-preview');
  var full = document.getElementById('tplFull-'+id);
  if (preview) preview.style.display = 'none';
  if (full) full.style.display = 'block';
}

function collapseTemplateCard(id) {
  var preview = document.getElementById('tplCard-'+id).querySelector('.tpl-task-preview');
  var full = document.getElementById('tplFull-'+id);
  if (preview) preview.style.display = '';
  if (full) full.style.display = 'none';
}

// ==============================
// Template Task CRUD + Date Linking
// ==============================
function addTemplateTask(tplId) {
  var tpl = D.templates.find(function(t){ return t.id === tplId; });
  if (!tpl) return;
  tpl.tasks.push({
    id: uid(), name: '新任务', owner: '', duration: 1,
    predecessor: '', status: '未开始',
    startDate: '', endDate: '',
    startFormula: '', endFormula: '', predFormula: ''
  });
  saveData(); renderTemplates();
  // Re-expand the card
  setTimeout(function(){ expandTemplateCard(tplId); }, 100);
}

function deleteTemplateTask(tplId, taskIdx) {
  var tpl = D.templates.find(function(t){ return t.id === tplId; });
  if (!tpl) return;
  var tk = tpl.tasks[taskIdx];
  if (!tk) return;
  confirmDeleteTemplateTask(tplId, taskIdx, tk.name);
}

function confirmDeleteTemplateTask(tplId, taskIdx, taskName) {
  var body = '<p>确定要删除任务 <strong>' + escapeHtml(taskName) + '</strong> 吗？</p>' +
    '<p style="font-size:12px;color:var(--muted);">删除后，依赖此任务的其他任务前置关系可能会断开。</p>';
  openModal('删除模板任务', body,
    '<button class="btn" data-action="closeModals">取消</button>' +
    '<button class="btn btn-danger" onclick="doDeleteTemplateTask(\''+tplId+'\','+taskIdx+');closeModals();">确认删除</button>');
}

function doDeleteTemplateTask(tplId, taskIdx) {
  var tpl = D.templates.find(function(t){ return t.id === tplId; });
  if (!tpl || taskIdx >= tpl.tasks.length) return;
  var removedName = tpl.tasks[taskIdx].name;
  tpl.tasks.splice(taskIdx, 1);
  // Clean up precedessor references pointing to the deleted task
  tpl.tasks.forEach(function(tk){ if (tk.predecessor === removedName) tk.predecessor = ''; });
  saveData(); renderTemplates();
  setTimeout(function(){ expandTemplateCard(tplId); }, 100);
  toast('已删除任务: ' + removedName);
}

// ==============================
// ==============================
// Excel-style Formula Resolver
// ==============================
// OWS 排期模版公式体系:
//   D列(开始时间): =E{n}     — 引用第n行任务的结束时间作为本行开始
//   E列(结束时间): =D{m}+F{m} — 引用某行的开始时间+LT作为结束时间
//
// 完整支持语法:
//   单引用:    =E3           — 第3行任务的结束时间
//   单引用±N:  =E3+2, =D5-1  — 引用+偏移
//   双引用±N:  =D4+F4        — 本行开始 + 本行LT
//             =D4+F4-1      — 本行开始 + 本行LT - 1天
//   关键字:    =START+5      — 自身开始+5天
//   任务名:    ={任务名}+3    — 按名称引用
//
// Returns: {value: "YYYY-MM-DD"|null, error: string|null}
function resolveFormula(fStr, tasks, currentIdx) {
  var r = { value: null, error: null };
  if (!fStr || fStr.charAt(0) !== '=') { r.error = '不是公式'; return r; }

  var formula = fStr.substring(1).trim();
  if (!formula) { r.error = '空公式'; return r; }

  // --- Try two-reference pattern first: REF1 + REF2 [+/- N] ---
  // Matches: D4+F4, D4+F4-1, E3+F3+2, D5 + F5 - 1
  var dualMatch = formula.match(/^([A-Z]+\d+)\s*\+\s*([A-Z]+\d+)\s*([+-]\s*\d+)?$/i);
  if (dualMatch) {
    var ref1Val = _resolveCellRef(dualMatch[1].trim(), tasks, currentIdx);
    var ref2Val = _resolveCellRef(dualMatch[2].trim(), tasks, currentIdx);
    var extraOffset = dualMatch[3] ? parseInt(dualMatch[3].replace(/\s/g,''), 10) : 0;

    if (ref1Val === null) { r.error = '无法解析引用: ' + dualMatch[1]; return r; }
    if (ref2Val === null) { r.error = '无法解析引用: ' + dualMatch[2]; return r; }

    // ref2Val could be a date string or a number (duration)
    var ref2Days = 0;
    if (/^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/.test(ref2Val)) {
      // It's a date — compute day difference from epoch for calculation
      // But this shouldn't normally happen; D+F pattern means F=LT=duration number
      ref2Days = 0;
    } else if (/^\d+(\.\d+)?$/.test(ref2Val)) {
      ref2Days = parseFloat(ref2Val);
    }

    var d = new Date(ref1Val);
    d.setDate(d.getDate() + ref2Days + extraOffset);
    if (isNaN(d.getTime())) { r.error = '计算结果无效日期'; return r; }
    r.value = d.toISOString().slice(0, 10);
    return r;
  }

  // --- Single-reference pattern: REF [+/- N] ---
  var singleMatch = formula.match(/^(.+?)\s*([+-])\s*(\d+)$/);
  var ref, op, offset;
  if (singleMatch) {
    ref = singleMatch[1].trim();
    op = singleMatch[2];
    offset = parseInt(singleMatch[3], 10);
  } else {
    ref = formula;
    op = '+';
    offset = 0;
  }

  var baseDate = null;

  // Cell reference: E3, D5 (column letter + row number)
  var cellMatch = ref.match(/^([A-Z]+)(\d+)$/i);
  if (cellMatch) {
    var col = cellMatch[1].toUpperCase();
    var row = parseInt(cellMatch[2], 10) - 1; // 0-based
    if (row >= 0 && row < tasks.length) {
      if (col === 'E') baseDate = tasks[row].endDate || tasks[row].startDate;
      else if (col === 'D') baseDate = tasks[row].startDate || tasks[row].endDate;
      else { r.error = '不支持的列: ' + col + ' (仅支持 D/E)'; return r; }
    } else { r.error = '行号越界: ' + (row+1) + ' (共 ' + tasks.length + ' 行)'; return r; }
  }
  // Keywords: START, END + bare D, E
  else if (ref.toUpperCase() === 'START' || ref.toUpperCase() === 'D') {
    if (currentIdx >= 0 && currentIdx < tasks.length) {
      baseDate = tasks[currentIdx].startDate;
    }
  }
  else if (ref.toUpperCase() === 'END' || ref.toUpperCase() === 'E') {
    if (currentIdx >= 0 && currentIdx < tasks.length) {
      baseDate = tasks[currentIdx].endDate;
    }
  }
  // Task name reference
  else {
    var refTask = tasks.find(function(tk, i){ return i !== currentIdx && tk.name === ref; });
    if (refTask) baseDate = refTask.endDate || refTask.startDate;
  }

  if (!baseDate) { r.error = '无法解析引用: ' + ref + ' (目标无日期)'; return r; }

  var d2 = new Date(baseDate);
  if (op === '+') d2.setDate(d2.getDate() + offset);
  else d2.setDate(d2.getDate() - offset);
  if (isNaN(d2.getTime())) { r.error = '计算结果无效日期'; return r; }
  r.value = d2.toISOString().slice(0, 10);
  return r;
}

// Resolve a single cell reference like "D4", "E3" or "F5"
// D → startDate, E → endDate, F → duration (number string)
// Returns: date string, number string, or null
function _resolveCellRef(cellRef, tasks, currentIdx) {
  var m = cellRef.match(/^([A-Z]+)(\d+)$/i);
  if (!m) return null;
  var col = m[1].toUpperCase();
  var row = parseInt(m[2], 10) - 1; // 0-based
  if (row < 0 || row >= tasks.length) return null;

  if (col === 'D') return tasks[row].startDate || null;
  if (col === 'E') return tasks[row].endDate || null;
  if (col === 'F') return String(tasks[row].duration || 0);
  // Special: bare D/E without row → self
  if (col === 'D') {
    if (currentIdx >= 0 && currentIdx < tasks.length) return tasks[currentIdx].startDate || null;
  }
  return null;
}

// Back-compat wrapper
function resolveTemplateFormula(fStr, tasks, currentIdx) {
  return resolveFormula(fStr, tasks, currentIdx).value;
}

// Helper: test if a string looks like a formula
function isFormula(s) { return s && s.charAt(0) === '='; }

// Save all edits from the inline table back to data
function saveTemplateEdits(tplId) {
  var tpl = D.templates.find(function(t){ return t.id === tplId; });
  if (!tpl) return;
  var table = document.getElementById('tplEditTable-'+tplId);
  if (!table) return;
  var rows = table.querySelectorAll('tbody tr[data-task-index]');
  var changed = 0;
  rows.forEach(function(row){
    var idx = parseInt(row.dataset.taskIndex);
    if (idx >= tpl.tasks.length) return;
    var tk = tpl.tasks[idx];
    var nameInp = row.querySelector('[data-field="name"]');
    var ownerInp = row.querySelector('[data-field="owner"]');
    var statusSel = row.querySelector('[data-field="status"]');
    var predSel = row.querySelector('[data-field="predecessor"]');
    var startInp = row.querySelector('[data-field="startDate"]');
    var endInp = row.querySelector('[data-field="endDate"]');
    var durInp = row.querySelector('[data-field="duration"]');

    if (nameInp && nameInp.value.trim() !== tk.name) { tk.name = nameInp.value.trim(); changed++; }
    if (ownerInp && (ownerInp.value.trim()||'') !== (tk.owner||'')) { tk.owner = ownerInp.value.trim(); changed++; }
    if (statusSel && statusSel.value !== tk.status) { tk.status = statusSel.value; changed++; }
    if (predSel && predSel.value !== (tk.predecessor||'')) { tk.predecessor = predSel.value; changed++; }

    // Resolve formulas for start/end date fields
    if (startInp) {
      var rawStart = startInp.value.trim();
      if (rawStart !== (tk.startFormula||tk.startDate||'')) {
        if (isFormula(rawStart)) {
          tk.startFormula = rawStart;
          var sRes = resolveFormula(rawStart, tpl.tasks, idx);
          if (sRes.value) {
            tk.startDate = sRes.value;
            startInp.style.borderColor = 'var(--amber)';
            startInp.title = '公式: ' + rawStart + ' → ' + sRes.value;
          } else {
            tk.startDate = '';
            startInp.style.borderColor = '#f00';
            startInp.title = '公式: ' + rawStart + ' (' + (sRes.error||'无法解析') + ')';
          }
        } else {
          tk.startDate = rawStart;
          tk.startFormula = '';
          startInp.style.borderColor = rawStart ? '#ddd' : '';
          startInp.title = '';
        }
        changed++;
      }
    }
    if (endInp) {
      var rawEnd = endInp.value.trim();
      if (rawEnd !== (tk.endFormula||tk.endDate||'')) {
        if (isFormula(rawEnd)) {
          tk.endFormula = rawEnd;
          var eRes = resolveFormula(rawEnd, tpl.tasks, idx);
          if (eRes.value) {
            tk.endDate = eRes.value;
            endInp.style.borderColor = 'var(--amber)';
            endInp.title = '公式: ' + rawEnd + ' → ' + eRes.value;
          } else {
            tk.endDate = '';
            endInp.style.borderColor = '#f00';
            endInp.title = '公式: ' + rawEnd + ' (' + (eRes.error||'无法解析') + ')';
          }
        } else {
          tk.endDate = rawEnd;
          tk.endFormula = '';
          endInp.style.borderColor = rawEnd ? '#ddd' : '';
          endInp.title = '';
        }
        changed++;
      }
    }

    if (durInp && parseInt(durInp.value) !== (tk.duration||0)) { tk.duration = parseInt(durInp.value)||0; changed++; }
  });
  saveData(); renderTemplates();
  setTimeout(function(){ expandTemplateCard(tplId); }, 100);
  toast('保存成功，共更新 ' + changed + ' 处修改');
}

// Auto-link: resolve ALL formulas iteratively until convergence.
// Forward resolution: complements dates using formula chain.
// Works when the first task has a manual startDate (typical after Excel import).
function autoLinkTemplateDates(tplId) {
  var tpl = D.templates.find(function(t){ return t.id === tplId; });
  if (!tpl) return;
  var tasks = tpl.tasks;
  if (tasks.length === 0) return;

  var resolved = 0;
  var maxPasses = tasks.length + 2;
  var errs = [];

  for (var pass = 0; pass < maxPasses; pass++) {
    var progress = false;
    for (var i = 0; i < tasks.length; i++) {
      var tk = tasks[i];

      // Step 1: If endDate is known and startDate is not, compute backward (end = start + LT → start = end - LT)
      if (tk.endDate && !tk.startDate) {
        tk.startDate = addDays(tk.endDate, -tk.duration);
        progress = true; resolved++;
      }
      // Step 2: If startDate is known and endDate is not, compute forward (end = start + LT)
      if (tk.startDate && !tk.endDate) {
        tk.endDate = addDays(tk.startDate, tk.duration);
        progress = true; resolved++;
      }

      // Step 3: Resolve start formula
      if (tk.startFormula && isFormula(tk.startFormula) && (!tk.startDate || pass > 0)) {
        var sRes = resolveFormula(tk.startFormula, tasks, i);
        if (sRes.value && sRes.value !== tk.startDate) {
          tk.startDate = sRes.value;
          progress = true; resolved++;
        } else if (sRes.error && pass === 0) {
          errs.push('行'+(i+1)+'开始: '+sRes.error);
        }
      }
      // Step 4: Resolve end formula
      if (tk.endFormula && isFormula(tk.endFormula) && (!tk.endDate || pass > 0)) {
        var eRes = resolveFormula(tk.endFormula, tasks, i);
        if (eRes.value && eRes.value !== tk.endDate) {
          tk.endDate = eRes.value;
          progress = true; resolved++;
        } else if (eRes.error && pass === 0) {
          errs.push('行'+(i+1)+'结束: '+eRes.error);
        }
      }
    }
    if (!progress) break;
  }

  saveData(); renderTemplates();
  setTimeout(function(){ expandTemplateCard(tplId); }, 100);

  var msg = '公式解析完成：成功 '+resolved+' 项';
  if (errs.length > 0) msg += '；'+errs.length+' 项暂时无法解析（请先为第一个任务设置开始日期，再点击本按钮）';
  toast(msg);
}

// Live preview when user changes predecessor dropdown
function onPredecessorChange(tplId, taskIdx, predName) {
  // Just a visual hint — actual save happens via "保存修改"
  // We could do live preview here, but it's complex with chain dependencies
  // The auto-link button handles batch calculation
}

// ==============================
// MODULE 3: 人力资源状况 (成员管理 + 工作量看板)
// ==============================
function showMemberForm(editId) {
  var m = editId ? D.members.find(function(x){ return x.id === editId; }) : null;
  var body = '<div style="display:grid;gap:10px">' +
    '<label>姓名: <input id="mfName" value="'+(m?m.name:'')+'" style="width:100%"></label>' +
    '<label>角色: <input id="mfRole" value="'+(m?m.role:'')+'" style="width:100%"></label>' +
    '<label>技能: <input id="mfSkills" value="'+(m?m.skills:'')+'" style="width:100%" placeholder="用逗号分隔多个技能"></label>' +
    '<label>日容量(h): <input type="number" id="mfCap" value="'+(m?m.dailyCapacity:8)+'" style="width:100px"></label>' +
    '</div>';
  openModal(m ? '编辑成员':'添加成员', body,
    '<button class="btn" data-action="closeModals">取消</button>' +
    '<button class="btn btn-primary" onclick="saveMember(\''+(editId||'')+'\')">保存</button>');
}

function saveMember(editId) {
  var data = {
    id: editId || uid(),
    name: $('mfName').value.trim(),
    role: $('mfRole').value.trim(),
    skills: $('mfSkills').value.trim(),
    dailyCapacity: parseInt($('mfCap').value) || 8
  };
  if (!data.name) { toast('请输入姓名'); return; }
  if (editId) {
    var idx = D.members.findIndex(function(m){ return m.id === editId; });
    if (idx >= 0) D.members[idx] = data;
  } else {
    D.members.push(data);
  }
  saveData(); closeModals(); renderHRStatus();
}

function renderHRStatus() {
  var c = $('hrContent');
  if (!c) { console.error('renderHRStatus: #hrContent not found'); return; }
  if (D.members.length === 0) {
    c.innerHTML = '<div class="card"><div class="card-header"><h3>📊 人力资源状况</h3>' +
      '<button class="btn btn-primary" data-action="showMemberForm">+ 添加成员</button></div></div>' +
      '<div class="empty-state"><div class="icon">👥</div><p>暂无成员，请先添加人力池成员</p></div>';
    return;
  }

  // ── 按成员收集任务数据 ──
  var memberData = D.members.map(function(m) {
    var tasks = [];
    D.projects.forEach(function(p) {
      (p.tasks||[]).forEach(function(tk) {
        if (tk.owner === m.name) tasks.push({ name: tk.name, id: tk.id, status: tk.status, progress: calcTaskProgress(tk), duration: tk.duration||0, endDate: tk.endDate, projectName: p.name, projectId: p.id, updates: tk.updates });
      });
    });
    var active = tasks.filter(function(t){return t.status!=='已完成';});
    var blocked = active.filter(function(t){return t.status==='阻塞';}).length;
    var overdue = active.filter(function(t){return t.endDate && t.endDate < fmtDate(new Date()) && t.status!=='阻塞';}).length;
    var totalDays = active.reduce(function(s,t){return s+(t.duration||0);}, 0);
    var saturation = Math.round(totalDays / Math.max(1, 30) * 100);
    var doneCount = tasks.filter(function(t){return t.status==='已完成';}).length;
    var riskLevel = blocked>0 ? 'danger' : overdue>2 ? 'warn' : saturation>80 ? 'warn' : 'ok';
    return { member: m, tasks: tasks, active: active, blocked: blocked, overdue: overdue, totalDays: totalDays, saturation: saturation, doneCount: doneCount, riskLevel: riskLevel };
  });

  // ── 总览统计 ──
  var totalActive = memberData.reduce(function(s,d){return s+d.active.length;}, 0);
  var avgSaturation = memberData.length ? Math.round(memberData.reduce(function(s,d){return s+d.saturation;}, 0) / memberData.length) : 0;
  var riskCount = memberData.filter(function(d){return d.riskLevel==='danger';}).length;
  var warnCount = memberData.filter(function(d){return d.riskLevel==='warn';}).length;

  var html = '<div class="card" style="margin-bottom:14px"><div class="card-header">' +
    '<h3>📊 人力资源状况</h3>' +
    '<button class="btn btn-primary" data-action="showMemberForm">+ 添加成员</button>' +
    '</div></div>';

  html += '<div class="hr-top-bar">' +
    '<div class="hr-stat"><div class="val">'+D.members.length+'</div><div class="lbl">团队总人数</div></div>' +
    '<div class="hr-stat"><div class="val">'+totalActive+'</div><div class="lbl">进行中任务</div></div>' +
    '<div class="hr-stat'+(avgSaturation>70?' warn':'')+'"><div class="val">'+avgSaturation+'%</div><div class="lbl">平均饱和度</div></div>' +
    '<div class="hr-stat'+(riskCount>0?' danger':'')+(riskCount===0&&warnCount>0?' warn':'')+'"><div class="val">'+(riskCount>0?'⚠'+riskCount:warnCount>0?'⚡'+warnCount:'✓')+'</div><div class="lbl">'+(riskCount>0?riskCount+'人高风险':warnCount>0?warnCount+'人需关注':'全员正常')+'</div></div>' +
    '</div>';

  // ── 成员卡片网格 ──
  html += '<div class="hr-grid">';
  memberData.forEach(function(d) {
    var m = d.member;
    var borderClass = d.riskLevel==='danger'?'hr-card-alert':d.riskLevel==='warn'?'hr-card-warn':'hr-card-ok';
    html += '<div class="card hr-card '+borderClass+'">' +
      '<div class="hr-card-head">' +
        '<div><div class="name">'+m.name+'</div><div class="meta">'+m.role+'</div></div>' +
        '<div class="btn-row">' +
          '<button class="btn btn-sm" data-action="showMemberForm" data-id="'+m.id+'">✏️</button>' +
          '<button class="btn btn-sm btn-danger" data-action="deleteMember" data-id="'+m.id+'">🗑️</button>' +
        '</div>' +
      '</div>' +
      '<div class="hr-card-body">' +
        '<div class="hr-info-row">' +
          '<span>🎯 技能：'+(m.skills||'—')+'</span>' +
          '<span>⏱ 日容量：'+m.dailyCapacity+'h</span>' +
          '<span>📋 总任务：'+(d.active.length+d.doneCount)+'个</span>' +
        '</div>' +
        '<div class="hr-stats">' +
          '<div class="hr-stat-mini"><div class="n">'+d.active.length+'</div><div class="t">进行中</div></div>' +
          '<div class="hr-stat-mini'+(d.blocked>0?' blocked':'')+'"><div class="n">'+d.blocked+'</div><div class="t">阻塞</div></div>' +
          '<div class="hr-stat-mini"><div class="n">'+d.doneCount+'</div><div class="t">已完成</div></div>' +
        '</div>' +
        '<div class="bar-row">' +
          '<div class="bar-label"><span>工作饱和度</span><span>'+(d.saturation>80?'🔴':d.saturation>50?'🟡':'🟢')+' '+d.saturation+'%</span></div>' +
          '<div class="progress-bar"><div class="progress-fill '+(d.saturation>80?'red':d.saturation>50?'orange':'green')+'" style="width:'+Math.min(100,d.saturation)+'%"></div></div>' +
          '<div class="bar-sub">'+d.totalDays+'天 / 30天</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  });
  html += '</div>';

  c.innerHTML = html;
}

// ==============================
// MODULE 4: 倒排引擎
// ==============================
function genProject(planId) {
  var plan = D.annualPlans.find(function(p){ return p.id === planId; });
  if (!plan) return;
  if (!plan.templateId) { toast('请先选择排期模版'); return; }
  var tpl = D.templates.find(function(t){ return t.id === plan.templateId; });
  if (!tpl) { toast('模版不存在'); return; }
  if (!plan.launchDate) { toast('请先设置上线日期'); return; }

  if (plan.projectId) {
    // 已有排期 → 重新排期
    showConfirmModal('项目 "'+plan.name+'" 已有排期。<br><br>⚠️ 重新排期将覆盖当前排期及所有已修改的任务！', function(ok){
      if (!ok) return;
      D.projects = D.projects.filter(function(p){ return p.id !== plan.projectId; });
      _doGenProject(plan, tpl, plan.launchDate);
    }, '重新排期', '#7c3aed');
    return;
  }
  // 无排期 → 直接生成
  showConfirmModal('确定基于模版为项目 "'+plan.name+'" 生成排期吗？', function(ok){
    if (!ok) return;
    _doGenProject(plan, tpl, plan.launchDate);
  }, '生成排期', '#4f46e5');
}

// ============================================================
// FORMULA-FORWARD SCHEDULING — simple, deterministic
// ============================================================
// Resolves all =E{n} and =D+F formulas starting from a given
// first-task startDate. Returns the last task's endDate.
function _formulaForwardSchedule(tasks, trialStart) {
  var n = tasks.length;
  if (n === 0) return null;

  // Clear all dates
  for (var i = 0; i < n; i++) {
    tasks[i].startDate = '';
    tasks[i].endDate = '';
  }

  // Find the first task: the one whose startFormula is NOT =E{n}
  // (in OWS Excel: gate 0 has a manual start date, everyone else has =E)
  var firstIdx = 0;
  for (var i = 0; i < n; i++) {
    var sf = tasks[i].startFormula || '';
    if (!sf || sf.indexOf('=E') !== 0) {
      firstIdx = i;
      break;
    }
  }

  // Anchor the first task
  tasks[firstIdx].startDate = trialStart;
  tasks[firstIdx].endDate = addDays(trialStart, tasks[firstIdx].duration);

  // Iteratively resolve all formulas (max n+2 passes)
  for (var pass = 0; pass < n + 2; pass++) {
    var changed = false;
    for (var i = 0; i < n; i++) {
      if (i === firstIdx) continue;
      var tk = tasks[i];

      // startFormula: =E{p} → my start = referenced task's end
      if (tk.startFormula && isFormula(tk.startFormula)) {
        var sr = resolveFormula(tk.startFormula, tasks, i);
        if (sr.value && sr.value !== tk.startDate) {
          tk.startDate = sr.value;
          changed = true;
        }
      }
      // endFormula: =D+F → my end = my start + my duration
      if (tk.endFormula && isFormula(tk.endFormula)) {
        var er = resolveFormula(tk.endFormula, tasks, i);
        if (er.value && er.value !== tk.endDate) {
          tk.endDate = er.value;
          changed = true;
        }
      }
      // Complementary fill
      if (tk.startDate && !tk.endDate) {
        tk.endDate = addDays(tk.startDate, tk.duration);
        changed = true;
      } else if (tk.endDate && !tk.startDate) {
        tk.startDate = addDays(tk.endDate, -tk.duration);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Return the last task's endDate
  for (var i = n - 1; i >= 0; i--) {
    if (tasks[i].endDate) return tasks[i].endDate;
  }
  return null;
}

// ============================================================
// FORWARD RESCHEDULE FROM INDEX — edits propagate downstream
// ============================================================
// Called when user edits a task's start/end date. All subsequent
// tasks have their formulas re-resolved, anchored from the edited
// task's endDate. Handles =E{n}, =D+F, and predecessor chains.
function _forwardRescheduleFromIndex(tasks, fromIdx) {
  var n = tasks.length;
  if (fromIdx >= n - 1) return; // Last task — nothing to propagate

  var anchorEnd = tasks[fromIdx].endDate;
  if (!anchorEnd) return; // No anchor date to propagate

  // Iteratively resolve all subsequent tasks' formulas
  for (var pass = 0; pass < n - fromIdx + 2; pass++) {
    var changed = false;
    for (var i = fromIdx + 1; i < n; i++) {
      var tk = tasks[i];

      // startFormula: =E{n} → my start = referenced task's end
      if (tk.startFormula && isFormula(tk.startFormula)) {
        var sr = resolveFormula(tk.startFormula, tasks, i);
        if (sr.value && sr.value !== tk.startDate) {
          tk.startDate = sr.value;
          changed = true;
        }
      }

      // endFormula: =D+F → my end = my start + my duration(LT)
      if (tk.endFormula && isFormula(tk.endFormula)) {
        var er = resolveFormula(tk.endFormula, tasks, i);
        if (er.value && er.value !== tk.endDate) {
          tk.endDate = er.value;
          changed = true;
        }
      }

      // Complementary fill: ensure start/end consistency with LT
      if (tk.startDate && !tk.endDate) {
        tk.endDate = addDays(tk.startDate, tk.duration);
        changed = true;
      } else if (tk.endDate && !tk.startDate) {
        tk.startDate = addDays(tk.endDate, -tk.duration);
        changed = true;
      }
    }
    if (!changed) break;
  }
}

function _doGenProject(plan, tpl, launchDate) {
  // Clone tasks — preserve formulas
  var tasks = tpl.tasks.map(function(t) {
    return {
      id: uid(),
      name: t.name,
      owner: t.owner,
      duration: t.duration || 1,
      predecessor: t.predecessor,
      startFormula: t.startFormula || '',
      endFormula: t.endFormula || '',
      startDate: '',
      endDate: '',
      progress: 0,
      status: '未开始',
      updates: []
    };
  });

  var hasFormulas = tpl.tasks.some(function(t){ return t.startFormula || t.endFormula; });

  if (hasFormulas) {
    // ================================================================
    // FORWARD-SCHEDULE → CONVERGE ON launchDate (user's approach)
    // ================================================================
    // 1. Forward schedule from an arbitrary trial date
    // 2. Measure delta between computed end and target launchDate
    // 3. Shift trial start by that delta → exact match in one step
    //    (formula chains are deterministic: shift input by N → output shifts by N)

    // Arbitrary trial start — far enough back that computedEnd < launchDate
    var trialStart = addDays(launchDate, -365);
    var computedEnd = _formulaForwardSchedule(tasks, trialStart);

    if (!computedEnd) {
      // Forward schedule failed — fall back to predecessor-based
      _backwardScheduleFromPredecessors(tasks, launchDate);
    } else {
      // Calculate the shift needed
      var trialEndDate = new Date(computedEnd);
      var targetDate = new Date(launchDate);
      var diffMs = targetDate.getTime() - trialEndDate.getTime();
      var diffDays = Math.round(diffMs / 86400000);

      // Shift all dates by diffDays
      for (var i = 0; i < tasks.length; i++) {
        if (tasks[i].startDate) tasks[i].startDate = addDays(tasks[i].startDate, diffDays);
        if (tasks[i].endDate)   tasks[i].endDate   = addDays(tasks[i].endDate, diffDays);
      }
    }
  } else {
    // No formulas: pure predecessor-based backward scheduling
    _backwardScheduleFromPredecessors(tasks, launchDate);
  }

  var starts = tasks.filter(function(t){return t.startDate;}).map(function(t){return t.startDate;});
  var ends = tasks.filter(function(t){return t.endDate;}).map(function(t){return t.endDate;});
  var projStart = starts.length ? starts.sort()[0] : launchDate;
  var projEnd = ends.length ? ends.sort().reverse()[0] : launchDate;

  var projectId = uid();
  var project = {
    id: projectId,
    planId: plan.id,
    name: plan.name,
    productLine: plan.productLine,
    category: plan.category,
    launchDate: launchDate,
    startDate: projStart,
    endDate: projEnd,
    templateId: plan.templateId,
    tasks: tasks,
    createdAt: new Date().toISOString().slice(0,10)
  };

  D.projects.push(project);
  plan.projectId = projectId;
  saveData();
  renderAnnual();
  toast('排期生成成功！' + tasks.length + ' 个任务已排期');
}

// Predecessor-based backward scheduling: from launchDate backward through dependency chain
function _backwardScheduleFromPredecessors(tasks, launchDate) {
  var taskMap = {};
  tasks.forEach(function(tk, i){ taskMap[tk.name] = i; });

  var datePattern = /^\d{4}[-\/]\d{1,2}[-\/]\d{1,2}/;
  var predecessors = tasks.map(function(tk) {
    var pred = tk.predecessor;
    if (!pred) return [];
    return pred.split(',').map(function(s){ return s.trim(); }).filter(function(s){
      if (!s || datePattern.test(s)) return false;
      return taskMap[s] !== undefined;
    }).map(function(s){ return taskMap[s]; });
  });

  var reverseDeps = tasks.map(function(){ return []; });
  predecessors.forEach(function(preds, i){
    preds.forEach(function(p){ if (p >= 0 && p < tasks.length) reverseDeps[p].push(i); });
  });

  var leafTasks = [];
  tasks.forEach(function(_, i){
    if (reverseDeps[i].length === 0) leafTasks.push(i);
  });
  if (leafTasks.length === 0) {
    for (var i=0; i<tasks.length; i++) leafTasks.push(i);
  }

  leafTasks.forEach(function(i){
    if (!tasks[i].endDate) tasks[i].endDate = launchDate;
    if (!tasks[i].startDate) tasks[i].startDate = addDays(tasks[i].endDate, -(tasks[i].duration - 1));
  });

  var changed = true;
  var maxIter = tasks.length;
  while (changed && maxIter > 0) {
    changed = false; maxIter--;
    for (var i = 0; i < tasks.length; i++) {
      var tk = tasks[i];
      if (tk.endDate) continue;
      var deps = reverseDeps[i];
      if (deps.length === 0) continue;
      var allReady = true, minStart = null;
      for (var di = 0; di < deps.length; di++) {
        var d = deps[di];
        if (!tasks[d].startDate) { allReady = false; break; }
        if (minStart === null || tasks[d].startDate < minStart) minStart = tasks[d].startDate;
      }
      if (!allReady || minStart === null) continue;
      tk.endDate = addDays(minStart, -1);
      tk.startDate = addDays(tk.endDate, -(tk.duration - 1));
      changed = true;
    }
  }

  tasks.forEach(function(tk, i){
    if (!tk.startDate && !tk.endDate) {
      var preds = predecessors[i];
      if (preds.length > 0) {
        var maxEnd = null;
        preds.forEach(function(p){
          var pTk = tasks[p];
          if (pTk.endDate && (maxEnd === null || pTk.endDate > maxEnd)) maxEnd = pTk.endDate;
        });
        if (maxEnd) {
          tk.startDate = addDays(maxEnd, 1);
          tk.endDate = addDays(tk.startDate, tk.duration - 1);
        }
      }
    }
  });
}

// ==============================
// MODULE 5: 项目管理（融合任务排期）
// ==============================

// Track which project is selected in unified view
var _unifiedSelected = null;
var _personFilters = {}; // 每个责任人的项目筛选状态
var _annualViewMode = 'card'; // 'card' or 'calendar'
function _annualView(mode) { _annualViewMode = mode; renderAnnual(); }
var _calYear = new Date().getFullYear(); // 日历视图当前年份

function renderUnifiedProjectView() {
  var c = $('unifiedProjectView');
  if (!c) return;
  if (D.projects.length === 0) {
    c.innerHTML = '<div class="empty-state" style="padding:40px"><div class="icon">📁</div><p>暂无项目，请先在年度规划中"生成排期"</p></div>';
    return;
  }

  // Keep selection if project still exists; otherwise reset
  if (_unifiedSelected && !D.projects.some(function(p){ return p.id === _unifiedSelected; })) {
    _unifiedSelected = null;
  }
  var selProj = _unifiedSelected ? D.projects.find(function(p){ return p.id === _unifiedSelected; }) : D.projects[0];
  if (!selProj && D.projects.length > 0) selProj = D.projects[0];
  _unifiedSelected = selProj ? selProj.id : null;

  // ── Group projects by productLine ──
  var lines = {};
  D.projects.forEach(function(p){
    if (!lines[p.productLine]) lines[p.productLine] = [];
    lines[p.productLine].push(p);
  });

  // ── Left panel: project list ──
  var left = '<div class="card"><div class="card-header"><h3>📁 项目列表</h3><span class="badge badge-blue">'+D.projects.length+'个</span></div>';
  var lineKeys = Object.keys(lines);
  for (var li=0; li<lineKeys.length; li++) {
    var line = lineKeys[li];
    var projects = lines[line];
    left += '<div class="group-header" onclick="this.classList.toggle(\'collapsed\')">' +
      '<span class="arrow">▼</span><strong>'+line+'</strong>' +
      '<span class="badge badge-blue">'+projects.length+'</span></div>' +
    '<div class="group-body">';
    projects.forEach(function(p){
      var pct = p.tasks.length > 0 ? Math.round(p.tasks.filter(function(t){return t.status==='已完成';}).length / p.tasks.length * 100) : 0;
      var barColor = pct>=100?'var(--green)':pct>=50?'var(--blue)':'var(--orange)';
      var isSel = p.id === _unifiedSelected;
      left += '<div class="proj-item'+(isSel?' active':'')+'" data-action="selectProject" data-id="'+p.id+'">' +
        '<div class="proj-name"><span>'+p.name+'</span>' +
          '<span class="badge badge-purple" style="font-size:9px">'+(p.category||'')+'</span></div>' +
        '<div class="proj-meta">' +
          '<span>上线 '+p.launchDate+'</span>' +
          '<span>'+pct+'%</span>' +
          '<span style="margin-left:auto">'+daysBetween(p.startDate, p.endDate)+'天</span>' +
        '</div>' +
        '<div class="proj-bar"><div class="proj-bar-fill" style="width:'+pct+'%;background:'+barColor+'"></div></div>' +
      '</div>';
    });
    left += '</div>';
  }
  left += '</div>';

  // ── Right panel: selected project's task schedule ──
  var right = '';
  if (selProj) {
    var doneCount = selProj.tasks.filter(function(t){return t.status==='已完成';}).length;
    var totalPct = selProj.tasks.length > 0 ? Math.round(doneCount / selProj.tasks.length * 100) : 0;
    var totalDays = daysBetween(selProj.startDate, selProj.endDate) + 1;

    right += '<div class="card">' +
      '<div class="task-header-bar">' +
        '<div>' +
          '<h3>'+selProj.name+' <span class="badge badge-purple">'+(selProj.category||'')+'</span></h3>' +
          '<div style="font-size:11px;color:var(--muted);margin-top:2px">' +
            selProj.productLine+' | 上线 '+selProj.launchDate+' | '+selProj.startDate+' ~ '+selProj.endDate+' | '+totalDays+'天 | 完成 '+totalPct+'%</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;align-items:center">' +
          '<button class="btn btn-primary" data-action="genGanttModal" data-id="'+selProj.id+'">📊 甘特图</button>' +
          '<button class="btn btn-sm" data-action="exportSchedule" data-id="'+selProj.id+'" style="background:var(--green);color:#fff;border:none">📥 导出Excel</button>' +
          '<button class="btn btn-sm btn-danger" data-action="deleteProject" data-id="'+selProj.id+'">🗑️ 删除项目</button>' +
        '</div>' +
      '</div>';

    if (selProj.tasks.length === 0) {
      right += '<div class="empty-state" style="padding:20px"><p>该项目暂无任务</p></div>';
    } else {
      right += '<div style="overflow-x:auto"><table style="min-width:900px">' +
        '<thead><tr>' +
          '<th>#</th><th>任务</th><th>责任人</th><th>开始</th><th>截止</th><th>工期</th><th>前置</th><th>进度</th><th>状态</th><th>操作</th>' +
        '</tr></thead><tbody>';

      selProj.tasks.forEach(function(tk, i){
        right += '<tr>' +
          '<td>'+(i+1)+'</td>' +
          '<td><strong>'+tk.name+'</strong></td>' +
          '<td>' +
            '<select onchange="updateTaskField(\''+selProj.id+'\',\''+tk.id+'\',\'owner\',this.value)" style="width:110px;font-size:11px">' +
              '<option value="">— 未指定 —</option>' +
              D.members.map(function(m){return '<option value="'+m.name+'"'+(tk.owner===m.name?' selected':'')+'>'+m.name+' ('+(m.role||'')+')</option>';}).join('') +
              (tk.owner && !D.members.some(function(m){return m.name===tk.owner;}) ? '<option value="'+tk.owner+'" selected>'+tk.owner+' (已移除)</option>' : '') +
            '</select>' +
          '</td>' +
          '<td><input type="date" value="'+tk.startDate+'" style="width:110px;font-size:11px" onchange="updateTaskField(\''+selProj.id+'\',\''+tk.id+'\',\'startDate\',this.value)"></td>' +
          '<td><input type="date" value="'+tk.endDate+'" style="width:110px;font-size:11px" onchange="updateTaskField(\''+selProj.id+'\',\''+tk.id+'\',\'endDate\',this.value)"></td>' +
          '<td>'+tk.duration+'天</td>' +
          '<td style="font-size:10px;color:var(--muted)">'+(tk.predecessor||'-')+'</td>' +
          '<td><div style="display:flex;align-items:center;gap:6px"><span style="font-size:11px;font-weight:600;min-width:28px">'+calcTaskProgress(tk)+'%</span><div class="mini-bar" style="width:50px"><div class="progress-fill '+(calcTaskProgress(tk)>=80?'green':calcTaskProgress(tk)>=40?'blue':'orange')+'" style="width:'+calcTaskProgress(tk)+'%"></div></div></div></td>' +
          '<td>' +
            '<select onchange="updateTaskField(\''+selProj.id+'\',\''+tk.id+'\',\'status\',this.value)" style="font-size:10px">' +
              '<option value="未开始" '+(tk.status==='未开始'?'selected':'')+'>未开始</option>' +
              '<option value="进行中" '+(tk.status==='进行中'?'selected':'')+'>进行中</option>' +
              '<option value="已完成" '+(tk.status==='已完成'?'selected':'')+'>已完成</option>' +
              '<option value="阻塞" '+(tk.status==='阻塞'?'selected':'')+'>阻塞</option>' +
            '</select>' +
            '<span class="badge '+(tk.status==='已完成'?'badge-green':tk.status==='阻塞'?'badge-red':tk.status==='进行中'?'badge-blue':'badge-orange')+'">'+tk.status+'</span>' +
          '</td>' +
          '<td style="white-space:nowrap">' +
            '<button class="btn btn-sm" data-action="openDailyUpdate" data-id="'+selProj.id+'" data-id2="'+tk.id+'">📝 更新</button>' +
          '</td></tr>';
      });
      right += '</tbody></table></div>';
    }
    right += '</div>';
  }

  c.innerHTML = '<div class="unified-wrap"><div class="unified-left">'+left+'</div><div class="unified-right">'+right+'</div></div>';
}

function updateTaskField(projId, taskId, field, value) {
  var proj = D.projects.find(function(p){ return p.id === projId; });
  if (!proj) return;
  var tk = proj.tasks.find(function(t){ return t.id === taskId; });
  if (!tk) return;
  tk[field] = value;

  // Find this task's index for downstream propagation
  var taskIdx = -1;
  for (var i = 0; i < proj.tasks.length; i++) {
    if (proj.tasks[i].id === taskId) { taskIdx = i; break; }
  }

  if (field === 'startDate' || field === 'endDate') {
    // Recalculate LT (duration) from the new dates
    if (tk.startDate && tk.endDate) {
      tk.duration = daysBetween(tk.startDate, tk.endDate) + 1;
    }
    // Re-schedule all subsequent tasks from this task's new endDate
    if (taskIdx >= 0 && taskIdx < proj.tasks.length - 1) {
      _forwardRescheduleFromIndex(proj.tasks, taskIdx);
    }
  }

  // Update project-level date range
  var starts = proj.tasks.filter(function(t){return t.startDate;}).map(function(t){return t.startDate;});
  var ends = proj.tasks.filter(function(t){return t.endDate;}).map(function(t){return t.endDate;});
  if (starts.length) proj.startDate = starts.sort()[0];
  if (ends.length) proj.endDate = ends.sort().reverse()[0];
  saveData(); renderUnifiedProjectView();
}

function openDailyUpdate(projId, taskId) {
  var proj = D.projects.find(function(p){ return p.id === projId; });
  if (!proj) return;
  var tk = proj.tasks.find(function(t){ return t.id === taskId; });
  if (!tk) return;
  var historyHtml = tk.updates.length ? tk.updates.map(function(u){
    return '<div style="font-size:11px;padding:4px 0;border-bottom:1px solid #f3f4f6">' +
      '<span style="color:var(--muted)">'+u.date+'</span> — '+u.note+' (进度:'+u.progress+'%)</div>';
  }).join('') : '<div style="color:var(--muted);font-size:11px">暂无更新记录</div>';

  var autoProgress = calcTaskProgress(tk);
  var body = '<div style="display:grid;gap:10px">' +
    '<div><strong>任务：</strong>'+tk.name+' | <strong>自动进度：</strong>'+autoProgress+'% <span style="font-size:10px;color:var(--muted)">（基于时间自动计算）</span> | <strong>状态：</strong>'+tk.status+'</div>' +
    '<label>今日进展: <textarea id="udNote" style="width:100%;height:60px" placeholder="描述今日进展、遇到的问题等"></textarea></label>' +
    '<label>状态: <select id="udStatus">' +
      '<option value="未开始" '+(tk.status==='未开始'?'selected':'')+'>未开始</option>' +
      '<option value="进行中" '+(tk.status==='进行中'?'selected':'')+'>进行中</option>' +
      '<option value="已完成" '+(tk.status==='已完成'?'selected':'')+'>已完成</option>' +
      '<option value="阻塞" '+(tk.status==='阻塞'?'selected':'')+'>阻塞</option>' +
    '</select></label>' +
    '<div>' +
      '<strong>历史记录:</strong>' +
      '<div style="max-height:120px;overflow-y:auto;margin-top:4px">'+historyHtml+'</div>' +
    '</div>' +
    '</div>';
  openModal('每日任务更新', body,
    '<button class="btn" data-action="closeModals">取消</button>' +
    '<button class="btn btn-primary" data-action="saveDailyUpdate" data-id="'+projId+'" data-id2="'+taskId+'">提交更新</button>');
}

function saveDailyUpdate(projId, taskId) {
  var proj = D.projects.find(function(p){ return p.id === projId; });
  if (!proj) return;
  var tk = proj.tasks.find(function(t){ return t.id === taskId; });
  if (!tk) return;
  var note = $('udNote').value.trim();
  var status = $('udStatus').value;
  var autoProgress = calcTaskProgress(tk);
  tk.progress = autoProgress;
  tk.status = status;
  tk.updates.push({ date: new Date().toISOString().slice(0,10), note: note, progress: autoProgress });
  saveData(); closeModals();
  renderUnifiedProjectView();
  renderOverview();
  toast('更新已保存');
}

// ==============================
// MODULE 6.5: 甘特图
// ==============================
function genGanttModal(projId) {
  var selectedId = projId || _unifiedSelected;
  var projects = selectedId ? D.projects.filter(function(p){ return p.id === selectedId; }) : D.projects;
  if (projects.length === 0) { toast('没有可显示的排期'); return; }
  if (projects.length > 3) projects = projects.slice(0, 3);

  var minDate = null, maxDate = null;
  projects.forEach(function(proj){
    proj.tasks.forEach(function(tk){
      if (tk.startDate && (!minDate || tk.startDate < minDate)) minDate = tk.startDate;
      if (tk.endDate && (!maxDate || tk.endDate > maxDate)) maxDate = tk.endDate;
    });
  });
  if (!minDate || !maxDate) { toast('暂无有效的日期数据'); return; }

  var totalDays = daysBetween(minDate, maxDate) + 1;
  var pxPerDay = Math.max(2, Math.min(20, 600 / totalDays));
  var chartWidth = Math.max(680, totalDays * pxPerDay + 200);

  var monthHeaders = '';
  var cur = new Date(minDate + 'T00:00:00');
  while (cur <= new Date(maxDate + 'T00:00:00')) {
    var mStart = fmtDate(new Date(cur.getFullYear(), cur.getMonth(), 1));
    var mEnd = fmtDate(new Date(cur.getFullYear(), cur.getMonth()+1, 0));
    var offset = Math.max(0, daysBetween(minDate, mStart)) * pxPerDay;
    var w = daysBetween(mStart, mEnd) * pxPerDay;
    monthHeaders += '<div style="position:absolute;left:'+(200+offset)+'px;width:'+w+'px;text-align:center;font-size:10px;font-weight:600;color:var(--muted);border-left:1px solid #ddd">'+(cur.getFullYear())+'-'+(cur.getMonth()+1)+'月</div>';
    cur.setMonth(cur.getMonth() + 1);
  }

  var rows = '';
  var y = 30;
  projects.forEach(function(proj){
    rows += '<div style="position:absolute;top:'+y+'px;left:0;right:0;font-weight:600;font-size:12px;padding:2px 8px;background:#f8f9fa;border-top:1px solid #ddd">'+proj.productLine+' — '+proj.name+' ('+proj.startDate+' ~ '+proj.endDate+')</div>';
    y += 28;
    proj.tasks.forEach(function(tk, i){
      if (!tk.startDate || !tk.endDate) return;
      var left = daysBetween(minDate, tk.startDate) * pxPerDay;
      var w = Math.max(4, (daysBetween(tk.startDate, tk.endDate) + 1) * pxPerDay);
      var colors = {'已完成':'var(--green)','进行中':'var(--blue)','阻塞':'var(--red)','未开始':'var(--muted)'};
      var color = colors[tk.status] || 'var(--muted)';
      rows += '<div style="position:absolute;top:'+(y+4)+'px;left:0;width:190px;padding:2px 6px;font-size:10px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis" title="'+tk.name+'">'+(i+1)+'. '+tk.name+'</div>' +
        '<div class="gantt-bar" style="left:'+(200+left)+'px;width:'+w+'px;top:'+(y+6)+'px;height:18px;background:'+color+';" title="'+tk.name+': '+tk.startDate+'~'+tk.endDate+' ('+(tk.owner||'')+')">' +
          (w > 40 ? (tk.owner ? tk.owner+' ' : '')+tk.name : '') +
        '</div>';
      y += 28;
    });
  });

  var body = '<div class="gantt-wrap" style="position:relative;min-height:'+(y+20)+'px;overflow-x:auto">' +
    '<div style="position:relative;width:'+chartWidth+'px;min-height:'+(y+20)+'px">' +
      '<div style="position:sticky;top:0;z-index:1;height:22px;background:var(--card)">' +
        '<div style="position:absolute;left:0;width:200px;font-size:10px;font-weight:600;color:var(--muted);padding:2px 6px">任务名称</div>' +
        monthHeaders +
      '</div>' +
      rows +
    '</div>' +
  '</div>';

  openModalLg('甘特图 ('+projects.map(function(p){return p.name;}).join(', ')+')', body,
    '<button class="btn" data-action="closeModals">关闭</button>');
}

// ==============================
// MODULE 6.6: 排期导出 Excel
// ==============================
function exportScheduleExcel(projId) {
  var proj = D.projects.find(function(p){ return p.id === projId; });
  if (!proj || proj.tasks.length === 0) { toast('该项目暂无排期数据'); return; }

  // Build CSV with BOM for Chinese character support in Excel
  var BOM = '\uFEFF';
  var headers = ['序号','任务名称','责任人','开始日期','截止日期','工期(天)','前置任务','进度(%)','状态'];
  var rows = [headers.join(',')];

  proj.tasks.forEach(function(tk, i){
    var progress = calcTaskProgress(tk);
    rows.push([
      i + 1,
      csvEscape(tk.name),
      csvEscape(tk.owner || ''),
      tk.startDate || '',
      tk.endDate || '',
      tk.duration || 0,
      csvEscape(tk.predecessor || ''),
      progress,
      csvEscape(tk.status)
    ].join(','));
  });

  // Add summary row
  rows.push('');
  rows.push(['项目名称', csvEscape(proj.name), '', '产品线', csvEscape(proj.productLine || ''), '', '类别', csvEscape(proj.category || ''), '', ''].join(','));
  rows.push(['上线日期', proj.launchDate || '', '', '项目周期', proj.startDate+' ~ '+proj.endDate, '', '总天数', daysBetween(proj.startDate, proj.endDate)+1, '', ''].join(','));

  var csvContent = BOM + rows.join('\n');
  var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (proj.name || '排期') + '_排期_' + new Date().toISOString().slice(0,10) + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  toast('排期已导出：' + proj.tasks.length + ' 个任务');
}

function csvEscape(str) {
  if (!str) return '';
  str = String(str);
  if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

// ==============================
// MODULE 7: 项目概览 — 三维度项目分析
// ==============================

// 项目风险评分 (S/A/B/C/D)
function scoreProjectRisk(proj, today) {
  var totalTasks = proj.tasks.length;
  if (totalTasks === 0) return { level: 'D', label: '无任务', score: 0, color: 'var(--green)', progress: 0, blockedTasks: 0, overdueTasks: 0, noUpdateTasks: 0, completedTasks: 0, totalTasks: 0, daysToLaunch: 999, expectedProgress: 0, progressGap: 0 };

  var completedTasks = proj.tasks.filter(function(tk){ return tk.status === '已完成'; }).length;
  var blockedTasks = proj.tasks.filter(function(tk){ return tk.status === '阻塞'; }).length;
  var overdueTasks = proj.tasks.filter(function(tk){
    return tk.endDate && tk.endDate < today && tk.status !== '已完成';
  }).length;
  var noUpdateTasks = proj.tasks.filter(function(tk){
    if (tk.status === '已完成' || tk.status === '未开始') return false;
    var lastUp = tk.updates.length ? tk.updates[tk.updates.length-1].date : null;
    return !lastUp || lastUp < addDays(today, -3);
  }).length;

  var progress = Math.round(completedTasks / totalTasks * 100);
  var launchDate = proj.launchDate;
  var daysToLaunch = launchDate ? daysBetween(today, launchDate) : 999;
  var totalDays = proj.startDate && proj.endDate ? daysBetween(proj.startDate, proj.endDate) : 0;
  var elapsedDays = proj.startDate ? Math.max(0, daysBetween(proj.startDate, today)) : 0;
  var expectedProgress = totalDays > 0 ? Math.min(100, Math.round(elapsedDays / totalDays * 100)) : 0;
  var progressGap = expectedProgress - progress;

  var score = 0;
  score += blockedTasks * 25;
  score += overdueTasks * 20;
  score += noUpdateTasks * 10;
  score += Math.max(0, progressGap) * 0.5;
  if (daysToLaunch <= 7 && progress < 50) score += 40;
  if (daysToLaunch <= 14 && progress < 70) score += 20;

  var level, color;
  if (score >= 60) { level = 'S'; color = 'var(--red)'; }
  else if (score >= 35) { level = 'A'; color = 'var(--red)'; }
  else if (score >= 20) { level = 'B'; color = 'var(--orange)'; }
  else if (score >= 5) { level = 'C'; color = '#f59e0b'; }
  else { level = 'D'; color = 'var(--green)'; }

  return { level: level, score: score, color: color,
    totalTasks: totalTasks, completedTasks: completedTasks, blockedTasks: blockedTasks,
    overdueTasks: overdueTasks, noUpdateTasks: noUpdateTasks,
    progress: progress, daysToLaunch: daysToLaunch,
    expectedProgress: expectedProgress, progressGap: progressGap };
}

// 上线维度：一句话风险概括
function generateLaunchSummary(proj, risk) {
  var name = proj.name;
  var launchDate = proj.launchDate || '未设定';
  var daysToLaunch = risk.daysToLaunch;

  if (risk.level === 'S') {
    return name + '距上线仅' + daysToLaunch + '天，完成率仅' + risk.progress + '%' +
      (risk.blockedTasks > 0 ? '，且有' + risk.blockedTasks + '个阻塞任务' : '') + '，需立即启动应急方案。';
  } else if (risk.level === 'A') {
    return name + '上线日' + launchDate + '，完成率' + risk.progress + '%落后预期' + risk.expectedProgress + '%' +
      (risk.blockedTasks > 0 ? '，' + risk.blockedTasks + '个任务阻塞' : '') +
      (risk.overdueTasks > 0 ? '，' + risk.overdueTasks + '个任务已延期' : '') + '，建议每日站会跟进。';
  } else if (risk.level === 'B') {
    return name + '距上线' + daysToLaunch + '天，完成率' + risk.progress + '%' +
      (risk.overdueTasks > 0 ? '，' + risk.overdueTasks + '个任务延期需加速' : '') +
      (risk.noUpdateTasks > 0 ? '，' + risk.noUpdateTasks + '个任务超3天未更新' : '') + '。';
  } else if (risk.level === 'C') {
    return name + '进度基本正常' +
      (risk.noUpdateTasks > 0 ? '，需关注' + risk.noUpdateTasks + '个任务的信息更新' : '') +
      (risk.overdueTasks > 0 ? '，有少量延期任务' : '') + '。';
  } else {
    return name + '进度正常，完成率' + risk.progress + '%，上线日' + launchDate + '。';
  }
}

// 如期上线概率估算
function _calcLaunchProbability(risk, today) {
  // 基础概率从完成率和预期进度差距出发
  var baseProb = 100;
  // 进度落后扣分
  baseProb -= Math.max(0, risk.progressGap) * 1.5;
  // 阻塞任务扣分（每个扣15%）
  baseProb -= risk.blockedTasks * 15;
  // 延期任务扣分（每个扣8%）
  baseProb -= risk.overdueTasks * 8;
  // 信息断流扣分
  baseProb -= risk.noUpdateTasks * 5;
  // 上线紧迫度惩罚：离上线越近、完成率越低，越危险
  if (risk.daysToLaunch <= 7 && risk.progress < 50) baseProb -= 30;
  else if (risk.daysToLaunch <= 14 && risk.progress < 70) baseProb -= 15;
  else if (risk.daysToLaunch <= 30 && risk.progress < 80) baseProb -= 5;
  // 如果根本没有任务，概率无意义
  if (risk.totalTasks === 0) return { prob: 100, label: '无任务', color: 'var(--muted)' };
  // 如果所有任务已完成
  if (risk.completedTasks === risk.totalTasks) return { prob: 100, label: '已完成', color: 'var(--green)' };
  // 兜底
  var prob = Math.max(0, Math.min(100, Math.round(baseProb)));
  var label, color;
  if (prob >= 85) { label = '高'; color = 'var(--green)'; }
  else if (prob >= 60) { label = '中'; color = 'var(--orange)'; }
  else if (prob >= 30) { label = '低'; color = '#f59e0b'; }
  else { label = '极低'; color = 'var(--red)'; }
  return { prob: prob, label: label, color: color };
}

// 单项目维度：风险节点 + 评级 + 行动建议 + 责任人最新对策
function generateProjectRiskNodes(proj, today) {
  var nodes = [];

  proj.tasks.forEach(function(tk) {
    var isOverdue = tk.endDate && tk.endDate < today && tk.status !== '已完成';
    var overdueDays = isOverdue ? daysBetween(tk.endDate, today) : 0;
    var isBlocked = tk.status === '阻塞';
    var lastUp = tk.updates.length ? tk.updates[tk.updates.length-1].date : null;
    var latestUpdate = tk.updates.length ? tk.updates[tk.updates.length-1] : null;
    var isStale = tk.status !== '已完成' && tk.status !== '未开始' && (!lastUp || lastUp < addDays(today, -3));

    var depRisks = [];
    if (tk.predecessor) {
      var preds = tk.predecessor.split(',').map(function(s){ return s.trim(); });
      preds.forEach(function(predName) {
        var predTk = proj.tasks.find(function(t){ return t.name === predName; });
        if (predTk && predTk.status !== '已完成' && tk.status === '进行中') {
          depRisks.push(predName);
        }
      });
    }

    if (isBlocked) {
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '阻塞', severity: 'S', severityLabel: '严重',
        description: '任务状态为"阻塞"，可能卡住关键路径',
        action: '① 立即组织责任人' + (tk.owner||'未分配') + '排查阻塞原因\n② 若为外部依赖，联系相关方明确交付时间\n③ 评估对下游任务的连锁影响，必要时调整关键路径',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    } else if (isOverdue && overdueDays > 14) {
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '严重延期', severity: 'A', severityLabel: '严重',
        description: '已延期' + overdueDays + '天（截止' + tk.endDate + '），严重偏离计划',
        action: '① 重新评估剩余工作量，制定追赶计划\n② 与项目经理确认是否调整后续里程碑\n③ 考虑增加资源投入或削减范围',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    } else if (isOverdue && overdueDays > 7) {
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '延期', severity: 'A', severityLabel: '高',
        description: '已延期' + overdueDays + '天（截止' + tk.endDate + '）',
        action: '① 确认是否有阻塞因素未暴露\n② 更新预计完成时间并同步下游\n③ 若无阻塞则承诺本周内完成',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    } else if (isOverdue) {
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '轻度延期', severity: 'B', severityLabel: '中',
        description: '已延期' + overdueDays + '天（截止' + tk.endDate + '）',
        action: '① 确认延期原因并记录\n② 更新预计完成时间\n③ 确认不影响下游任务启动',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    } else if (depRisks.length > 0) {
      var predOwner = '';
      var predTk = proj.tasks.find(function(t){ return t.name === depRisks[0]; });
      if (predTk && predTk.owner) predOwner = predTk.owner;
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '依赖风险', severity: 'B', severityLabel: '中',
        description: '已开始但前置"' + depRisks.join('、') + '"未完成，存在返工风险',
        action: '① 暂停依赖前置的子任务\n② 与前置责任人' + (predOwner || '相关方') + '对齐完成时间\n③ 搜索可并行推进的独立子任务',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    } else if (isStale) {
      nodes.push({
        taskId: tk.id, taskName: tk.name, owner: tk.owner,
        riskType: '信息断流', severity: 'C', severityLabel: '注意',
        description: '超过3天无进展更新，进度信息可能已失准',
        action: '① 今日内更新任务进展\n② 如已接近完成，更新进度并标记状态\n③ 每周至少更新2次保持信息透明',
        endDate: tk.endDate, progress: calcTaskProgress(tk),
        latestUpdate: latestUpdate
      });
    }
  });

  var sevOrder = { 'S': 0, 'A': 1, 'B': 2, 'C': 3 };
  nodes.sort(function(a, b) { return sevOrder[a.severity] - sevOrder[b.severity]; });

  return nodes;
}

// 责任人维度：待办 + 行动建议
function analyzePersonActions(today) {
  var persons = {};

  D.projects.forEach(function(proj) {
    proj.tasks.forEach(function(tk) {
      if (!tk.owner || tk.status === '已完成') return;
      if (!persons[tk.owner]) persons[tk.owner] = [];

      var priority;
      if (tk.status === '阻塞') priority = 1;
      else if (tk.endDate && tk.endDate < today) priority = 2;
      else if (tk.status === '进行中') priority = 3;
      else priority = 4;

      persons[tk.owner].push({
        taskId: tk.id, taskName: tk.name, endDate: tk.endDate,
        status: tk.status, progress: calcTaskProgress(tk),
        projectName: proj.name, projectId: proj.id,
        launchDate: proj.launchDate, priority: priority,
        owner: tk.owner
      });
    });
  });

  var result = {};
  for (var name in persons) {
    var todos = persons[name].sort(function(a, b) { return a.priority - b.priority; });
    var blockedCount = todos.filter(function(t){ return t.status === '阻塞'; }).length;
    var overdueCount = todos.filter(function(t){ return t.priority === 2; }).length;
    var inProgressCount = todos.filter(function(t){ return t.status === '进行中'; }).length;
    var totalCount = todos.length;

    var summary = '';
    if (blockedCount > 0 && overdueCount > 0) {
      summary = '手头' + blockedCount + '个阻塞和' + overdueCount + '个延期任务需优先处理，建议先解决阻塞项再追赶延期任务。';
    } else if (blockedCount > 0) {
      summary = '当前有' + blockedCount + '个阻塞任务，建议优先协调资源解除阻塞，避免影响下游依赖。';
    } else if (overdueCount > 0) {
      summary = '有' + overdueCount + '个任务已延期，建议今日更新进展并重新评估完成时间。';
    } else if (totalCount >= 5) {
      summary = '任务量较大（' + totalCount + '个），建议按优先级逐个推进，优先处理临近截止日期的任务。';
    } else if (inProgressCount > 0) {
      summary = '进展顺利，' + inProgressCount + '个进行中任务按计划推进即可。';
    } else {
      summary = '当前无紧急事项，可按计划推进' + totalCount + '个待处理任务。';
    }

    result[name] = {
      todos: todos,
      blockedCount: blockedCount,
      overdueCount: overdueCount,
      inProgressCount: inProgressCount,
      totalCount: totalCount,
      summary: summary
    };
  }

  return result;
}

function renderOverview() {
  var today = fmtDate(new Date());
  var html = '';

  // ── PANEL 1: 上线节点分析 (卡片网格) ──
  var sortedProjects = D.projects.slice().sort(function(a, b) {
    var aDone = a.tasks.length && a.tasks.filter(function(t){return t.status==='已完成';}).length === a.tasks.length;
    var bDone = b.tasks.length && b.tasks.filter(function(t){return t.status==='已完成';}).length === b.tasks.length;
    if (aDone !== bDone) return aDone ? 1 : -1;
    if (!a.launchDate) return 1;
    if (!b.launchDate) return -1;
    return a.launchDate.localeCompare(b.launchDate);
  });

  // --- 汇总统计条 ---
  var riskCounts = { S: 0, A: 0, B: 0, C: 0, D: 0, done: 0 };
  var riskResults = [];
  sortedProjects.forEach(function(proj) {
    var risk = scoreProjectRisk(proj, today);
    riskResults.push({ proj: proj, risk: risk });
    if (risk.totalTasks > 0 && risk.progress === 100) riskCounts.done++;
    else riskCounts[risk.level]++;
  });

  html += '<div class="ov-stats-bar">' +
    '<span class="ov-stat-chip muted">📊 共 <b>' + D.projects.length + '</b> 个项目</span>' +
    (riskCounts.S > 0 ? '<span class="ov-stat-chip red">🔴 S级 <b>' + riskCounts.S + '</b></span>' : '') +
    (riskCounts.A > 0 ? '<span class="ov-stat-chip red">🟠 A级 <b>' + riskCounts.A + '</b></span>' : '') +
    (riskCounts.B > 0 ? '<span class="ov-stat-chip orange">🟡 B级 <b>' + riskCounts.B + '</b></span>' : '') +
    (riskCounts.C > 0 ? '<span class="ov-stat-chip blue">🔵 C级 <b>' + riskCounts.C + '</b></span>' : '') +
    (riskCounts.D > 0 ? '<span class="ov-stat-chip green">🟢 D级 <b>' + riskCounts.D + '</b></span>' : '') +
    (riskCounts.done > 0 ? '<span class="ov-stat-chip green">✅ 已完成 <b>' + riskCounts.done + '</b></span>' : '') +
    '</div>';

  // --- 2列卡片网格 ---
  html += '<div class="ov-section-header"><h3>📅 上线节点风险分析</h3>' +
    '<span style="font-size:11px;color:var(--muted)">按上线日期排序 · 点击展开详情</span></div>';

  if (sortedProjects.length === 0) {
    html += '<div class="ov-empty-visual"><div style="font-size:36px">📭</div><p style="margin:0">暂无项目，请先生成排期</p></div>';
  } else {
    html += '<div class="ov-risk-grid">';

    riskResults.forEach(function(item) {
      var proj = item.proj;
      var risk = item.risk;
      var launchProb = _calcLaunchProbability(risk, today);
      var isCompleted = risk.totalTasks > 0 && risk.progress === 100;
      var lvl = isCompleted ? 'done' : risk.level;

      // Date badge
      var dateBg, dateColor;
      if (isCompleted)          { dateBg = 'var(--green-light)'; dateColor = 'var(--green)'; }
      else if (risk.level==='S'||risk.level==='A') { dateBg = 'var(--red-light)'; dateColor = 'var(--red)'; }
      else if (risk.level==='B') { dateBg = 'var(--amber-light)'; dateColor = '#b45309'; }
      else                      { dateBg = 'var(--green-light)'; dateColor = 'var(--green)'; }

      // Progress bar color
      var barColor = isCompleted ? 'var(--green)' : (risk.level === 'S' || risk.level === 'A' ? 'var(--red)' : risk.level === 'B' ? 'var(--orange)' : risk.level === 'C' ? '#f59e0b' : 'var(--green)');

      // Summary
      var summary = generateLaunchSummary(proj, risk);

      html += '<div class="ov-risk-card lvl-' + lvl + (isCompleted ? ' done' : '') + '" onclick="this.classList.toggle(\'expanded\')">' +
        // Top: name + badge + date
        '<div class="ov-card-top">' +
          '<span class="ov-card-line">' + proj.productLine + '</span>' +
          '<span class="ov-card-name" onclick="event.stopPropagation();switchTab(\'projects\');_unifiedSelected=\'' + proj.id + '\';renderUnifiedProjectView()" title="点击查看详细排期">' + proj.name + '</span>' +
          (isCompleted
            ? '<span class="badge" style="background:var(--green);color:#fff;font-size:10px">✅ 已完成</span>'
            : '<span class="badge" style="background:' + risk.color + ';color:#fff;font-size:10px">' + risk.level + '</span>') +
          '<span class="ov-date-badge" style="background:' + dateBg + ';color:' + dateColor + '">📅 ' + (proj.launchDate || '未设定') + '</span>' +
        '</div>' +
        // Body: progress bar + probability
        '<div class="ov-card-body">' +
          '<div class="ov-progress-wrap">' +
            '<span style="font-size:10px;color:var(--muted);white-space:nowrap">完成率</span>' +
            '<div class="ov-progress-bar"><div class="ov-progress-fill" style="width:' + risk.progress + '%;background:' + barColor + '"></div></div>' +
            '<span class="ov-progress-pct" style="color:' + barColor + '">' + risk.progress + '%</span>' +
          '</div>' +
          (isCompleted ? '' :
            '<span style="font-size:11px;font-weight:600;color:' + launchProb.color + ';white-space:nowrap">🎯 如期上线 ' + launchProb.prob + '%</span>') +
        '</div>' +
        // Stats line
        '<div class="ov-card-stats">' +
          '<span class="ov-stat' + (risk.blockedTasks > 0 ? ' danger' : '') + '">🚫 阻塞 <b>' + risk.blockedTasks + '</b></span>' +
          '<span class="ov-stat' + (risk.overdueTasks > 0 ? ' warn' : '') + '">⏰ 延期 <b>' + risk.overdueTasks + '</b></span>' +
          '<span class="ov-stat' + (risk.noUpdateTasks > 0 ? ' warn' : '') + '">📡 断流 <b>' + risk.noUpdateTasks + '</b></span>' +
          '<span class="ov-stat ok">📊 ' + risk.completedTasks + '/' + risk.totalTasks + ' 任务</span>' +
          '<span class="ov-stat info">📈 预期' + risk.expectedProgress + '%</span>' +
        '</div>' +
        // Expandable summary
        '<div class="ov-card-summary">' + summary + '</div>' +
      '</div>';
    });
    html += '</div>';
  }

  // ── PANEL 2: 风险节点详情 (可折叠项目组，与责任人看板同模式) ──
  html += '<div class="card" style="margin-top:14px">';
  html += '<div class="card-header"><h3>🔍 风险节点详情 &amp; 行动建议</h3>' +
    '<span style="font-size:11px;color:var(--muted)">风险评级 + 节点详情 + 对策与行动 · 点击展开</span></div>';

  if (sortedProjects.length === 0) {
    html += '<div class="ov-empty-visual" style="padding:20px"><p style="margin:0">暂无项目</p></div>';
  } else {
    sortedProjects.forEach(function(proj) {
      var risk = scoreProjectRisk(proj, today);
      var nodes = generateProjectRiskNodes(proj, today);
      var pct = Math.round(risk.completedTasks / Math.max(1, risk.totalTasks) * 100);
      var isCompleted = risk.totalTasks > 0 && risk.progress === 100;
      var riskColor = isCompleted ? 'var(--green)' : risk.color;
      var riskLevel = isCompleted ? '✓' : risk.level;
      var riskBg = isCompleted ? 'linear-gradient(135deg,#f0fdf4,#fff)' :
        (risk.level === 'S' || risk.level === 'A') ? 'linear-gradient(135deg,#fef2f2,#fff)' :
        risk.level === 'B' ? 'linear-gradient(135deg,#fffbeb,#fff)' : 'var(--card)';

      html += '<div class="ov-risk-group">' +
        '<div class="ov-risk-header" style="background:' + riskBg + '" onclick="this.parentElement.classList.toggle(\'open\')">' +
          '<div class="ov-risk-icon" style="background:' + riskColor + '">' + riskLevel + '</div>' +
          '<div class="ov-risk-info">' +
            '<div class="ov-risk-name">' + proj.productLine + ' — ' + proj.name + '</div>' +
            '<div class="ov-risk-sub">进度 ' + pct + '% · 上线 ' + (proj.launchDate || '未设定') + '</div>' +
          '</div>' +
          '<div class="ov-risk-badges">' +
            (isCompleted ? '<span class="badge badge-green" style="font-size:10px">已完成</span>' :
              '<span class="badge" style="background:' + riskColor + ';color:#fff;font-size:10px">' + riskLevel + '</span>') +
            (nodes.length > 0 ? '<span class="badge badge-red" style="font-size:10px">' + nodes.length + '风险</span>' :
              '<span class="badge badge-green" style="font-size:10px">✓ 无风险</span>') +
          '</div>' +
          '<span class="ov-risk-arr">▼</span>' +
        '</div>' +
        '<div class="ov-risk-body">' +
          '<div style="display:flex;align-items:center;gap:8px;margin:10px 0">' +
            '<span style="font-size:11px;white-space:nowrap;color:var(--muted)">整体进度</span>' +
            '<div class="risk-bar-track" style="flex:1"><div class="risk-bar-fill" style="width:' + pct + '%;background:' + riskColor + '"></div></div>' +
            '<span style="font-size:11px;font-weight:600;color:' + riskColor + '">' + pct + '%</span>' +
          '</div>';

      if (nodes.length === 0) {
        html += '<div style="padding:20px;text-align:center;color:var(--green);font-size:13px">✅ 当前项目无风险节点，所有任务按计划推进</div>';
      } else {
        nodes.forEach(function(node) {
          var sevColor = node.severity === 'S' ? 'var(--red)' : node.severity === 'A' ? 'var(--red)' : node.severity === 'B' ? 'var(--orange)' : '#f59e0b';

          html += '<div class="ov-risk-node" style="border-left:4px solid ' + sevColor + '">' +
            '<div class="ov-node-header">' +
              '<span class="ov-node-sev" style="background:' + sevColor + '">' + node.severityLabel + '</span>' +
              '<span class="ov-node-type" style="color:' + sevColor + '">' + node.riskType + '</span>' +
              '<span class="ov-node-task">' + node.taskName + '</span>' +
            '</div>' +
            '<div class="ov-node-meta">' +
              (node.owner ? '<span>👤 ' + node.owner + '</span>' : '') +
              (node.endDate ? '<span>📅 截止 ' + node.endDate + '</span>' : '') +
              (node.progress !== undefined ? '<span>📊 进度 ' + node.progress + '%</span>' : '') +
            '</div>' +
            '<div class="ov-node-desc">⚠️ ' + node.description + '</div>' +
            '<div class="ov-node-actions">' +
              '<div class="ov-node-action">' +
                (node.latestUpdate
                  ? '<span style="color:var(--muted);font-weight:600">🕐 最新对策（' + node.latestUpdate.date + (node.owner ? ' · ' + node.owner : '') + '）：</span>\n<span style="color:#374151;font-weight:500">' + node.latestUpdate.note + '</span>'
                  : '<span style="color:var(--muted)">🕐 暂无处理对策记录，建议责任人尽快更新进展</span>') +
              '</div>' +
              '<div class="ov-node-action primary" style="border-color:' + sevColor + '30">' +
                '<span style="font-weight:700;display:block;margin-bottom:2px;color:' + sevColor + '">💡 下一步行动：</span>' + node.action +
              '</div>' +
            '</div>' +
          '</div>';
        });
      }

      html += '</div></div>';
    });
  }

  html += '</div>';

  // ── PANEL 3: 责任人行动看板 (卡片式) ──
  var personActions = analyzePersonActions(today);
  var activeNames = Object.keys(personActions).sort(function(a, b) {
    return (personActions[b].blockedCount * 3 + personActions[b].overdueCount * 2) -
           (personActions[a].blockedCount * 3 + personActions[a].overdueCount * 2);
  });

  html += '<div class="card" style="margin-top:14px">';
  html += '<div class="card-header"><h3>👤 责任人行动看板</h3>' +
    '<span style="font-size:11px;color:var(--muted)">待办优先级 + 项目筛选 + 一句话建议 · 点击展开</span></div>';

  if (activeNames.length === 0) {
    html += '<div class="ov-empty-visual"><p style="margin:0">暂无活跃责任人</p></div>';
  } else {
    // Avatar color palette
    var avatarPalette = ['#6366f1','#8b5cf6','#ec4899','#f43f5e','#f97316','#eab308','#22c55e','#14b8a6','#3b82f6','#06b6d4'];

    activeNames.forEach(function(name, idx) {
      var pa = personActions[name];
      var avatarColor = avatarPalette[idx % avatarPalette.length];
      var initials = name.length > 2 ? name.slice(-2) : name;

      // Project filter dropdown
      var myProjNames = {};
      pa.todos.forEach(function(t){ myProjNames[t.projectName] = true; });
      var myProjList = Object.keys(myProjNames).sort();
      var curFilter = _personFilters[name] || '全部';
      var filteredTodos = curFilter === '全部' ? pa.todos :
        pa.todos.filter(function(t){ return t.projectName === curFilter; });
      if (pa.todos.length === 0) return;

      var fBlocked = filteredTodos.filter(function(t){ return t.status === '阻塞'; }).length;
      var fOverdue = filteredTodos.filter(function(t){ return t.priority === 2; }).length;
      var fUrgency = fBlocked * 3 + fOverdue * 2;
      var urgencyBg = fUrgency >= 6 ? 'linear-gradient(135deg,#fef2f2,#fff)' : fUrgency >= 3 ? 'linear-gradient(135deg,#fffbeb,#fff)' : 'var(--card)';

      html += '<div class="ov-person-group">' +
        '<div class="ov-person-header" style="background:' + urgencyBg + '" onclick="this.parentElement.classList.toggle(\'open\')">' +
          '<div class="ov-person-avatar" style="background:' + avatarColor + '">' + initials + '</div>' +
          '<div class="ov-person-info">' +
            '<div class="ov-person-name">' + name + '</div>' +
            '<div class="ov-person-summary">' + pa.summary + '</div>' +
          '</div>' +
          '<div class="ov-person-badges">' +
            '<span class="badge badge-purple" style="font-size:10px">' + filteredTodos.length + '待办</span>' +
            (fBlocked > 0 ? '<span class="badge badge-red" style="font-size:10px">' + fBlocked + '阻塞</span>' : '') +
            (fOverdue > 0 ? '<span class="badge badge-orange" style="font-size:10px">' + fOverdue + '延期</span>' : '') +
          '</div>' +
          '<span class="ov-person-arr">▼</span>' +
        '</div>' +
        '<div class="ov-person-body">' +
          // Project filter
          (myProjList.length > 1 ?
            '<div style="display:flex;align-items:center;gap:6px;margin:8px 0;font-size:11px">' +
              '<span style="color:var(--muted)">筛选:</span>' +
              '<select onchange="event.stopPropagation();_personFilters[\''+name+'\']=this.value;renderOverview()" style="font-size:11px;min-width:150px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);background:var(--card);cursor:pointer">' +
                '<option value="全部" '+(curFilter==='全部'?'selected':'')+'>全部项目 ('+pa.todos.length+')</option>' +
                myProjList.map(function(pn){
                  var cnt = pa.todos.filter(function(t){return t.projectName===pn;}).length;
                  return '<option value="'+pn+'" '+(curFilter===pn?'selected':'')+'>'+pn+' ('+cnt+')</option>';
                }).join('') +
              '</select></div>' : ''
          ) +
          (filteredTodos.length === 0
            ? '<div style="padding:12px;color:var(--muted);font-size:11px;text-align:center">该筛选条件下暂无待办</div>'
            : filteredTodos.map(function(t) {
                var pLabel, pBg, pColor;
                if (t.priority === 1)      { pLabel = '🔴 紧急'; pBg = '#fef2f2'; pColor = 'var(--red)'; }
                else if (t.priority === 2) { pLabel = '🟠 高';   pBg = '#fff7ed'; pColor = 'var(--orange)'; }
                else if (t.priority === 3) { pLabel = '🔵 中';   pBg = '#eff6ff'; pColor = 'var(--blue)'; }
                else                       { pLabel = '🟢 低';   pBg = '#f8fafc'; pColor = 'var(--muted)'; }

                var statusBadge = t.status === '阻塞' ? 'badge-red' : t.status === '进行中' ? 'badge-blue' : 'badge-orange';

                return '<div class="ov-task-item" style="background:' + pBg + '">' +
                  '<span class="ov-task-priority" style="background:' + pColor + '15;color:' + pColor + '">' + pLabel + '</span>' +
                  '<span class="ov-task-project" title="' + t.projectName + '">' + t.projectName + '</span>' +
                  '<span class="ov-task-name">' + t.taskName + '</span>' +
                  '<span class="ov-task-meta">' +
                    '<span style="font-weight:600;min-width:30px;text-align:right">' + (t.progress||0) + '%</span>' +
                    '<span style="min-width:62px;text-align:center">📅 ' + (t.endDate || '-') + '</span>' +
                    '<span class="badge ' + statusBadge + '" style="font-size:10px">' + t.status + '</span>' +
                    '<button class="btn btn-sm btn-primary" onclick="event.stopPropagation();openDailyUpdate(\''+t.projectId+'\',\''+t.taskId+'\')" style="font-size:10px;padding:2px 8px">📝 更新</button>' +
                  '</span>' +
                '</div>';
              }).join('')
          ) +
        '</div>' +
      '</div>';
    });
  }
  html += '</div>';

  $('overviewContent').innerHTML = html;
}
// ==============================
// MODULE 8: 产品信息
// ==============================
// ── 产品定义字段（所有品类统一）──
var PRODUCT_DEFINITION_FIELDS = [
  {name:'产品名称', type:'text'},
  {name:'产品描述', type:'textarea'},
  {name:'目标用户', type:'text'},
  {name:'产品定位', type:'text'},
  {name:'竞品参考', type:'text'},
  {name:'关键卖点', type:'textarea'},
  {name:'价格区间', type:'text'}
];

// ── 品类基础字段（所有产品通用 - 包装）──
var BASE_PACK_FIELDS = [
  {name:'产品型号', type:'text'},
  {name:'制造商', type:'text'},
  {name:'产地', type:'text'},
  {name:'执行标准', type:'text'},
  {name:'认证要求', type:'text'},
  {name:'产品条码(EAN/UPC)', type:'text'},
  {name:'环保要求', type:'text'},
  {name:'警告语/安全说明', type:'textarea'},
  {name:'外观描述', type:'text'},
  {name:'材质', type:'text'},
  {name:'产品尺寸(mm)', type:'text'},
  {name:'产品重量(g)', type:'text'},
  {name:'包装内容物', type:'textarea'}
];

// ── 音频产品 包装额外字段 ──
var PACK_AUDIO = [
  {name:'蓝牙版本', type:'text'},
  {name:'电池容量(mAh)', type:'text'},
  {name:'充电方式', type:'text'},
  {name:'充电接口', type:'text'},
  {name:'防水等级', type:'text'}
];

// ── 音频产品 铭牌字段 ──
var NAMEPLATE_AUDIO = [
  {name:'产品型号', type:'text'},
  {name:'输入参数', type:'text'},
  {name:'电池容量(mAh/Wh)', type:'text'},
  {name:'制造商全称', type:'text'},
  {name:'CMIIT ID', type:'text'},
  {name:'FCC ID', type:'text'},
  {name:'CE 标识', type:'text'},
  {name:'防水等级', type:'text'},
  {name:'蓝牙配对名', type:'text'},
  {name:'蓝牙协议', type:'text'},
  {name:'蓝牙芯片型号', type:'text'},
  {name:'额定功率', type:'text'},
  {name:'认证标识', type:'text'}
];

// ── 屏幕耳机 包装/铭牌额外字段 ──
var PACK_SCREEN = [
  {name:'屏幕尺寸(英寸)', type:'text'},
  {name:'屏幕分辨率', type:'text'},
  {name:'屏幕类型', type:'text'},
  {name:'触控支持', type:'text'},
  {name:'屏显功能', type:'textarea'}
];
var NAMEPLATE_SCREEN = [
  {name:'屏幕尺寸', type:'text'},
  {name:'屏幕类型', type:'text'}
];

// ── 键盘 包装字段 ──
var PACK_KEYBOARD = [
  {name:'按键数量', type:'text'},
  {name:'配列', type:'text'},
  {name:'轴体类型', type:'text'},
  {name:'键帽材质', type:'text'},
  {name:'连接方式', type:'text'},
  {name:'电池容量(mAh)', type:'text'},
  {name:'充电方式', type:'text'},
  {name:'背光类型', type:'text'},
  {name:'兼容系统', type:'text'},
  {name:'回报率', type:'text'}
];
var NAMEPLATE_KEYBOARD = [
  {name:'产品型号', type:'text'},
  {name:'输入参数', type:'text'},
  {name:'制造商全称', type:'text'},
  {name:'FCC ID', type:'text'},
  {name:'CE 标识', type:'text'},
  {name:'认证标识', type:'text'},
  {name:'额定功率', type:'text'}
];

// ── 灯箱 包装字段 ──
var PACK_LIGHTBOX = [
  {name:'光源类型', type:'text'},
  {name:'色温(K)', type:'text'},
  {name:'功率(W)', type:'text'},
  {name:'亮度(lm)', type:'text'},
  {name:'控制方式', type:'text'},
  {name:'供电方式', type:'text'},
  {name:'电池容量(mAh)', type:'text'},
  {name:'防水等级', type:'text'},
  {name:'适用场景', type:'text'}
];
var NAMEPLATE_LIGHTBOX = [
  {name:'产品型号', type:'text'},
  {name:'输入参数', type:'text'},
  {name:'制造商全称', type:'text'},
  {name:'FCC ID', type:'text'},
  {name:'CE 标识', type:'text'},
  {name:'认证标识', type:'text'},
  {name:'额定功率', type:'text'}
];

// ── 品类→类型映射 ──
function getCategoryType(category) {
  var cat = (category || '').trim();
  if (/键盘|keyboard/i.test(cat)) return 'keyboard';
  if (/灯箱|lightbox/i.test(cat)) return 'lightbox';
  if (/屏幕|带屏|screen/i.test(cat)) return 'screen-audio';
  // OWS / TWS / 耳夹 / 头戴 / 耳机 默认归音频
  return 'audio';
}

// ── 品类特有扩展字段（仅音频类）──
var CATEGORY_EXTRA = {
  'OWS': {
    pack: [{name:'开放声场技术', type:'text'}, {name:'定向传音方案', type:'text'}],
    nameplate: []
  },
  'TWS': {
    pack: [{name:'ANC降噪深度(dB)', type:'text'}, {name:'通话降噪方案', type:'text'}, {name:'通透模式', type:'text'}],
    nameplate: []
  },
  '耳夹耳机': {
    pack: [{name:'耳夹材质', type:'text'}, {name:'夹持力参数', type:'text'}, {name:'耳夹开合角度', type:'text'}],
    nameplate: []
  },
  '头戴耳机': {
    pack: [{name:'头梁材质', type:'text'}, {name:'耳罩材质/尺寸', type:'text'}, {name:'ANC降噪深度(dB)', type:'text'}],
    nameplate: []
  }
};

// ── 根据品类获取 包装必备信息 + 产品铭牌信息 ──
function getSpecFieldsByCategory(category) {
  var ctype = getCategoryType(category);
  var cat = (category || '').trim();
  var extra = (ctype === 'audio') ? (CATEGORY_EXTRA[cat] || {pack:[], nameplate:[]}) : {pack:[], nameplate:[]};
  var packFields, nameplateFields;

  if (ctype === 'keyboard') {
    packFields = BASE_PACK_FIELDS.concat(PACK_KEYBOARD).concat(extra.pack || []);
    nameplateFields = NAMEPLATE_KEYBOARD.concat(extra.nameplate || []);
  } else if (ctype === 'lightbox') {
    packFields = BASE_PACK_FIELDS.concat(PACK_LIGHTBOX).concat(extra.pack || []);
    nameplateFields = NAMEPLATE_LIGHTBOX.concat(extra.nameplate || []);
  } else if (ctype === 'screen-audio') {
    packFields = BASE_PACK_FIELDS.concat(PACK_AUDIO).concat(PACK_SCREEN).concat(extra.pack || []);
    nameplateFields = NAMEPLATE_AUDIO.concat(NAMEPLATE_SCREEN).concat(extra.nameplate || []);
  } else {
    // audio (default)
    packFields = BASE_PACK_FIELDS.concat(PACK_AUDIO).concat(extra.pack || []);
    nameplateFields = NAMEPLATE_AUDIO.concat(extra.nameplate || []);
  }
  return { pack: packFields, nameplate: nameplateFields };
}

// ── 按品类类型获取设计文件清单 ──
function getDesignFilesByCategoryType(category) {
  var ctype = getCategoryType(category);
  if (ctype === 'keyboard') {
    return [
      {module:'产品本体',item:'产品本体 CMF',link:''},
      {module:'产品本体',item:'丝印生产文档',link:''},
      {module:'键帽',item:'键帽设计文档',link:''},
      {module:'轴体',item:'轴体选型文档',link:''},
      {module:'包装',item:'包材设计生产文档',link:''},
      {module:'说明书',item:'说明书生产文档',link:''},
      {module:'说明书',item:'线上说明书文档',link:''},
      {module:'配件',item:'配件设计文档（线缆/拔键器）',link:''},
      {module:'UI',item:'背光配置文档',link:''},
      {module:'UI',item:'宏/键位配置文档',link:''},
      {module:'宣发',item:'上架表',link:''},
      {module:'宣发',item:'商详需求表',link:''},
      {module:'宣发',item:'商详页/主图文档',link:''},
      {module:'宣发',item:'宣发样',link:''}
    ];
  } else if (ctype === 'lightbox') {
    return [
      {module:'产品本体',item:'产品本体 CMF',link:''},
      {module:'产品本体',item:'丝印生产文档',link:''},
      {module:'光源',item:'光源选型文档',link:''},
      {module:'包装',item:'包材设计生产文档',link:''},
      {module:'说明书',item:'说明书生产文档',link:''},
      {module:'说明书',item:'线上说明书文档',link:''},
      {module:'配件',item:'配件设计文档（遥控器/安装件）',link:''},
      {module:'宣发',item:'上架表',link:''},
      {module:'宣发',item:'商详需求表',link:''},
      {module:'宣发',item:'商详页/主图文档',link:''},
      {module:'宣发',item:'宣发样',link:''}
    ];
  } else if (ctype === 'screen-audio') {
    return [
      {module:'产品本体',item:'产品本体 CMF',link:''},
      {module:'产品本体',item:'丝印生产文档',link:''},
      {module:'产品本体',item:'镭雕生产文档',link:''},
      {module:'耳机套',item:'耳机套建模文件',link:''},
      {module:'耳机套',item:'耳机套 CMF',link:''},
      {module:'屏幕',item:'屏幕 UI 设计文档',link:''},
      {module:'屏幕',item:'屏幕动效文档',link:''},
      {module:'包装',item:'包材设计生产文档',link:''},
      {module:'说明书',item:'说明书生产文档',link:''},
      {module:'说明书',item:'线上说明书文档',link:''},
      {module:'特典',item:'特典设计文档',link:''},
      {module:'配件',item:'配件设计文档',link:''},
      {module:'资料包',item:'语音包',link:''},
      {module:'资料包',item:'动效资料包',link:''},
      {module:'资料包',item:'仓 UI figma',link:''},
      {module:'UI',item:'配置文档（提示音/动效配置）',link:''},
      {module:'UI',item:'耳机操作 UI',link:''},
      {module:'宣发',item:'上架表',link:''},
      {module:'宣发',item:'商详需求表',link:''},
      {module:'宣发',item:'商详页/主图文档',link:''},
      {module:'宣发',item:'宣发样',link:''}
    ];
  } else {
    // audio (default)
    return [
      {module:'产品本体',item:'产品本体 CMF',link:''},
      {module:'产品本体',item:'丝印生产文档',link:''},
      {module:'产品本体',item:'镭雕生产文档',link:''},
      {module:'耳机套',item:'耳机套建模文件',link:''},
      {module:'耳机套',item:'耳机套 CMF',link:''},
      {module:'包装',item:'包材设计生产文档',link:''},
      {module:'说明书',item:'说明书生产文档',link:''},
      {module:'说明书',item:'线上说明书文档',link:''},
      {module:'特典',item:'特典设计文档',link:''},
      {module:'配件',item:'配件设计文档',link:''},
      {module:'资料包',item:'语音包',link:''},
      {module:'资料包',item:'动效资料包',link:''},
      {module:'资料包',item:'仓 UI figma',link:''},
      {module:'UI',item:'配置文档（提示音/动效配置）',link:''},
      {module:'UI',item:'耳机操作 UI',link:''},
      {module:'宣发',item:'上架表',link:''},
      {module:'宣发',item:'商详需求表',link:''},
      {module:'宣发',item:'商详页/主图文档',link:''},
      {module:'宣发',item:'宣发样',link:''}
    ];
  }
}

// ── 基于年度规划生成产品信息表（按品类）──
function genProductInfoFromPlan(plan) {
  if (!plan) return null;
  if (D.productInfos.find(function(x){ return x.planId === plan.id; })) return null;

  var spec = getSpecFieldsByCategory(plan.category);
  var values = [];
  // 产品定义字段
  PRODUCT_DEFINITION_FIELDS.forEach(function(f){
    values.push({ fieldName: f.name, type: f.type, value: f.name === '产品名称' ? plan.name : '' });
  });
  // 包装必备信息
  spec.pack.forEach(function(f){
    values.push({ fieldName: f.name, type: f.type, value: '' });
  });
  // 产品铭牌信息
  spec.nameplate.forEach(function(f){
    values.push({ fieldName: f.name, type: f.type, value: '' });
  });

  var info = {
    id: uid(), planId: plan.id, productLine: plan.productLine, projectName: plan.name,
    category: plan.category,
    values: values,
    designFiles: getDesignFilesByCategoryType(plan.category),
    docStatus: '草稿'
  };
  D.productInfos.push(info);
  return info;
}

function syncProductInfos() {
  var created = 0;
  D.annualPlans.forEach(function(plan){
    if (!D.productInfos.find(function(x){ return x.planId === plan.id; })) {
      var info = genProductInfoFromPlan(plan);
      if (info) created++;
    }
  });
  if (created > 0) saveData();
  return created;
}

// 补全：年度规划有但项目管理中没有 project 条目的，自动创建 project stub
function syncProjectsWithPlans() {
  var created = 0;
  D.annualPlans.forEach(function(plan){
    // 已有 projectId 且对应 project 存在 → 跳过
    if (plan.projectId && D.projects.find(function(p){ return p.id === plan.projectId; })) return;
    // 没有或已失效 → 创建 stub
    var projId = uid();
    D.projects.push({
      id: projId, planId: plan.id, name: plan.name,
      productLine: plan.productLine, category: plan.category,
      launchDate: plan.launchDate, startDate: plan.launchDate, endDate: plan.launchDate,
      templateId: plan.templateId, tasks: [], createdAt: new Date().toISOString().slice(0,10)
    });
    plan.projectId = projId;
    created++;
  });
  if (created > 0) saveData();
  return created;
}

// ── 全量数据对齐：年度规划 ↔ 项目管理 ↔ 产品信息 三向一致 ──
function alignAllData() {
  if (!D.annualPlans || !D.projects || !D.productInfos) return;

  var changed = false;
  var planIds = {};
  D.annualPlans.forEach(function(p){ planIds[p.id] = p; });

  // 1. 清理产品信息中的孤儿（planId 无匹配年度规划）
  var infoBefore = D.productInfos.length;
  D.productInfos = D.productInfos.filter(function(info){
    if (!info.planId) return false;           // 丢弃旧格式（无 planId）
    return !!planIds[info.planId];            // 只保留有匹配年度规划的
  });
  if (D.productInfos.length !== infoBefore) changed = true;

  // 2. 清理产品信息中的重复（同 planId 只保留第一条）
  var seenPlanId = {};
  var dedupedInfos = [];
  D.productInfos.forEach(function(info){
    if (!seenPlanId[info.planId]) {
      seenPlanId[info.planId] = true;
      dedupedInfos.push(info);
    }
  });
  if (dedupedInfos.length !== D.productInfos.length) {
    D.productInfos = dedupedInfos;
    changed = true;
  }

  // 3. 清理项目管理中的孤儿（planId 无匹配年度规划）
  var projBefore = D.projects.length;
  D.projects = D.projects.filter(function(proj){
    if (!proj.planId) return false;           // 丢弃无 planId 的 project
    return !!planIds[proj.planId];            // 只保留有匹配年度规划的
  });
  if (D.projects.length !== projBefore) changed = true;

  // 4. 为每个年度规划补全 project + productInfo + 修复断裂链接
  D.annualPlans.forEach(function(plan){
    // 4a. 修复/创建 project stub
    var linkedProj = plan.projectId ? D.projects.find(function(p){ return p.id === plan.projectId; }) : null;
    if (!linkedProj) {
      linkedProj = D.projects.find(function(p){ return p.planId === plan.id; });
    }
    if (linkedProj) {
      // 修复断裂的 projectId 链接
      if (plan.projectId !== linkedProj.id) { plan.projectId = linkedProj.id; changed = true; }
      // 同步 plan → project 数据
      if (linkedProj.name !== plan.name || linkedProj.productLine !== plan.productLine || linkedProj.category !== plan.category || linkedProj.launchDate !== plan.launchDate) {
        linkedProj.name = plan.name;
        linkedProj.productLine = plan.productLine;
        linkedProj.category = plan.category;
        linkedProj.launchDate = plan.launchDate;
        linkedProj.startDate = plan.launchDate;
        changed = true;
      }
    } else {
      var projId = uid();
      D.projects.push({
        id: projId, planId: plan.id, name: plan.name,
        productLine: plan.productLine, category: plan.category,
        launchDate: plan.launchDate, startDate: plan.launchDate, endDate: plan.launchDate,
        templateId: plan.templateId, tasks: [], createdAt: new Date().toISOString().slice(0,10)
      });
      plan.projectId = projId;
      changed = true;
    }

    // 4b. 修复/创建 productInfo
    var linkedInfo = plan.productId ? D.productInfos.find(function(x){ return x.id === plan.productId; }) : null;
    if (!linkedInfo) {
      linkedInfo = D.productInfos.find(function(x){ return x.planId === plan.id; });
    }
    if (linkedInfo) {
      // 修复断裂的 productId 链接
      if (plan.productId !== linkedInfo.id) { plan.productId = linkedInfo.id; changed = true; }
      // 同步 plan → productInfo 数据
      if (linkedInfo.projectName !== plan.name || linkedInfo.productLine !== plan.productLine || linkedInfo.category !== plan.category) {
        linkedInfo.projectName = plan.name;
        linkedInfo.productLine = plan.productLine;
        linkedInfo.category = plan.category;
        var nameFv = linkedInfo.values.find(function(v){ return v.fieldName === '产品名称'; });
        if (nameFv) nameFv.value = plan.name;
        changed = true;
      }
    } else {
      var info = genProductInfoFromPlan(plan);
      if (info) {
        plan.productId = info.id;
        changed = true;
      }
    }
  });

  if (changed) {
    saveData();
    console.log('数据对齐完成');
  }
}

function updateProductValue(infoId, fieldName, value) {
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  var fv = info.values.find(function(v){ return v.fieldName === fieldName; });
  if (fv) fv.value = value;
  saveData();
}

// 删除产品信息表中的某个字段
function deleteProductField(infoId, fieldName, tabIdx) {
  if (!confirm('确定删除字段 "' + fieldName + '" 吗？此操作不可逆。')) return;
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  info.values = info.values.filter(function(v){ return v.fieldName !== fieldName; });
  saveData();
  _rerenderWithTab(infoId, tabIdx);
}

// 添加自定义字段到产品信息表
function addProductField(infoId, tabIdx) {
  var fieldName = prompt('请输入新字段名称（如：颜色方案、固件版本...）');
  if (!fieldName || !fieldName.trim()) return;
  fieldName = fieldName.trim();
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  if (info.values.some(function(v){ return v.fieldName === fieldName; })) {
    toast('字段 "' + fieldName + '" 已存在，请勿重复添加');
    return;
  }
  var type = prompt('请选择字段类型: text / textarea / number / date / select', 'text');
  if (!type || !/text|textarea|number|date|select/.test(type)) type = 'text';
  info.values.push({ fieldName: fieldName, type: type, value: '' });
  saveData();
  _rerenderWithTab(infoId, tabIdx);
  toast('已添加字段: ' + fieldName);
}

// Helper: rerender product detail only + auto-switch to specified tab
function _rerenderWithTab(infoId, tabIdx) {
  _rerenderDetailOnly(infoId, tabIdx);
}

// 字段自动分类到Tab: 0=产品定义  1=包装必备信息  2=产品铭牌信息
function _fieldToTab(fieldName) {
  var fn = fieldName.toLowerCase();
  // Tab 0: 产品定义 — 定位/描述/用户/竞品/卖点
  if (/描述|用户|定位|竞品|卖点|价格/.test(fn)) return 0;
  // 产品名称 归定义（非"产品型号"）
  if (/产品名称/.test(fn) && !/型号/.test(fn)) return 0;
  // Tab 2: 产品铭牌信息 — ID号/配对名/协议/芯片/输入/额定/认证标识/铭牌/序列号
  if (/CMIIT|FCC|CE\s*标识|配对名|协议|芯片|输入参数|额定|铭牌|认证标识|序列号/.test(fn)) return 2;
  // 产品型号 归铭牌
  if (/产品型号/.test(fn)) return 2;
  // 电池容量含mAh/Wh 归铭牌（铭牌上标注的容量）
  if (/容量.*mAh|容量.*Wh|电池容量.*（mAh\/Wh）|电池容量\(mAh\/Wh\)/i.test(fn)) return 2;
  // 屏幕尺寸/类型在铭牌上也需标注
  if (/^屏幕尺寸$|^屏幕类型$/.test(fn)) return 2;
  // 制造商全称 归铭牌
  if (/制造商全称/.test(fn)) return 2;
  // 防水等级 - 包装和铭牌都有，默认归包装
  // Tab 1: 包装必备信息 — 其余所有
  return 1;
}

function updateDesignFile(infoId, idx, value) {
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info || !info.designFiles) return;
  if (info.designFiles[idx]) info.designFiles[idx].link = value;
  saveData();
}

function deleteDesignFileItem(infoId, idx) {
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info || !info.designFiles) return;
  var removed = info.designFiles[idx];
  info.designFiles.splice(idx, 1);
  saveData();
  _rerenderDetailOnly(infoId, 3);
  if (removed) {
    toast('已删除「' + removed.item + '」', false, function(){
      info.designFiles.splice(idx, 0, removed);
      saveData();
      _rerenderDetailOnly(infoId, 3);
    });
  }
}

// addDesignFileItem kept as legacy fallback
function addDesignFileItem(infoId) {
  _showDesignFileModal(infoId);
}

// ── Toast notification system ──
function toast(msg, isPlain, undoFn) {
  var container = document.getElementById('piToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'piToastContainer';
    container.className = 'pi-toast-container';
    document.body.appendChild(container);
  }
  var toastEl = document.createElement('div');
  toastEl.className = 'pi-toast';
  var inner = '<span>' + msg + '</span>';
  if (undoFn) {
    inner += '<button class="pi-toast-undo" onclick="var t=this.parentElement;t.classList.add(\'removing\');setTimeout(function(){t.remove()},200)">撤销</button>';
    toastEl.querySelector = null;
    toastEl.addEventListener('click', function(e){
      if (e.target.classList.contains('pi-toast-undo')) {
        undoFn();
        toastEl.classList.add('removing');
        setTimeout(function(){ toastEl.remove(); }, 200);
      }
    });
  }
  inner += '<button class="pi-toast-close" onclick="var t=this.parentElement;t.classList.add(\'removing\');setTimeout(function(){t.remove()},200)">✕</button>';
  toastEl.innerHTML = inner;
  container.appendChild(toastEl);
  // Auto-remove after 4 seconds
  setTimeout(function(){
    if (toastEl.parentElement) {
      toastEl.classList.add('removing');
      setTimeout(function(){ if(toastEl.parentElement) toastEl.remove(); }, 200);
    }
  }, 4000);
}

// Helper: rerender product page then auto-switch to design files tab (Tab 3)
function _renderFieldInput(infoId, fieldName, type, val) {
  var v = val || '';
  if (type === 'textarea') {
    return '<textarea style="width:100%;height:50px" onchange="updateProductValue(\''+infoId+'\',\''+fieldName+'\',this.value)">'+v+'</textarea>';
  } else if (type === 'date') {
    return '<input type="date" value="'+v+'" onchange="updateProductValue(\''+infoId+'\',\''+fieldName+'\',this.value)">';
  } else if (type === 'number') {
    return '<input type="number" value="'+v+'" onchange="updateProductValue(\''+infoId+'\',\''+fieldName+'\',this.value)">';
  } else {
    return '<input value="'+v+'" style="width:100%" onchange="updateProductValue(\''+infoId+'\',\''+fieldName+'\',this.value)">';
  }
}

function _switchPdocTab(prefix, idx, btn) {
  // 停用同组所有按钮和面板
  var siblings = btn ? btn.parentElement.querySelectorAll('.prod-doc-tab-btn[data-pdoc-tab="'+prefix+'"]') : [];
  for (var i = 0; i < siblings.length; i++) { siblings[i].classList.toggle('active', i === idx); }
  var panes = document.querySelectorAll('.prod-doc-pane[id^="'+prefix+'_"]');
  for (var j = 0; j < panes.length; j++) {
    panes[j].classList.toggle('active', panes[j].id === prefix+'_'+idx);
  }
}

var _activeProductCard = null;
var _piSearchQuery = '';

function renderProductPage() {
  syncProductInfos();

  // Build line filter options
  var seen = {};
  var lines = [];
  D.productInfos.forEach(function(info){
    if (info.productLine && !seen[info.productLine]) { seen[info.productLine]=true; lines.push(info.productLine); }
  });
  var sel = $('prodLineFilter');
  var currVal = sel.value;
  sel.innerHTML = '<option value="">全部产品线</option>' + lines.map(function(l){ return '<option value="'+l+'" '+(l===currVal?'selected':'')+'>'+l+'</option>'; }).join('');

  var filterLine = sel.value;
  var infoList = filterLine ? D.productInfos.filter(function(x){ return x.productLine === filterLine; }) : D.productInfos;

  // Apply search filter
  if (_piSearchQuery) {
    var q = _piSearchQuery.toLowerCase();
    infoList = infoList.filter(function(x){
      return x.projectName.toLowerCase().indexOf(q) >= 0 || (x.category||'').toLowerCase().indexOf(q) >= 0 || (x.productLine||'').toLowerCase().indexOf(q) >= 0;
    });
  }

  if (infoList.length === 0) {
    $('productPageContent').innerHTML = '<div class="empty-state" style="padding:40px"><div class="icon">📦</div><p>暂无产品信息</p></div>';
    return;
  }

  // Validate & auto-select
  if (_activeProductCard && !infoList.find(function(x){ return x.id === _activeProductCard; })) {
    _activeProductCard = null;
  }
  if (!_activeProductCard && infoList.length > 0) {
    _activeProductCard = infoList[0].id;
  }

  // Stats
  var draftCount = infoList.filter(function(x){ return x.docStatus === '草稿'; }).length;
  var reviewCount = infoList.filter(function(x){ return x.docStatus === '评审中'; }).length;
  var approvedCount = infoList.filter(function(x){ return x.docStatus === '已定稿'; }).length;

  var html = '<div class="pi-split-view">';

  // ===== LEFT PANEL =====
  html += '<div class="pi-sidebar">' +
    '<div class="pi-stats">' +
      '<div class="pi-stat-item"><span class="pi-stat-num">'+infoList.length+'</span><span class="pi-stat-lbl">总数</span></div>' +
      '<div class="pi-stat-item"><span class="pi-stat-num" style="color:var(--orange)">'+draftCount+'</span><span class="pi-stat-lbl">草稿</span></div>' +
      '<div class="pi-stat-item"><span class="pi-stat-num" style="color:var(--blue)">'+reviewCount+'</span><span class="pi-stat-lbl">评审中</span></div>' +
      '<div class="pi-stat-item"><span class="pi-stat-num" style="color:var(--green)">'+approvedCount+'</span><span class="pi-stat-lbl">定稿</span></div>' +
    '</div>' +
    '<div class="pi-search-wrap"><input class="pi-search-input" type="text" placeholder="搜索项目名或品类..." value="'+_piSearchQuery+'" oninput="_piSearchQuery=this.value;renderProductPage()"></div>' +
    '<div class="pi-card-list">';

  infoList.forEach(function(info){
    var plan = D.annualPlans.find(function(p){ return p.id === info.planId; });
    var launchDate = plan ? (plan.launchDate || '—') : '—';
    var isActive = _activeProductCard === info.id;
    var statusBadge = info.docStatus === '已定稿' ? 'badge-green' : info.docStatus === '评审中' ? 'badge-blue' : 'badge-orange';
    var filledCount = info.values.filter(function(v){ return v.value && v.value.trim(); }).length;
    var totalCount = info.values.length;

    html += '<div class="pi-card'+(isActive?' active':'')+'" onclick="_selectCard(\''+info.id+'\')">' +
      '<div class="pi-card-top">' +
        '<span class="pi-card-line">' + info.productLine + (info.category ? ' · ' + info.category : '') + '</span>' +
        '<span class="badge ' + statusBadge + '">' + (info.docStatus || '草稿') + '</span>' +
      '</div>' +
      '<div class="pi-card-name">' + info.projectName + '</div>' +
      '<div class="pi-card-meta">' +
        '<span>📅 ' + launchDate + '</span>' +
        '<span>📝 ' + filledCount + '/' + totalCount + '</span>' +
      '</div>' +
      '<div class="pi-card-bar"><div class="pi-card-bar-fill" style="width:'+Math.round(filledCount/totalCount*100)+'%"></div></div>' +
    '</div>';
  });

  html += '</div></div>'; // close pi-sidebar

  // ===== RIGHT PANEL =====
  html += '<div class="pi-detail-panel" id="piDetailPanel">';
  if (_activeProductCard) {
    var activeInfo = D.productInfos.find(function(x){ return x.id === _activeProductCard; });
    if (activeInfo) html += _renderProductDetail(activeInfo);
  }
  html += '</div>';

  html += '</div>'; // close pi-split-view
  $('productPageContent').innerHTML = html;
}

function _selectCard(infoId) {
  _activeProductCard = infoId;
  _piSearchQuery = '';
  renderProductPage();
  // Scroll detail to top
  setTimeout(function(){
    var dp = document.getElementById('piDetailPanel');
    if (dp) dp.scrollTop = 0;
  }, 50);
}

function _renderProductDetail(info) {
  var infoId = info.id;
  var plan = D.annualPlans.find(function(p){ return p.id === info.planId; });
  var launchDate = plan ? (plan.launchDate || '—') : '—';
  var filledCount = info.values.filter(function(v){ return v.value && v.value.trim(); }).length;
  var totalCount = info.values.length;

  // Categorize fields
  var tabFields = [[], [], []];
  info.values.forEach(function(fv){
    var t = _fieldToTab(fv.fieldName);
    if (t < 0 || t > 2) t = 1;
    tabFields[t].push(fv);
  });

  var tabPrefix = 'pdoc_' + infoId.replace(/[^a-zA-Z0-9]/g,'_');
  var statusClass = info.docStatus==='已定稿'?'badge-green':info.docStatus==='评审中'?'badge-blue':'badge-orange';

  // ── Header ──
  var html = '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:18px;gap:12px;flex-wrap:wrap">' +
    '<div>' +
      '<h2 style="margin:0;font-size:20px">📋 ' + info.projectName + '</h2>' +
      '<div style="font-size:12px;color:var(--muted);margin-top:4px">' +
        info.productLine + ' · ' + (info.category||'—') + ' · 📅 ' + launchDate + ' · 📝 ' + filledCount + '/' + totalCount + ' 字段' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;gap:8px;align-items:center">' +
      '<span class="badge ' + statusClass + '" id="' + tabPrefix + '_statusBadge">' + (info.docStatus||'草稿') + '</span>' +
      '<select class="pi-status-select" onchange="_updateProductStatus(\''+infoId+'\',this.value)">' +
        '<option value="草稿"'+(info.docStatus==='草稿'?' selected':'')+'>草稿</option>' +
        '<option value="评审中"'+(info.docStatus==='评审中'?' selected':'')+'>评审中</option>' +
        '<option value="已定稿"'+(info.docStatus==='已定稿'?' selected':'')+'>已定稿</option>' +
      '</select>' +
      '<button class="btn btn-sm btn-danger btn-delete-pi" id="'+tabPrefix+'_delBtn" onclick="_deleteProductInfo(\''+infoId+'\',\''+tabPrefix+'\')">🗑️ 删除</button>' +
    '</div>' +
  '</div>';

  // ── Tab buttons ──
  html += '<div class="prod-doc-tabs">' +
    '<button class="prod-doc-tab-btn active" data-pdoc-tab="'+tabPrefix+'" onclick="_switchPdocTab(\''+tabPrefix+'\',0,this)">🎯 产品定义</button>' +
    '<button class="prod-doc-tab-btn" data-pdoc-tab="'+tabPrefix+'" onclick="_switchPdocTab(\''+tabPrefix+'\',1,this)">📦 包装必备</button>' +
    '<button class="prod-doc-tab-btn" data-pdoc-tab="'+tabPrefix+'" onclick="_switchPdocTab(\''+tabPrefix+'\',2,this)">🏷️ 产品铭牌</button>' +
    '<button class="prod-doc-tab-btn" data-pdoc-tab="'+tabPrefix+'" onclick="_switchPdocTab(\''+tabPrefix+'\',3,this)">📎 设计文件</button>' +
    '</div>';

  // Helper: render a tab section with inline add + undo delete
  function _renderTabContent(tabIdx, title, emoji, fields, isGrid) {
    var paneId = tabPrefix + '_' + tabIdx;
    var h = '<div class="prod-doc-pane' + (tabIdx===0?' active':'') + '" id="' + paneId + '">';
    h += '<div class="card" style="margin-bottom:0">';
    h += '<div class="card-header" style="display:flex;justify-content:space-between;align-items:center">' +
      '<span>' + emoji + ' ' + title + ' <span style="font-size:11px;color:var(--muted);font-weight:400">(' + fields.length + '项)</span></span>' +
      '<button class="btn btn-sm" style="color:var(--blue);font-weight:600" onclick="event.stopPropagation();_toggleInlineAdd(\''+paneId+'_add\')">+ 添加字段</button>' +
    '</div>';

    // Inline add row (hidden by default)
    h += '<div id="'+paneId+'_add" class="pi-inline-add" style="display:none">' +
      '<input class="pi-inline-name" placeholder="字段名称" id="'+paneId+'_name">' +
      '<select class="pi-inline-type" id="'+paneId+'_type"><option value="text">文本</option><option value="textarea">长文本</option><option value="number">数字</option><option value="date">日期</option></select>' +
      '<button class="pi-inline-btn pi-inline-confirm" onclick="_confirmAddField(\''+infoId+'\','+tabIdx+',\''+paneId+'\')">✓ 确认</button>' +
      '<button class="pi-inline-btn pi-inline-cancel" onclick="_toggleInlineAdd(\''+paneId+'_add\',false)">取消</button>' +
    '</div>';

    h += '<div class="card-body">';
    if (fields.length === 0) {
      h += '<div class="hot-tip">暂无' + title + '相关字段，点击"添加字段"新增</div>';
    } else if (isGrid) {
      h += '<div class="info-grid">';
      fields.forEach(function(fv){
        h += '<div class="info-item" style="position:relative">' +
          '<button class="btn-field-delete" title="删除" onclick="event.stopPropagation();_undoDeleteField(\''+infoId+'\',\''+fv.fieldName.replace(/'/g,"\\'")+'\','+tabIdx+')">✕</button>' +
          '<div class="info-label">' + fv.fieldName + '</div><div class="info-value">' +
          _renderFieldInput(infoId, fv.fieldName, fv.type, fv.value) + '</div></div>';
      });
      h += '</div>';
    } else {
      h += '<table><thead><tr><th style="width:22%">字段</th><th style="width:12%">类型</th><th style="width:56%">内容</th><th style="width:10%">操作</th></tr></thead><tbody>';
      fields.forEach(function(fv){
        h += '<tr><td style="font-weight:500">' + fv.fieldName + '</td>' +
          '<td><span style="font-size:10px;color:var(--muted)">' + fv.type + '</span></td>' +
          '<td>' + _renderFieldInput(infoId, fv.fieldName, fv.type, fv.value) + '</td>' +
          '<td><button class="btn btn-sm btn-danger" title="删除" onclick="event.stopPropagation();_undoDeleteField(\''+infoId+'\',\''+fv.fieldName.replace(/'/g,"\\'")+'\','+tabIdx+')">🗑️</button></td>' +
          '</tr>';
      });
      h += '</tbody></table>';
    }
    h += '</div></div></div>';
    return h;
  }

  html += _renderTabContent(0, '产品定位 & 基本信息', '🎯', tabFields[0], true);
  html += _renderTabContent(1, '包装必备信息', '📦', tabFields[1], false);
  html += _renderTabContent(2, '产品铭牌信息', '🏷️', tabFields[2], false);

  // Tab 3: Design files (separate, special handling)
  html += '<div class="prod-doc-pane" id="'+tabPrefix+'_3">' +
    '<div class="card" style="margin-bottom:0">' +
    '<div class="card-header" style="display:flex;justify-content:space-between;align-items:center">' +
      '<span>📎 设计文件地址清单 <span style="font-size:11px;color:var(--muted);font-weight:400">(' + (info.designFiles?info.designFiles.length:0) + '项)</span></span>' +
      '<button class="btn btn-sm" style="color:var(--blue);font-weight:600" onclick="event.stopPropagation();_showDesignFileModal(\''+infoId+'\')">+ 添加文件项</button>' +
    '</div>' +
    '<div class="card-body" style="padding:0;overflow-x:auto"><table><thead><tr><th style="width:15%">模块</th><th style="width:30%">文档项</th><th style="width:45%">文件地址</th><th style="width:10%">操作</th></tr></thead><tbody>';

  if (!info.designFiles || info.designFiles.length === 0) {
    html += '<tr><td colspan="4" class="empty-cell" style="text-align:center;padding:20px;color:var(--muted)">暂无设计文件清单</td></tr>';
  } else {
    var dfModules = {};
    info.designFiles.forEach(function(df, dfi){
      if (!dfModules[df.module]) dfModules[df.module] = [];
      dfModules[df.module].push({idx:dfi, item:df.item, link:df.link});
    });
    Object.keys(dfModules).forEach(function(mod){
      var items = dfModules[mod];
      items.forEach(function(it, ri){
        html += '<tr>' +
          (ri===0 ? '<td rowspan="'+items.length+'" style="font-weight:600;vertical-align:middle">'+mod+'</td>' : '') +
          '<td>'+it.item+'</td>' +
          '<td><input class="prod-doc-file-link" placeholder="粘贴文件地址" value="'+(it.link||'')+'" onchange="updateDesignFile(\''+infoId+'\','+it.idx+',this.value)"></td>' +
          '<td><button class="btn btn-sm btn-danger" title="删除" onclick="event.stopPropagation();deleteDesignFileItem(\''+infoId+'\','+it.idx+')">🗑️</button></td>' +
          '</tr>';
      });
    });
  }
  html += '</tbody></table></div></div></div>';

  return html;
}

// ── Status update (no full re-render) ──
function _updateProductStatus(infoId, newStatus) {
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  info.docStatus = newStatus;
  saveData();
  var tabPrefix = 'pdoc_' + infoId.replace(/[^a-zA-Z0-9]/g,'_');
  var badge = document.getElementById(tabPrefix + '_statusBadge');
  if (badge) {
    badge.textContent = newStatus;
    badge.className = 'badge ' + (newStatus==='已定稿'?'badge-green':newStatus==='评审中'?'badge-blue':'badge-orange');
  }
  toast('状态已更新为「' + newStatus + '」');
}

// ── Delete product info with confirmation ──
var _piDeleteTimers = {};
function _deleteProductInfo(infoId, tabPrefix) {
  var btn = document.getElementById(tabPrefix + '_delBtn');
  if (!btn) { _confirmDeletePI(infoId); return; }
  if (btn.classList.contains('pi-delete-confirming')) {
    // Second click — actually delete
    _confirmDeletePI(infoId);
  } else {
    // First click — ask to confirm
    btn.classList.add('pi-delete-confirming');
    btn.textContent = '⚠️ 确认删除';
    btn.style.animation = 'none';
    void btn.offsetWidth;
    btn.style.animation = '';
    clearTimeout(_piDeleteTimers[infoId]);
    _piDeleteTimers[infoId] = setTimeout(function(){
      if (btn) { btn.classList.remove('pi-delete-confirming'); btn.textContent = '🗑️ 删除'; }
    }, 3000);
  }
}
function _confirmDeletePI(infoId) {
  D.productInfos = D.productInfos.filter(function(x){ return x.id !== infoId; });
  _activeProductCard = null;
  saveData();
  toast('产品信息已删除', true);
  renderProductPage();
}

// ── Inline add field toggle ──
function _toggleInlineAdd(addId, show) {
  var el = document.getElementById(addId);
  if (!el) return;
  if (typeof show === 'undefined') show = el.style.display === 'none';
  el.style.display = show ? 'flex' : 'none';
  if (show) {
    var nameInput = el.querySelector('.pi-inline-name');
    if (nameInput) setTimeout(function(){ nameInput.focus(); }, 100);
  }
}

// ── Confirm add field (inline) ──
function _confirmAddField(infoId, tabIdx, paneId) {
  var nameEl = document.getElementById(paneId + '_name');
  var typeEl = document.getElementById(paneId + '_type');
  var fieldName = (nameEl.value || '').trim();
  if (!fieldName) { toast('请输入字段名称'); return; }
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  if (info.values.some(function(v){ return v.fieldName === fieldName; })) {
    toast('字段「' + fieldName + '」已存在');
    return;
  }
  info.values.push({ fieldName: fieldName, type: typeEl.value, value: '' });
  saveData();
  nameEl.value = '';
  _toggleInlineAdd(paneId + '_add', false);
  _rerenderDetailOnly(infoId, tabIdx);
  toast('已添加字段「' + fieldName + '」');
}

// ── Undo delete field ──
function _undoDeleteField(infoId, fieldName, tabIdx) {
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  var removed = info.values.find(function(v){ return v.fieldName === fieldName; });
  info.values = info.values.filter(function(v){ return v.fieldName !== fieldName; });
  saveData();
  _rerenderDetailOnly(infoId, tabIdx);
  if (removed) {
    toast('已删除「' + fieldName + '」', false, function(){
      info.values.push(removed);
      saveData();
      _rerenderDetailOnly(infoId, tabIdx);
    });
  }
}

// ── Rerender detail only (preserve left panel) ──
function _rerenderDetailOnly(infoId, tabIdx) {
  var panel = document.getElementById('piDetailPanel');
  if (!panel) return;
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  panel.innerHTML = _renderProductDetail(info);
  if (typeof tabIdx !== 'undefined' && tabIdx !== null) {
    var tabPrefix = 'pdoc_' + infoId.replace(/[^a-zA-Z0-9]/g,'_');
    setTimeout(function(){
      var btns = document.querySelectorAll('.prod-doc-tab-btn[data-pdoc-tab="' + tabPrefix + '"]');
      if (btns.length > tabIdx) btns[tabIdx].click();
    }, 50);
    // scroll detail panel to top
    panel.scrollTop = 0;
  }
}

// ── Design file modal ──
function _showDesignFileModal(infoId) {
  // Remove any existing modal
  var existing = document.querySelector('.pi-modal-overlay');
  if (existing) existing.remove();

  var overlay = document.createElement('div');
  overlay.className = 'pi-modal-overlay';
  overlay.onclick = function(e){ if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = '<div class="pi-modal">' +
    '<h4>添加设计文件项</h4>' +
    '<p class="pi-modal-sub">为「' + (D.productInfos.find(function(x){ return x.id===infoId; })||{}).projectName || '' + '」添加设计文件</p>' +
    '<div class="pi-modal-row"><input id="piDfModule" placeholder="模块名称，如：包装、宣发、UI..."></div>' +
    '<div class="pi-modal-row"><input id="piDfItem" placeholder="文档项名称，如：包材设计生产文档..."></div>' +
    '<div class="pi-modal-actions">' +
      '<button class="pi-modal-cancel" onclick="this.closest(\'.pi-modal-overlay\').remove()">取消</button>' +
      '<button class="pi-modal-confirm" onclick="_confirmDesignFile(\''+infoId+'\')">✓ 添加</button>' +
    '</div>' +
  '</div>';
  document.body.appendChild(overlay);
  setTimeout(function(){ document.getElementById('piDfModule').focus(); }, 100);
}

function _confirmDesignFile(infoId) {
  var mod = (document.getElementById('piDfModule').value || '').trim();
  var item = (document.getElementById('piDfItem').value || '').trim();
  if (!mod) { toast('请输入模块名称'); return; }
  if (!item) { toast('请输入文档项名称'); return; }
  var info = D.productInfos.find(function(x){ return x.id === infoId; });
  if (!info) return;
  if (!info.designFiles) info.designFiles = [];
  info.designFiles.push({ module: mod, item: item, link: '' });
  saveData();
  document.querySelector('.pi-modal-overlay').remove();
  _rerenderDetailOnly(infoId, 3);
  toast('已添加设计文件项');
}

// Re-bind product line filter
document.getElementById('prodLineFilter').addEventListener('change', renderProductPage);

// ==============================
// INIT
// ==============================
function initApp() {
  renderAnnual();
  renderTemplates();
  renderHRStatus();
  renderUnifiedProjectView();
  renderOverview();
  renderProductPage();
}

window.initApp = initApp;
