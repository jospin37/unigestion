const state = {
  students: [],
  currentStudent: null,
  activeId: null,
  activeTab: 'identite',
  view: 'dashboard',
  query: '',
  customPromotions: {},
  activePromotion: null,
  activeFiliere: null,
  dossierFilterFiliere: 'Toutes',
  dossierSortBy: 'nom',
  authenticated: false,
  user: null,
  users: [],
  settings: {},
  logs: []
};

function fmtDH(value) {
  return Number(value || 0).toLocaleString('fr-FR') + ' FCFA';
}

function createAvatar(student, size = 36) {
  if (student.photo) {
    return `<div class="s-av" style="width:${size}px;height:${size}px;border-radius:50%"><img src="${student.photo}" alt="${student.prenom} ${student.nom}" /></div>`;
  }
  return `<div class="s-av ${student.av || 'av-blue'}" style="width:${size}px;height:${size}px;font-size:${size / 2.5}px">${student.initiales}</div>`;
}

function updateLogCount() {
  const count = document.getElementById('logCount');
  if (count) {
    count.textContent = document.getElementById('appLogList')?.children.length.toString() || '0';
  }
}

function logMessage(level, message) {
  const now = new Date();
  const entry = {
    level,
    message,
    time: now.toISOString(),
    displayTime: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  };
  state.logs.unshift(entry);
  const logList = document.getElementById('appLogList');
  if (logList) {
    const entryEl = document.createElement('div');
    entryEl.className = 'log-entry';
    entryEl.innerHTML = `<span>[${entry.displayTime}]</span> ${message}`;
    logList.prepend(entryEl);
  }
  updateLogCount();
  console.log(`[${level.toUpperCase()}] ${message}`);
}

function loadSettings() {
  try {
    const payload = localStorage.getItem('unigestion-settings');
    if (!payload) return { theme: 'dark', defaultView: 'promotions' };
    return { theme: 'dark', defaultView: 'promotions', ...JSON.parse(payload) };
  } catch {
    return { theme: 'dark', defaultView: 'promotions' };
  }
}

function saveSettings() {
  localStorage.setItem('unigestion-settings', JSON.stringify(state.settings || {}));
  try { showToast('success', 'Paramètres enregistrés'); } catch (e) { console.warn(e); }
}

async function loadUsersFromBackend() {
  if (!window.api?.getUsers) return;
  try {
    const users = await window.api.getUsers();
    if (Array.isArray(users)) state.users = users;
    if (!state.users.length) {
      state.users = [
        { id: 1, username: 'superadmin', password: 'admin123', role: 'super_admin', displayName: 'Super Admin' }
      ];
      await saveUsersToBackend();
    }
  } catch (error) {
    console.warn('Unable to load users from backend', error);
    state.users = [];
  }
}

async function saveUsersToBackend() {
  if (!window.api?.saveUsers) return false;
  try {
    await window.api.saveUsers(state.users);
    try { showToast('success', 'Utilisateurs sauvegardés'); } catch (e) { console.warn(e); }
    return true;
  } catch (error) {
    console.warn('Unable to save users', error);
    try { showToast('error', 'Impossible de sauvegarder les utilisateurs'); } catch (e) { console.warn(e); }
    return false;
  }
}

async function exportBackupSql() {
  if (!window.api?.exportBackupSql) {
    showToast('error', 'Fonction de sauvegarde non disponible');
    return;
  }
  const result = await window.api.exportBackupSql();
  if (result?.success) {
    showToast('success', `Sauvegarde exportée : ${result.filePath}`);
    logMessage('info', `Sauvegarde SQL exportée vers ${result.filePath}`);
  } else if (!result?.canceled) {
    showToast('error', `Erreur export sauvegarde : ${result.error || 'Inconnue'}`);
    logMessage('error', `Erreur export sauvegarde : ${result.error || 'Inconnue'}`);
  }
}

async function importBackupSql() {
  if (!state.user || state.user.role !== 'super_admin') {
    showToast('error', 'Seul le Super Admin peut importer une sauvegarde');
    return;
  }
  const confirmed = await showConfirmModal('Importer une sauvegarde SQL va écraser les données locales. Continuer ?');
  if (!confirmed) {
    showToast('warn', 'Importation de sauvegarde annulée');
    return;
  }
  if (!window.api?.importBackupSql) {
    showToast('error', 'Fonction d’import de sauvegarde non disponible');
    return;
  }
  const result = await window.api.importBackupSql();
  if (result?.success) {
    showToast('success', `Sauvegarde importée : ${result.filePath}`);
    logMessage('info', `Sauvegarde SQL importée depuis ${result.filePath}`);
    await refreshStudents();
    await loadPromotionsFromBackend();
    await loadUsersFromBackend();
    renderMain();
  } else if (!result?.canceled) {
    showToast('error', `Erreur import sauvegarde : ${result.error || 'Inconnue'}`);
    logMessage('error', `Erreur import sauvegarde : ${result.error || 'Inconnue'}`);
  }
}

async function authenticateUser(username, password) {
  if (!window.api?.authenticateUser) {
    return state.users.find(u => u.username === username && u.password === password) || null;
  }
  return await window.api.authenticateUser(username, password);
}

function getUserRoleLabel(role) {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  return 'Utilisateur';
}

function getRolePermissionsHtml() {
  return `
    <div class="card" style="margin-bottom:16px;">
      <div class="ct">Permissions des rôles</div>
      <div class="permissions-list">
        <div><strong>Super Admin</strong> : Peut gérer les utilisateurs, importer/exporter les sauvegardes et modifier toutes les données.</div>
        <div><strong>Admin</strong> : Peut consulter et modifier les étudiants, promotions et dossiers, mais ne peut pas importer de sauvegarde ni gérer les utilisateurs.</div>
        <div><strong>Utilisateur</strong> : Accès en lecture/consultation avec modifications limitées selon l’application.</div>
      </div>
    </div>
  `;
}

function computePromotionFinances(promotion) {
  const students = Object.values(promotion.filieres || {}).flat();
  return students.reduce(
    (acc, s) => {
      acc.totalAnnuel += Number(s.finance?.totalAnnuel || 0);
      acc.totalPaye += Number(s.finance?.paye || 0);
      return acc;
    },
    { totalAnnuel: 0, totalPaye: 0 }
  );
}

function buildUserListHtml() {
  if (!state.user || state.user.role !== 'super_admin') {
    return `<div class="card"><div class="ct">Gestion des utilisateurs</div><p style="color:var(--text-secondary)">Accès réservé au Super Admin.</p></div>`;
  }
  const rows = state.users.map(user => `
    <tr data-user-id="${user.id}">
      <td>${user.username}</td>
      <td>${user.displayName || user.username}</td>
      <td>${getUserRoleLabel(user.role)}</td>
      <td>${user.id === state.user.id ? 'Vous' : `<button class="btn btn-secondary btn-sm edit-user" data-id="${user.id}">Modifier</button> <button class="btn btn-danger btn-sm delete-user" data-id="${user.id}">Supprimer</button>`}</td>
    </tr>
  `).join('');
  return `
    <div class="card" style="margin-bottom:16px;">
      <div class="ct">Utilisateurs</div>
      <div class="table-wrap"><table><thead><tr><th>Identifiant</th><th>Nom affiché</th><th>Rôle</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div style="margin-top:14px;text-align:right;"><button class="btn btn-primary" type="button" id="addUserButton">+ Ajouter un utilisateur</button></div>
    </div>
  `;
}

async function openUserForm(user = {}) {
  const isEditing = Boolean(user.id);
  const values = await showFormModal(isEditing ? 'Modifier l’utilisateur' : 'Ajouter un utilisateur', [
    { label: 'Nom d’utilisateur', name: 'username', value: user.username || '' },
    { label: 'Nom affiché', name: 'displayName', value: user.displayName || '' },
    { label: 'Mot de passe', name: 'password', type: 'password', value: '' },
    { label: 'Rôle', name: 'role', type: 'select', value: user.role || 'admin', options: [
      { value: 'super_admin', label: 'Super Admin' },
      { value: 'admin', label: 'Admin' },
      { value: 'user', label: 'Utilisateur' }
    ] }
  ], isEditing ? 'Mettre à jour' : 'Créer');
  if (!values) return;
  if (!values.username) {
    showToast('error', 'Le nom d’utilisateur est requis');
    return;
  }
  if (!isEditing && !values.password) {
    showToast('error', 'Le mot de passe est requis');
    return;
  }
  const existing = state.users.find(u => u.username === values.username && u.id !== user.id);
  if (existing) {
    showToast('error', 'Ce nom d’utilisateur existe déjà');
    return;
  }
  const updatedUser = {
    ...user,
    id: user.id || Date.now(),
    username: values.username,
    displayName: values.displayName || values.username,
    role: values.role
  };
  if (values.password) {
    updatedUser.password = values.password;
  } else {
    delete updatedUser.password;
  }
  const index = state.users.findIndex(u => u.id === updatedUser.id);
  if (index === -1) {
    state.users.push(updatedUser);
  } else {
    state.users[index] = updatedUser;
  }
  await saveUsersToBackend();
  await loadUsersFromBackend();
  renderMain();
  showToast('success', `Utilisateur ${isEditing ? 'mis à jour' : 'créé'} avec succès`);
}

async function deleteUser(userId) {
  const user = state.users.find(u => u.id === userId);
  if (!user) return;
  if (user.id === state.user?.id) {
    showToast('error', 'Impossible de supprimer votre propre compte');
    return;
  }
  const confirmed = await showConfirmModal(`Supprimer l’utilisateur ${user.username} ?`);
  if (!confirmed) return;
  state.users = state.users.filter(u => u.id !== userId);
  await saveUsersToBackend();
  await loadUsersFromBackend();
  renderMain();
  showToast('success', 'Utilisateur supprimé');
}

function applySettings() {
  document.body.classList.toggle('theme-light', state.settings.theme === 'light');
}

function parsePromotionYear(name) {
  const match = String(name || '').match(/(\d{4})/);
  return match ? Number(match[1]) : null;
}

function sortPromotionNames(names) {
  return [...names].sort((a, b) => {
    const yearA = parsePromotionYear(a);
    const yearB = parsePromotionYear(b);
    // sort by promotion start year newest first
    if (yearA !== null && yearB !== null) return yearB - yearA;
    if (yearA !== null && yearB === null) return -1;
    if (yearA === null && yearB !== null) return 1;
    return a.localeCompare(b, 'fr');
  });
}

