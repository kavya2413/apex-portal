// Already logged in? Skip the form.
if (Auth.token && Auth.user) location.replace('dashboard.html');

const form = document.getElementById('loginForm');
const errorBox = document.getElementById('error');
const submitBtn = document.getElementById('submit');
const deptSelect = document.getElementById('department');
const pw = document.getElementById('password');

document.getElementById('pwToggle').addEventListener('click', (e) => {
  const show = pw.type === 'password';
  pw.type = show ? 'text' : 'password';
  e.target.textContent = show ? 'Hide' : 'Show';
});

// Fill the department list from the database
(async () => {
  try {
    const depts = await api('/departments');
    deptSelect.innerHTML = '<option value="">Select department</option>' +
      depts.map((d) => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join('');
  } catch (err) {
    deptSelect.innerHTML = '<option value="">Cannot load departments</option>';
    showError('Cannot reach the server. Is the backend running?');
  }
})();

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove('shake');
  void errorBox.offsetWidth; // restart animation
  errorBox.classList.add('shake');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  errorBox.textContent = '';
  const data = {
    username: form.username.value.trim(),
    password: form.password.value,
    department: form.department.value,
  };
  if (!data.username || !data.password || !data.department) {
    return showError('Enter login name, password and choose a department.');
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner"></span> Checking...';
  try {
    const res = await api('/login', { method: 'POST', body: data });
    Auth.save(res.token, res.user);
    document.body.classList.add('leaving');
    setTimeout(() => location.replace('dashboard.html'), 380);
  } catch (err) {
    showError(err.message);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Login';
  }
});
