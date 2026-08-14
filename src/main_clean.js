const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const dataFile = path.join(app.getPath('userData'), 'students.json');
const promotionsFile = path.join(app.getPath('userData'), 'promotions.json');
const usersFile = path.join(app.getPath('userData'), 'users.json');

function ensureDataFile() {
  const dir = path.dirname(dataFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(dataFile)) {
    fs.writeFileSync(dataFile, JSON.stringify(getSeedStudents(), null, 2), 'utf-8');
  }
}

function ensureUsersFile() {
  const dir = path.dirname(usersFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(usersFile)) {
    const { salt, hash } = hashPassword('admin123');
    const defaultUsers = [
      { id: 1, username: 'superadmin', displayName: 'Super Admin', role: 'super_admin', passwordHash: hash, salt }
    ];
    fs.writeFileSync(usersFile, JSON.stringify(defaultUsers, null, 2), 'utf-8');
  }
}

function readUsers() {
  ensureUsersFile();
  try {
    return JSON.parse(fs.readFileSync(usersFile, 'utf-8')) || [];
  } catch (error) {
    console.error('Error reading users.json', error);
    const { salt, hash } = hashPassword('admin123');
    const defaultUsers = [
      { id: 1, username: 'superadmin', displayName: 'Super Admin', role: 'super_admin', passwordHash: hash, salt }
    ];
    fs.writeFileSync(usersFile, JSON.stringify(defaultUsers, null, 2), 'utf-8');
    return defaultUsers;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 310000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

function verifyPassword(user, password) {
  if (!user || !user.passwordHash || !user.salt) return false;
  const hash = crypto.pbkdf2Sync(password, user.salt, 310000, 32, 'sha256').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.passwordHash, 'hex'));
}

function normalizeUsers(users) {
  let updated = false;
  const normalized = users.map(user => {
    const normalizedUser = { ...user };
    if (typeof normalizedUser.password === 'string') {
      if (normalizedUser.password.length > 0) {
        const { salt, hash } = hashPassword(normalizedUser.password);
        normalizedUser.passwordHash = hash;
        normalizedUser.salt = salt;
      }
      delete normalizedUser.password;
      updated = true;
    }
    if (!normalizedUser.passwordHash && normalizedUser.salt) {
      delete normalizedUser.salt;
      updated = true;
    }
    return normalizedUser;
  });
  if (updated) {
    fs.writeFileSync(usersFile, JSON.stringify(normalized, null, 2), 'utf-8');
  }
  return normalized;
}

function writeUsers(users) {
  const normalized = normalizeUsers(users);
  fs.writeFileSync(usersFile, JSON.stringify(normalized, null, 2), 'utf-8');
}

function getUsers() {
  return readUsers();
}

function authenticateUser(username, password) {
  const users = readUsers();
  const user = users.find(user => user.username === username);
  if (!user) return null;
  if (user.password && user.password === password) {
    const { salt, hash } = hashPassword(password);
    user.passwordHash = hash;
    user.salt = salt;
    delete user.password;
    writeUsers(users);
    return user;
  }
  if (verifyPassword(user, password)) return user;
  return null;
}