function renderMainNav() {
  const nav = document.getElementById('mainNav');
  if (!nav) return;
  if (!state.authenticated) {
    nav.innerHTML = '';
    return;
  }

  nav.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
      <img src="./src/assets/logo.png" alt="IFIM Social Link" style="width:44px;height:44px;object-fit:contain;border-radius:8px;" />
      <div style="font-weight:800;font-size:16px;color:var(--text-primary);">IFIM Social Link</div>
    </div>
    <div class="main-nav-items">
      <button class="main-nav-item" id="main-nav-dashboard" type="button">Tableau de bord</button>
      <button class="main-nav-item" id="main-nav-promotions" type="button">Promotions</button>
      <button class="main-nav-item" id="main-nav-dossiers" type="button">État des dossiers</button>
      <button class="main-nav-item" id="main-nav-settings" type="button">Paramètres</button>
      <button class="main-nav-item" id="main-nav-audits" type="button">Audits</button>
      <button class="main-nav-item" id="main-nav-journal" type="button">Journal</button>
    </div>
    ${state.view === 'promotions' ? `<div class="main-nav-search"><input id="promotionSearchInput" type="text" placeholder="Rechercher un étudiant, une filière ou une promotion..." value="${state.query || ''}" /></div>` : ''}
    <div class="main-nav-actions">
      <div class="main-nav-user role-${state.user?.role || 'user'}">
        <span>${state.user?.displayName || state.user?.username || 'Utilisateur'}</span>
        <small>${getUserRoleLabel(state.user?.role)}</small>
      </div>
      <button class="main-nav-item main-nav-logout" id="main-nav-logout" type="button">Déconnexion</button>
    </div>
  `;

  ['dashboard', 'promotions', 'dossiers', 'settings', 'audits', 'journal'].forEach(view => {
    document.getElementById(`main-nav-${view}`)?.addEventListener('click', () => {
      setActiveNav(view);
      renderMain();
    });
  });
  document.getElementById('main-nav-logout')?.addEventListener('click', () => logout());
  setActiveNav(state.view);
  bindSearch();
}

function logout() {
  state.authenticated = false;
  state.user = null;
  state.activeId = null;
  state.currentStudent = null;
  state.activePromotion = null;
  state.activeFiliere = null;
  state.query = '';
  state.view = 'login';
  renderMain();
}

function getPromotionHeader(title, subtitle = '') {
  return `
    <div class="top-bar">
      <div class="breadcrumb">${title}</div>
      <div style="font-size:13px;color:var(--text-secondary);">${subtitle}</div>
    </div>
  `;
}

function clearAuditLogs() {
  state.logs = [];
  const logList = document.getElementById('appLogList');
  if (logList) logList.innerHTML = '';
  updateLogCount();
}

// DEPRECATED - old version replaced
function printStudentOld(s) {
  try {
    const win = window.open('', '_blank', 'toolbar=0,location=0,menubar=0');
    if (!win) {
      showToast('error', 'Impossible d’ouvrir la fenêtre d’impression');
      return;
    }
    const html = `
      <html><head><meta charset="utf-8"><title>Fiche ${s.prenom} ${s.nom}</title>
      <style>
        body{font-family:Inter,Segoe UI,Arial;margin:24px;color:#0f172a}
        h1{font-size:20px;margin-bottom:8px}
        .section{margin-top:12px}
        .label{font-weight:700;margin-right:6px}
        table{width:100%;border-collapse:collapse}
        td{padding:6px 4px;border-bottom:1px solid #eee}
      </style>
      </head><body>
        <h1>Fiche étudiant — ${s.prenom} ${s.nom}</h1>
        <div class="section"><strong>Identité</strong><div><span class="label">Matricule:</span>${s.matricule || String(s.id).padStart(5,'0')}</div><div><span class="label">Né(e):</span> ${s.lieuNaissance || '-'} • ${s.dateNaissance || '-'}</div><div><span class="label">Filière:</span> ${s.filiere || '-'}</div><div><span class="label">Promotion:</span> ${makePromotionName(s)||'-'}</div></div>
        <div class="section"><strong>Finances</strong><table><tbody><tr><td>Frais annuels</td><td style="text-align:right">${fmtDH(s.finance?.totalAnnuel||0)}</td></tr><tr><td>Payé</td><td style="text-align:right">${fmtDH(s.finance?.paye||0)}</td></tr><tr><td>Solde</td><td style="text-align:right">${fmtDH((s.finance?.totalAnnuel||0)-(s.finance?.paye||0))}</td></tr></tbody></table></div>
        <div class="section"><strong>Parcours</strong><div>${(s.parcours||[]).map(p=>`<div>${p}</div>`).join('')||'<div>-</div>'}</div></div>
        <div class="section" style="margin-top:24px;color:#6b7280;font-size:12px">Imprimé le ${new Date().toLocaleString('fr-FR')}</div>
      </body></html>
    `;
    win.document.write(html);
    win.document.close();
    // Wait for resources then call print
    setTimeout(() => {
      win.focus();
      win.print();
      // Keep window open so user can save as PDF or close manually
    }, 350);
  } catch (err) {
    console.error('Print error', err);
    showToast('error', 'Erreur lors de l’impression');
  }
}

// High-quality A4 print document for student records
function printStudent(s) {
  const win = window.open('', '_blank', 'toolbar=0,location=0,menubar=0');
  if (!win) {
    showToast('error', 'Impossible d\'ouvrir la fenêtre d\'impression');
    return;
  }
  const solde = (s.finance?.totalAnnuel || 0) - (s.finance?.paye || 0);
  const photoHtml = s.photo ? `<img src="${s.photo}" alt="Photo" style="width:120px;height:140px;object-fit:cover;border-radius:6px;"/>` : `<div style="width:120px;height:140px;background:#f3f4f6;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:12px">Pas de photo</div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Dossier étudiant - ${s.prenom || ''} ${s.nom || ''}</title><style>@page{size:A4;margin:18mm}body{font-family:Inter,Segoe UI,Arial;margin:0;color:#0f172a} .container{padding:18mm} .title{text-align:center;font-weight:800;color:#0b5e3a;margin-bottom:14px;font-size:20px} .header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px} .info-left{flex:1} .info-row{display:flex;gap:12px;align-items:center;margin-bottom:6px} .label{font-weight:700;color:#0b5e3a;width:120px} .val{font-weight:600} .two-col{display:grid;grid-template-columns:1fr 1fr;gap:10px} .section{border-radius:8px;padding:12px;background:#f8faf8;margin-bottom:10px} .section h3{margin:0 0 8px 0;color:#0b5e3a} .budget-table{width:100%;border-collapse:collapse;margin-top:6px} .budget-table td{padding:8px;border:1px solid #e6eef0} .observ{min-height:90px;border-radius:6px;padding:8px;background:#ffffff;border:1px solid #e6eef0} .meta-top{font-size:12px;color:#475569} </style></head><body><div class="container"><div class="title">DOSSIER DE SUIVI SOCIAL ÉTUDIANT</div><div class="header"><div class="info-left"><div class="info-row"><div class="label">N° Étudiant:</div><div class="val">${String(s.id || '')}</div></div><div class="info-row"><div class="label">Nom:</div><div class="val">${s.nom || ''}</div></div><div class="info-row"><div class="label">Prénom:</div><div class="val">${s.prenom || ''}</div></div><div class="info-row"><div class="label">Filière:</div><div class="val">${s.filiere || ''}</div></div><div class="info-row"><div class="label">Promotion:</div><div class="val">${makePromotionName(s) || ''}</div></div><div class="info-row"><div class="label">Téléphone:</div><div class="val">${s.tel || ''}</div></div><div class="info-row"><div class="label">Statut:</div><div class="val">${s.statut || ''}${s.boursier? ' • Boursier':''}${s.redoublant? ' • Redoublant':''}${s.transfert? ' • Transfert':''}${s.abandon? ' • Abandon':''}</div></div></div><div style="width:140px">${photoHtml}</div></div><div class="two-col"><div class="section"><h3>1. Identité et situation familiale</h3><div><strong>Contact d'urgence:</strong><div>${s.urgence?.nom || '-'} • ${s.urgence?.tel || '-'}</div><div style="height:6px"></div><strong>Parents:</strong><div>Père: ${s.pere?.nom || '-'} • ${s.pere?.tel || '-'}</div><div>Mère: ${s.mere?.nom || '-'} • ${s.mere?.tel || '-'}</div></div></div><div class="section"><h3>2. Situation universitaire et logement</h3><div><div><strong>Année entrée:</strong> ${s.anneeEntree || '-'}</div><div><strong>Niveau:</strong> ${s.niveau || '-'}</div><div><strong>Logement:</strong> ${s.logement || '-'}</div></div></div></div><div class="section" style="margin-top:10px"><h3>3. Budget et situation financière</h3><table class="budget-table"><tr><td>Bourse</td><td>${s.boursier? (s.typeBourse || 'Oui') : 'Non'}</td></tr><tr><td>Frais annuels</td><td>${fmtDH(s.finance?.totalAnnuel || 0)}</td></tr><tr><td>Montant payé</td><td>${fmtDH(s.finance?.paye || 0)}</td></tr><tr><td><strong>Solde</strong></td><td><strong>${fmtDH(solde)}</strong></td></tr></table></div><div class="section"><h3>4. Observations et parcours social</h3><div class="observ">${(s.parcours || []).map(p=>`<div>${p.annee || ''} ${p.titre || ''} ${p.desc || ''}</div>`).join('') || ''}</div></div><div style="margin-top:18px;font-size:11px;color:#6b7280">Généré le ${new Date().toLocaleDateString('fr-FR')} — UniGestion</div></div></body></html>`;
  win.document.write(html);
  win.document.close();
  setTimeout(() => { win.focus(); win.print(); }, 400);
}

function showToast(type, message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const item = document.createElement('div');
  item.className = `toast-item ${type}`;
  item.textContent = message;
  container.appendChild(item);
  setTimeout(() => item.remove(), 3600);
}

function setActiveNav(view) {
  state.view = view;
  if (view !== 'promotions' && state.query) {
    state.query = '';
  }
  document.getElementById('nav-dashboard')?.classList.toggle('active', view === 'dashboard');
  document.getElementById('nav-promotions')?.classList.toggle('active', view === 'promotions');
  document.getElementById('nav-dossiers')?.classList.toggle('active', view === 'dossiers');
  document.getElementById('nav-settings')?.classList.toggle('active', view === 'settings');
  document.getElementById('nav-audits')?.classList.toggle('active', view === 'audits');
  document.getElementById('nav-journal')?.classList.toggle('active', view === 'journal');
  ['dashboard', 'promotions', 'dossiers', 'settings', 'audits', 'journal'].forEach(viewId => {
    document.getElementById(`main-nav-${viewId}`)?.classList.toggle('active', view === viewId);
  });
}

function makePromotionName(student) {
  if (student.promotion) return student.promotion;
  const year = Number(student.anneeEntree);
  if (year && year > 1800) return `Promotion ${year}-${year + 1}`;
  return null;
}

function computePromotions() {
  const map = {};
  state.students.forEach(s => {
    const pn = makePromotionName(s);
    if (!pn) return; // ignore students without a promotion label
    if (!map[pn]) map[pn] = { filieres: {} };
    const filiere = s.filiere || 'Non renseigné';
    if (!map[pn].filieres[filiere]) map[pn].filieres[filiere] = [];
    map[pn].filieres[filiere].push(s);
  });
  Object.entries(state.customPromotions || {}).forEach(([pn, payload]) => {
    if (!map[pn]) map[pn] = { filieres: {} };
    Object.keys(payload.filieres || {}).forEach(filiere => {
      if (!map[pn].filieres[filiere]) map[pn].filieres[filiere] = [];
    });
  });
  return map;
}

function getDefaultStudentValues() {
  const student = {};
  if (state.activeFiliere) student.filiere = state.activeFiliere;
  if (state.activePromotion) {
    student.promotion = state.activePromotion;
    const year = parsePromotionYear(state.activePromotion);
    if (year) student.anneeEntree = year;
  }
  return student;
}

function renderPromotionsList() {
  const container = document.getElementById('promotionsList');
  if (!container) return;
  const map = computePromotions();
  const keys = sortPromotionNames(Object.keys(map));
  container.innerHTML = keys.map(pn => {
    const filieres = Object.keys(map[pn].filieres).sort().map(f => {
      const activeFilClass = state.activePromotion === pn && state.activeFiliere === f ? ' active' : '';
      return `<div class="nav-item${activeFilClass}" style="margin:4px 0; padding:10px 12px; display:flex;justify-content:space-between;align-items:center;font-size:13px;" data-promotion="${pn}" data-filiere="${f}"><span>${f} (${map[pn].filieres[f].length})</span><div style="display:flex;gap:6px"><button class="btn" type="button" style="padding:4px 8px;font-size:11px" data-action="open-filiere">Voir</button><button class="btn btn-icon" type="button" aria-label="Supprimer la filière" style="padding:6px 10px;font-size:14px;min-width:38px;" data-action="delete-filiere" data-promotion="${pn}" data-filiere="${f}">✕</button></div></div>`;
    }).join('');
    return `<div style="margin-bottom:12px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><button class="btn" type="button" style="background:transparent;border:0;color:inherit;text-align:left;font-weight:700;font-size:13px;padding:0;" data-action="select-promotion" data-promotion="${pn}">${pn}</button><div style="display:flex;gap:6px"><button class="btn btn-danger" type="button" data-action="delete-promotion" data-promotion="${pn}">Supprimer</button><button class="btn" type="button" style="padding:4px 8px;font-size:11px;" data-action="add-filiere" data-promotion="${pn}">+ Filière</button></div></div><div style="padding-left:10px;">${filieres}</div></div>`;
  }).join('');
  container.querySelectorAll('[data-action="select-promotion"]').forEach(el => {
    el.addEventListener('click', () => {
      const pn = el.getAttribute('data-promotion');
      selectPromotion(pn);
    });
  });
  container.querySelectorAll('[data-action="open-filiere"]').forEach(el => {
    el.addEventListener('click', event => {
      event.stopPropagation();
      const parent = event.currentTarget.closest('[data-filiere]');
      const pn = parent?.getAttribute('data-promotion');
      const filiere = parent?.getAttribute('data-filiere');
      if (pn && filiere) selectFiliere(pn, filiere);
    });
  });
  container.querySelectorAll('[data-action="delete-promotion"]').forEach(el => {
    el.addEventListener('click', async event => {
      event.stopPropagation();
      const pn = el.getAttribute('data-promotion');
      if (pn) await deletePromotion(pn);
    });
  });
  container.querySelectorAll('[data-action="delete-filiere"]').forEach(el => {
    el.addEventListener('click', async event => {
      event.stopPropagation();
      const pn = el.getAttribute('data-promotion');
      const filiere = el.getAttribute('data-filiere');
      if (pn && filiere) await deleteFiliere(pn, filiere);
    });
  });
  container.querySelectorAll('[data-action="add-filiere"]').forEach(el => {
    el.addEventListener('click', event => {
      event.stopPropagation();
      const pn = el.getAttribute('data-promotion');
      if (pn) addFiliere(pn);
    });
  });
}

// If the app has no sidebar promotions list (we moved promotions to mainPanel),
// this helper will render the promotions view into the main panel when appropriate.
function renderPromotionsView() {
  const promos = computePromotions();
  const promotionKeys = sortPromotionNames(Object.keys(promos));
  const html = `
    ${getPromotionHeader('Promotions', 'Explorez vos promotions et filières')}
    <div style="padding:18px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <h2 style="margin:0;font-size:18px;font-weight:600">Promotions</h2>
        <button class="btn btn-primary" type="button" id="addPromotionButton_main" style="display:flex;align-items:center;gap:6px">
          <i class="ti ti-plus" aria-hidden="true"></i> Ajouter une promotion
        </button>
      </div>
      <div class="promo-container">
        ${promotionKeys.length===0?'<p style="color:var(--text-secondary);grid-column:1/-1">Aucune promotion créée</p>':promotionKeys.map(pn=>{
          const p = promos[pn];
          const totalEtudiants = Object.values(p.filieres||{}).reduce((a,b)=>a+b.length,0);
          const finance = computePromotionFinances(p);
          const solde = finance.totalAnnuel - finance.totalPaye;
          return `
            <div class="promo-card" style="cursor:pointer" data-promotion="${pn}">
              <div style="font-weight:700;margin-bottom:6px">${pn}</div>
              <div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">${totalEtudiants} étudiant${totalEtudiants>1?'s':''}</div>
              <div style="display:grid;gap:6px;font-size:12px;color:var(--text-secondary);">
                <div>Total annuel: ${fmtDH(finance.totalAnnuel)}</div>
                <div>Montant payé: ${fmtDH(finance.totalPaye)}</div>
                <div>Solde: ${fmtDH(solde)}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  document.getElementById('mainPanel').innerHTML = html;
  bindSearch();
  document.getElementById('addPromotionButton_main')?.addEventListener('click', () => addPromotion());
  document.querySelectorAll('.promo-card').forEach(el => el.addEventListener('click', () => {
    const pn = el.getAttribute('data-promotion');
    if (pn) selectPromotion(pn);
  }));
}

function renderFiliereView() {
  const promos = computePromotions();
  const promo = promos[state.activePromotion] || { filieres: {} };
  const filieres = Object.entries(promo.filieres || {});
  const html = `
    ${getPromotionHeader('Promotions / Filières', 'Sélectionnez une filière ou modifiez la promotion')}
    <div style="padding:18px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px">
        <span onclick="renderPromotionsView()" style="cursor:pointer;color:#185FA5;font-weight:500">Promotions</span>
        <i class="ti ti-chevron-right" style="font-size:14px;color:var(--text-secondary)" aria-hidden="true"></i>
        <span style="color:var(--text-primary);font-weight:600">${state.activePromotion}</span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <h2 style="margin:0;font-size:18px;font-weight:600">Filières</h2>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-danger" type="button" id="deletePromotionButton" style="padding:10px 14px;font-size:13px">Supprimer la promotion</button>
          <button class="btn btn-primary" type="button" id="addFiliereButton_main" style="display:flex;align-items:center;gap:6px">+ Ajouter une filière</button>
        </div>
      </div>
      <div class="filieres-container">
        ${filieres.length===0?'<p style="color:var(--text-secondary);grid-column:1/-1">Aucune filière dans cette promotion</p>':filieres.map(([fn,etudiants])=>`
          <div class="filiere-card" style="cursor:pointer;position:relative;padding:16px;min-height:110px;" data-filiere="${fn}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
              <div>
                <div style="font-weight:600">📖 ${fn}</div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:6px">${etudiants.length} étudiant${etudiants.length>1?'s':''}</div>
              </div>
              <button class="btn btn-icon" type="button" data-delete-filiere="${fn}" data-promotion="${state.activePromotion}" style="font-size:16px;line-height:1;min-width:38px;min-height:38px;">✕</button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  document.getElementById('mainPanel').innerHTML = html;
  bindSearch();
  document.getElementById('addFiliereButton_main')?.addEventListener('click', () => addFiliere(state.activePromotion));
  document.getElementById('deletePromotionButton')?.addEventListener('click', async () => {
    if (state.activePromotion) await deletePromotion(state.activePromotion);
  });
  document.querySelectorAll('.filiere-card').forEach(el => el.addEventListener('click', () => {
    const f = el.getAttribute('data-filiere');
    if (f) selectFiliere(state.activePromotion, f);
  }));
  document.querySelectorAll('[data-delete-filiere]').forEach(el => {
    el.addEventListener('click', async event => {
      event.stopPropagation();
      const pn = el.getAttribute('data-promotion');
      const filiere = el.getAttribute('data-delete-filiere');
      if (pn && filiere) await deleteFiliere(pn, filiere);
    });
  });
}

function renderStudentsView() {
  const promos = computePromotions();
  const promo = promos[state.activePromotion] || { filieres: {} };
  const etudiants = (promo.filieres[state.activeFiliere] || []);
  const html = `
    ${getPromotionHeader('Promotions / Étudiants', 'Sélectionnez un étudiant pour accéder au dossier complet')}
    <div style="padding:18px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:12px">
        <span onclick="renderPromotionsView()" style="cursor:pointer;color:#185FA5;font-weight:500">Promotions</span>
        <i class="ti ti-chevron-right" style="font-size:14px;color:var(--text-secondary)" aria-hidden="true"></i>
        <span onclick="renderFiliereView()" style="cursor:pointer;color:#185FA5;font-weight:500">${state.activePromotion}</span>
        <i class="ti ti-chevron-right" style="font-size:14px;color:var(--text-secondary)" aria-hidden="true"></i>
        <span style="color:var(--text-primary);font-weight:600">${state.activeFiliere}</span>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
        <h2 style="margin:0;font-size:18px;font-weight:600">Étudiants (${etudiants.length})</h2>
        <button class="btn btn-primary" type="button" id="addStudentButton_main" style="display:flex;align-items:center;gap:6px">+ Ajouter un étudiant</button>
      </div>
      <div class="students-grid">
        ${etudiants.length===0?'<p style="color:var(--text-secondary);grid-column:1/-1">Aucun étudiant dans cette filière</p>':etudiants.map(s=>{
          const statusColor=s.statut==='En cours'?'active':s.statut==='Diplômée'||s.statut==='Diplômé'?'ended':'pending';
          return `
            <div class="student-card" style="cursor:pointer" data-id="${s.id}">
              ${createAvatar(s,60)}
              <div style="font-weight:600;margin-top:8px">${s.prenom} ${s.nom}</div>
              <div style="font-size:12px;color:var(--text-secondary)">${s.niveau}</div>
              <div class="student-card-status ${statusColor}" style="margin-top:8px">${s.statut}</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  document.getElementById('mainPanel').innerHTML = html;
  bindSearch();
  document.getElementById('addStudentButton_main')?.addEventListener('click', () => openStudentForm());
  document.querySelectorAll('.student-card').forEach(el => el.addEventListener('click', async () => {
    const id = Number(el.getAttribute('data-id'));
    if (id) await selectStudent(id);
  }));
}

async function loadPromotionsFromBackend() {
  if (!window.api?.getPromotions) return;
  try {
    const promotions = await window.api.getPromotions();
    if (promotions && typeof promotions === 'object') state.customPromotions = promotions;
  } catch (error) {
    console.warn('Unable to load promotions from backend', error);
  }
}

async function savePromotionsToBackend() {
  if (!window.api?.savePromotions) return false;
  try {
    await window.api.savePromotions(state.customPromotions);
    return true;
  } catch (error) {
    console.warn('Unable to save promotions', error);
    return false;
  }
}

async function selectPromotion(pn) {
  state.activePromotion = pn;
  state.activeFiliere = null;
  state.view = 'promotions';
  await refreshStudents();
  renderFiliereView();
}

async function selectFiliere(pn, filiere) {
  state.activePromotion = pn;
  state.activeFiliere = filiere;
  state.view = 'promotions';
  await refreshStudents();
  renderStudentsView();
}

function showPromptModal(title, placeholder = '', defaultValue = '') {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <div><div style="font-size:11px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.12em;margin-bottom:6px">${title}</div></div>
          <button class="modal-close" type="button" id="promptClose">✕</button>
        </div>
        <div class="field-group"><label>Valeur</label><input id="promptInput" type="text" placeholder="${placeholder}" value="${defaultValue}" /></div>
        <div class="modal-actions"><button class="btn" type="button" id="promptCancel">Annuler</button><button class="btn btn-primary" type="button" id="promptOk">OK</button></div>
      </div>
    `;
    document.body.appendChild(overlay);
    const input = overlay.querySelector('#promptInput');
    const cleanup = value => {
      overlay.remove();
      logMessage('info', `${title} ${value ? `: ${value}` : 'annulé'}`);
      resolve(value);
    };
    overlay.querySelector('#promptOk').addEventListener('click', () => cleanup(input.value.trim() || null));
    overlay.querySelector('#promptCancel').addEventListener('click', () => cleanup(null));
    overlay.querySelector('#promptClose').addEventListener('click', () => cleanup(null));
    input.focus();
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault(); cleanup(input.value.trim() || null);
      }
      if (event.key === 'Escape') {
        event.preventDefault(); cleanup(null);
      }
    });
  });
}

function showConfirmModal(message) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <div><div style="font-size:11px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.12em;margin-bottom:6px">Confirmation</div><h2 style="margin:0;font-size:18px">${message}</h2></div>
          <button class="modal-close" type="button" id="confirmClose">✕</button>
        </div>
        <div class="modal-actions"><button class="btn" type="button" id="confirmCancel">Non</button><button class="btn btn-primary" type="button" id="confirmOk">Oui</button></div>
      </div>
    `;
    document.body.appendChild(overlay);
    const cleanup = value => {
      overlay.remove();
      logMessage('info', `Confirmation ${message} — ${value ? 'confirmée' : 'annulée'}`);
      resolve(value);
    };
    overlay.querySelector('#confirmOk').addEventListener('click', () => cleanup(true));
    overlay.querySelector('#confirmCancel').addEventListener('click', () => cleanup(false));
    overlay.querySelector('#confirmClose').addEventListener('click', () => cleanup(false));
  });
}

function showFormModal(title, fields, submitLabel = 'Enregistrer') {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay active';
    const fieldsHtml = fields.map(field => {
      const value = field.value || '';
      if (field.type === 'select') {
        const options = (field.options || []).map(opt => `<option value="${opt.value}"${opt.value === value ? ' selected' : ''}>${opt.label}</option>`).join('');
        return `<div class="field-group"><label>${field.label}</label><select name="${field.name}">${options}</select></div>`;
      }
      if (field.type === 'textarea') {
        return `<div class="field-group"><label>${field.label}</label><textarea name="${field.name}">${value}</textarea></div>`;
      }
      return `<div class="field-group"><label>${field.label}</label><input type="${field.type || 'text'}" name="${field.name}" value="${value}" /></div>`;
    }).join('');

    overlay.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <div><div style="font-size:11px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.12em;margin-bottom:6px">${title}</div></div>
          <button class="modal-close" type="button" id="formModalClose">✕</button>
        </div>
        <div class="modal-body">${fieldsHtml}</div>
        <div class="modal-actions">
          <button class="btn" type="button" id="formModalCancel">Annuler</button>
          <button class="btn btn-primary" type="button" id="formModalSubmit">${submitLabel}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const cleanup = value => { overlay.remove(); resolve(value); };
    overlay.querySelector('#formModalClose')?.addEventListener('click', () => cleanup(null));
    overlay.querySelector('#formModalCancel')?.addEventListener('click', () => cleanup(null));
    overlay.querySelector('#formModalSubmit')?.addEventListener('click', () => {
      const result = {};
      fields.forEach(field => {
        const input = overlay.querySelector(`[name="${field.name}"]`);
        if (!input) return;
        if (field.type === 'checkbox') {
          result[field.name] = input.checked;
        } else {
          result[field.name] = input.value;
        }
      });
      cleanup(result);
    });
  });
}

