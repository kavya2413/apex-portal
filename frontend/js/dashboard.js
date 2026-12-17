if (!Auth.require()) throw new Error('not logged in');

const user = Auth.user;
const isAdmin = user.role === 'admin';
const $ = (id) => document.getElementById(id);

$('chipUser').innerHTML = `Login: <b>${esc(user.username)}</b>`;
$('chipDept').innerHTML = `Department: <b>${esc(user.department)}</b>`;
if (isAdmin) $('chipUser').classList.add('admin');

$('btnLogout').onclick = () => { Auth.clear(); location.replace('index.html'); };

// ---------------------------------------------------------------
//  Change own password
// ---------------------------------------------------------------
$('btnPw').onclick = async () => {
  const v = await askForm({
    title: 'Change password',
    submitText: 'Change',
    fields: [
      { name: 'oldPassword', label: 'Current password', type: 'password', required: true },
      { name: 'newPassword', label: 'New password (min 6)', type: 'password', required: true },
    ],
  });
  if (!v) return;
  try {
    await api('/change-password', { method: 'POST', body: v });
    toast('Password changed.', 'success');
  } catch (err) { toast(err.message, 'error'); }
};

// ---------------------------------------------------------------
//  Upload
// ---------------------------------------------------------------
let chosenFile = null;
const fileInput = $('fileInput');

function pickFile(f) {
  if (f && !/\.docx$/i.test(f.name)) {
    toast('Only Word .docx files are allowed.', 'error');
    return;
  }
  chosenFile = f || null;
  $('picked').textContent = f ? `${f.name} (${(f.size / 1024).toFixed(0)} KB)` : 'No file chosen';
  $('btnUpload').disabled = !f;
}
fileInput.onchange = () => pickFile(fileInput.files[0]);

const drop = $('drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => pickFile(e.dataTransfer.files[0]));

$('btnUpload').onclick = async () => {
  if (!chosenFile) return;
  const fd = new FormData();
  fd.append('file', chosenFile);
  if (isAdmin) {
    if (!$('uploadDept').value) return toast('Choose a department for this document.', 'error');
    fd.append('department_id', $('uploadDept').value);
  }
  const btn = $('btnUpload');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Uploading...';
  try {
    const res = await api('/documents/upload', { method: 'POST', form: fd });
    toast('Uploaded. Opening editor...', 'success');
    fileInput.value = ''; pickFile(null);
    await loadDocs();
    openEditor(res.id);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.innerHTML = 'Upload'; btn.disabled = !chosenFile;
  }
};

// ---------------------------------------------------------------
//  Document list
// ---------------------------------------------------------------
async function loadDocs() {
  const docs = await api('/documents');
  $('docHint').textContent = isAdmin ? 'You can see documents from all departments.' : `Showing documents of ${user.department}.`;
  $('docEmpty').hidden = docs.length > 0;
  $('docRows').innerHTML = docs.map((d) => `
    <tr>
      <td><b>${esc(d.title)}</b></td>
      <td><span class="tag">${esc(d.department)}</span></td>
      <td>${esc(d.uploaded_by_name || '-')}</td>
      <td>${esc(fmtDate(d.updated_at))}</td>
      <td><div class="actions">
        <button class="btn small" data-edit="${d.id}">Edit</button>
        <button class="btn ghost small" data-dl="${d.id}" data-name="${esc(d.title)}">Download</button>
        <button class="btn ghost small" data-orig="${d.id}" data-name="${esc(d.original_filename)}">Original</button>
        <button class="btn danger small" data-del="${d.id}" data-name="${esc(d.title)}">Delete</button>
      </div></td>
    </tr>`).join('');
}

$('docRows').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  try {
    if (b.dataset.edit) openEditor(b.dataset.edit);
    else if (b.dataset.dl) await downloadFile(`/documents/${b.dataset.dl}/download`, b.dataset.name + '.docx');
    else if (b.dataset.orig) await downloadFile(`/documents/${b.dataset.orig}/original`, b.dataset.name);
    else if (b.dataset.del) {
      if (!confirm(`Delete "${b.dataset.name}"? This cannot be undone.`)) return;
      await api(`/documents/${b.dataset.del}`, { method: 'DELETE' });
      toast('Document deleted.', 'success');
      loadDocs();
    }
  } catch (err) { toast(err.message, 'error'); }
});

// ---------------------------------------------------------------
//  Editor
// ---------------------------------------------------------------
let currentId = null;
let dirty = false;
const paper = $('paper');

function setDirty(v) {
  dirty = v;
  $('edStatus').textContent = v ? 'Unsaved changes' : 'Saved';
  $('edStatus').classList.toggle('dirty', v);
}

async function openEditor(id) {
  try {
    const doc = await api(`/documents/${id}`);
    currentId = doc.id;
    $('edTitle').value = doc.title;
    paper.innerHTML = doc.html;
    setDirty(false);
    $('editor').classList.add('open');
    document.body.style.overflow = 'hidden';
    paper.focus();
  } catch (err) { toast(err.message, 'error'); }
}

