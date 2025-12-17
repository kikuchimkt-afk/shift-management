// Configuration
const DAYS = ['月', '火', '水', '木', '金', '土', '日'];
const PERIODS = [
    { name: '0限', time: '12:00' },
    { name: '1限', time: '14:30' },
    { name: '2限', time: '16:00' },
    { name: '3限', time: '17:30' },
    { name: '4限', time: '19:00' },
    { name: '5限', time: '20:30' }
];

// State
let appState = {
    adminPassword: '0000',
    tutors: [],
    shifts: {}, // Map of "YYYY-MM-DD-period" -> status
    confirmedShifts: {}, // Map of "YYYY-MM-DD-period" -> { tutorId: status }
    currentUser: null,
    tutorViewMode: 'request'
};

// Date Management
let currentWeekStart = new Date();
// Adjust to nearest Monday
const day = currentWeekStart.getDay();
const diff = currentWeekStart.getDate() - day + (day == 0 ? -6 : 1);
currentWeekStart.setDate(diff);
currentWeekStart.setHours(0, 0, 0, 0);

// DOM Elements
const mainHeader = document.getElementById('main-header');
const loginView = document.getElementById('login-view');
const tutorView = document.getElementById('tutor-view');
const adminView = document.getElementById('admin-view');
const currentUserDisplay = document.getElementById('current-user-display');
const logoutBtn = document.getElementById('logout-btn');

// Modal
const modal = document.getElementById('admin-modal');
const modalList = document.getElementById('modal-tutor-list');

// Init
async function init() {
    setupEventListeners();
    updateWeekDisplay();

    try {
        await fetchAdminPassword();
        fetchTutors();
        // Shifts are fetched when user logs in or week changes
    } catch (e) {
        console.error(e);
    }
}

// --- Date Helpers ---