async function openStudentQuickEdit(student) {
  const values = await showFormModal('Modifier les informations de l’étudiant', [
    { label: 'Prénom', name: 'prenom', value: student.prenom || '' },
    { label: 'Nom', name: 'nom', value: student.nom || '' },
    { label: 'Filière', name: 'filiere', value: student.filiere || '' },
    { label: 'Niveau', name: 'niveau', value: student.niveau || '' },
    { label: 'Statut', name: 'statut', type: 'select', value: student.statut || 'En cours', options: [{ value: 'En cours', label: 'En cours' }, { value: 'Diplômé', label: 'Diplômé' }, { value: 'Diplômée', label: 'Diplômée' }, { value: 'Abandon', label: 'Abandon' }] },
    { label: 'Téléphone', name: 'tel', type: 'tel', value: student.tel || '' },
    { label: 'Email', name: 'email', type: 'email', value: student.email || '' },
    { label: 'Adresse', name: 'adresse', value: student.adresse || '' },
    { label: 'Ville', name: 'ville', value: student.ville || '' },
    { label: 'Code postal', name: 'codePostal', value: student.codePostal || '' }
  ], 'Enregistrer');
  if (!values) return;
  const updated = {
    ...student,
    prenom: values.prenom,
    nom: values.nom,
    filiere: values.filiere,
    niveau: values.niveau,
    statut: values.statut,
    tel: values.tel,
    email: values.email,
    adresse: values.adresse,
    ville: values.ville,
    codePostal: values.codePostal
  };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Informations mises à jour');
}

async function openFinanceEditModal(student) {
  const values = await showFormModal('Modifier les finances', [
    { label: 'Total annuel', name: 'totalAnnuel', type: 'number', value: student.finance?.totalAnnuel || 0 },
    { label: 'Montant payé', name: 'paye', type: 'number', value: student.finance?.paye || 0 }
  ], 'Enregistrer');
  if (!values) return;
  const updated = { ...student, finance: { ...student.finance, totalAnnuel: Number(values.totalAnnuel || 0), paye: Number(values.paye || 0) } };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Finances mises à jour');
}

async function openEcheanceModal(student) {
  const values = await showFormModal('Ajouter une échéance', [
    { label: 'Libellé', name: 'label', value: '' },
    { label: 'Montant', name: 'montant', type: 'number', value: '' },
    { label: 'Date', name: 'date', type: 'date', value: '' },
    { label: 'Statut', name: 'statut', type: 'select', value: 'A venir', options: [{ value: 'Payé', label: 'Payé' }, { value: 'En retard', label: 'En retard' }, { value: 'A venir', label: 'A venir' }] }
  ], 'Ajouter');
  if (!values) return;
  const updated = {
    ...student,
    finance: {
      ...student.finance,
      echeances: [ ...(student.finance?.echeances || []), { label: values.label, montant: Number(values.montant || 0), date: values.date, statut: values.statut } ]
    }
  };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Échéance ajoutée');
}