function getSeedStudents() {
  return [
    {
      id: 1,
      prenom: 'Amina',
      nom: 'Bensalah',
      initiales: 'AB',
      av: 'av-blue',
      naissance: '12 mars 2001',
      lieuNaissance: 'Casablanca',
      cin: 'BK123456',
      nationalite: 'Marocaine',
      religion: 'Islam',
      groupeSanguin: 'A+',
      genre: 'Féminin',
      handicap: 'Aucun',
      langue: 'Arabe, Français, Anglais',
      email: 'amina.bensalah@etud.ac.ma',
      tel: '+212 6 61 23 45 67',
      adresse: '14 rue Al Fida, Casablanca',
      ville: 'Casablanca',
      codePostal: '20250',
      filiere: 'Génie Informatique',
      niveau: 'Master 2',
      anneeEntree: 2019,
      anneeSortie: 2024,
      statut: 'Diplômée',
      statutDot: 'dot-green',
      redoublant: false,
      transfert: false,
      abandon: false,
      boursier: true,
      typeBourse: 'Bourse nationale excellence',
      montantBourse: '1 500 FCFA/mois',
      situationFamiliale: 'Célibataire',
      logement: 'Résidence familiale',
      niveauVie: 'Moyen supérieur',
      fratrie: 2,
      rangFratrie: 'Aînée',
      enfants: 0,
      pere: { nom: 'Karim Bensalah', profession: 'Ingénieur', tel: '+212 6 70 11 22 33', vivant: true, niveau: 'Bac+5' },
      mere: { nom: 'Fatima Zahra Ouhbi', profession: 'Enseignante', tel: '+212 6 55 44 33 22', vivant: true, niveau: 'Bac+3' },
      urgence: { nom: 'Karim Bensalah', lien: 'Père', tel: '+212 6 70 11 22 33', tel2: '+212 6 55 44 33 22', medecin: 'Dr. Amrani — +212 5 22 11 22 33', assurance: 'CNOPS — N° 12345678' },
      finance: { totalAnnuel: 18000, paye: 18000, echeances: [ { label: '1ère tranche', montant: 6000, date: '15 sept 2023', statut: 'Payé' }, { label: '2ème tranche', montant: 6000, date: '15 janv 2024', statut: 'Payé' }, { label: '3ème tranche', montant: 6000, date: '15 avr 2024', statut: 'Payé' } ] },
      inscriptions: [ { annee: '2023-2024', statut: 'Validée', frais: 'Payé', date: '01 sept 2023' }, { annee: '2022-2023', statut: 'Validée', frais: 'Payé', date: '02 sept 2022' } ],
      alertes: [ { type: 'success', titre: 'Dossier complet', desc: 'Toutes les pièces requises sont présentes et validées.' }, { type: 'info', titre: 'Diplômée — juin 2024', desc: 'Le certificat de diplôme a été émis et archivé.' } ],
      journal: [ { date: '10 juin 2024', heure: '09:14', user: 'Admin Bennis', action: 'Attestation de diplôme ajoutée' }, { date: '15 sept 2023', heure: '14:30', user: 'Système', action: 'Paiement 1ère tranche confirmé' } ],
      diplomes: [ { titre: 'Master Génie Informatique', annee: 2024, mention: 'Très bien', etablissement: 'Académie' }, { titre: 'Licence Informatique', annee: 2022, mention: 'Bien', etablissement: 'Académie' } ],
      parcours: [ { annee: 2024, titre: 'Obtention du Master', type: 'green', desc: 'Diplômée avec mention Très bien' }, { annee: 2022, titre: 'Obtention de la Licence', type: 'green', desc: 'Mention Bien' } ],
      docs: [ { nom: 'Attestation de diplôme', date: '15 juin 2024', statut: 'Validé' }, { nom: 'Relevé de notes Master', date: '10 juin 2024', statut: 'Validé' } ],
      photo: null
    },
    {
      id: 2,
      prenom: 'Youssef',
      nom: 'El Mourabit',
      initiales: 'YM',
      av: 'av-amber',
      naissance: '5 juillet 1999',
      lieuNaissance: 'Rabat',
      cin: 'M789012',
      nationalite: 'Marocaine',
      religion: 'Islam',
      groupeSanguin: 'O+',
      genre: 'Masculin',
      handicap: 'Aucun',
      langue: 'Arabe, Français',
      email: 'y.elmourabit@etud.ac.ma',
      tel: '+212 6 78 90 12 34',
      adresse: '7 avenue Ibn Sina, Rabat',
      ville: 'Rabat',
      codePostal: '10000',
      filiere: 'Droit des Affaires',
      niveau: 'Master 1',
      anneeEntree: 2018,
      anneeSortie: null,
      statut: 'En cours',
      statutDot: 'dot-amber',
      redoublant: true,
      transfert: false,
      abandon: false,
      boursier: false,
      typeBourse: null,
      montantBourse: null,
      situationFamiliale: 'Marié',
      logement: 'Appartement personnel',
      niveauVie: 'Moyen',
      fratrie: 4,
      rangFratrie: '3ème',
      enfants: 1,
      pere: { nom: 'Hassan El Mourabit', profession: 'Commerçant', tel: '+212 6 60 22 33 44', vivant: true, niveau: 'Baccalauréat' },
      mere: { nom: 'Khadija Tahiri', profession: '—', tel: '—', vivant: false, niveau: 'Collège' },
      urgence: { nom: 'Samira El Mourabit', lien: 'Épouse', tel: '+212 6 79 88 77 66', tel2: '+212 6 60 22 33 44', medecin: 'Dr. Idrissi — +212 5 37 22 33 44', assurance: 'CNSS — N° 87654321' },
      finance: { totalAnnuel: 15000, paye: 10000, echeances: [ { label: '1ère tranche', montant: 5000, date: '15 sept 2023', statut: 'Payé' }, { label: '3ème tranche', montant: 5000, date: '15 avr 2024', statut: 'En retard' } ] },
      inscriptions: [ { annee: '2023-2024', statut: 'Validée', frais: 'Partiel', date: '05 sept 2023' } ],
      alertes: [ { type: 'danger', titre: 'Paiement en retard', desc: 'La 3ème tranche (5 000 FCFA) est due.' }, { type: 'warn', titre: 'Redoublant', desc: 'Suivi renforcé recommandé.' } ],
      journal: [ { date: '20 mai 2024', heure: '10:45', user: 'Admin Bennis', action: 'Relance paiement envoyée' } ],
      diplomes: [ { titre: 'Licence Droit', annee: 2022, mention: 'Passable', etablissement: 'Académie' } ],
      parcours: [ { annee: 2022, titre: 'Obtention de la Licence', type: 'green', desc: 'Mention Bien' } ],
      docs: [ { nom: 'Relevé de notes Licence', date: '20 juil 2022', statut: 'Validé' } ],
      photo: null
    },
    {
      id: 3,
      prenom: 'Sofia',
      nom: 'Naciri',
      initiales: 'SN',
      av: 'av-teal',
      naissance: '22 novembre 2002',
      lieuNaissance: 'Fès',
      cin: 'GK456789',
      nationalite: 'Marocaine',
      religion: 'Islam',
      groupeSanguin: 'B+',
      genre: 'Féminin',
      handicap: 'Malvoyante (compensé)',
      langue: 'Arabe, Français, Espagnol',
      email: 's.naciri@etud.ac.ma',
      tel: '+212 6 52 34 56 78',
      adresse: '3 rue Moulay Youssef, Fès',
      ville: 'Fès',
      codePostal: '30000',
      filiere: 'Médecine',
      niveau: 'Année 3',
      anneeEntree: 2021,
      anneeSortie: null,
      statut: 'En cours',
      statutDot: 'dot-green',
      redoublant: false,
      transfert: true,
      abandon: false,
      boursier: true,
      typeBourse: 'Bourse sociale',
      montantBourse: '800 FCFA/mois',
      situationFamiliale: 'Célibataire',
      logement: 'Cité universitaire',
      niveauVie: 'Moyen',
      fratrie: 3,
      rangFratrie: 'Cadette',
      enfants: 0,
      pere: { nom: 'Nabil Naciri', profession: 'Médecin', tel: '+212 6 71 23 45 67', vivant: true, niveau: 'Doctorat' },
      mere: { nom: 'Leila Chraibi', profession: 'Pharmacienne', tel: '+212 6 62 34 56 78', vivant: true, niveau: 'Bac+5' },
      urgence: { nom: 'Nabil Naciri', lien: 'Père', tel: '+212 6 71 23 45 67', tel2: '+212 6 62 34 56 78', medecin: 'CHU Fès — Médecine interne', assurance: 'CNOPS — N° 22334455' },
      finance: { totalAnnuel: 22000, paye: 22000, echeances: [ { label: '1ère tranche', montant: 8000, date: '10 sept 2023', statut: 'Payé' }, { label: '3ème tranche', montant: 7000, date: '10 avr 2024', statut: 'Payé' } ] },
      inscriptions: [ { annee: '2023-2024', statut: 'Validée', frais: 'Payé', date: '08 sept 2023' } ],
      alertes: [ { type: 'info', titre: 'Transfert archivé', desc: 'Dossier de transfert validé.' } ],
      journal: [ { date: '10 avr 2024', heure: '09:00', user: 'Système', action: 'Paiement confirmé' } ],
      diplomes: [ { titre: 'Baccalauréat Sciences de la vie', annee: 2021, mention: 'Excellente', etablissement: 'Lycée Moulay Idriss' } ],
      parcours: [ { annee: 2022, titre: 'Transfert accepté', type: 'blue', desc: 'Depuis Faculté de Médecine de Fès' } ],
      docs: [ { nom: 'Dossier de transfert', date: '15 sept 2022', statut: 'Validé' } ],
      photo: null
    }
  ];
}