async function saveDoc() {
  if (!currentId) return false;
  const btn = $('edSave');
  btn.disabled = true;
  try {
    await api(`/documents/${currentId}`, { method: 'PUT', body: { html: paper.innerHTML, title: $('edTitle').value } });
    setDirty(false);
    toast('Saved.', 'success');
    loadDocs();
    return true;
  } catch (err) {
    toast(err.message, 'error');
    return false;
  } finally { btn.disabled = false; }
}

function closeEditor() {
  if (dirty && !confirm('You have unsaved changes. Close without saving?')) return;
  $('editor').classList.remove('open');
  document.body.style.overflow = '';
  currentId = null; paper.innerHTML = '';
}

paper.addEventListener('input', () => setDirty(true));
$('edTitle').addEventListener('input', () => setDirty(true));
$('edSave').onclick = saveDoc;
$('edClose').onclick = closeEditor;
$('edDownload').onclick = async () => {
  if (dirty && !(await saveDoc())) return; // download what is on screen
  try { await downloadFile(`/documents/${currentId}/download`, 'document.docx'); } catch (err) { toast(err.message, 'error'); }
};

// toolbar
$('toolbar').addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault(); // keep the text selection
});
$('toolbar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  paper.focus();
  if (b.dataset.cmd) document.execCommand(b.dataset.cmd, false, null);
  else if (b.dataset.act === 'table') {
    const rows = parseInt(prompt('Number of rows?', '3'), 10);
    const cols = parseInt(prompt('Number of columns?', '3'), 10);
    if (rows > 0 && cols > 0 && rows <= 50 && cols <= 12) {
      const cell = '<td><br></td>';
      document.execCommand('insertHTML', false,
        `<table>${('<tr>' + cell.repeat(cols) + '</tr>').repeat(rows)}</table><p><br></p>`);
    }
  } else if (b.dataset.act === 'link') {
    const url = prompt('Link address (https://...)');
    if (url && /^(https?:\/\/|mailto:)/i.test(url)) document.execCommand('createLink', false, url);
    else if (url) toast('Link must start with http://, https:// or mailto:', 'error');
  }
  setDirty(true);
});
document.querySelector('[data-block]').addEventListener('change', (e) => {
  paper.focus();
  document.execCommand('formatBlock', false, e.target.value);
  setDirty(true);
});

// Ctrl+S saves, warn before leaving with unsaved edits
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && $('editor').classList.contains('open')) {
    e.preventDefault(); saveDoc();
  }
  if (e.key === 'Escape' && $('editor').classList.contains('open') && !document.querySelector('dialog[open]')) closeEditor();
});
addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------
//  Admin: users
// ---------------------------------------------------------------
async function loadDepartments() {
  const depts = await api('/departments');
  const opts = depts.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
  $('newUserDept').innerHTML = '<option value="">Select department</option>' + opts;
  $('uploadDept').innerHTML = '<option value="">Document department</option>' + opts;
}

async function loadUsers() {
  const users = await api('/admin/users');
  $('userRows').innerHTML = users.map((u) => `
    <tr>
      <td><b>${esc(u.username)}</b></td>
      <td>${u.role === 'admin' ? '<span class="chip admin">admin</span>' : 'user'}</td>
      <td>${esc(u.department || 'All')}</td>
      <td>${u.role === 'admin' ? '' : `<div class="actions">
        <button class="btn ghost small" data-setpw="${u.id}" data-name="${esc(u.username)}">Set password</button>
        <button class="btn danger small" data-deluser="${u.id}" data-name="${esc(u.username)}">Delete</button>
      </div>`}</td>
    </tr>`).join('');
}

if (isAdmin) {
  $('adminPanel').hidden = false;
  $('uploadDept').hidden = false;

  $('userForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const r = await api('/admin/users', {
        method: 'POST',
        body: { username: f.username.value, department_id: f.department_id.value, password: f.password.value },
      });
      toast(`User created with the ${r.password_used} password.`, 'success');
      f.reset();
      loadUsers();
    } catch (err) { toast(err.message, 'error'); }
  });

  $('userRows').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.setpw) {
        const v = await askForm({
          title: `Set password for ${b.dataset.name}`,
          submitText: 'Set',
          fields: [{ name: 'password', label: 'New password (empty = default bel@123)', type: 'text' }],
        });
        if (!v) return;
        await api(`/admin/users/${b.dataset.setpw}/password`, { method: 'PUT', body: v });
        toast('Password updated.', 'success');
      } else if (b.dataset.deluser) {
        if (!confirm(`Delete user "${b.dataset.name}"?`)) return;
        await api(`/admin/users/${b.dataset.deluser}`, { method: 'DELETE' });
        toast('User deleted.', 'success');
        loadUsers();
      }
    } catch (err) { toast(err.message, 'error'); }
  });
}

// ---------------------------------------------------------------
(async () => {
  try {
    if (isAdmin) { await loadDepartments(); loadUsers(); }
    await loadDocs();
  } catch (err) { toast(err.message, 'error'); }
})();