async function openInscriptionModal(student) {
  const values = await showFormModal('Ajouter une inscription', [
    { label: 'Année', name: 'annee', value: '' },
    { label: 'Statut', name: 'statut', type: 'select', value: 'Validée', options: [{ value: 'Validée', label: 'Validée' }, { value: 'Abandon', label: 'Abandon' }, { value: 'En cours', label: 'En cours' }] },
    { label: 'Frais', name: 'frais', type: 'select', value: 'Payé', options: [{ value: 'Payé', label: 'Payé' }, { value: 'Partiel', label: 'Partiel' }, { value: 'À payer', label: 'À payer' }] },
    { label: 'Date', name: 'date', type: 'date', value: '' }
  ], 'Ajouter');
  if (!values) return;
  const updated = { ...student, inscriptions: [ ...(student.inscriptions || []), { annee: values.annee, statut: values.statut, frais: values.frais, date: values.date } ] };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Inscription ajoutée');
}

async function openAlerteModal(student) {
  const values = await showFormModal('Ajouter une alerte', [
    { label: 'Titre', name: 'titre', value: '' },
    { label: 'Description', name: 'desc', type: 'textarea', value: '' },
    { label: 'Type', name: 'type', type: 'select', value: 'info', options: [{ value: 'success', label: 'Success' }, { value: 'warn', label: 'Warn' }, { value: 'danger', label: 'Danger' }, { value: 'info', label: 'Info' }] }
  ], 'Ajouter');
  if (!values) return;
  const updated = { ...student, alertes: [ ...(student.alertes || []), { titre: values.titre, desc: values.desc, type: values.type } ] };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Alerte ajoutée');
}

async function openJournalEntryModal(student) {
  const values = await showFormModal('Ajouter une entrée de journal', [
    { label: 'Action', name: 'action', value: '' },
    { label: 'Utilisateur', name: 'user', value: '' },
    { label: 'Date', name: 'date', type: 'date', value: new Date().toISOString().slice(0, 10) },
    { label: 'Heure', name: 'heure', type: 'time', value: new Date().toISOString().slice(11, 16) }
  ], 'Ajouter');
  if (!values) return;
  const updated = { ...student, journal: [ ...(student.journal || []), { action: values.action, user: values.user, date: values.date, heure: values.heure } ] };
  await window.api.saveStudent(updated);
  await selectStudent(student.id);
  showToast('success', 'Entrée de journal ajoutée');
}

async function addPromotion() {
  const name = await showPromptModal('Nom de la nouvelle promotion', 'Promotion 2024-2025');
  if (!name) return;
  state.customPromotions[name] = state.customPromotions[name] || { filieres: {} };
  await savePromotionsToBackend();
  state.activePromotion = name;
  state.activeFiliere = null;
  renderPromotionsList();
  await refreshStudents();
  logMessage('success', `Promotion créée : ${name}`);
  showToast('success', `Promotion ${name} ajoutée`);
}

async function addFiliere(pn) {
  const name = await showPromptModal(`Nom de la filière pour ${pn}`, 'Administration de bases de données');
  if (!name) return;
  state.customPromotions[pn] = state.customPromotions[pn] || { filieres: {} };
  state.customPromotions[pn].filieres[name] = state.customPromotions[pn].filieres[name] || [];
  await savePromotionsToBackend();
  state.activePromotion = pn;
  state.activeFiliere = name;
  renderPromotionsList();
  await refreshStudents();
  logMessage('success', `Filière ajoutée : ${name} dans ${pn}`);
  showToast('success', `Filière ${name} ajoutée à ${pn}`);
}

async function deletePromotion(pn) {
  const confirmed = await showConfirmModal(`Supprimer la promotion ${pn} ?`);
  if (!confirmed) return;
  const affectedIds = state.students
    .filter(s => s.promotion === pn || makePromotionName(s) === pn)
    .map(s => s.id)
    .filter(Boolean);
  if (affectedIds.length > 0) {
    await Promise.all(affectedIds.map(id => window.api.deleteStudent ? window.api.deleteStudent(id) : Promise.resolve()));
    logMessage('warn', `Suppression en cascade de ${affectedIds.length} étudiant(s) liés à ${pn}`);
  }
  delete state.customPromotions[pn];
  await savePromotionsToBackend();
  state.activePromotion = null;
  state.activeFiliere = null;
  await refreshStudents();
  logMessage('warn', `Promotion supprimée : ${pn}`);
  showToast('success', `Promotion ${pn} et ses étudiants associés supprimés`);
}

async function deleteFiliere(pn, filiere) {
  const confirmed = await showConfirmModal(`Supprimer la filière ${filiere} de la promotion ${pn} ?`);
  if (!confirmed) return;
  const allStudents = await window.api.getStudents();
  const affected = (allStudents || []).filter(s => (s.promotion === pn || makePromotionName(s) === pn) && s.filiere === filiere);
  if (affected.length > 0) {
    await Promise.all(affected.map(async student => {
      const updated = { ...student, filiere: '' };
      return window.api.saveStudent ? window.api.saveStudent(updated) : Promise.resolve();
    }));
    logMessage('warn', `Mise à jour de ${affected.length} étudiant(s) après suppression de la filière ${filiere}`);
  }
  if (state.customPromotions[pn]?.filieres?.[filiere]) {
    delete state.customPromotions[pn].filieres[filiere];
  }
  await savePromotionsToBackend();
  state.activeFiliere = null;
  await refreshStudents();
  logMessage('warn', `Filière supprimée : ${filiere} dans ${pn}`);
  showToast('success', `Filière ${filiere} supprimée`);
}

function getDefaultStudentValues() {
  const student = {};
  if (state.activeFiliere) student.filiere = state.activeFiliere;
  if (state.activePromotion) student.anneeEntree = state.activePromotion.replace('Promotion ', '').split('-')[0];
  return student;
}

function buildParcoursSection(parcours = []) {
  if (!parcours.length) parcours = [{ annee: '', titre: '', type: '', desc: '' }];
  return parcours.map(entry => `
    <div class="parcours-row" style="border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:14px;margin-bottom:10px;position:relative;">
      <button type="button" class="btn btn-danger remove-parcours-row" style="position:absolute;top:12px;right:12px;padding:4px 10px;font-size:12px;">Supprimer</button>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="field-group"><label>Année</label><input name="parcoursAnnee[]" value="${entry.annee || ''}" /></div>
        <div class="field-group"><label>Type</label><input name="parcoursType[]" value="${entry.type || ''}" /></div>
        <div class="field-group" style="grid-column:1/3"><label>Titre</label><input name="parcoursTitre[]" value="${entry.titre || ''}" /></div>
        <div class="field-group" style="grid-column:1/3"><label>Description</label><input name="parcoursDesc[]" value="${entry.desc || ''}" /></div>
      </div>
    </div>
  `).join('');
}

function buildStudentForm(student = {}) {
  const s = {
    prenom: '',
    nom: '',
    filiere: '',
    niveau: '',
    statut: 'En cours',
    genre: 'Femme',
    naissance: '',
    lieuNaissance: '',
    cin: '',
    nationalite: '',
    religion: '',
    groupeSanguin: '',
    taille: '',
    poids: '',
    handicap: 'Aucun',
    langue: '',
    email: '',
    tel: '',
    adresse: '',
    ville: '',
    codePostal: '',
    logement: '',
    situationFamiliale: '',
    niveauVie: '',
    fratrie: 0,
    rangFratrie: 0,
    enfants: 0,
    boursier: false,
    typeBourse: '',
    montantBourse: '',
    redoublant: false,
    transfert: false,
    abandon: false,
    anneeEntree: '',
    anneeSortie: '',
    finance: { totalAnnuel: 0, paye: 0 },
    pere: { nom: '', profession: '', tel: '', vivant: true, niveau: '' },
    mere: { nom: '', profession: '', tel: '', vivant: true, niveau: '' },
    urgence: { nom: '', lien: '', tel: '', tel2: '', medecin: '', assurance: '' },
    ...student
  };

  return `
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <div>
          <div style="font-size:13px;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.12em;margin-bottom:6px;">Fiche complète</div>
          <h2 style="margin:0;font-size:22px;">${s.id ? 'Modifier' : 'Ajouter'} un étudiant</h2>
        </div>
        <button class="modal-close" type="button" id="closeStudentForm">✕</button>
      </div>
      <form id="studentForm">
        <div class="modal-grid">
          <div class="field-group"><label>Prénom</label><input name="prenom" value="${s.prenom || ''}" required /></div>
          <div class="field-group"><label>Nom</label><input name="nom" value="${s.nom || ''}" required /></div>
          ${(() => {
            const promotions = computePromotions();
            const currentPromo = state.activePromotion ? promotions[state.activePromotion] : null;
            const availableFilieres = currentPromo ? Object.keys(currentPromo.filieres || {}) : [];
            if (state.activePromotion && availableFilieres.length > 0) {
              return `<div class="field-group"><label>Filière</label><select name="filiere" required>${availableFilieres.map(f => `<option value="${f}"${s.filiere === f ? ' selected' : ''}>${f}</option>`).join('')}</select></div>`;
            }
            return `<div class="field-group"><label>Filière</label><input name="filiere" value="${s.filiere || ''}" required /></div>`;
          })()}
          <div class="field-group"><label>Niveau</label><input name="niveau" value="${s.niveau || ''}" required /></div>
          <div class="field-group"><label>Statut</label><select name="statut"><option${s.statut === 'En cours' ? ' selected' : ''}>En cours</option><option${s.statut === 'Diplômé' ? ' selected' : ''}>Diplômé</option><option${s.statut === 'Diplômée' ? ' selected' : ''}>Diplômée</option><option${s.statut === 'Abandon' ? ' selected' : ''}>Abandon</option></select></div>
          <div class="field-group"><label>Genre</label><select name="genre"><option${s.genre === 'Femme' ? ' selected' : ''}>Femme</option><option${s.genre === 'Homme' ? ' selected' : ''}>Homme</option><option${s.genre === 'Autre' ? ' selected' : ''}>Autre</option></select></div>
          <div class="field-group"><label>Date de naissance</label><input type="date" name="naissance" value="${s.naissance || ''}" /></div>
          <div class="field-group"><label>Lieu de naissance</label><input name="lieuNaissance" value="${s.lieuNaissance || ''}" /></div>
          <div class="field-group"><label>CIN</label><input name="cin" value="${s.cin || ''}" /></div>
          <div class="field-group"><label>Nationalité</label><input name="nationalite" value="${s.nationalite || ''}" /></div>
          <div class="field-group"><label>Religion</label><input name="religion" value="${s.religion || ''}" /></div>
          <div class="field-group"><label>Groupe sanguin</label><input name="groupeSanguin" value="${s.groupeSanguin || ''}" /></div>
          <div class="field-group"><label>Taille</label><input name="taille" value="${s.taille || ''}" /></div>
          <div class="field-group"><label>Poids</label><input name="poids" value="${s.poids || ''}" /></div>
          <div class="field-group"><label>Handicap</label><input name="handicap" value="${s.handicap || ''}" /></div>
          <div class="field-group"><label>Langues</label><input name="langue" value="${s.langue || ''}" /></div>
          <div class="field-group"><label>Email</label><input type="email" name="email" value="${s.email || ''}" /></div>
          <div class="field-group"><label>Téléphone</label><input type="tel" name="tel" value="${s.tel || ''}" /></div>
          <div class="field-group"><label>Adresse</label><input name="adresse" value="${s.adresse || ''}" /></div>
          <div class="field-group"><label>Ville</label><input name="ville" value="${s.ville || ''}" /></div>
          <div class="field-group"><label>Code Postal</label><input name="codePostal" value="${s.codePostal || ''}" /></div>
          <div class="field-group"><label>Logement</label><input name="logement" value="${s.logement || ''}" /></div>
          <div class="field-group"><label>Situation familiale</label><input name="situationFamiliale" value="${s.situationFamiliale || ''}" /></div>
          <div class="field-group"><label>Niveau de vie</label><input name="niveauVie" value="${s.niveauVie || ''}" /></div>
          <div class="field-group"><label>Fratrie</label><input type="number" min="0" name="fratrie" value="${s.fratrie || 0}" /></div>
          <div class="field-group"><label>Rang fratrie</label><input type="number" min="0" name="rangFratrie" value="${s.rangFratrie || 0}" /></div>
          <div class="field-group"><label>Enfants à charge</label><input type="number" min="0" name="enfants" value="${s.enfants || 0}" /></div>
          <div class="field-group"><label>Boursier</label><select name="boursier"><option value="false"${!s.boursier ? ' selected' : ''}>Non</option><option value="true"${s.boursier ? ' selected' : ''}>Oui</option></select></div>
          <div class="field-group"><label>Type de bourse</label><input name="typeBourse" value="${s.typeBourse || ''}" /></div>
          <div class="field-group"><label>Montant bourse</label><input type="number" min="0" name="montantBourse" value="${s.montantBourse || ''}" /></div>
          <div class="field-group"><label>Redoublant</label><select name="redoublant"><option value="false"${!s.redoublant ? ' selected' : ''}>Non</option><option value="true"${s.redoublant ? ' selected' : ''}>Oui</option></select></div>
          <div class="field-group"><label>Transfert</label><select name="transfert"><option value="false"${!s.transfert ? ' selected' : ''}>Non</option><option value="true"${s.transfert ? ' selected' : ''}>Oui</option></select></div>
          <div class="field-group"><label>Abandon</label><select name="abandon"><option value="false"${!s.abandon ? ' selected' : ''}>Non</option><option value="true"${s.abandon ? ' selected' : ''}>Oui</option></select></div>
          <div class="field-group"><label>Année entrée</label><input name="anneeEntree" value="${s.anneeEntree || ''}" /></div>
          <div class="field-group"><label>Année sortie</label><input name="anneeSortie" value="${s.anneeSortie || ''}" /></div>
          <div class="field-group"><label>Total annuel</label><input type="number" min="0" step="1" name="totalAnnuel" value="${s.finance?.totalAnnuel || 0}" /></div>
          <div class="field-group"><label>Montant payé</label><input type="number" min="0" step="1" name="paye" value="${s.finance?.paye || 0}" /></div>
          <div class="field-group"><label>Père - Nom</label><input name="pereNom" value="${s.pere?.nom || ''}" /></div>
          <div class="field-group"><label>Père - Profession</label><input name="pereProfession" value="${s.pere?.profession || ''}" /></div>
          <div class="field-group"><label>Père - Téléphone</label><input name="pereTel" value="${s.pere?.tel || ''}" /></div>
          <div class="field-group"><label>Père - Niveau</label><input name="pereNiveau" value="${s.pere?.niveau || ''}" /></div>
          <div class="field-group"><label>Mère - Nom</label><input name="mereNom" value="${s.mere?.nom || ''}" /></div>
          <div class="field-group"><label>Mère - Profession</label><input name="mereProfession" value="${s.mere?.profession || ''}" /></div>
          <div class="field-group"><label>Mère - Téléphone</label><input name="mereTel" value="${s.mere?.tel || ''}" /></div>
          <div class="field-group"><label>Mère - Niveau</label><input name="mereNiveau" value="${s.mere?.niveau || ''}" /></div>
          <div class="field-group"><label>Urgence - Nom</label><input name="urgenceNom" value="${s.urgence?.nom || ''}" /></div>
          <div class="field-group"><label>Urgence - Relation</label><input name="urgenceLien" value="${s.urgence?.lien || ''}" /></div>
          <div class="field-group"><label>Urgence - Téléphone</label><input name="urgenceTel" value="${s.urgence?.tel || ''}" /></div>
          <div class="field-group"><label>Urgence - Téléphone 2</label><input name="urgenceTel2" value="${s.urgence?.tel2 || ''}" /></div>
          <div class="field-group"><label>Urgence - Médecin</label><input name="urgenceMedecin" value="${s.urgence?.medecin || ''}" /></div>
          <div class="field-group"><label>Urgence - Assurance</label><input name="urgenceAssurance" value="${s.urgence?.assurance || ''}" /></div>
          <div class="field-group modal-grid-full">
            <label>Parcours</label>
            <div id="parcoursContainer">${buildParcoursSection(s.parcours || [])}</div>
            <button type="button" class="btn btn-primary" id="addParcoursRow" style="margin-top:12px">+ Ajouter une étape de parcours</button>
          </div>
          <div class="field-group modal-grid-full"><label>Photo</label><input type="file" accept="image/*" name="photo" /></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" id="cancelStudentForm">Annuler</button>
          ${s.id ? '<button type="button" class="btn btn-danger" id="deleteStudentForm">Supprimer</button>' : ''}
          <button type="submit" class="btn btn-primary">${s.id ? 'Enregistrer' : 'Créer'}</button>
        </div>
      </form>
    </div>
  `;
}