function readData() {
  ensureDataFile();
  try {
    return JSON.parse(fs.readFileSync(dataFile, 'utf-8'));
  } catch (error) {
    console.error('Error reading students.json', error);
    const data = getSeedStudents();
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf-8');
    return data;
  }
}

function ensurePromotionsFile() {
  const dir = path.dirname(promotionsFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(promotionsFile)) {
    fs.writeFileSync(promotionsFile, JSON.stringify({}, null, 2), 'utf-8');
  }
}

function readPromotions() {
  ensurePromotionsFile();
  try {
    return JSON.parse(fs.readFileSync(promotionsFile, 'utf-8'));
  } catch (e) {
    console.error('Error reading promotions.json', e);
    fs.writeFileSync(promotionsFile, JSON.stringify({}, null, 2), 'utf-8');
    return {};
  }
}

function writePromotions(p) {
  fs.writeFileSync(promotionsFile, JSON.stringify(p, null, 2), 'utf-8');
}

function escapeSql(value) {
  if (value === null || value === undefined) return 'NULL';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return `'${text.replace(/'/g, "''")}'`;
}

function generateSqlBackup() {
  const students = readData();
  const promotions = readPromotions();
  const users = readUsers();

  const lines = [];
  lines.push('PRAGMA foreign_keys = OFF;');
  lines.push('BEGIN TRANSACTION;');
  lines.push('CREATE TABLE IF NOT EXISTS students (id INTEGER PRIMARY KEY, data TEXT);');
  lines.push('CREATE TABLE IF NOT EXISTS promotions (name TEXT PRIMARY KEY, data TEXT);');
  lines.push('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT, displayName TEXT, role TEXT, passwordHash TEXT, salt TEXT);');

  students.forEach(student => {
    const data = JSON.stringify(student).replace(/'/g, "''");
    lines.push(`INSERT INTO students (id, data) VALUES (${Number(student.id) || 0}, '${data}');`);
  });

  Object.entries(promotions).forEach(([name, payload]) => {
    const data = JSON.stringify(payload).replace(/'/g, "''");
    const nameEscaped = name.replace(/'/g, "''");
    lines.push(`INSERT INTO promotions (name, data) VALUES ('${nameEscaped}', '${data}');`);
  });

  users.forEach(user => {
    lines.push(`INSERT INTO users (id, username, displayName, role, passwordHash, salt) VALUES (${Number(user.id) || 0}, ${escapeSql(user.username)}, ${escapeSql(user.displayName || user.username)}, ${escapeSql(user.role)}, ${escapeSql(user.passwordHash)}, ${escapeSql(user.salt)});`);
  });

  lines.push('COMMIT;');
  return lines.join('\n');
}

function writeBackupSql(filePath) {
  const sql = generateSqlBackup();
  fs.writeFileSync(filePath, sql, 'utf-8');
}

function splitSqlValues(text) {
  const values = [];
  let current = '';
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === "'") {
      current += char;
      i++;
      while (i < text.length) {
        current += text[i];
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            current += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
    } else if (char === ',') {
      values.push(current.trim());
      current = '';
      i++;
    } else {
      current += char;
      i++;
    }
  }
  if (current.trim()) values.push(current.trim());
  return values;
}

function parseSqlValue(value) {
  const trimmed = value.trim();
  if (trimmed === 'NULL') return null;
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    const inner = trimmed.slice(1, -1);
    return inner.replace(/''/g, "'");
  }
  if (!Number.isNaN(Number(trimmed))) return Number(trimmed);
  return trimmed;
}

function parseInsertValues(line) {
  const match = line.match(/^INSERT INTO \w+ \(([^)]+)\) VALUES \((.+)\);$/i);
  if (!match) return null;
  const fields = match[1].split(',').map(f => f.trim());
  const values = splitSqlValues(match[2]);
  if (fields.length !== values.length) return null;
  const result = {};
  fields.forEach((field, index) => {
    result[field] = parseSqlValue(values[index]);
  });
  return result;
}