function getWeekId(date) {
    // Returns "YYYY-MM-DD" of the Monday
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getDateStr(offset) {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${da}`;
}

function changeWeek(offset) {
    currentWeekStart.setDate(currentWeekStart.getDate() + (offset * 7));
    updateWeekDisplay();
    // Re-fetch data for the new week
    fetchShiftsForWeek();
    fetchConfirmedShiftsForWeek();
}

function updateWeekDisplay() {
    const end = new Date(currentWeekStart);
    end.setDate(end.getDate() + 6);

    const fmt = d => `${d.getMonth() + 1}/${d.getDate()}`;
    const text = `${fmt(currentWeekStart)} - ${fmt(end)}`;

    document.getElementById('current-week-display').textContent = text;
    document.getElementById('admin-week-display').textContent = text;
}

// --- Firebase ---

async function fetchAdminPassword() {
    const doc = await db.collection('settings').doc('admin').get();
    if (doc.exists) appState.adminPassword = doc.data().password;
}

function fetchTutors() {
    db.collection('tutors').onSnapshot(snapshot => {
        appState.tutors = [];
        snapshot.forEach(doc => appState.tutors.push(doc.data()));
        updateTutorList();
        if (appState.currentUser?.role === 'admin') renderAdminGrid();
    });
}

let shiftUnsubscribe = null;
let confirmedUnsubscribe = null;

function fetchShiftsForWeek() {
    if (shiftUnsubscribe) shiftUnsubscribe();

    const weekId = getWeekId(currentWeekStart);

    shiftUnsubscribe = db.collection('shifts').doc(`week_${weekId}`).onSnapshot(doc => {
        if (doc.exists) {
            appState.shifts = doc.data();
        } else {
            appState.shifts = {};
        }
        refreshGrid();
    });
}

function fetchConfirmedShiftsForWeek() {
    if (confirmedUnsubscribe) confirmedUnsubscribe();
    const weekId = getWeekId(currentWeekStart);

    confirmedUnsubscribe = db.collection('confirmed_shifts').doc(`week_${weekId}`).onSnapshot(doc => {
        if (doc.exists) {
            appState.confirmedShifts = doc.data();
        } else {
            appState.confirmedShifts = {};
        }
        refreshGrid();
    });
}

function refreshGrid() {
    if (appState.currentUser?.role === 'admin') renderAdminGrid();
    else if (appState.currentUser?.role === 'tutor') renderTutorGrid();
}

// --- Events ---

function setupEventListeners() {
    // Auth
    document.getElementById('tutor-login-form').addEventListener('submit', handleTutorLogin);
    document.getElementById('tutor-register-form').addEventListener('submit', handleTutorRegister);
    document.getElementById('admin-login-form').addEventListener('submit', handleAdminLogin);
    logoutBtn.addEventListener('click', logout);

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`${btn.dataset.tab}-tab`).classList.add('active');
        });
    });

    // Nav
    document.getElementById('prev-week-btn').addEventListener('click', () => changeWeek(-1));
    document.getElementById('next-week-btn').addEventListener('click', () => changeWeek(1));
    document.getElementById('admin-prev-week-btn').addEventListener('click', () => changeWeek(-1));
    document.getElementById('admin-next-week-btn').addEventListener('click', () => changeWeek(1));

    // Login ID Input Listener
    document.getElementById('login-id').addEventListener('input', (e) => {
        const id = e.target.value;
        const tutor = appState.tutors.find(t => t.id === id);
        const display = document.getElementById('login-name-display');
        if (tutor) {
            display.textContent = `${tutor.name} さん、こんにちは！`;
        } else {
            display.textContent = '';
        }
    });

    // Mode
    document.getElementById('mode-request-btn').addEventListener('click', () => setTutorViewMode('request'));
    document.getElementById('mode-confirm-btn').addEventListener('click', () => setTutorViewMode('confirm'));

    // Actions
    document.getElementById('submit-shifts-btn').addEventListener('click', submitShifts);
    document.getElementById('add-tutor-form').addEventListener('submit', handleAdminAddTutor);

    // Modal
    document.querySelector('.close-modal').addEventListener('click', () => modal.classList.remove('active'));
    document.getElementById('save-confirmed-shifts-btn').addEventListener('click', saveConfirmedShifts);
}

// --- Logic ---

async function handleTutorLogin(e) {
    e.preventDefault();
    const id = document.getElementById('login-id').value;
    const pass = document.getElementById('login-pass').value;
    const tutor = appState.tutors.find(t => t.id === id && t.password === pass);
    if (tutor) loginUser({ ...tutor, role: 'tutor' });
    else alert('IDまたはパスワードが違います');
}

async function handleTutorRegister(e) {
    e.preventDefault();
    const name = document.getElementById('reg-name').value;
    const id = document.getElementById('reg-id').value;
    const pass = document.getElementById('reg-pass').value;

    if (appState.tutors.some(t => t.id === id)) return alert('ID使用済み');

    try {
        await db.collection('tutors').doc(id).set({ id, name, password: pass });
        loginUser({ id, name, password: pass, role: 'tutor' });
    } catch (e) { alert('エラー'); }
}

async function handleAdminLogin(e) {
    e.preventDefault();
    if (document.getElementById('admin-pass').value === appState.adminPassword) {
        loginUser({ name: '管理者', role: 'admin' });
    } else alert('パスワードが違います');
}

function loginUser(user) {
    appState.currentUser = user;
    loginView.classList.remove('active');
    mainHeader.style.display = 'flex';
    currentUserDisplay.textContent = user.name;

    fetchShiftsForWeek();
    fetchConfirmedShiftsForWeek();

    if (user.role === 'admin') {
        adminView.classList.add('active');
        updateTutorList();
    } else {
        tutorView.classList.add('active');
        setTutorViewMode('request');
    }
}

function logout() {
    location.reload(); // Simple reset
}

function setTutorViewMode(mode) {
    appState.tutorViewMode = mode;
    document.getElementById('mode-request-btn').classList.toggle('active', mode === 'request');
    document.getElementById('mode-confirm-btn').classList.toggle('active', mode === 'confirm');
    document.getElementById('tutor-action-bar').style.display = mode === 'request' ? 'flex' : 'none';
    renderTutorGrid();
}

// --- Grid Rendering ---

function renderTutorGrid() {
    const grid = document.getElementById('tutor-schedule');
    grid.innerHTML = '';

    // Header Row
    grid.appendChild(createDiv('grid-header', ''));
    for (let i = 0; i < 7; i++) {
        const d = new Date(currentWeekStart);
        d.setDate(d.getDate() + i);
        grid.appendChild(createDiv('grid-header', `${d.getDate()}(${DAYS[i]})`));
    }

    // Rows
    PERIODS.forEach((p, pIndex) => {
        const timeCell = createDiv('grid-time', '');
        timeCell.innerHTML = `<span>${p.name}</span><span style="font-size:9px">${p.time}</span>`;
        grid.appendChild(timeCell);

        for (let dIndex = 0; dIndex < 7; dIndex++) {
            const dateKey = getDateStr(dIndex);
            const key = `${dateKey}-${pIndex}`;
            const cell = createDiv('grid-cell', '');

            if (appState.tutorViewMode === 'confirm') {
                const status = appState.confirmedShifts[key]?.[appState.currentUser.id];
                if (status === 'confirmed') {
                    cell.textContent = '◯';
                    cell.classList.add('confirmed');
                } else if (status === 'reserved') {
                    cell.textContent = '△';
                    cell.classList.add('reserved');
                } else {
                    cell.textContent = '-';
                    cell.classList.add('unavailable');
                }
            } else {
                const myShifts = appState.shifts[appState.currentUser.id] || {};
                const status = myShifts[key] || 'unavailable';

                cell.className = `grid-cell ${status}`;
                cell.textContent = status === 'available' ? '◯' : (status === 'maybe' ? '△' : '×');

                cell.onclick = () => {
                    const next = status === 'unavailable' ? 'available' : (status === 'available' ? 'maybe' : 'unavailable');
                    if (!appState.shifts[appState.currentUser.id]) appState.shifts[appState.currentUser.id] = {};
                    appState.shifts[appState.currentUser.id][key] = next;
                    renderTutorGrid(); // Re-render immediately
                };
            }
            grid.appendChild(cell);
        }
    });
}

async function submitShifts() {
    const weekId = getWeekId(currentWeekStart);
    const myShifts = appState.shifts[appState.currentUser.id] || {};

    try {
        // Merge strategy: read whole doc, update my part, write back
        // Or using set with merge: true on the specific field
        await db.collection('shifts').doc(`week_${weekId}`).set({
            [appState.currentUser.id]: myShifts
        }, { merge: true });
        alert('提出しました');
    } catch (e) {
        console.error(e);
        alert('エラーが発生しました');
    }
}

function renderAdminGrid() {
    const grid = document.getElementById('admin-schedule');
    grid.innerHTML = '';

    grid.appendChild(createDiv('grid-header', ''));
    for (let i = 0; i < 7; i++) {
        const d = new Date(currentWeekStart);
        d.setDate(d.getDate() + i);
        grid.appendChild(createDiv('grid-header', `${d.getDate()}(${DAYS[i]})`));
    }

    PERIODS.forEach((p, pIndex) => {
        grid.appendChild(createDiv('grid-time', p.name));

        for (let dIndex = 0; dIndex < 7; dIndex++) {
            const dateKey = getDateStr(dIndex);
            const key = `${dateKey}-${pIndex}`;
            const cell = createDiv('grid-cell', '');

            // Calculate counts & Collect names
            let available = [];
            let confirmedTutors = [];
            let reservedTutors = [];

            appState.tutors.forEach(t => {
                const s = appState.shifts[t.id]?.[key];
                if (s === 'available' || s === 'maybe') available.push(t);

                const cStatus = appState.confirmedShifts[key]?.[t.id];
                if (cStatus === 'confirmed') confirmedTutors.push(t);
                if (cStatus === 'reserved') reservedTutors.push(t);
            });

            let html = '';

            // 1. Confirmed (Blue)
            if (confirmedTutors.length > 0) {
                html += confirmedTutors.map(t => `<div class="tutor-name-chip confirmed">${t.name}</div>`).join('');
            }

            // 2. Reserved (Orange)
            if (reservedTutors.length > 0) {
                html += reservedTutors.map(t => `<div class="tutor-name-chip reserved">${t.name}</div>`).join('');
            }

            // 3. Requested (Gray) - Filter out those who are already confirmed/reserved
            const unhandledRequests = available.filter(t =>
                !appState.confirmedShifts[key]?.[t.id]
            );

            if (unhandledRequests.length > 0) {
                html += unhandledRequests.map(t => `<div class="tutor-name-chip request">${t.name}</div>`).join('');
            }

            if (html) {
                cell.innerHTML = `<div class="cell-content">${html}</div>`;
                if (confirmedTutors.length > 0) cell.style.background = '#e0f2fe';
                else if (reservedTutors.length > 0) cell.style.background = '#fff7ed';
                else cell.classList.add('has-requests');
            } else {
                cell.textContent = '-';
            }

            const allInvolved = [...new Set([...available, ...confirmedTutors, ...reservedTutors])];
            cell.onclick = () => openAdminModal(dateKey, pIndex, allInvolved, appState.confirmedShifts[key] || {});
            grid.appendChild(cell);
        }
    });
}

function openAdminModal(dateKey, pIndex, available, confirmedMap) {
    const modalTitle = document.getElementById('modal-title');
    modalTitle.textContent = `${dateKey} ${PERIODS[pIndex].name}`;

    modalList.innerHTML = '';
    currentModalKey = `${dateKey}-${pIndex}`;

    if (available.length === 0) {
        modalList.innerHTML = '<p style="text-align:center;color:#999">対象者なし</p>';
    } else {
        available.forEach(t => {
            const div = document.createElement('div');
            div.className = 'modal-tutor-item';

            const shiftStatus = appState.shifts[t.id]?.[currentModalKey];
            const mark = shiftStatus === 'available' ? '◯' : (shiftStatus === 'maybe' ? '△' : '-');

            div.innerHTML = `<span>${t.name} (希望:${mark})</span>`;

            const opts = document.createElement('div');
            opts.className = 'status-options';

            const current = confirmedMap[t.id] || 'none';

            ['none', 'confirmed', 'reserved'].forEach(val => {
                const label = document.createElement('label');
                label.className = `radio-label ${current === val ? 'selected-' + val : ''}`;
                if (val === 'none') label.textContent = '-';
                if (val === 'confirmed') label.textContent = '確';
                if (val === 'reserved') label.textContent = '予';

                label.onclick = () => {
                    opts.querySelectorAll('.radio-label').forEach(l => l.className = 'radio-label');
                    label.className = `radio-label selected-${val}`;
                    label.dataset.val = val;
                };
                label.dataset.val = val;
                label.dataset.tutorId = t.id;

                opts.appendChild(label);
            });

            div.appendChild(opts);
            modalList.appendChild(div);
        });
    }

    modal.classList.add('active');
}

async function saveConfirmedShifts() {
    if (!currentModalKey) return;

    const newMap = {};
    modalList.querySelectorAll('.modal-tutor-item').forEach(item => {
        const opts = item.querySelector('.status-options');
        const selected = opts.querySelector('[class*="selected-"]');
        if (selected) {
            const val = selected.dataset.val;
            const tid = selected.dataset.tutorId;
            if (val !== 'none') newMap[tid] = val;
        }
    });

    const weekId = getWeekId(currentWeekStart);
    try {
        await db.collection('confirmed_shifts').doc(`week_${weekId}`).set({
            [currentModalKey]: newMap
        }, { merge: true });
        modal.classList.remove('active');
    } catch (e) { alert('エラー'); }
}

async function handleAdminAddTutor(e) {
    e.preventDefault();
    const name = document.getElementById('tutor-name').value;
    const id = document.getElementById('tutor-id').value;
    try {
        await db.collection('tutors').doc(id).set({ id, name, password: id });
        document.getElementById('add-tutor-form').reset();
    } catch (e) { alert('エラー'); }
}

function updateTutorList() {
    const list = document.getElementById('tutor-list');
    document.getElementById('tutor-count').textContent = appState.tutors.length;
    list.innerHTML = '';

    appState.tutors.forEach(t => {
        const li = document.createElement('li');
        li.style.display = 'flex';
        li.style.justifyContent = 'space-between';
        li.style.alignItems = 'center';

        const info = document.createElement('span');
        info.innerHTML = `${t.name} <span style="color:#999; font-size:0.9em; margin-left:8px;">${t.id}</span>`;

        const delBtn = document.createElement('button');
        delBtn.textContent = '削除';
        delBtn.className = 'btn small outline';
        delBtn.style.color = '#ef4444';
        delBtn.style.borderColor = '#ef4444';
        delBtn.style.marginLeft = '8px';
        delBtn.onclick = () => deleteTutor(t.id, t.name);

        li.appendChild(info);
        li.appendChild(delBtn);
        list.appendChild(li);
    });
}

async function deleteTutor(id, name) {
    if (!confirm(`${name} (${id}) を削除しますか？\n※この操作は取り消せません。`)) return;

    try {
        await db.collection('tutors').doc(id).delete();
        // Snapshot listener will update UI
    } catch (e) {
        console.error(e);
        alert('削除に失敗しました');
    }
}

function createDiv(cls, txt) {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = txt;
    return d;
}

// Start
init();