function closeStudentForm() {
  const modal = document.getElementById('studentFormModal');
  if (!modal) return;
  modal.classList.remove('active');
  modal.innerHTML = '';
}

function readFileAsDataURL(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

async function openStudentForm(student = {}) {
  const modal = document.getElementById('studentFormModal');
  student = { ...getDefaultStudentValues(), ...student };
  if (!modal) return;
  logMessage('info', `${student.id ? 'Modification' : 'Ajout'} de la fiche étudiant`);
  modal.classList.add('active');
  modal.innerHTML = buildStudentForm(student);

  modal.querySelector('#closeStudentForm')?.addEventListener('click', () => {
    logMessage('info', 'Fermeture du formulaire étudiant');
    closeStudentForm();
  });
  modal.querySelector('#cancelStudentForm')?.addEventListener('click', () => {
    logMessage('info', 'Annulation du formulaire étudiant');
    closeStudentForm();
  });
  modal.addEventListener('click', event => {
    if (event.target === modal) closeStudentForm();
  });

  const parcoursContainer = modal.querySelector('#parcoursContainer');
  const addParcoursRowButton = modal.querySelector('#addParcoursRow');

  const addParcoursRow = (entry = {}) => {
    if (!parcoursContainer) return;
    const row = document.createElement('div');
    row.className = 'parcours-row';
    row.style.cssText = 'border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:14px;margin-bottom:10px;position:relative;';
    row.innerHTML = `
      <button type="button" class="btn btn-danger remove-parcours-row" style="position:absolute;top:12px;right:12px;padding:4px 10px;font-size:12px;">Supprimer</button>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="field-group"><label>Année</label><input name="parcoursAnnee[]" value="${entry.annee || ''}" /></div>
        <div class="field-group"><label>Type</label><input name="parcoursType[]" value="${entry.type || ''}" /></div>
        <div class="field-group" style="grid-column:1/3"><label>Titre</label><input name="parcoursTitre[]" value="${entry.titre || ''}" /></div>
        <div class="field-group" style="grid-column:1/3"><label>Description</label><input name="parcoursDesc[]" value="${entry.desc || ''}" /></div>
      </div>
    `;
    row.querySelector('.remove-parcours-row')?.addEventListener('click', () => row.remove());
    parcoursContainer.appendChild(row);
  };

  addParcoursRowButton?.addEventListener('click', () => addParcoursRow());
  parcoursContainer?.querySelectorAll('.remove-parcours-row').forEach(btn => btn.addEventListener('click', () => btn.closest('.parcours-row')?.remove()));

  modal.querySelector('#studentForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);

    const parcoursYears = formData.getAll('parcoursAnnee[]').map(v => v?.toString().trim());
    const parcoursTitres = formData.getAll('parcoursTitre[]').map(v => v?.toString().trim());
    const parcoursTypes = formData.getAll('parcoursType[]').map(v => v?.toString().trim());
    const parcoursDescs = formData.getAll('parcoursDesc[]').map(v => v?.toString().trim());
    const parcours = parcoursYears.map((annee, index) => ({
      annee,
      titre: parcoursTitres[index] || '',
      type: parcoursTypes[index] || '',
      desc: parcoursDescs[index] || ''
    })).filter(item => item.annee || item.titre || item.type || item.desc);

    const chosenFiliere = formData.get('filiere')?.toString().trim() || 'Informatique';
    const updated = {
      ...student,
      id: student.id || Date.now(),
      prenom: formData.get('prenom')?.toString().trim() || 'Prénom',
      nom: formData.get('nom')?.toString().trim() || 'Nom',
      filiere: chosenFiliere,
      niveau: formData.get('niveau')?.toString().trim() || '1ère année',
      statut: formData.get('statut')?.toString() || 'En cours',
      genre: formData.get('genre')?.toString() || 'Femme',
      naissance: formData.get('naissance')?.toString() || '',
      lieuNaissance: formData.get('lieuNaissance')?.toString() || '',
      cin: formData.get('cin')?.toString() || '',
      nationalite: formData.get('nationalite')?.toString() || '',
      religion: formData.get('religion')?.toString() || '',
      groupeSanguin: formData.get('groupeSanguin')?.toString() || '',
      taille: formData.get('taille')?.toString() || '',
      poids: formData.get('poids')?.toString() || '',
      handicap: formData.get('handicap')?.toString() || 'Aucun',
      langue: formData.get('langue')?.toString() || '',
      email: formData.get('email')?.toString() || '',
      tel: formData.get('tel')?.toString() || '',
      adresse: formData.get('adresse')?.toString() || '',
      ville: formData.get('ville')?.toString() || '',
      codePostal: formData.get('codePostal')?.toString() || '',
      logement: formData.get('logement')?.toString() || '',
      situationFamiliale: formData.get('situationFamiliale')?.toString() || '',
      niveauVie: formData.get('niveauVie')?.toString() || '',
      fratrie: Number(formData.get('fratrie') || 0),
      rangFratrie: Number(formData.get('rangFratrie') || 0),
      enfants: Number(formData.get('enfants') || 0),
      boursier: String(formData.get('boursier')) === 'true',
      typeBourse: formData.get('typeBourse')?.toString() || '',
      montantBourse: formData.get('montantBourse')?.toString() || '',
      redoublant: String(formData.get('redoublant')) === 'true',
      transfert: String(formData.get('transfert')) === 'true',
      abandon: String(formData.get('abandon')) === 'true',
      anneeEntree: formData.get('anneeEntree')?.toString() || '',
      anneeSortie: formData.get('anneeSortie')?.toString() || '',
      finance: {
        totalAnnuel: Number(formData.get('totalAnnuel') || 0),
        paye: Number(formData.get('paye') || 0)
      },
      alertes: student.alertes || [],
      journal: student.journal || [],
      inscriptions: student.inscriptions || [],
      diplomes: student.diplomes || [],
      parcours,
      docs: student.docs || [],
      urgence: {
        nom: formData.get('urgenceNom')?.toString() || '',
        lien: formData.get('urgenceLien')?.toString() || '',
        tel: formData.get('urgenceTel')?.toString() || '',
        tel2: formData.get('urgenceTel2')?.toString() || '',
        medecin: formData.get('urgenceMedecin')?.toString() || '',
        assurance: formData.get('urgenceAssurance')?.toString() || ''
      },
      pere: {
        nom: formData.get('pereNom')?.toString() || '',
        profession: formData.get('pereProfession')?.toString() || '',
        tel: formData.get('pereTel')?.toString() || '',
        vivant: student.pere?.vivant ?? true,
        niveau: formData.get('pereNiveau')?.toString() || ''
      },
      mere: {
        nom: formData.get('mereNom')?.toString() || '',
        profession: formData.get('mereProfession')?.toString() || '',
        tel: formData.get('mereTel')?.toString() || '',
        vivant: student.mere?.vivant ?? true,
        niveau: formData.get('mereNiveau')?.toString() || ''
      }
    };

    if (state.activePromotion && !student.promotion) {
      updated.promotion = state.activePromotion;
      const year = parsePromotionYear(state.activePromotion);
      if (year) updated.anneeEntree = year;
    }
    const saved = await window.api.saveStudent(updated);
    const photoFile = form.querySelector('input[name="photo"]')?.files?.[0];
    if (photoFile) {
      const photoData = await readFileAsDataURL(photoFile);
      await window.api.savePhoto(saved.id, photoData);
    }

    await refreshStudents();
    state.activeId = saved.id;
    state.currentStudent = await window.api.getStudent(saved.id);
    setActiveNav('students');
    closeStudentForm();
    renderMain();
    logMessage('success', `Étudiant ${student.id ? 'mis à jour' : 'ajouté'} : ${saved.prenom} ${saved.nom}`);
    showToast('success', `Étudiant ${student.id ? 'mis à jour' : 'ajouté'} avec succès`);
  });

  modal.querySelector('#deleteStudentForm')?.addEventListener('click', async () => {
    if (!student.id) return;
    const confirmed = await showConfirmModal('Supprimer cet étudiant ? Cette action est irréversible.');
    if (!confirmed) {
      showToast('warn', 'Suppression annulée');
      return;
    }
    await window.api.deleteStudent(student.id);
    await refreshStudents();
    state.activeId = null;
    state.currentStudent = null;
    setActiveNav('students');
    closeStudentForm();
    renderMain();
    logMessage('error', `Étudiant supprimé : ${student.prenom} ${student.nom}`);
    showToast('success', 'Étudiant supprimé avec succès');
  });
}

async function refreshStudents() {
  const query = state.query?.trim() || '';
  if (query && state.view === 'promotions') {
    state.students = await window.api.searchStudents(query);
    renderPromotionsList();
    renderSearchResults();
    return;
  }

  state.students = await window.api.getStudents();
  renderPromotionsList();

  if (state.view === 'promotions') {
    if (!state.activePromotion) renderPromotionsView();
    else if (state.activePromotion && !state.activeFiliere) renderFiliereView();
    else if (state.activePromotion && state.activeFiliere) renderStudentsView();
  } else {
    renderMain();
  }
}

async function selectStudent(id) {
  state.activeId = id;
  state.activeTab = 'identite';
  state.currentStudent = await window.api.getStudent(id);
  state.view = 'student';
  state.query = '';
  setActiveNav('');
  renderPromotionsList();
  renderMain();
}

function renderPlaceholder() {
  document.getElementById('mainPanel').innerHTML = `
    <div class="placeholder">
      <div>
        <div style="font-size: 20px; font-weight: 700; margin-bottom: 10px;">Sélectionnez un étudiant</div>
        <div style="max-width: 420px; color: var(--text-secondary);">Utilisez la liste à gauche ou la recherche pour accéder rapidement aux dossiers étudiants.</div>
      </div>
    </div>
  `;
}