function importBackupSql(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const students = [];
  const promotions = {};
  const users = [];

  lines.forEach(line => {
    if (!line.toUpperCase().startsWith('INSERT INTO')) return;
    const record = parseInsertValues(line);
    if (!record) return;
    const table = line.match(/^INSERT INTO (\w+)/i)?.[1]?.toLowerCase();
    if (table === 'students') {
      try {
        const data = typeof record.data === 'string' ? JSON.parse(record.data) : null;
        if (data) students.push(data);
      } catch (error) {
        console.warn('Failed to parse student data', error);
      }
    } else if (table === 'promotions') {
      try {
        const data = typeof record.data === 'string' ? JSON.parse(record.data) : null;
        if (data) promotions[record.name] = data;
      } catch (error) {
        console.warn('Failed to parse promotion data', error);
      }
    } else if (table === 'users') {
      users.push({
        id: Number(record.id) || Date.now(),
        username: record.username || '',
        displayName: record.displayName || record.username || '',
        role: record.role || 'user',
        passwordHash: record.passwordHash || null,
        salt: record.salt || null
      });
    }
  });

  if (students.length) writeData(students);
  if (Object.keys(promotions).length) writePromotions(promotions);
  if (users.length) writeUsers(users);
}

function writeData(data) {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf-8');
}