function renderField(label, value) {
  return `<div class="fr"><span class="fl">${label}</span><span class="fv">${value || '—'}</span></div>`;
}

function renderTabs() {
  const tabs = [
    { key: 'identite', label: 'Identité' },
    { key: 'famille', label: 'Famille' },
    { key: 'finance', label: 'Finances' },
    { key: 'admin', label: 'Suivi admin' },
    { key: 'urgence', label: 'Urgence' },
    { key: 'parcours', label: 'Parcours' },
    { key: 'documents', label: 'Documents' }
  ];
  return tabs.map(tab => `<div class="tab ${state.activeTab === tab.key ? 'active' : ''}" data-tab="${tab.key}">${tab.label}</div>`).join('');
}

function renderIdentityTab(s) {
  const isGrad = s.statut === 'Diplômée' || s.statut === 'Diplômé';
  return `
    <div class="g2" style="margin-bottom:14px;">
      <div class="card">
        <div class="ct">État civil</div>
        ${renderField('Nom complet', `${s.prenom} ${s.nom}`)}
        ${renderField('Genre', s.genre)}
        ${renderField('Naissance', `${s.naissance} · ${s.lieuNaissance}`)}
        ${renderField('CIN', s.cin)}
        ${renderField('Nationalité', s.nationalite)}
        ${renderField('Religion', s.religion)}
        ${renderField('Groupe sanguin', s.groupeSanguin)}
        ${renderField('Handicap', s.handicap)}
        ${renderField('Langues', s.langue)}
      </div>
      <div class="card">
        <div class="ct">Scolarité</div>
        ${renderField('Filière', s.filiere)}
        ${renderField('Niveau', s.niveau)}
        ${renderField('Statut', `<span class="badge ${isGrad ? 'badge-green' : s.statut === 'En cours' ? 'badge-blue' : s.statut === 'Abandon' ? 'badge-red' : 'badge-amber'}">${s.statut}</span>`)}
        ${renderField('Année entrée', s.anneeEntree)}
        ${renderField('Année sortie', s.anneeSortie || '—')}
        ${renderField('Redoublant', s.redoublant ? 'Oui' : 'Non')}
        ${renderField('Transfert', s.transfert ? 'Oui' : 'Non')}
        ${renderField('Boursier', s.boursier ? 'Oui' : 'Non')}
        ${s.boursier ? renderField('Type bourse', s.typeBourse) : ''}
        ${s.boursier ? renderField('Montant bourse', s.montantBourse) : ''}
      </div>
    </div>
    <div class="card">
      <div class="ct">Contact & dossier</div>
      ${renderField('Email', s.email)}
      ${renderField('Téléphone', s.tel)}
      ${renderField('Adresse', `${s.adresse}, ${s.ville} ${s.codePostal}`)}
      ${renderField('Logement', s.logement)}
      ${renderField('Situation familiale', s.situationFamiliale)}
      ${renderField('Fratrie', `${s.fratrie || '—'} enfant${s.fratrie > 1 ? 's' : ''}`)}
      ${renderField('Rang fratrie', s.rangFratrie)}
    </div>
  `;
}

function renderFamilyTab(s) {
  return `
    <div class="g2" style="margin-bottom:14px;">
      <div class="card">
        <div class="ct">Père</div>
        ${renderField('Nom', s.pere?.nom)}
        ${renderField('Profession', s.pere?.profession)}
        ${renderField('Niveau', s.pere?.niveau)}
        ${renderField('Téléphone', s.pere?.tel)}
        ${renderField('Statut', s.pere?.vivant ? 'Vivant' : 'Décédé')}
      </div>
      <div class="card">
        <div class="ct">Mère</div>
        ${renderField('Nom', s.mere?.nom)}
        ${renderField('Profession', s.mere?.profession)}
        ${renderField('Niveau', s.mere?.niveau)}
        ${renderField('Téléphone', s.mere?.tel)}
        ${renderField('Statut', s.mere?.vivant ? 'Vivante' : 'Décédée')}
      </div>
    </div>
    <div class="card">
      <div class="ct">Situation personnelle</div>
      ${renderField('Statut marital', s.situationFamiliale)}
      ${renderField('Enfants à charge', s.enfants || 'Aucun')}
      ${renderField('Niveau de vie', s.niveauVie)}
    </div>
  `;
}

function renderFinanceTab(s) {
  const solde = (s.finance?.totalAnnuel || 0) - (s.finance?.paye || 0);
  const tauxPaye = Math.round(((s.finance?.paye || 0) / (s.finance?.totalAnnuel || 1)) * 100);
  const echeances = (s.finance?.echeances || []).map(e => `
    <div class="echeance-row">
      <div>
        <div style="font-size:13px;font-weight:700">${e.label}</div>
        <div style="font-size:11px;color:var(--text-secondary);margin-top:4px">${e.date}</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:13px;font-weight:700">${fmtDH(e.montant)}</div>
        <span class="badge ${e.statut === 'Payé' ? 'badge-green' : e.statut === 'En retard' ? 'badge-red' : 'badge-amber'}">${e.statut}</span>
      </div>
    </div>`).join('');
  const inscriptions = (s.inscriptions || []).map(i => `
    <tr>
      <td>${i.annee}</td>
      <td><span class="badge ${i.statut === 'Validée' ? 'badge-green' : i.statut === 'Abandon' ? 'badge-red' : 'badge-amber'}">${i.statut}</span></td>
      <td><span class="badge ${i.frais === 'Payé' ? 'badge-green' : i.frais === 'Partiel' ? 'badge-amber' : 'badge-red'}">${i.frais}</span></td>
      <td>${i.date}</td>
    </tr>`).join('');

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="section-actions">
        <button class="btn btn-sm" id="editFinanceButton" type="button">Modifier finances</button>
        <button class="btn btn-sm" id="addEcheanceButton" type="button">Ajouter échéance</button>
        <button class="btn btn-sm" id="addInscriptionButton" type="button">Ajouter inscription</button>
      </div>
      <div class="g3">
        <div class="metric"><div class="ml">Frais annuels</div><div class="mv">${fmtDH(s.finance?.totalAnnuel || 0)}</div></div>
        <div class="metric"><div class="ml">Montant payé</div><div class="mv">${fmtDH(s.finance?.paye || 0)}</div></div>
        <div class="metric"><div class="ml">Solde restant</div><div class="mv" style="color:${solde > 0 ? 'var(--danger)' : 'var(--success)'}">${fmtDH(solde)}</div></div>
      </div>
    </div>
    <div class="card" style="margin-bottom:14px;">
      <div class="ct">Avancement du paiement</div>
      <div class="progress-bar"><div class="progress-fill" style="width:${tauxPaye}%;background:${tauxPaye === 100 ? 'var(--success)' : tauxPaye >= 50 ? 'var(--warning)' : 'var(--danger)'}"></div></div>
      <div style="display:flex;justify-content:space-between;margin-top:8px;font-size:11px;color:var(--text-secondary)"><span>${tauxPaye}% payé</span><span>${100 - tauxPaye}% restant</span></div>
    </div>
    <div class="g2">
      <div class="card"><div class="ct">Échéancier</div>${echeances || '<p style="color: var(--text-secondary);">Aucune échéance connue.</p>'}</div>
      <div class="card"><div class="ct">Historique des inscriptions</div><div class="table-wrap"><table><thead><tr><th>Année</th><th>Statut</th><th>Frais</th><th>Date</th></tr></thead><tbody>${inscriptions}</tbody></table></div></div>
    </div>
  `;
}

function renderAdminTab(s) {
  const alertes = (s.alertes || []).map(a => `
    <div class="alert-item alert-${a.type}">
      <div class="alert-icon">${a.type === 'danger' ? '⚠' : a.type === 'warn' ? '!' : a.type === 'success' ? '✓' : 'ℹ'}</div>
      <div>
        <div class="alert-title">${a.titre}</div>
        <div class="alert-sub">${a.desc}</div>
      </div>
    </div>`).join('');
  const journal = (s.journal || []).map(j => `
    <div class="journal-item">
      <div class="j-time">${j.date}<br>${j.heure}</div>
      <div><div class="j-user">${j.user}</div><div class="j-action">${j.action}</div></div>
    </div>`).join('');

  return `
    <div class="card" style="margin-bottom:14px;">
      <div class="section-actions">
        <button class="btn btn-sm" id="addAlerteButton" type="button">Ajouter alerte</button>
        <button class="btn btn-sm" id="addJournalButton" type="button">Ajouter journal</button>
      </div>
      <div class="alert-grid">
        <div class="card"><div class="ct">Alertes</div>${alertes || '<p style="color: var(--text-secondary);">Aucune alerte active</p>'}</div>
        <div class="card"><div class="ct">Journal d activité</div>${journal || '<p style="color: var(--text-secondary);">Aucune entrée de journal.</p>'}</div>
      </div>
    </div>
  `;
}

function renderUrgenceTab(s) {
  return `
    <div class="g2" style="margin-bottom:14px;">
      <div class="card"><div class="ct">Contact d'urgence</div>${renderField('Nom', s.urgence?.nom)}${renderField('Relation', s.urgence?.lien)}${renderField('Téléphone', s.urgence?.tel)}${renderField('Téléphone secondaire', s.urgence?.tel2)}</div>
      <div class="card"><div class="ct">Informations médicales</div>${renderField('Médecin', s.urgence?.medecin)}${renderField('Assurance', s.urgence?.assurance)}${renderField('Groupe sanguin', s.groupeSanguin)}${renderField('Handicap', s.handicap)}</div>
    </div>
  `;
}

function renderParcoursTab(s) {
  const diplomes = (s.diplomes || []).map(d => `
    <div class="fr"><span class="fl">${d.annee} · ${d.etablissement}</span><span class="fv">${d.titre}<br><span style="font-size:11px;color:var(--text-secondary);">Mention : ${d.mention}</span></span></div>`).join('');
  const timeline = (s.parcours || []).map(step => `
    <div class="tl-item"><div class="tl-dot td-${step.type}"></div><div class="tl-year">${step.annee}</div><div class="tl-title">${step.titre}</div><div class="tl-sub">${step.desc}</div></div>`).join('');

  return `
    <div class="g2">
      <div class="card"><div class="ct">Diplômes</div>${diplomes || '<p style="color: var(--text-secondary);">Aucun diplôme renseigné</p>'}</div>
      <div class="card"><div class="ct">Chronologie</div><div class="tl">${timeline || '<p style="color: var(--text-secondary);">Aucun événement enregistré</p>'}</div></div>
    </div>
  `;
}

function formatDocumentDate(date = new Date()) {
  return new Date(date).toLocaleDateString('fr-FR');
}

function renderDocumentsTab(s) {
  const docs = (s.docs || []).map((doc, index) => `
    <div class="doc-item">
      <div class="doc-icon">📄</div>
      <div style="flex:1;"><div class="doc-name">${doc.nom}</div><div class="doc-date">${doc.date}</div></div>
      <span class="badge ${doc.statut === 'Validé' ? 'badge-green' : doc.statut === 'Actif' ? 'badge-teal' : doc.statut === 'badge-red' ? 'badge-red' : 'badge-amber'}">${doc.statut}</span>
      <div style="display:flex;gap:8px;align-items:center;">
        <button class="btn doc-view-btn" type="button" data-index="${index}">Voir</button>
        <button class="btn doc-download-btn" type="button" data-index="${index}">Télécharger</button>
        <button class="btn btn-danger doc-delete-btn" type="button" data-index="${index}">Supprimer</button>
      </div>
    </div>`).join('');

  return `
    <div class="card" style="margin-bottom:18px;">
      <div class="ct">Ajout de document</div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <input type="file" id="documentUploadInput" style="display:none" />
        <button class="btn btn-primary" type="button" id="documentUploadButton">+ Ajouter un document</button>
        <span style="color: var(--text-secondary); font-size:13px;">${(s.docs || []).length} document(s) chargés</span>
      </div>
    </div>
    <div class="card"><div class="ct">Pièces du dossier</div>${docs || '<p style="color: var(--text-secondary);">Aucun document référencé</p>'}</div>`;
}

function renderMain() {
  renderMainNav();
  if (!state.authenticated) {
    renderLoginView();
    return;
  }
  if (state.view === 'home') {
    renderHomeView();
    return;
  }
  if (state.view === 'dashboard') {
    renderDashboard();
    return;
  }
  if (state.view === 'promotions') {
    renderPromotionsView();
    return;
  }
  if (state.view === 'settings') {
    renderSettingsView();
    return;
  }
  if (state.view === 'audits') {
    renderAuditsView();
    return;
  }
  if (state.view === 'journal') {
    renderJournalView();
    return;
  }
  if (state.view === 'dossiers') {
    renderDossiersView();
    return;
  }
  if (state.view === 'student') {
    if (!state.activeId || !state.currentStudent) {
      renderPlaceholder();
      return;
    }
  }
  if (!state.activeId || !state.currentStudent) {
    renderPlaceholder();
    return;
  }
  const s = state.currentStudent;
  const solde = (s.finance?.totalAnnuel || 0) - (s.finance?.paye || 0);
  const tauxPaye = Math.round(((s.finance?.paye || 0) / (s.finance?.totalAnnuel || 1)) * 100);
  const profilePhoto = s.photo ? `<img src="${s.photo}" alt="${s.prenom} ${s.nom}" />` : `<span>${s.initiales}</span>`;

  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">Étudiants / <span>${s.prenom} ${s.nom}</span></div><div class="action-btns"><button class="btn" id="printStudentButton">🖨️ Imprimer</button><button class="btn" id="quickEditStudentButton">✎ Édition rapide</button><button class="btn btn-primary" id="editStudentButton">✏️ Modifier</button><button class="btn btn-danger" id="deleteStudentButton">🗑️ Supprimer</button></div></div>
    <div class="profile-header"><div style="position:relative;"><div class="profile-photo">${profilePhoto}</div><div class="photo-btn" title="Changer la photo" data-photo="${s.id}">📷</div><input type="file" accept="image/*" id="photo_input_${s.id}" class="photo-input" /></div><div class="profile-info"><h2>${s.prenom} ${s.nom}</h2><div class="meta">${s.filiere} · ${s.niveau} · ${s.lieuNaissance} · Matricule ${s.matricule || String(s.id).padStart(5,'0')}</div><div class="badges"><span class="badge ${s.statut === 'En cours' ? 'badge-blue' : s.statut === 'Abandon' ? 'badge-red' : 'badge-green'}">${s.statut}</span>${s.redoublant ? '<span class="badge badge-amber">Redoublant</span>' : ''}${s.transfert ? '<span class="badge badge-blue">Transfert</span>' : ''}${s.boursier ? '<span class="badge badge-teal">Boursier</span>' : ''}${s.enfants ? '<span class="badge badge-purple">' + s.enfants + ' enfant' + (s.enfants > 1 ? 's' : '') + '</span>' : ''}${s.handicap && s.handicap !== 'Aucun' ? '<span class="badge badge-amber">Handicap</span>' : ''}${solde > 0 ? '<span class="badge badge-red">Solde dû</span>' : ''}</div></div><div class="profile-stats"><div class="stat"><div class="val">${(s.diplomes || []).length}</div><div class="lbl">Diplômes</div></div><div class="stat"><div class="val">${tauxPaye}%</div><div class="lbl">Frais payés</div></div><div class="stat"><div class="val">${(s.alertes || []).length}</div><div class="lbl">Alertes</div></div></div></div>
    <div class="tabs">${renderTabs()}</div>
    ${state.activeTab === 'identite' ? renderIdentityTab(s) : ''}
    ${state.activeTab === 'famille' ? renderFamilyTab(s) : ''}
    ${state.activeTab === 'finance' ? renderFinanceTab(s) : ''}
    ${state.activeTab === 'admin' ? renderAdminTab(s) : ''}
    ${state.activeTab === 'urgence' ? renderUrgenceTab(s) : ''}
    ${state.activeTab === 'parcours' ? renderParcoursTab(s) : ''}
    ${state.activeTab === 'documents' ? renderDocumentsTab(s) : ''}`;

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.activeTab = tab.dataset.tab;
      renderMain();
    });
  });

  const photoButton = document.querySelector('.photo-btn');
  if (photoButton) {
    photoButton.addEventListener('click', () => {
      const input = document.getElementById(`photo_input_${s.id}`);
      input?.click();
    });
  }

  const fileInput = document.getElementById(`photo_input_${s.id}`);
  if (fileInput) {
    fileInput.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async e => {
        await window.api.savePhoto(s.id, e.target.result);
        await selectStudent(s.id);
      };
      reader.readAsDataURL(file);
    });
  }

  if (state.activeTab === 'documents') {
    const uploadButton = document.getElementById('documentUploadButton');
    const uploadInput = document.getElementById('documentUploadInput');
    uploadButton?.addEventListener('click', () => uploadInput?.click());
    uploadInput?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      const dataUrl = await readFileAsDataURL(file);
      const docs = [
        ...(s.docs || []),
        {
          id: Date.now(),
          nom: file.name,
          date: formatDocumentDate(),
          statut: 'Actif',
          fileName: file.name,
          mime: file.type,
          size: file.size,
          dataUrl
        }
      ];
      await window.api.saveStudent({ ...s, docs });
      event.target.value = '';
      await selectStudent(s.id);
    });

    document.querySelectorAll('.doc-view-btn').forEach(button => {
      button.addEventListener('click', async () => {
        const index = Number(button.dataset.index);
        const doc = (s.docs || [])[index];
        if (!doc || !doc.dataUrl) return;
        await window.api.openDocument(doc);
        logMessage('info', `Ouverture du document : ${doc.nom}`);
      });
    });

    document.querySelectorAll('.doc-download-btn').forEach(button => {
      button.addEventListener('click', () => {
        const index = Number(button.dataset.index);
        const doc = (s.docs || [])[index];
        if (!doc || !doc.dataUrl) return;
        const a = document.createElement('a');
        a.href = doc.dataUrl;
        a.download = doc.fileName || doc.nom || 'document';
        document.body.appendChild(a);
        a.click();
        a.remove();
        logMessage('success', `Téléchargement du document : ${doc.nom}`);
        showToast('success', `${doc.nom} téléchargé`);
      });
    });

    document.querySelectorAll('.doc-delete-btn').forEach(button => {
      button.addEventListener('click', async () => {
        const index = Number(button.dataset.index);
        const doc = (s.docs || [])[index];
        const confirmed = await showConfirmModal(`Supprimer le document ${doc?.nom || ''} ?`);
        if (!confirmed) {
          showToast('warn', 'Suppression de document annulée');
          return;
        }
        const docs = (s.docs || []).filter((_, idx) => idx !== index);
        await window.api.saveStudent({ ...s, docs });
        await selectStudent(s.id);
        logMessage('error', `Document supprimé : ${doc?.nom || 'document'}`);
        showToast('success', `Document supprimé`);
      });
    });
  }

  document.getElementById('quickEditStudentButton')?.addEventListener('click', () => openStudentQuickEdit(s));
  document.getElementById('editStudentButton')?.addEventListener('click', () => openStudentForm(s));
  document.getElementById('printStudentButton')?.addEventListener('click', () => printStudent(s));
  document.getElementById('editFinanceButton')?.addEventListener('click', () => openFinanceEditModal(s));
  document.getElementById('addEcheanceButton')?.addEventListener('click', () => openEcheanceModal(s));
  document.getElementById('addInscriptionButton')?.addEventListener('click', () => openInscriptionModal(s));
  document.getElementById('addAlerteButton')?.addEventListener('click', () => openAlerteModal(s));
  document.getElementById('addJournalButton')?.addEventListener('click', () => openJournalEntryModal(s));
  document.getElementById('deleteStudentButton')?.addEventListener('click', async () => {
    const confirmed = await showConfirmModal('Supprimer cet étudiant ?');
    if (!confirmed) {
      showToast('warn', 'Suppression annulée');
      logMessage('info', 'Suppression de l’étudiant annulée');
      return;
    }
    await window.api.deleteStudent(s.id);
    state.activeId = null;
    state.currentStudent = null;
    await refreshStudents();
    setActiveNav('promotions');
    renderMain();
    logMessage('error', `Étudiant supprimé : ${s.prenom} ${s.nom}`);
    showToast('success', 'Étudiant supprimé avec succès');
  });
}

function renderSettingsView() {
  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">Paramètres</div><div style="font-size:13px;color:var(--text-secondary);">Personnalisez votre installation locale</div></div>
    <div class="g2" style="margin-bottom:16px;">
      <div class="card">
        <div class="ct">Apparence</div>
        <div class="field-group"><label>Thème</label><select id="settingsTheme"><option value="dark"${state.settings.theme === 'dark' ? ' selected' : ''}>Sombre</option><option value="light"${state.settings.theme === 'light' ? ' selected' : ''}>Clair</option></select></div>
      </div>
      <div class="card">
        <div class="ct">Démarrage</div>
        <div class="field-group"><label>Vue par défaut</label><select id="settingsDefaultView"><option value="promotions"${state.settings.defaultView === 'promotions' ? ' selected' : ''}>Promotions</option><option value="dashboard"${state.settings.defaultView === 'dashboard' ? ' selected' : ''}>Tableau de bord</option></select></div>
      </div>
    </div>
    <div class="card">
      <div class="ct">Actions</div>
      <button class="btn btn-primary" type="button" id="saveSettingsButton">Enregistrer</button>
      <button class="btn btn-secondary" type="button" id="exportBackupButton">Exporter sauvegarde SQL</button>
      ${state.user?.role === 'super_admin' ? '<button class="btn btn-secondary" type="button" id="importBackupButton">Importer sauvegarde SQL</button>' : '<div style="color:var(--text-secondary);margin-top:12px;font-size:13px;">Importation réservée au Super Admin.</div>'}
      <button class="btn btn-danger" type="button" id="clearLogsButton">Effacer le journal d'audit</button>
    </div>
    ${getRolePermissionsHtml()}
    ${buildUserListHtml()}
  `;

  document.getElementById('saveSettingsButton')?.addEventListener('click', () => {
    state.settings.theme = document.getElementById('settingsTheme').value;
    state.settings.defaultView = document.getElementById('settingsDefaultView').value;
    saveSettings();
    applySettings();
    showToast('success', 'Paramètres enregistrés');
    logMessage('info', 'Paramètres enregistrés');
  });

  document.getElementById('exportBackupButton')?.addEventListener('click', () => exportBackupSql());
  document.getElementById('importBackupButton')?.addEventListener('click', () => importBackupSql());
  document.getElementById('addUserButton')?.addEventListener('click', () => openUserForm());
  document.querySelectorAll('.edit-user').forEach(button => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.id);
      const user = state.users.find(u => u.id === id);
      if (user) openUserForm(user);
    });
  });
  document.querySelectorAll('.delete-user').forEach(button => {
    button.addEventListener('click', () => {
      const id = Number(button.dataset.id);
      deleteUser(id);
    });
  });

  document.getElementById('clearLogsButton')?.addEventListener('click', () => {
    clearAuditLogs();
    renderMain();
    showToast('success', 'Journal d&#39;audit effacé');
    logMessage('warn', 'Journal d’audit effacé');
  });
}

function renderAuditsView() {
  const logs = state.logs || [];
  const counts = logs.reduce((acc, entry) => {
    acc[entry.level] = (acc[entry.level] || 0) + 1;
    return acc;
  }, {});
  const auditHtml = logs.map(entry => `
    <div class="log-entry"><span>[${entry.displayTime}]</span> <strong>${entry.level.toUpperCase()}</strong> — ${entry.message}</div>
  `).join('') || '<p style="color: var(--text-secondary);">Aucune entrée d’audit disponible.</p>';

  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">Audits</div><div style="font-size:13px;color:var(--text-secondary);">Toutes les actions enregistrées</div></div>
    <div class="g3" style="margin-bottom:16px;">
      <div class="metric"><div class="ml">Total</div><div class="mv">${logs.length}</div></div>
      <div class="metric"><div class="ml">Info</div><div class="mv">${counts.info || 0}</div></div>
      <div class="metric"><div class="ml">Warn</div><div class="mv">${counts.warn || 0}</div></div>
      <div class="metric"><div class="ml">Error</div><div class="mv">${counts.error || 0}</div></div>
    </div>
    <div class="card"><div class="ct">Journal d'audit</div>${auditHtml}</div>
  `;
}