function getStudents() {
  return readData().map(student => ({
    id: student.id,
    prenom: student.prenom,
    nom: student.nom,
    initiales: student.initiales,
    av: student.av,
    filiere: student.filiere,
    promotion: student.promotion,
    anneeEntree: student.anneeEntree,
    anneeSortie: student.anneeSortie,
    niveau: student.niveau,
    statut: student.statut,
    statutDot: student.statutDot,
    matricule: student.matricule || null,
    photo: student.photo,
    redoublant: Boolean(student.redoublant),
    transfert: Boolean(student.transfert),
    abandon: Boolean(student.abandon),
    boursier: Boolean(student.boursier),
    tel: student.tel || '',
    finance: {
      totalAnnuel: Number((student.finance && student.finance.totalAnnuel) || 0),
      paye: Number((student.finance && student.finance.paye) || 0)
    },
    alertes: student.alertes || []
  }));
}

function getStudent(id) {
  return readData().find(student => String(student.id) === String(id)) || null;
}

function searchStudents(query) {
  const normalized = String(query || '').trim().toLowerCase();
  if (!normalized) return getStudents();
  return getStudents().filter(student => (`${student.prenom} ${student.nom}`.toLowerCase().includes(normalized)));
}

function updateStudentPhoto(id, dataUrl) {
  const students = readData();
  const student = students.find(item => String(item.id) === String(id));
  if (!student) return false;
  student.photo = dataUrl;
  writeData(students);
  return true;
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .trim();
}