function renderJournalView() {
  const globalEntries = state.logs.map(entry => ({
    time: entry.displayTime,
    level: entry.level,
    message: entry.message
  }));
  const studentEntries = state.currentStudent?.journal?.map(item => ({
    time: `${item.date || ''} ${item.heure || ''}`.trim(),
    level: 'info',
    message: `${item.user || 'Système'} — ${item.action}`
  })) || [];
  const globalHtml = globalEntries.map(entry => `
    <div class="log-entry"><span>${entry.time}</span> <strong>${entry.level.toUpperCase()}</strong> — ${entry.message}</div>
  `).join('') || '<p style="color: var(--text-secondary);">Aucune activité globale enregistrée.</p>';
  const studentHtml = studentEntries.map(entry => `
    <div class="log-entry"><span>${entry.time}</span> ${entry.message}</div>
  `).join('') || '<p style="color: var(--text-secondary);">Aucune entrée de journal pour l’étudiant sélectionné.</p>';

  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">Journal d'activité</div><div style="font-size:13px;color:var(--text-secondary);">Historique global des actions et journal par étudiant</div></div>
    <div class="g2" style="margin-bottom:16px;">
      <div class="card"><div class="ct">Entrées globales</div>${globalHtml}</div>
      <div class="card"><div class="ct">Journal de l'étudiant sélectionné</div>${studentHtml}</div>
    </div>
  `;
}

function renderDossiersView() {
  const allDossiers = state.students.map(s => {
    const solde = (s.finance?.totalAnnuel || 0) - (s.finance?.paye || 0);
    return {
      id: s.id,
      nom: `${s.prenom} ${s.nom}`,
      filiere: s.filiere || 'N/C',
      statut: s.statut || 'N/C',
      boursier: s.boursier,
      redoublant: s.redoublant,
      transfert: s.transfert,
      abandon: s.abandon,
      solde,
      alertes: (s.alertes || []).length
    };
  });

  const filieres = ['Toutes', ...new Set(allDossiers.map(d => d.filiere))];
  const filtered = allDossiers.filter(d => state.dossierFilterFiliere === 'Toutes' || d.filiere === state.dossierFilterFiliere);

  const sorted = [...filtered].sort((a, b) => {
    if (state.dossierSortBy === 'solde') return b.solde - a.solde;
    if (state.dossierSortBy === 'statut') return a.statut.localeCompare(b.statut, 'fr');
    if (state.dossierSortBy === 'boursier') return (b.boursier === true) - (a.boursier === true);
    return a.nom.localeCompare(b.nom, 'fr');
  });

  const latePayments = allDossiers.filter(d => d.solde > 0);
  const boursiers = allDossiers.filter(d => d.boursier);
  const redoublants = allDossiers.filter(d => d.redoublant);
  const abandons = allDossiers.filter(d => d.abandon);

  const rows = sorted.map(d => `
    <tr class="dossier-row" data-id="${d.id}">
      <td>${d.nom}</td>
      <td>${d.filiere}</td>
      <td>${d.statut}</td>
      <td>${d.boursier ? 'Oui' : 'Non'}</td>
      <td>${d.redoublant ? 'Oui' : 'Non'}</td>
      <td>${d.abandon ? 'Oui' : 'Non'}</td>
      <td>${d.solde > 0 ? fmtDH(d.solde) : '0 FCFA'}</td>
      <td>${d.alertes}</td>
    </tr>
  `).join('');

  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">État des dossiers</div><div style="font-size:13px;color:var(--text-secondary);">Suivi des dossiers étudiants par statut</div></div>
    <div class="g4" style="margin-bottom:16px;">
      <div class="metric"><div class="ml">Étudiants</div><div class="mv">${allDossiers.length}</div></div>
      <div class="metric"><div class="ml">Boursiers</div><div class="mv">${boursiers.length}</div></div>
      <div class="metric"><div class="ml">Redoublants</div><div class="mv">${redoublants.length}</div></div>
      <div class="metric"><div class="ml">Solde dû</div><div class="mv">${latePayments.length}</div></div>
    </div>
    <div class="card" style="margin-bottom:16px;">
      <div class="ct">Filtres</div>
      <div class="field-group" style="margin-bottom:12px;"><label>Filière</label><select id="dossierFilterFiliere">${filieres.map(f => `<option value="${f}"${state.dossierFilterFiliere === f ? ' selected' : ''}>${f}</option>`).join('')}</select></div>
      <div class="field-group"><label>Trier par</label><select id="dossierSortBy"><option value="nom"${state.dossierSortBy === 'nom' ? ' selected' : ''}>Nom</option><option value="solde"${state.dossierSortBy === 'solde' ? ' selected' : ''}>Solde</option><option value="statut"${state.dossierSortBy === 'statut' ? ' selected' : ''}>Statut</option><option value="boursier"${state.dossierSortBy === 'boursier' ? ' selected' : ''}>Boursier</option></select></div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;"><button class="btn" type="button" id="dossierResetFilters">Réinitialiser</button></div>
    </div>
    <div class="card" style="overflow-x:auto;">
      <div class="ct">Table des dossiers</div>
      <div class="table-wrap"><table><thead><tr><th>Étudiant</th><th>Filière</th><th>Statut</th><th>Boursier</th><th>Redoublant</th><th>Abandon</th><th>Solde</th><th>Alertes</th></tr></thead><tbody>${rows || '<tr><td colspan="8" style="color:var(--text-secondary);text-align:center;">Aucun dossier disponible.</td></tr>'}</tbody></table></div>
    </div>
  `;

  document.getElementById('dossierFilterFiliere')?.addEventListener('change', event => {
    state.dossierFilterFiliere = event.target.value;
    renderDossiersView();
  });
  document.getElementById('dossierSortBy')?.addEventListener('change', event => {
    state.dossierSortBy = event.target.value;
    renderDossiersView();
  });
  document.getElementById('dossierResetFilters')?.addEventListener('click', () => {
    state.dossierFilterFiliere = 'Toutes';
    state.dossierSortBy = 'nom';
    renderDossiersView();
  });
  document.querySelectorAll('.dossier-row').forEach(row => {
    row.addEventListener('click', async () => {
      const id = Number(row.dataset.id);
      if (!id) return;
      state.view = '';
      setActiveNav('');
      await selectStudent(id);
      renderMain();
    });
  });
}

function renderDashboard() {
  const total = state.students.length;
  const diplomes = state.students.filter(s => s.statut === 'Diplômée' || s.statut === 'Diplômé').length;
  const alertes = state.students.reduce((count, s) => count + (s.alertes || []).filter(a => a.type === 'danger' || a.type === 'warn').length, 0);
  const totalDu = state.students.reduce((sum, s) => sum + ((s.finance?.totalAnnuel || 0) - (s.finance?.paye || 0)), 0);
  const totalPaye = state.students.reduce((sum, s) => sum + (s.finance?.paye || 0), 0);
  const filieres = {};
  state.students.forEach(s => { filieres[s.filiere] = (filieres[s.filiere] || 0) + 1; });
  const filieresHtml = Object.entries(filieres).map(([name, count]) => `
    <div class="bar-wrap"><div class="bar-label"><span>${name}</span><span>${count}</span></div><div class="bar"><div class="bar-fill" style="width:${Math.round((count / total) * 100)}%;background:var(--accent)"></div></div></div>`).join('');
  const risqueHtml = state.students.filter(s => s.redoublant || s.abandon || (s.alertes || []).some(a => a.type === 'danger')).map(s => {
    const score = s.abandon ? 'Élevé' : s.redoublant ? 'Moyen' : 'Faible';
    const cls = score === 'Élevé' ? 'risk-high' : score === 'Moyen' ? 'risk-med' : 'risk-low';
    return `
      <tr><td style="display:flex;align-items:center;gap:10px">${createAvatar(s, 26)}<span>${s.prenom} ${s.nom}</span></td><td>${s.filiere}</td><td><span class="badge ${s.statut === 'En cours' ? 'badge-blue' : s.statut === 'Abandon' ? 'badge-red' : 'badge-green'}">${s.statut}</span></td><td class="${cls}">${score}</td></tr>`;
  }).join('');

  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb"><span>Tableau de bord</span></div><div style="font-size:13px;color:var(--text-secondary);">${new Date().toLocaleDateString('fr-FR', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}</div></div>
    <div class="g4" style="margin-bottom:16px;"><div class="metric"><div class="ml">Effectif global</div><div class="mv">${total}</div></div><div class="metric"><div class="ml">Diplômés</div><div class="mv">${diplomes}</div></div><div class="metric"><div class="ml">Boursiers</div><div class="mv">${state.students.filter(s => s.boursier).length}</div></div><div class="metric"><div class="ml">Alertes</div><div class="mv">${alertes}</div></div></div>
    <div class="g2"><div class="card"><div class="ct">Situation financière</div><div class="metric"><div class="ml">Total encaissé</div><div class="mv">${fmtDH(totalPaye)}</div></div><div class="metric"><div class="ml">Solde restant</div><div class="mv" style="color:${totalDu > 0 ? 'var(--danger)' : 'var(--success)'}">${fmtDH(totalDu)}</div></div></div><div class="card"><div class="ct">Filières</div>${filieresHtml}</div></div>
    <div class="card" style="margin-top:14px;"><div class="ct">Étudiants à suivre</div><div class="table-wrap"><table><thead><tr><th>Étudiant</th><th>Filière</th><th>Statut</th><th>Risque</th></tr></thead><tbody>${risqueHtml || '<tr><td colspan="4" style="color:var(--text-secondary);text-align:center;">Aucun étudiant à risque</td></tr>'}</tbody></table></div></div>`;
}

async function handleNavigation() {
  document.getElementById('nav-dashboard').addEventListener('click', () => {
    setActiveNav('dashboard');
    renderMain();
  });
  const navProm = document.getElementById('nav-promotions');
  if (navProm) navProm.addEventListener('click', () => {
    setActiveNav('promotions');
    renderMain();
  });
  const navDossiers = document.getElementById('nav-dossiers');
  if (navDossiers) navDossiers.addEventListener('click', () => {
    setActiveNav('dossiers');
    renderMain();
  });
  const navSettings = document.getElementById('nav-settings');
  if (navSettings) navSettings.addEventListener('click', () => {
    setActiveNav('settings');
    renderMain();
  });
  const navAudits = document.getElementById('nav-audits');
  if (navAudits) navAudits.addEventListener('click', () => {
    setActiveNav('audits');
    renderMain();
  });
  const navJournal = document.getElementById('nav-journal');
  if (navJournal) navJournal.addEventListener('click', () => {
    setActiveNav('journal');
    renderMain();
  });
}

function bindSearch() {
  const searchInput = document.getElementById('promotionSearchInput');
  if (!searchInput) return;
  searchInput.addEventListener('input', async event => {
    state.query = event.target.value;
    clearTimeout(state.searchDebounce);
    state.searchDebounce = setTimeout(async () => {
      await refreshStudents();
    }, 240);
  });
}

function renderSearchResults() {
  const students = state.students || [];
  const html = `
    <div class="top-bar"><div class="breadcrumb">Recherche</div><div style="font-size:13px;color:var(--text-secondary);">Résultats pour « ${state.query || ''} »</div></div>
    <div style="padding:18px">
      ${students.length===0?`<p style="color:var(--text-secondary)">Aucun résultat</p>`:`<div class="table-wrap"><table><thead><tr><th>Étudiant</th><th>Filière</th><th>Promotion</th></tr></thead><tbody>${students.map(s=>`<tr data-id="${s.id}"><td>${s.prenom} ${s.nom}</td><td>${s.filiere||'Non renseigné'}</td><td>${makePromotionName(s)||'—'}</td></tr>`).join('')}</tbody></table></div>`}
    </div>
  `;
  document.getElementById('mainPanel').innerHTML = html;
  document.querySelectorAll('#mainPanel tr[data-id]').forEach(tr => {
    tr.addEventListener('click', async () => {
      const id = Number(tr.getAttribute('data-id'));
      if (!id) return;
      await selectStudent(id);
      renderMain();
    });
  });
}

function renderLoginView() {
  renderMainNav();
  document.getElementById('mainPanel').innerHTML = `
    <div class="login-page">
      <div class="login-panel">
        <div class="login-header" style="display:grid;gap:10px;align-items:center;">
          <h1>Connexion</h1>
          <p style="margin:0;color:var(--text-secondary);max-width:420px">Accédez à IFIM Social Link, votre application locale de gestion des dossiers sociaux étudiants.</p>
          <p style="margin:0;color:var(--text-secondary)">Entrez vos identifiants pour continuer.</p>
        </div>
        <form id="loginForm">
          <div class="field-group"><label>Nom d'utilisateur</label><input name="username" required autocomplete="username" /></div>
          <div class="field-group"><label>Mot de passe</label><input type="password" name="password" required autocomplete="current-password" /></div>
          <div class="login-actions">
            <button type="submit" class="btn btn-primary">Se connecter</button>
          </div>
        </form>
      </div>
    </div>
  `;
  const loginForm = document.getElementById('loginForm');
  loginForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const username = formData.get('username')?.toString().trim();
    const password = formData.get('password')?.toString().trim();
    if (!username || !password) {
      showToast('error', 'Veuillez renseigner vos identifiants');
      return;
    }
    const user = await authenticateUser(username, password);
    if (!user) {
      showToast('error', 'Identifiants invalides');
      return;
    }
    state.authenticated = true;
    state.user = {
      id: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      role: user.role || 'user'
    };
    state.view = 'dashboard';
    renderMain();
    showToast('success', `Bienvenue ${state.user.displayName}`);
  });
}

function renderHomeView() {
  const welcome = state.user?.name || 'Utilisateur';
  const total = state.students.length;
  const diplomes = state.students.filter(s => s.statut === 'Diplômée' || s.statut === 'Diplômé').length;
  document.getElementById('mainPanel').innerHTML = `
    <div class="top-bar"><div class="breadcrumb">Accueil</div><div style="font-size:13px;color:var(--text-secondary);">Bienvenue sur UniGestion</div></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;">
      <div style="flex:1;min-width:260px;">
        <h2 style="margin:0 0 10px;">Bonjour ${welcome}</h2>
        <p style="margin:0;color:var(--text-secondary);">Vous êtes maintenant connecté. Commencez par consulter vos promotions ou l’état des dossiers.</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-primary" type="button" id="goPromotions">Promotions</button>
        <button class="btn" type="button" id="goDossiers">État des dossiers</button>
      </div>
    </div>
    <div class="g3" style="margin-top:22px;">
      <div class="metric"><div class="ml">Étudiants</div><div class="mv">${total}</div></div>
      <div class="metric"><div class="ml">Diplômés</div><div class="mv">${diplomes}</div></div>
      <div class="metric"><div class="ml">Promotions</div><div class="mv">${Object.keys(computePromotions()).length}</div></div>
    </div>
  `;
  document.getElementById('goPromotions')?.addEventListener('click', () => {
    setActiveNav('promotions');
    renderMain();
  });
  document.getElementById('goDossiers')?.addEventListener('click', () => {
    setActiveNav('dossiers');
    renderMain();
  });
}

async function initializeApp() {
  state.settings = loadSettings();
  applySettings();
  await loadUsersFromBackend();
  document.getElementById('addStudentButton')?.addEventListener('click', () => openStudentForm());
  const startView = state.settings.defaultView || 'promotions';
  state.view = state.authenticated ? startView : 'login';
  setActiveNav(state.view);
  renderMain();
  logMessage('info', `Application démarrée — vue ${state.view} affichée`);

  // Keep dashboard amounts up-to-date by polling while on dashboard
  setInterval(async () => {
    if (state.authenticated && state.view === 'dashboard') {
      await refreshStudents();
    }
  }, 5000);
}

window.addEventListener('DOMContentLoaded', initializeApp);