function buildPromoCode(promotion) {
  const text = normalizeText(promotion);
  const yearMatch = text.match(/(19|20)\d{2}/);
  if (yearMatch) return yearMatch[0].slice(-2);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words.map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

function buildFiliereCode(filiere) {
  const text = normalizeText(filiere);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  const acronym = words.map(word => word[0]).join('').toUpperCase();
  return acronym.slice(0, 4);
}

function generateMatricule(student, existingStudents) {
  const promoCode = buildPromoCode(student.promotion || student.anneeEntree || '');
  const filiereCode = buildFiliereCode(student.filiere || '');
  if (!promoCode || !filiereCode) return null;
  const prefix = `${promoCode}-${filiereCode}`;
  let maxSeq = 0;
  existingStudents.forEach(item => {
    if (!item.matricule || !item.matricule.startsWith(prefix + '-')) return;
    const parts = item.matricule.split('-');
    const seq = Number(parts[parts.length - 1]);
    if (!Number.isNaN(seq)) maxSeq = Math.max(maxSeq, seq);
  });
  return `${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

function generateNextId() {
  const students = readData();
  const maxId = students.reduce((max, student) => Math.max(max, Number(student.id) || 0), 0);
  return maxId + 1;
}

function createDefaultStudent() {
  return {
    id: null,
    prenom: '',
    nom: '',
    initiales: '',
    av: 'av-blue',
    naissance: '',
    lieuNaissance: '',
    cin: '',
    nationalite: '',
    religion: '',
    groupeSanguin: '',
    genre: '',
    handicap: 'Aucun',
    langue: '',
    email: '',
    tel: '',
    adresse: '',
    ville: '',
    codePostal: '',
    filiere: '',
    niveau: '',
    anneeEntree: null,
    anneeSortie: null,
    statut: 'En cours',
    statutDot: 'dot-gray',
    redoublant: false,
    transfert: false,
    abandon: false,
    boursier: false,
    typeBourse: null,
    montantBourse: null,
    situationFamiliale: '',
    logement: '',
    niveauVie: '',
    fratrie: 0,
    rangFratrie: '',
    enfants: 0,
    pere: { nom: '', profession: '', tel: '', vivant: true, niveau: '' },
    mere: { nom: '', profession: '', tel: '', vivant: true, niveau: '' },
    urgence: { nom: '', lien: '', tel: '', tel2: '', medecin: '', assurance: '' },
    finance: { totalAnnuel: 0, paye: 0, echeances: [] },
    inscriptions: [],
    alertes: [],
    journal: [],
    diplomes: [],
    parcours: [],
    docs: [],
    photo: null
  };
}

function saveStudent(student) {
  const students = readData();
  const others = students.filter(item => String(item.id) !== String(student.id));
  // Normalize finance numbers to avoid string issues (e.g. "18 000")
  if (student && student.finance) {
    student.finance.totalAnnuel = Number(String(student.finance.totalAnnuel || 0).replace(/\s+/g, '')) || 0;
    student.finance.paye = Number(String(student.finance.paye || 0).replace(/\s+/g, '')) || 0;
  }
  if (!student.id) {
    student.id = generateNextId();
    student.initiales = `${student.prenom?.trim()?.charAt(0) || ''}${student.nom?.trim()?.charAt(0) || ''}`.toUpperCase();
    student.matricule = student.matricule || generateMatricule(student, students);
    student.statutDot = student.statut === 'Diplômée' || student.statut === 'Diplômé' ? 'dot-green' : student.statut === 'En cours' ? 'dot-blue' : student.statut === 'Abandon' ? 'dot-red' : 'dot-gray';
    students.push({ ...createDefaultStudent(), ...student });
    writeData(students);
    return student;
  }

  const index = students.findIndex(item => String(item.id) === String(student.id));
  if (index === -1) {
    student.id = generateNextId();
    student.initiales = `${student.prenom?.trim()?.charAt(0) || ''}${student.nom?.trim()?.charAt(0) || ''}`.toUpperCase();
    student.matricule = student.matricule || generateMatricule(student, others);
    student.statutDot = student.statut === 'Diplômée' || student.statut === 'Diplômé' ? 'dot-green' : student.statut === 'En cours' ? 'dot-blue' : student.statut === 'Abandon' ? 'dot-red' : 'dot-gray';
    students.push({ ...createDefaultStudent(), ...student });
  } else {
    const existing = students[index];
    const updatedStudent = { ...existing, ...student };
    const desiredPrefix = generateMatricule(updatedStudent, others)?.replace(/-\d{3}$/, '');
    if (desiredPrefix) {
      const currentPrefix = String(updatedStudent.matricule || '').replace(/-\d{3}$/, '');
      if (!updatedStudent.matricule || currentPrefix !== desiredPrefix) {
        updatedStudent.matricule = generateMatricule(updatedStudent, others);
      }
    }
    updatedStudent.initiales = `${updatedStudent.prenom?.trim()?.charAt(0) || ''}${updatedStudent.nom?.trim()?.charAt(0) || ''}`.toUpperCase();
    updatedStudent.statutDot = updatedStudent.statut === 'Diplômée' || updatedStudent.statut === 'Diplômé' ? 'dot-green' : updatedStudent.statut === 'En cours' ? 'dot-blue' : updatedStudent.statut === 'Abandon' ? 'dot-red' : 'dot-gray';
    students[index] = updatedStudent;
  }
  writeData(students);
  return students[index] || student;
}

function deleteStudent(id) {
  const students = readData();
  const filtered = students.filter(item => String(item.id) !== String(id));
  if (filtered.length === students.length) return false;
  writeData(filtered);
  return true;
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    title: 'IFIM Social Link',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));
}

ipcMain.handle('get-students', () => getStudents());
ipcMain.handle('search-students', (event, query) => searchStudents(query));
ipcMain.handle('get-student', (event, id) => getStudent(id));
ipcMain.handle('save-photo', (event, id, dataUrl) => updateStudentPhoto(id, dataUrl));
ipcMain.handle('save-student', (event, student) => saveStudent(student));
ipcMain.handle('delete-student', (event, id) => deleteStudent(id));
ipcMain.handle('get-promotions', () => readPromotions());
ipcMain.handle('save-promotions', (event, payload) => { writePromotions(payload); return true; });
ipcMain.handle('get-users', () => getUsers());
ipcMain.handle('save-users', (event, users) => { writeUsers(users); return true; });
ipcMain.handle('authenticate-user', (event, username, password) => authenticateUser(username, password));
ipcMain.handle('export-backup-sql', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Exporter la sauvegarde SQL',
    defaultPath: path.join(app.getPath('desktop'), 'unigestion-backup.sql'),
    filters: [{ name: 'SQL', extensions: ['sql'] }]
  });
  if (canceled || !filePath) return { success: false, canceled: true };
  try {
    writeBackupSql(filePath);
    return { success: true, filePath };
  } catch (error) {
    console.error('Backup SQL export failed', error);
    return { success: false, error: error.message };
  }
});
ipcMain.handle('import-backup-sql', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Importer une sauvegarde SQL',
    defaultPath: app.getPath('desktop'),
    filters: [{ name: 'SQL', extensions: ['sql'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths || !filePaths[0]) return { success: false, canceled: true };
  try {
    importBackupSql(filePaths[0]);
    return { success: true, filePath: filePaths[0] };
  } catch (error) {
    console.error('Backup SQL import failed', error);
    return { success: false, error: error.message };
  }
});
ipcMain.handle('open-document', async (event, doc) => {
  try {
    const tempDir = app.getPath('temp');
    const fileName = doc.fileName || doc.nom || `document-${Date.now()}`;
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const tempPath = path.join(tempDir, `${Date.now()}-${safeName}`);
    const matches = /^data:(.+?);base64,(.*)$/.exec(doc.dataUrl || '');
    if (!matches) return false;
    const content = Buffer.from(matches[2], 'base64');
    fs.writeFileSync(tempPath, content);
    await shell.openExternal(`file://${tempPath}`);
    return true;
  } catch (error) {
    console.error('Unable to open document', error);
    return false;
  }
});

app.whenReady().then(() => {
  ensureDataFile();
  ensurePromotionsFile();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
