// ==========================================
// 1. قواعد البيانات والتهيئة الأساسية (نظام السناتر)
// ==========================================
let teachers = JSON.parse(localStorage.getItem("teachers")) || []; // قاعدة بيانات المدرسين الجديدة
let students = JSON.parse(localStorage.getItem("students")) || [];
let groups = JSON.parse(localStorage.getItem("groups")) || [];
let classSessions = JSON.parse(localStorage.getItem("classSessions")) || []; 
let exams = JSON.parse(localStorage.getItem("exams")) || []; 
let homeworks = JSON.parse(localStorage.getItem("homeworks")) || []; 
let financeRecords = JSON.parse(localStorage.getItem("financeRecords")) || {}; 
let expenses = JSON.parse(localStorage.getItem("expenses")) || []; 
let schedule = JSON.parse(localStorage.getItem("schedule")) || []; 
let books = JSON.parse(localStorage.getItem("books")) || [];
let systemLogs = JSON.parse(localStorage.getItem("systemLogs")) || [];
let monthlyPayments = JSON.parse(localStorage.getItem("monthlyPayments") || "{}");

let isAssistantMode = localStorage.getItem("isAssistantMode") === "true";
let adminPin = localStorage.getItem("adminPin") || "1234";

let currentActiveSessionId = null, currentActiveExamId = null, currentActiveHwId = null;
let currentActiveGroup = null, currentStudentProfileCode = null, currentTeacherProfileCode = null;
let attendanceChartInstance = null, groupsChartInstance = null, financeChartInstance = null;
let html5QrcodeScanner = null, currentScannerTarget = '';

const WHATSAPP_SERVER_URL = "https://a6c1-196-157-40-25.ngrok-free.app";

// ==========================================
// 2. دوال المساعدة (Utils) والتنبيهات
// ==========================================
function formatTime12(timeStr) {
    if (!timeStr) return "";
    try {
        let [hours, minutes] = timeStr.split(':');
        hours = parseInt(hours);
        let period = hours >= 12 ? "مساءً" : "صباحاً";
        hours = hours % 12 || 12; 
        return `${hours}:${minutes} ${period}`;
    } catch (e) { return timeStr; }
}

function normalizeArabicName(text) {
    if (!text) return "";
    return text.replace(/[أإآا]/g, 'ا').replace(/ة/g, 'ه').replace(/[يى]/g, 'ي').replace(/\s+/g, ' ').trim();
}

window.findStudentByCodeOrName = function(input) {
    const val = input.trim();
    const studentByCode = students.find(s => String(s.code) === String(val));
    if (studentByCode) return studentByCode;
    const normalizedInput = normalizeArabicName(val);
    return students.find(s => normalizeArabicName(s.name) === normalizedInput);
};

const successSound = new Audio('success.mp3');
const errorSound = new Audio('error.mp3');
successSound.volume = 0.7; errorSound.volume = 0.8;

function showToast(message, type = 'success') {
    try {
        if (type === 'success') { successSound.currentTime = 0; successSound.play().catch(e => {}); } 
        else { errorSound.currentTime = 0; errorSound.play().catch(e => {}); }
    } catch (e) {}

    let container = document.getElementById('toast-container');
    if (!container) { container = document.createElement('div'); container.id = 'toast-container'; document.body.appendChild(container); }
    const toast = document.createElement('div'); toast.className = `toast ${type}`;
    toast.style.display = 'flex'; toast.style.alignItems = 'center';

    const mascotClass = type === 'success' ? 'octo-success' : 'octo-error';
    toast.innerHTML = `<div class="octo-mascot ${mascotClass}" style="width: 35px; height: 35px; min-width: 35px; margin-left: 12px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.2));"></div><span style="font-weight: bold; font-size: 14px; line-height: 1.5;">${message}</span>`;
    
    container.appendChild(toast);
    setTimeout(() => { toast.style.animation = 'slideOut 0.3s ease-in forwards'; setTimeout(() => toast.remove(), 300); }, 3000);
}

let confirmCallback = null;
function customConfirm(message, callback) {
    document.getElementById('confirmMessage').innerText = message; confirmCallback = callback;
    document.getElementById('customConfirmModal').style.display = 'block';
}
document.getElementById('confirmYesBtn')?.addEventListener('click', function() {
    if(confirmCallback) confirmCallback(); closeModal('customConfirmModal');
});

// تعبئة قوائم المدرسين في النوافذ
window.populateTeacherDropdowns = function() {
    const selects = ["newGroupTeacher", "editGroupTeacher", "studentTeacher", "editStudentTeacher"];
    selects.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.innerHTML = '<option value="">اختر المدرس...</option>';
            teachers.forEach(t => {
                el.innerHTML += `<option value="${t.name}">${t.name} (${t.subject})</option>`;
            });
        }
    });
};

function openModal(modalId) { 
    document.getElementById(modalId).style.display = "block"; 
    if(modalId === 'addStudentModal') { document.getElementById('studentCode').value = generateStudentCode(); populateTeacherDropdowns(); } 
    if(modalId === 'addGroupModal') populateTeacherDropdowns();
    if(modalId === 'addTeacherModal') document.getElementById('teacherCode').value = generateTeacherCode(); 
    if(modalId === 'addSessionModal') { document.getElementById('sessionDate').valueAsDate = new Date(); toggleAutoInputs(); } 
    if(modalId === 'addExamModal') document.getElementById('examDate').valueAsDate = new Date(); 
    if(modalId === 'addHwModal') document.getElementById('hwDate').valueAsDate = new Date(); 
    if(modalId === 'settingsModal') {
        const tInput = document.getElementById('settingTeacherName');
        const cInput = document.getElementById('settingCenterName');
        if(tInput) tInput.value = localStorage.getItem('teacherName') || "";
        if(cInput) cInput.value = localStorage.getItem('centerName') || "";
    }
}
function closeModal(modalId) { document.getElementById(modalId).style.display = "none"; if(modalId === 'scannerModal') stopCameraScanner(); }

function populateDropdowns() {
    const selects = ["studentLevel", "editStudentLevel", "sessionLevelSelect", "examLevelSelect", "hwLevelSelect", "financeLevelSelect", "leaderboardLevel", "schedLevel"];
    selects.forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
}

function isValidEgyptianPhone(phone) {
    if (phone === "0") return true; 
    const regex = /^(010|011|012|015)\d{8}$/;
    return regex.test(phone);
}

// ==========================================
// 3. التحقق من الدخول والمزامنة
// ==========================================
window.getSafeUid = function() {
    let uid = localStorage.getItem("licenseKey");
    if (!uid) console.error("لم يتم العثور على الكود!");
    return uid;
};

function getFirebaseUrl() { return `https://edutrack-system-1ded4-default-rtdb.firebaseio.com/centers/${getSafeUid()}/data.json`; }

if (sessionStorage.getItem("isLoggedIn") === "true" || localStorage.getItem("keepLoggedIn") === "true") {
    sessionStorage.setItem("isLoggedIn", "true");
    document.getElementById("login-screen").style.display = "none";
    document.getElementById("main-app").style.display = "flex";
    setTimeout(() => {
        if (typeof applyAssistantPermissions === "function") applyAssistantPermissions();
        if (typeof loadDataFromFirebase === "function") loadDataFromFirebase();
    }, 100);
}

function showActivationScreen() { document.getElementById("login-screen").style.display = "none"; document.getElementById("activation-screen").style.display = "flex"; }
function showLoginScreen() { document.getElementById("activation-screen").style.display = "none"; document.getElementById("login-screen").style.display = "flex"; }

window.logout = function() { 
    sessionStorage.removeItem("isLoggedIn"); 
    localStorage.setItem("keepLoggedIn", "false");
    localStorage.removeItem("is_demo_mode");
    location.reload(); 
};

// التنقل بين الصفحات
const originalSwitchPage = window.switchPage;
window.switchPage = function(pageId) {
    if (localStorage.getItem("isAssistantMode") === "true") {
        let perms = JSON.parse(localStorage.getItem("assistantPermissions")) || [];
        let restrictedPages = ['dashboard', 'schedule', 'teachers', 'students', 'groups', 'attendance', 'homework', 'exams', 'books', 'reports', 'leaderboard', 'atrisk', 'broadcast', 'finance'];
        if (restrictedPages.includes(pageId) && !perms.includes(pageId)) {
            showToast("عفواً، ليس لديك صلاحية لهذه الصفحة 🚫", "error"); return;
        }
    }

    document.querySelectorAll(".view-section").forEach(el => el.style.display = "none");
    document.querySelectorAll(".nav-links li").forEach(el => el.classList.remove("active"));
    
    let targetView = document.getElementById(pageId + "-view");
    if(targetView) targetView.style.display = "block";
    let navItem = document.getElementById("nav-" + pageId);
    if(navItem) navItem.classList.add("active");

    let cName = localStorage.getItem("centerName") || "السنتر";
    let greeting = `أهلاً بك في إدارة ${cName} 👋`;

    const titles = {
        "dashboard": [greeting, "الرسوم البيانية ونظرة عامة على السنتر"],
        "schedule": ["الجدول الأسبوعي 📅", "ترتيب مواعيد الحصص في السنتر"],
        "teachers": ["إدارة المدرسين 👨‍🏫", "ملفات المدرسين والمجموعات التابعة لهم"],
        "groups": ["إدارة المجموعات 📚", "توزيع المجموعات على المدرسين"],
        "students": ["إدارة الطلاب 🎓", "سجل الطلاب الشامل والملفات"],
        "attendance": ["سجل الحضور 📋", "تسجيل غياب الطلاب"],
        "exams": ["الامتحانات 📝", "رصد درجات الامتحانات الورقية"],
        "homework": ["الواجبات 📝", "تقييم الواجبات"],
        "finance": ["الخزنة والماليات 💰", "الإيرادات وخصم المدرس وصافي ربح السنتر"],
        "leaderboard": ["لوحة الشرف 🏆", "أفضل 5 طلاب في المجموعات"],
        "backup": ["لوحة التحكم والصيانة ⚙️", "إعدادات السنتر وضبط المصنع"],
        "atrisk": ["تحت الملاحظة 🚨", "الطلاب المعرضين للخطر"],
        "books": ["حسابات الكتب 📘", "المذكرات المسلمة للمدرسين"],
        "broadcast": ["الإرسال الجماعي 📢", "إرسال تنبيهات لكل الطلاب بضغطة زر"],
        "logs": ["سجل الحركات 🕵️‍♂️", "مراقبة النظام"]
    };
    
    if(titles[pageId]) { 
        document.getElementById("page-title").innerText = titles[pageId][0]; 
        document.getElementById("page-desc").innerText = titles[pageId][1]; 
    }

    if (window.innerWidth <= 768) {
        let sidebar = document.querySelector('.sidebar'); let overlay = document.querySelector('.mobile-overlay');
        if (sidebar && overlay) { sidebar.classList.remove('active-mobile'); overlay.classList.remove('active'); }
    }

    if (pageId === "dashboard") { renderDashboardCharts(); }
    if (pageId === "schedule") { renderSchedule(); }
    if (pageId === "teachers") { document.getElementById("teachers-overview").style.display = "block"; document.getElementById("teacher-profile-view").style.display = "none"; renderTeachersTable(); }
    if (pageId === "students") { document.getElementById("students-overview").style.display = "block"; document.getElementById("student-profile-view").style.display = "none"; renderTable(); }
    if (pageId === "groups") { document.getElementById("groups-overview").style.display = "block"; document.getElementById("group-details-view").style.display = "none"; renderGroupCards(); }
    if (pageId === "attendance") { document.getElementById("sessions-overview").style.display = "block"; document.getElementById("session-details-view").style.display = "none"; renderSessionCards(); populateDropdowns(); }
    if (pageId === "exams") { document.getElementById("exams-overview").style.display = "block"; document.getElementById("exam-details-view").style.display = "none"; renderExamCards(); populateDropdowns(); }
    if (pageId === "homework") { document.getElementById("hw-overview").style.display = "block"; document.getElementById("hw-details-view").style.display = "none"; renderHwCards(); populateDropdowns(); }
    if (pageId === "finance") { populateDropdowns(); renderFinanceTable(); }
    if (pageId === "leaderboard") { populateDropdowns(); }
    if (pageId === "atrisk") { renderAtRiskStudents(); }
    if (pageId === "books") { renderBooksTable(); }
    if (pageId === "logs") { renderSystemLogs(); }
    if (pageId === "backup") { 
        if (typeof renderAdminLevels === "function") renderAdminLevels();
        if (typeof renderAssistants === "function") renderAssistants();
        if(document.getElementById('settingTeacherName')) {
            document.getElementById('settingTeacherName').value = localStorage.getItem('teacherName') || '';
            document.getElementById('settingCenterName').value = localStorage.getItem('centerName') || '';
            document.getElementById('settingAdminUser').value = localStorage.getItem('adminUser') || '';
            document.getElementById('settingAdminPass').value = localStorage.getItem('adminPass') || '';
            document.getElementById('settingAdminPin').value = localStorage.getItem('adminPin') || '';
        }
    }
    if (pageId === "broadcast") { 
        const select = document.getElementById('broadcastTarget');
        if(select) {
            select.innerHTML = "<option value='all'>كل الطلاب</option>";
            groups.forEach(g => { select.innerHTML += `<option value="${g.name}">مجموعة: ${g.name}</option>`; });
            if(typeof updateBroadcastCount === "function") updateBroadcastCount();
        }
    }
};

const currentTheme = localStorage.getItem("theme") || "dark"; const themeBtn = document.getElementById("theme-btn");
if (currentTheme === "light") { document.documentElement.setAttribute("data-theme", "light"); themeBtn.innerText = "☀️ الوضع الفاتح"; }
function toggleTheme() {
    const root = document.documentElement;
    if (root.getAttribute("data-theme") === "light") { root.removeAttribute("data-theme"); localStorage.setItem("theme", "dark"); themeBtn.innerText = "☀️ الوضع الفاتح"; } 
    else { root.setAttribute("data-theme", "light"); localStorage.setItem("theme", "light"); themeBtn.innerText = "🌙 الوضع الداكن"; }
    renderDashboardCharts(); 
}

// 📱 التحكم في القائمة الجانبية للموبايل
window.toggleMobileMenu = function() {
    document.querySelector('.sidebar').classList.toggle('active-mobile');
    document.querySelector('.mobile-overlay').classList.toggle('active');
};

// ==========================================
// 👨‍🏫 4. إدارة المدرسين (الجديدة كلياً)
// ==========================================
function generateTeacherCode() { let maxId = 0; teachers.forEach(t => { let num = parseInt(t.code, 10); if (!isNaN(num) && num > maxId) maxId = num; }); return (maxId + 1).toString(); }

document.getElementById("addTeacherForm")?.addEventListener("submit", function(e) {
    e.preventDefault();
    const code = document.getElementById("teacherCode").value.trim();
    const name = document.getElementById("teacherNameInput").value.trim();
    const subject = document.getElementById("teacherSubjectInput").value.trim();
    const phone = document.getElementById("teacherPhoneInput").value.trim();

    if (!isValidEgyptianPhone(phone)) return showToast("رقم الهاتف غير صحيح!", "error");
    if (teachers.some(t => t.name === name || t.code === code)) return showToast("المدرس مسجل مسبقاً!", "error");

    teachers.push({ code, name, subject, phone, joinedDate: new Date().toISOString().split('T')[0] });
    localStorage.setItem("teachers", JSON.stringify(teachers));
    
    addSystemLog("إضافة مدرس 👨‍🏫", `تم تسجيل المدرس: ${name} (مادة: ${subject})`);
    this.reset(); closeModal('addTeacherModal'); renderTeachersTable(); showToast("تم تسجيل المدرس بنجاح");
});

window.renderTeachersTable = function() {
    const tbody = document.getElementById("teachers-list");
    if(!tbody) return; tbody.innerHTML = "";
    
    const filter = document.getElementById("searchTeacherInput")?.value.toLowerCase() || "";
    
    let filteredTeachers = teachers.filter(t => t.name.toLowerCase().includes(filter) || t.subject.toLowerCase().includes(filter));
    
    if (filteredTeachers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;">لا يوجد مدرسين</td></tr>`; return;
    }

    filteredTeachers.forEach(t => {
        tbody.innerHTML += `
        <tr>
            <td><strong style="color:var(--primary-color);">${t.code}</strong></td>
            <td>${t.name}</td>
            <td>${t.subject}</td>
            <td>${t.phone}</td>
            <td><button class="profile-btn" onclick="openTeacherProfile('${t.code}')">👨‍🏫 الملف</button></td>
        </tr>`;
    });
};

document.getElementById("searchTeacherInput")?.addEventListener("keyup", renderTeachersTable);

window.openTeacherProfile = function(code) {
    const teacher = teachers.find(t => t.code === code); if(!teacher) return;
    currentTeacherProfileCode = code;
    document.getElementById("teachers-overview").style.display = "none"; 
    document.getElementById("teacher-profile-view").style.display = "block";
    
    document.getElementById("teacher-profile-name").innerText = teacher.name;
    document.getElementById("teacher-profile-subject").innerText = `مادة: ${teacher.subject} | الهاتف: ${teacher.phone}`;
    
    // حساب الإحصائيات
    const tGroups = groups.filter(g => g.teacher === teacher.name);
    const tStudents = students.filter(s => s.teacher === teacher.name);
    
    document.getElementById("teacher-profile-groups").innerText = tGroups.length;
    document.getElementById("teacher-profile-students").innerText = tStudents.length;

    // رسم جدول المجموعات
    const tbody = document.getElementById("teacher-profile-groups-list");
    tbody.innerHTML = "";
    if (tGroups.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;">لا توجد مجموعات مسجلة له</td></tr>`;
    } else {
        tGroups.forEach(g => {
            let count = students.filter(s => s.group === g.name).length;
            tbody.innerHTML += `<tr><td><strong>${g.name}</strong></td><td>${g.level}</td><td>👥 ${count} طالب</td></tr>`;
        });
    }
};

window.backToTeachers = function() {
    currentTeacherProfileCode = null;
    document.getElementById("teachers-overview").style.display = "block"; 
    document.getElementById("teacher-profile-view").style.display = "none";
    renderTeachersTable();
};

window.openEditTeacherModal = function() {
    const teacher = teachers.find(t => t.code === currentTeacherProfileCode);
    if(teacher) {
        document.getElementById('editTeacherCodeOriginal').value = teacher.code;
        document.getElementById('editTeacherCode').value = teacher.code;
        document.getElementById('editTeacherNameInput').value = teacher.name;
        document.getElementById('editTeacherSubjectInput').value = teacher.subject;
        document.getElementById('editTeacherPhoneInput').value = teacher.phone;
        openModal('editTeacherModal');
    }
};

document.getElementById("editTeacherForm")?.addEventListener("submit", function(e) {
    e.preventDefault();
    const origCode = document.getElementById('editTeacherCodeOriginal').value;
    const newCode = document.getElementById('editTeacherCode').value.trim();
    const newName = document.getElementById('editTeacherNameInput').value.trim();
    const newSubj = document.getElementById('editTeacherSubjectInput').value.trim();
    const newPhone = document.getElementById('editTeacherPhoneInput').value.trim();

    if (teachers.some(t => t.code !== origCode && (t.name === newName || t.code === newCode))) return showToast("الاسم أو الكود مستخدم مسبقاً!", "error");

    const idx = teachers.findIndex(t => t.code === origCode);
    if(idx > -1) {
        let oldName = teachers[idx].name;
        teachers[idx].code = newCode; teachers[idx].name = newName; teachers[idx].subject = newSubj; teachers[idx].phone = newPhone;
        
        // تحديث اسم المدرس في المجموعات والطلاب لو اتغير
        if (oldName !== newName) {
            groups.forEach(g => { if(g.teacher === oldName) g.teacher = newName; });
            students.forEach(s => { if(s.teacher === oldName) s.teacher = newName; });
            localStorage.setItem("groups", JSON.stringify(groups));
            localStorage.setItem("students", JSON.stringify(students));
        }

        localStorage.setItem("teachers", JSON.stringify(teachers));
        closeModal('editTeacherModal'); openTeacherProfile(newCode); showToast("تم التحديث بنجاح");
    }
});

window.deleteTeacherFromProfile = function() {
    const teacher = teachers.find(t => t.code === currentTeacherProfileCode);
    if(!teacher) return;
    
    // فحص هل عنده طلاب أو مجموعات
    if (groups.some(g => g.teacher === teacher.name) || students.some(s => s.teacher === teacher.name)) {
        return showToast("لا يمكن حذف المدرس لارتباطه بمجموعات وطلاب. قم بنقلهم أولاً!", "error");
    }

    customConfirm("حذف المدرس نهائياً؟", () => {
        addSystemLog("حذف مدرس 🗑️", `تم مسح المدرس: ${teacher.name}`);
        teachers = teachers.filter(t => t.code !== currentTeacherProfileCode);
        localStorage.setItem("teachers", JSON.stringify(teachers));
        backToTeachers(); showToast("تم الحذف بنجاح");
    });
};

// ==========================================
// 5. إدارة المجموعات والطلاب (محدثة لدعم المدرسين)
// ==========================================
document.getElementById("addGroupFormModal")?.addEventListener("submit", function(e) { 
    e.preventDefault(); 
    const groupName = document.getElementById("newGroupName").value.trim(); 
    const groupLevel = document.getElementById("newGroupLevel").value; 
    const groupTeacher = document.getElementById("newGroupTeacher").value;

    if (!groupName || !groupTeacher) return showToast("يرجى إكمال البيانات!", "error");
    if(groups.some(g => g.name === groupName)) return showToast("المجموعة موجودة بالفعل!", "error"); 
    
    groups.push({ name: groupName, level: groupLevel, teacher: groupTeacher }); 
    localStorage.setItem("groups", JSON.stringify(groups)); 
    addSystemLog("إنشاء مجموعة 📚", `إنشاء: ${groupName} (${groupLevel}) للمدرس ${groupTeacher}`);

    showToast("تم الإضافة بنجاح"); this.reset(); closeModal('addGroupModal'); renderGroupCards(); 
});

window.renderGroupCards = function() { 
    const grid = document.getElementById("groups-list"); if(!grid) return; grid.innerHTML = ""; 
    groups.forEach((group, index) => { 
        const studentsCount = students.filter(s => s.group === group.name).length; 
        grid.innerHTML += `<div class="session-card"><div class="session-header-card"><div><div class="session-group-name">📁 ${group.name}</div><div style="font-size: 12px; color: var(--primary-color);">${group.level}</div><div style="font-size: 12px; color: var(--text-muted); margin-top:5px;">👨‍🏫 المدرس: ${group.teacher || 'غير محدد'}</div></div><span class="status-badge status-none">👥 ${studentsCount} طالب</span></div><div class="session-actions"><button class="enter-btn" onclick="openGroupDetails('${group.name}')">إدارة المجموعة</button><button class="icon-btn admin-only" onclick="openEditGroupModal('${group.name}')">✏️</button><button class="icon-btn danger admin-only" onclick="deleteGroup(${index})" title="حذف">🗑️</button></div></div>`; 
    }); 
    document.getElementById("total-groups").innerText = groups.length; 
};

window.openEditGroupModal = function(oldName) {
    const group = groups.find(g => g.name === oldName);
    if(group) {
        document.getElementById('editGroupOriginalName').value = group.name;
        document.getElementById('editGroupName').value = group.name;
        document.getElementById('editGroupLevel').value = group.level;
        populateTeacherDropdowns();
        setTimeout(() => { document.getElementById('editGroupTeacher').value = group.teacher || ""; }, 50);
        openModal('editGroupModal');
    }
};

document.getElementById('editGroupFormModal')?.addEventListener('submit', function(e) {
    e.preventDefault();
    const oldName = document.getElementById('editGroupOriginalName').value;
    const newName = document.getElementById('editGroupName').value.trim();
    const newLevel = document.getElementById('editGroupLevel').value;
    const newTeacher = document.getElementById('editGroupTeacher').value;

    const groupIndex = groups.findIndex(g => g.name === oldName);
    if(groupIndex > -1) {
        if(newName !== oldName && groups.some(g => g.name === newName)) return showToast("الاسم مستخدم!", "error");
        groups[groupIndex].name = newName; groups[groupIndex].level = newLevel; groups[groupIndex].teacher = newTeacher;
        
        if(newName !== oldName) {
            students.forEach(s => { if(s.group === oldName) s.group = newName; });
            classSessions.forEach(s => { if(s.group === oldName) s.group = newName; });
            exams.forEach(e => { if(e.group === oldName) e.group = newName; });
            homeworks.forEach(h => { if(h.group === oldName) h.group = newName; });
            schedule.forEach(sc => { if(sc.group === oldName) sc.group = newName; });
        }
        localStorage.setItem("groups", JSON.stringify(groups));
        closeModal('editGroupModal'); renderGroupCards(); showToast("تم التعديل بنجاح");
    }
});

function deleteGroup(index) { customConfirm("حذف هذه المجموعة نهائياً؟", () => { groups.splice(index, 1); localStorage.setItem("groups", JSON.stringify(groups)); renderGroupCards(); }); }

window.openGroupDetails = function(groupName) { currentActiveGroup = groupName; document.getElementById("groups-overview").style.display = "none"; document.getElementById("group-details-view").style.display = "block"; document.getElementById("current-group-title").innerText = `مجموعة: ${groupName}`; renderGroupStudentsTable(); }
window.backToGroups = function() { currentActiveGroup = null; document.getElementById("groups-overview").style.display = "block"; document.getElementById("group-details-view").style.display = "none"; renderGroupCards(); }

function renderGroupStudentsTable() { 
    const tbody = document.getElementById("group-students-list"); tbody.innerHTML = ""; 
    const groupStudents = students.filter(s => s.group === currentActiveGroup); 
    if(groupStudents.length === 0) return tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;">لا يوجد طلاب</td></tr>`; 
    groupStudents.forEach((st) => { 
        tbody.innerHTML += `<tr><td><strong style="color:var(--primary-color);">${st.code}</strong></td><td>${st.name}</td><td>${st.parentPhone}</td><td><button class="profile-btn" onclick="openStudentProfile('${st.code}')">👤 الملف</button><button class="icon-btn danger admin-only" style="margin-right: 5px;" onclick="removeStudentFromGroup('${st.code}')">❌ إزالة</button></td></tr>`; 
    }); 
}

window.removeStudentFromGroup = function(code) { customConfirm("إزالة هذا الطالب من المجموعة؟", () => { const student = students.find(s => s.code === code); if(student) { student.group = ""; localStorage.setItem("students", JSON.stringify(students)); renderGroupStudentsTable(); renderGroupCards(); showToast("تمت الإزالة"); } }); }

// إضافة طالب
document.getElementById("addStudentForm")?.addEventListener("submit", function(e) { 
    e.preventDefault(); 
    const code = document.getElementById("studentCode").value.trim(); 
    const name = document.getElementById("studentName").value.trim(); 
    const level = document.getElementById("studentLevel").value; 
    const gender = document.getElementById("studentGender").value; 
    const phone = document.getElementById("studentPhone").value.trim(); 
    const parentPhone = document.getElementById("parentPhone").value.trim(); 
    const group = document.getElementById("studentGroup").value; 
    const teacher = document.getElementById("studentTeacher").value;
    
    if(group === "" || teacher === "") return showToast("يرجى اختيار مجموعة ومدرس!", "error"); 
    if (!isValidEgyptianPhone(phone) || !isValidEgyptianPhone(parentPhone)) return showToast("رقم الهاتف خطأ!", "error");
    if (phone !== "0" && parentPhone !== "0" && phone === parentPhone) return showToast("رقم الطالب يجب أن يختلف عن ولي الأمر", "error");

    const duplicate = students.find(s => s.code === code || (phone !== "0" && s.phone === phone) || (parentPhone !== "0" && s.parentPhone === parentPhone) || normalizeArabicName(s.name) === normalizeArabicName(name));
    if(duplicate) return showToast(`مسجل مسبقاً: ${duplicate.name}`, "error");

    students.push({ code, name, teacher, level, gender, phone, parentPhone, group, behaviorPoints: 0 }); 
    localStorage.setItem("students", JSON.stringify(students)); 
    addSystemLog("إضافة طالب 🎓", `تسجيل: ${name} (كود: ${code}) مع المدرس ${teacher}`);

    this.reset(); closeModal('addStudentModal'); renderTable(); showToast("تم تسجيل الطالب بنجاح"); 
});

window.renderTable = function() { 
    const tbody = document.getElementById("students-list"); if(!tbody) return; tbody.innerHTML = ""; 
    students.forEach((st) => { tbody.innerHTML += `<tr><td><strong style="color:var(--primary-color);">${st.code}</strong></td><td>${st.name}</td><td>${st.teacher || 'غير محدد'}</td><td>${st.level}</td><td>${st.group}</td><td><button class="profile-btn" onclick="openStudentProfile('${st.code}')">👤 الملف</button></td></tr>`; }); 
    document.getElementById("total-students").innerText = students.length; 
};

window.searchStudent = function() { 
    const filter = document.getElementById("searchInput").value.toLowerCase(); 
    const rows = document.getElementById("students-list").getElementsByTagName("tr"); 
    for (let i = 0; i < rows.length; i++) { 
        const codeCol = rows[i].getElementsByTagName("td")[0]; 
        const nameCol = rows[i].getElementsByTagName("td")[1]; 
        if (codeCol && nameCol) { 
            const txt = codeCol.innerText.toLowerCase() + " " + nameCol.innerText.toLowerCase(); 
            rows[i].style.display = (txt.indexOf(filter) > -1) ? "" : "none"; 
        } 
    } 
};

window.backToStudents = function() { currentStudentProfileCode = null; document.getElementById("students-overview").style.display = "block"; document.getElementById("student-profile-view").style.display = "none"; };

window.openStudentProfile = function(code) {
    const student = students.find(s => s.code === code); if(!student) return;
    switchPage('students'); currentStudentProfileCode = code;
    document.getElementById("students-overview").style.display = "none"; document.getElementById("student-profile-view").style.display = "block";
    document.getElementById("profile-name").innerText = student.name; document.getElementById("profile-code-group").innerText = `${student.code} | المجموعة: ${student.group}`;
    if (typeof JsBarcode !== 'undefined') JsBarcode("#studentProfileBarcode", student.code, { format: "CODE128", lineColor: "#0f172a", width: 2, height: 40, displayValue: false });
    if(document.getElementById("profile-phone")) document.getElementById("profile-phone").innerText = student.phone;
    if(document.getElementById("profile-parent")) document.getElementById("profile-parent").innerText = student.parentPhone;
    if(document.getElementById("profile-level")) document.getElementById("profile-level").innerText = student.level;
    if(document.getElementById("profile-gender")) document.getElementById("profile-gender").innerText = student.gender;
    if(document.getElementById("profile-teacher")) document.getElementById("profile-teacher").innerText = student.teacher || "غير محدد";
    document.getElementById("profile-behavior-points").innerText = student.behaviorPoints || 0; 

    const groupSessions = classSessions.filter(s => s.group === student.group).sort((a,b) => new Date(b.date) - new Date(a.date));
    let attended = 0; const attTbody = document.getElementById("profile-attendance-list"); if(attTbody) attTbody.innerHTML = "";
    groupSessions.forEach(s => { const st = s.attendance[student.code]; if(st === 'present') attended++; const badge = st === 'present' ? `<span style="color:var(--success-color);">حاضر ✓</span>` : st === 'absent' ? `<span style="color:var(--danger-color);">غائب ✗</span>` : `-`; if(attTbody) attTbody.innerHTML += `<tr><td>${s.date}</td><td>${badge}</td></tr>`; });
    document.getElementById("profile-attendance").innerText = `${groupSessions.length > 0 ? Math.round((attended / groupSessions.length) * 100) : 0}%`;

    const groupExams = exams.filter(e => e.group === student.group).sort((a,b) => new Date(b.date) - new Date(a.date));
    let tExam = 0, sExam = 0; const exTbody = document.getElementById("profile-exams-list"); if(exTbody) exTbody.innerHTML = "";
    groupExams.forEach(e => { let g = e.grades[student.code]; if(g !== undefined) { tExam += parseFloat(e.maxScore); sExam += parseFloat(g); } if(exTbody) exTbody.innerHTML += `<tr><td>${e.name}</td><td>${e.date}</td><td><strong>${g !== undefined ? g : '--'}</strong> / ${e.maxScore}</td></tr>`; });
    document.getElementById("profile-exams").innerText = `${tExam > 0 ? Math.round((sExam / tExam) * 100) : 0}%`;

    const groupHw = homeworks.filter(h => h.group === student.group).sort((a,b) => new Date(b.date) - new Date(a.date));
    let tHw = 0, sHw = 0; const hwTbody = document.getElementById("profile-hw-list"); if(hwTbody) hwTbody.innerHTML = "";
    groupHw.forEach(h => { let g = h.grades[student.code]; if(g !== undefined) { tHw += parseFloat(h.maxScore); sHw += parseFloat(g); } if(hwTbody) hwTbody.innerHTML += `<tr><td>${h.name}</td><td>${h.date}</td><td><strong>${g !== undefined ? g : '--'}</strong> / ${h.maxScore}</td></tr>`; });
    document.getElementById("profile-hw").innerText = `${tHw > 0 ? Math.round((sHw / tHw) * 100) : 0}%`;
};

window.openEditStudentModal = function() { 
    const student = students.find(s => s.code === currentStudentProfileCode); 
    if(student) { 
        document.getElementById('editStudentCodeOriginal').value = student.code;
        document.getElementById('editStudentCode').value = student.code; 
        document.getElementById('editStudentName').value = student.name; 
        document.getElementById('editStudentLevel').value = student.level; 
        populateTeacherDropdowns();
        setTimeout(() => { document.getElementById('editStudentTeacher').value = student.teacher || ""; }, 50);
        
        filterGroupsByLevel('editStudentLevel', 'editStudentGroup');
        setTimeout(() => { const groupSelect = document.getElementById('editStudentGroup'); if(groupSelect) groupSelect.value = student.group; }, 100);

        document.getElementById('editStudentGender').value = student.gender; 
        const phoneInput = document.getElementById('editStudentPhone') || document.querySelector('#editStudentModal input[id="studentPhone"]');
        if(phoneInput) phoneInput.value = student.phone; 
        document.getElementById('editParentPhone').value = student.parentPhone; 
        openModal('editStudentModal'); 
    } 
};

document.getElementById('editStudentForm')?.addEventListener('submit', function(e) { 
    e.preventDefault(); 
    const originalCode = document.getElementById('editStudentCodeOriginal').value;
    const newCode = document.getElementById('editStudentCode').value.trim();
    const name = document.getElementById('editStudentName').value.trim();
    const phoneInput = document.getElementById('editStudentPhone') || document.querySelector('#editStudentModal input[id="studentPhone"]');
    const phone = phoneInput ? phoneInput.value.trim() : "0";
    const parentPhone = document.getElementById('editParentPhone').value.trim();

    if (!isValidEgyptianPhone(phone) || !isValidEgyptianPhone(parentPhone)) return showToast("رقم الهاتف خطأ!", "error");
    if (phone !== "0" && parentPhone !== "0" && phone === parentPhone) return showToast("رقم الطالب يجب أن يختلف عن ولي الأمر", "error");

    const duplicate = students.find(s => s.code !== originalCode && (s.code === newCode || (phone !== "0" && s.phone === phone) || (parentPhone !== "0" && s.parentPhone === parentPhone) || normalizeArabicName(s.name) === normalizeArabicName(name)));
    if(duplicate) return showToast(`تنبيه! مسجل مسبقاً`, "error");

    const studentIndex = students.findIndex(s => s.code === originalCode); 
    if(studentIndex > -1) { 
        const oldCode = students[studentIndex].code; 
        students[studentIndex].code = newCode; students[studentIndex].name = name; 
        students[studentIndex].level = document.getElementById('editStudentLevel').value; 
        students[studentIndex].gender = document.getElementById('editStudentGender').value; 
        students[studentIndex].phone = phone; students[studentIndex].parentPhone = parentPhone; 
        students[studentIndex].group = document.getElementById('editStudentGroup').value; 
        students[studentIndex].teacher = document.getElementById('editStudentTeacher').value;
        
        if(oldCode !== newCode) { 
            classSessions.forEach(s => { if(s.attendance[oldCode]) { s.attendance[newCode] = s.attendance[oldCode]; delete s.attendance[oldCode]; }}); 
            exams.forEach(ex => { if(ex.grades[oldCode]) { ex.grades[newCode] = ex.grades[oldCode]; delete ex.grades[oldCode]; }}); 
            homeworks.forEach(hw => { if(hw.grades[oldCode]) { hw.grades[newCode] = hw.grades[oldCode]; delete hw.grades[oldCode]; }}); 
        } 
        localStorage.setItem("students", JSON.stringify(students)); 
        closeModal('editStudentModal'); openStudentProfile(newCode); showToast("تم التحديث بنجاح"); 
    } 
});

window.deleteStudentFromProfile = function() { 
    customConfirm("حذف الطالب نهائياً؟", () => { 
        const student = students.find(s => s.code === currentStudentProfileCode);
        if(student) addSystemLog("حذف طالب 🗑️", `تم مسح الطالب: ${student.name}`);
        students = students.filter(s => s.code !== currentStudentProfileCode); 
        localStorage.setItem("students", JSON.stringify(students)); 
        backToStudents(); renderTable(); showToast("تم الحذف"); 
    }); 
};

window.changeBehaviorPoints = function(points) { const student = students.find(s => s.code === currentStudentProfileCode); if(student) { student.behaviorPoints = (student.behaviorPoints || 0) + points; localStorage.setItem("students", JSON.stringify(students)); document.getElementById("profile-behavior-points").innerText = student.behaviorPoints; showToast(points > 0 ? "تم إضافة نقاط تميز 🌟" : "تم خصم نقاط 🤫"); } };

window.openAddStudentToGroupModal = function() {
    if(!currentActiveGroup) return;
    const select = document.getElementById("existingStudentSelect");
    if(select) {
        select.innerHTML = '<option value="">اختر طالب مسجل...</option>';
        const activeGroupObj = groups.find(g => g.name === currentActiveGroup);
        const groupLevel = activeGroupObj ? activeGroupObj.level : null;
        students.filter(s => s.group !== currentActiveGroup && (!groupLevel || s.level === groupLevel)).forEach(s => { select.innerHTML += `<option value="${s.code}">${s.name} (${s.code})</option>`; });
    }
    switchAddStudentTab('existing'); openModal("addStudentToGroupModal");
};

window.switchAddStudentTab = function(tab) {
    if(tab === 'existing') { document.getElementById("addExistingStudentForm").style.display = "block"; document.getElementById("newStudentTabContent").style.display = "none"; } 
    else { document.getElementById("addExistingStudentForm").style.display = "none"; document.getElementById("newStudentTabContent").style.display = "block"; }
};

window.goToNewStudentForm = function() {
    closeModal("addStudentToGroupModal"); openModal("addStudentModal");
    const activeGroupObj = groups.find(g => g.name === currentActiveGroup);
    if(activeGroupObj) {
        const levelSelect = document.getElementById("studentLevel");
        if(levelSelect) {
            levelSelect.value = activeGroupObj.level; filterGroupsByLevel('studentLevel', 'studentGroup');
            setTimeout(() => { const groupSelect = document.getElementById("studentGroup"); if(groupSelect) groupSelect.value = currentActiveGroup; }, 50);
        }
        const teacherSelect = document.getElementById("studentTeacher");
        if(teacherSelect) teacherSelect.value = activeGroupObj.teacher || "";
    }
};

document.getElementById("addExistingStudentForm")?.addEventListener("submit", function(e) {
    e.preventDefault(); const code = document.getElementById("existingStudentSelect").value;
    if(!code) return showToast("يرجى اختيار طالب!", "error");
    const studentIndex = students.findIndex(s => s.code === code);
    if(studentIndex > -1) {
        students[studentIndex].group = currentActiveGroup; localStorage.setItem("students", JSON.stringify(students));
        closeModal("addStudentToGroupModal"); renderGroupStudentsTable(); renderGroupCards(); showToast("تم الإضافة للمجموعة");
    }
});

function generateStudentCode() { let maxId = 0; students.forEach(s => { let num = parseInt(s.code, 10); if (!isNaN(num) && num > maxId) maxId = num; }); return (maxId + 1).toString(); }

// ==========================================
// 6. الحضور والانصراف (Sessions)
// ==========================================
function filterGroupsByLevel(levelSelectId, groupSelectId) {
    const level = document.getElementById(levelSelectId).value;
    const groupSelect = document.getElementById(groupSelectId);
    if(!groupSelect) return;
    groupSelect.innerHTML = "<option value=''>اختر المجموعة...</option>";
    if(level) { groups.filter(g => g.level === level).forEach(g => { groupSelect.innerHTML += `<option value="${g.name}">${g.name}</option>`; }); }
}

function toggleAutoInputs() { const eCheck = document.getElementById("autoExamCheck").checked; const hCheck = document.getElementById("autoHwCheck").checked; document.getElementById("autoExamScore").style.display = eCheck ? "block" : "none"; document.getElementById("autoHwScore").style.display = hCheck ? "block" : "none"; }
document.getElementById("addSessionForm")?.addEventListener("submit", function(e) { 
    e.preventDefault(); 
    const group = document.getElementById("sessionGroupSelect").value; 
    const date = document.getElementById("sessionDate").value; 
    const topic = document.getElementById("sessionTopic").value || "حصة"; 
    classSessions.push({ id: Date.now().toString(), group, date, topic, status: "open", attendance: {} }); 
    if(document.getElementById("autoExamCheck").checked) exams.push({ id: Date.now().toString()+"_e", group, name: `امتحان: ${topic}`, maxScore: document.getElementById("autoExamScore").value, date, status: "open", grades: {} }); 
    if(document.getElementById("autoHwCheck").checked) homeworks.push({ id: Date.now().toString()+"_h", group, name: `واجب: ${topic}`, maxScore: document.getElementById("autoHwScore").value, date, status: "open", grades: {} }); 
    localStorage.setItem("classSessions", JSON.stringify(classSessions)); localStorage.setItem("exams", JSON.stringify(exams)); localStorage.setItem("homeworks", JSON.stringify(homeworks)); 
    addSystemLog("فتح حصة 🎯", `فتح حصة جديدة لمجموعة: ${group} بموضوع: ${topic}`);
    this.reset(); toggleAutoInputs(); closeModal('addSessionModal'); renderSessionCards(); showToast("تم الإنشاء"); 
});

window.renderSessionCards = function() { 
    const grid = document.getElementById("sessions-grid"); if(!grid) return; grid.innerHTML = ""; 
    [...classSessions].reverse().forEach(session => { 
        const presentCount = Object.values(session.attendance).filter(v => v === 'present').length; 
        const total = students.filter(s => s.group === session.group).length; 
        const isClosed = session.status === 'closed'; 
        const groupObj = groups.find(g => g.name === session.group);
        const tName = groupObj ? groupObj.teacher : 'غير محدد';
        
        let cardHtml = `<div class="session-card"><div class="session-header-card"><div><div class="session-group-name">${session.group}</div><div class="session-date">${session.date}</div><div style="font-size: 11px; color: var(--primary-color); margin-top:3px;">👨‍🏫 ${tName}</div></div><span class="status-badge ${isClosed ? 'status-closed' : 'status-open'}">${isClosed ? 'مغلقة' : 'مفتوحة'}</span></div><div class="session-topic">${session.topic}</div><div style="font-size: 14px; color: var(--text-muted);">الحضور: <strong>${presentCount} / ${total}</strong></div><div class="session-actions">`;
        
        if (session.isSending) {
            cardHtml += `<div style="width: 100%; text-align: center; background: rgba(59, 130, 246, 0.05); padding: 12px; border-radius: 10px; border: 1px dashed rgba(59, 130, 246, 0.3); margin-bottom: 12px;"><div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;"><span style="font-size: 13px; color: #3b82f6; font-weight: 800;">⏳ جاري إرسال التقارير...</span><span id="prog-text-${session.id}" style="font-size: 12px; font-weight: bold; background: #3b82f6; color: white; padding: 2px 8px; border-radius: 20px;">${session.sentProgress}/${session.sentTotal}</span></div><div style="width: 100%; height: 8px; background: #e2e8f0; border-radius: 10px; overflow: hidden;"><div id="prog-bar-${session.id}" style="width: ${(session.sentProgress/session.sentTotal)*100}%; height: 100%; background: linear-gradient(90deg, #3b82f6, #60a5fa); transition: 0.3s; border-radius: 10px;"></div></div></div>`;
        } else if (session.reportData) {
            cardHtml += `<button style="width: 100%; background: linear-gradient(45deg, #10b981, #059669); color: white; border: none; padding: 10px 15px; border-radius: 10px; font-size: 14px; font-weight: 800; cursor: pointer; margin-bottom: 12px; display: flex; justify-content: center; align-items: center; gap: 8px;" onclick="showReportModal('${session.id}')"><span style='font-size: 18px;'>📊</span> تقرير إرسال الواتساب</button>`;
        }
        
        cardHtml += `<button class="enter-btn" onclick="openSessionDetails('${session.id}')" ${isClosed?'disabled':''}>تسجيل</button><button class="icon-btn admin-only" onclick="openEditSessionModal('${session.id}')">✏️</button><button class="icon-btn admin-only" onclick="toggleSessionStatus('${session.id}')">${isClosed?'🔓':'🔒 قفل'}</button><button class="icon-btn danger admin-only" onclick="deleteSession('${session.id}')">🗑️</button></div></div>`;
        grid.innerHTML += cardHtml;
    }); 
};

window.deleteSession = function(id) { customConfirm("حذف الحصة؟", () => { classSessions = classSessions.filter(s => s.id !== id); localStorage.setItem("classSessions", JSON.stringify(classSessions)); renderSessionCards(); }); };
window.openSessionDetails = function(id) { currentActiveSessionId = id; const session = classSessions.find(s => s.id === id); document.getElementById("sessions-overview").style.display = "none"; document.getElementById("session-details-view").style.display = "block"; document.getElementById("current-session-title").innerText = session.group; renderAttendanceTable(session); };
window.backToSessions = function() { document.getElementById("sessions-overview").style.display = "block"; document.getElementById("session-details-view").style.display = "none"; renderSessionCards(); };

// رصد الباركود المطور
document.getElementById('attendanceBarcode')?.addEventListener('keypress', function(e) { 
    if(e.key === 'Enter') { 
        e.preventDefault(); 
        let val = this.value.trim(); 
        let student = findStudentByCodeOrName(val); 
        const session = classSessions.find(s => s.id === currentActiveSessionId); 
        
        if(!student) { showToast(`طالب غير موجود!`, 'error'); } 
        else if(student.group !== session.group) { showToast(`الطالب ليس في هذه المجموعة!`, 'error'); } 
        else if(session.status === 'closed') { showToast(`الحصة مغلقة!`, 'error'); } 
        else { 
            let isLate = document.getElementById('markAsLateCheckbox')?.checked;
            let attStatus = isLate ? 'late' : 'present';
            markAttendance(student.code, attStatus); 
            showToast(isLate ? `⏳ تم تسجيل تأخير: ${student.name}` : `✅ تم حضور: ${student.name}`); 
            
            let autoPaymentEnabled = document.getElementById('autoPaymentCheckbox')?.checked;
            if (autoPaymentEnabled) { setTimeout(() => { openQuickPaymentModal(student); }, 500); }
        }
        this.value = ''; this.focus();
    } 
});

window.markAttendance = function(code, status) {
    const s = classSessions.find(s => s.id === currentActiveSessionId);
    if(s && s.status === 'open') {
        const student = students.find(st => String(st.code) === String(code));
        if(!student) return;
        
        let oldStatus = s.attendance[student.code];
        if (oldStatus) {
            if (oldStatus === 'present') student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 5);
            if (oldStatus === 'late') student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 2);
        }
        if (status === 'present') student.behaviorPoints = (student.behaviorPoints || 0) + 5;
        if (status === 'late') student.behaviorPoints = (student.behaviorPoints || 0) + 2;

        s.attendance[student.code] = status;
        localStorage.setItem("classSessions", JSON.stringify(classSessions));
        localStorage.setItem("students", JSON.stringify(students));
        renderAttendanceTable(s);
    }
};

window.renderAttendanceTable = function(session) { 
    const tbody = document.getElementById("attendance-list"); const gStudents = students.filter(s => s.group === session.group); 
    if(gStudents.length===0) return tbody.innerHTML=`<tr><td colspan="6" style="text-align:center;">لا يوجد طلاب</td></tr>`; tbody.innerHTML = ""; 
    const groupS = classSessions.filter(s => s.group === session.group).sort((a,b)=>new Date(a.date)-new Date(b.date)); 
    const prevSession = groupS[groupS.findIndex(s => s.id === session.id) - 1]; 
    
    gStudents.forEach(st => { 
        const stat = session.attendance[st.code]; 
        const statHtml = stat === 'present' ? '<span style="color:#10b981; font-weight:bold;">حاضر ✓</span>' : stat === 'late' ? '<span style="color:#f59e0b; font-weight:bold;">متأخر ⏳</span>' : stat === 'absent' ? '<span style="color:#ef4444; font-weight:bold;">غائب ✗</span>' : '<span style="color:#64748b;">لم يسجل</span>'; 
        let pHT = '--'; if(prevSession) { const p = prevSession.attendance[st.code]; pHT = p==='present'?'حاضر':p==='late'?'متأخر':p==='absent'?'غائب':'--'; } 
        
        tbody.innerHTML += `<tr>
            <td><strong>${st.code}</strong></td>
            <td>${st.name}</td>
            <td>${st.phone}</td>
            <td>${pHT}</td>
            <td>${statHtml}</td>
            <td style="display:flex; gap:5px; justify-content:center;">
                <button style="background-color:#10b981; color:white; border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-weight:bold;" onclick="markAttendance('${st.code}','present')">حاضر</button>
                <button style="background-color:#f59e0b; color:white; border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-weight:bold;" onclick="markAttendance('${st.code}','late')">متأخر</button>
                <button style="background-color:#ef4444; color:white; border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-weight:bold;" onclick="markAttendance('${st.code}','absent')">غائب</button>
            </td>
        </tr>`; 
    }); 
};

// ==========================================
// 7. الامتحانات والواجبات (Exams & HW)
// ==========================================
document.getElementById("addExamForm")?.addEventListener("submit", function(e) { e.preventDefault(); exams.push({ id: Date.now().toString(), group: document.getElementById("examGroupSelect").value, name: document.getElementById("examName").value, maxScore: document.getElementById("examMaxScore").value, date: document.getElementById("examDate").value, status: "open", grades: {} }); localStorage.setItem("exams", JSON.stringify(exams)); this.reset(); closeModal('addExamModal'); renderExamCards(); showToast("تم الإنشاء"); });
window.deleteExam = function(id) { customConfirm("حذف الامتحان؟", () => { exams = exams.filter(e => e.id !== id); localStorage.setItem("exams", JSON.stringify(exams)); renderExamCards(); }); };
window.openExamDetails = function(id) { currentActiveExamId = id; const e = exams.find(e => e.id === id); document.getElementById("exams-overview").style.display = "none"; document.getElementById("exam-details-view").style.display = "block"; document.getElementById("current-exam-title").innerText = e.name; renderGradesTable(e, "grades-list", saveExamGrade, currentActiveExamId, 'exam'); };
window.backToExams = function() { document.getElementById("exams-overview").style.display = "block"; document.getElementById("exam-details-view").style.display = "none"; renderExamCards(); };

window.openEditExamModal = function(id) {
    const exam = exams.find(e => e.id === id); if(!exam) return;
    document.getElementById('editExamId').value = exam.id; document.getElementById('editExamName').value = exam.name; document.getElementById('editExamMaxScore').value = exam.maxScore; document.getElementById('editExamDate').value = exam.date; openModal('editExamModal');
};
document.getElementById('editExamForm')?.addEventListener('submit', function(e) {
    e.preventDefault(); const id = document.getElementById('editExamId').value; const examIndex = exams.findIndex(e => e.id === id);
    if(examIndex > -1) { exams[examIndex].name = document.getElementById('editExamName').value.trim(); exams[examIndex].maxScore = document.getElementById('editExamMaxScore').value; exams[examIndex].date = document.getElementById('editExamDate').value; localStorage.setItem("exams", JSON.stringify(exams)); closeModal('editExamModal'); renderExamCards(); showToast("تم التعديل ✏️"); }
});

document.getElementById("addHwForm")?.addEventListener("submit", function(e) { e.preventDefault(); homeworks.push({ id: Date.now().toString(), group: document.getElementById("hwGroupSelect").value, name: document.getElementById("hwName").value, maxScore: document.getElementById("hwMaxScore").value, date: document.getElementById("hwDate").value, status: "open", grades: {} }); localStorage.setItem("homeworks", JSON.stringify(homeworks)); this.reset(); closeModal('addHwModal'); renderHwCards(); });
window.deleteHw = function(id) { customConfirm("حذف الواجب؟", () => { homeworks = homeworks.filter(h => h.id !== id); localStorage.setItem("homeworks", JSON.stringify(homeworks)); renderHwCards(); }); };
window.openHwDetails = function(id) { currentActiveHwId = id; const hw = homeworks.find(h => h.id === id); document.getElementById("hw-overview").style.display = "none"; document.getElementById("hw-details-view").style.display = "block"; document.getElementById("current-hw-title").innerText = hw.name; renderGradesTable(hw, "hw-grades-list", saveHwGrade, currentActiveHwId, 'hw'); };
window.backToHw = function() { document.getElementById("hw-overview").style.display = "block"; document.getElementById("hw-details-view").style.display = "none"; renderHwCards(); };

window.openEditHwModal = function(id) {
    const hw = homeworks.find(h => h.id === id); if(!hw) return;
    document.getElementById('editHwId').value = hw.id; document.getElementById('editHwName').value = hw.name; document.getElementById('editHwMaxScore').value = hw.maxScore; document.getElementById('editHwDate').value = hw.date; openModal('editHwModal');
};
document.getElementById('editHwForm')?.addEventListener('submit', function(e) {
    e.preventDefault(); const id = document.getElementById('editHwId').value; const hwIndex = homeworks.findIndex(h => h.id === id);
    if(hwIndex > -1) { homeworks[hwIndex].name = document.getElementById('editHwName').value.trim(); homeworks[hwIndex].maxScore = document.getElementById('editHwMaxScore').value; homeworks[hwIndex].date = document.getElementById('editHwDate').value; localStorage.setItem("homeworks", JSON.stringify(homeworks)); closeModal('editHwModal'); renderHwCards(); showToast("تم التعديل ✏️"); }
});

window.renderExamCards = function() { 
    const grid = document.getElementById("exams-grid"); if(!grid) return; grid.innerHTML = ""; 
    [...exams].reverse().forEach(exam => { 
        const isClosed = exam.status === 'closed'; 
        grid.innerHTML += `<div class="session-card exam-card"><div class="session-header-card"><div><div class="exam-group-name">${exam.name}</div><div class="session-date">${exam.group} | ${exam.date}</div></div><span class="status-badge ${isClosed ? 'status-closed' : 'status-open'}">${isClosed?'مغلق':'مفتوح'}</span></div><div class="session-actions"><button class="enter-btn enter-exam-btn" onclick="openExamDetails('${exam.id}')" ${isClosed?'disabled':''}>رصد</button><button class="icon-btn admin-only" style="background-color: #ffffff; color: black;" onclick="openEditExamModal('${exam.id}')">✏️</button><button class="icon-btn danger admin-only" onclick="deleteExam('${exam.id}')">🗑️</button></div></div>`; 
    }); 
};

window.renderHwCards = function() { 
    const grid = document.getElementById("hw-grid"); if(!grid) return; grid.innerHTML = ""; 
    [...homeworks].reverse().forEach(hw => { 
        const isClosed = hw.status === 'closed'; 
        grid.innerHTML += `<div class="session-card hw-card"><div class="session-header-card"><div><div class="hw-group-name">${hw.name}</div><div class="session-date">${hw.group} | ${hw.date}</div></div><span class="status-badge ${isClosed ? 'status-closed' : 'status-open'}">${isClosed?'مغلق':'مفتوح'}</span></div><div class="session-actions"><button class="enter-btn enter-hw-btn" onclick="openHwDetails('${hw.id}')" ${isClosed?'disabled':''}>تقييم</button><button class="icon-btn admin-only" style="background-color: #ffffff; color: black;" onclick="openEditHwModal('${hw.id}')">✏️</button><button class="icon-btn danger admin-only" onclick="deleteHw('${hw.id}')">🗑️</button></div></div>`; 
    }); 
};

window.renderGradesTable = function(itemDetails, tbodyId, saveFunction, itemId, itemType) {
    const tbody = document.getElementById(tbodyId); const gStudents = students.filter(s => s.group === itemDetails.group);
    if(gStudents.length === 0) return tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;">لا يوجد طلاب</td></tr>`; tbody.innerHTML = ""; 
    let prevItem = null;
    if(itemType === 'exam') { const grpItems = exams.filter(e => e.group === itemDetails.group).sort((a,b)=>new Date(a.date)-new Date(b.date)); prevItem = grpItems[grpItems.findIndex(e=>e.id===itemDetails.id)-1]; }
    if(itemType === 'hw') { const grpItems = homeworks.filter(h => h.group === itemDetails.group).sort((a,b)=>new Date(a.date)-new Date(b.date)); prevItem = grpItems[grpItems.findIndex(h=>h.id===itemDetails.id)-1]; }

    gStudents.forEach(st => {
        let grade = itemDetails.grades[st.code] !== undefined ? itemDetails.grades[st.code] : '';
        const isHw = tbodyId === 'hw-grades-list'; const btnColor = isHw ? 'var(--hw-color)' : 'var(--exam-color)';
        let pHT = `<span style="color:var(--text-muted)">--</span>`;
        if(prevItem && prevItem.grades[st.code] !== undefined) pHT = `<strong style="color:${btnColor}">${prevItem.grades[st.code]} / ${prevItem.maxScore}</strong>`;
        tbody.innerHTML += `<tr><td><strong>${st.code}</strong></td><td>${st.name}</td><td>${st.phone}</td><td style="direction:ltr;">${pHT}</td><td style="direction: ltr;"><span style="color:var(--text-muted);">/ ${itemDetails.maxScore}</span><input type="number" id="grade_${st.code}" class="custom-input" style="width:70px; padding:5px; text-align:center;" value="${grade}" max="${itemDetails.maxScore}"></td><td><button class="btn-present" onclick="${saveFunction.name}('${st.code}')" style="background-color: ${btnColor}; color: #fff;">حفظ</button></td></tr>`;
    });
};

window.submitExamBarcodeGrade = function() {
    let c = document.getElementById('examBarcodeCode').value.trim(); let g = document.getElementById('examBarcodeGrade').value.trim();
    const ex = exams.find(e => e.id === currentActiveExamId);
    if(c !== "" && g !== "") {
        let student = findStudentByCodeOrName(c);
        if(student && ex && ex.status === 'open') {
            let gradeVal = parseFloat(g); let maxScore = parseFloat(ex.maxScore);
            if(gradeVal > maxScore || gradeVal < 0) return showToast(`الدرجة غير منطقية!`, 'error');
            let oldGrade = ex.grades[student.code] !== undefined ? parseFloat(ex.grades[student.code]) : null;
            if (oldGrade !== null && oldGrade >= maxScore - 1) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 10);
            if (gradeVal >= maxScore - 1) student.behaviorPoints = (student.behaviorPoints || 0) + 10;
            ex.grades[student.code] = g; 
            localStorage.setItem("exams", JSON.stringify(exams)); localStorage.setItem("students", JSON.stringify(students));
            renderGradesTable(ex, "grades-list", saveExamGrade, currentActiveExamId, 'exam'); showToast(`تم رصد ${g} لـ ${student.name}`);
            document.getElementById('examBarcodeCode').value = ''; document.getElementById('examBarcodeGrade').value = ''; document.getElementById('examBarcodeCode').focus();
        }
    }
};

window.saveExamGrade = function(code) {
    const e = exams.find(ex => ex.id === currentActiveExamId); const student = students.find(s => s.code === code); if(!student) return;
    const v = document.getElementById(`grade_${code}`).value;
    if(v !== "") {
        let gradeVal = parseFloat(v); let maxScore = parseFloat(e.maxScore);
        if(gradeVal > maxScore || gradeVal < 0) return showToast(`الدرجة غير منطقية!`, 'error');
        let oldGrade = e.grades[code] !== undefined ? parseFloat(e.grades[code]) : null;
        if (oldGrade !== null && oldGrade >= maxScore - 1) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 10);
        if (gradeVal >= maxScore - 1) student.behaviorPoints = (student.behaviorPoints || 0) + 10;
        e.grades[code] = v; localStorage.setItem("exams", JSON.stringify(exams)); localStorage.setItem("students", JSON.stringify(students)); 
        renderGradesTable(e, "grades-list", saveExamGrade, currentActiveExamId, 'exam'); showToast("تم حفظ الدرجة ✅");
    }
};

window.submitHwBarcodeGrade = function() {
    let c = document.getElementById('hwBarcodeCode').value.trim(); let g = document.getElementById('hwBarcodeGrade').value.trim();
    const hw = homeworks.find(h => h.id === currentActiveHwId);
    if(c !== "" && g !== "") {
        let student = findStudentByCodeOrName(c);
        if(student && hw && hw.status === 'open') {
            let gradeVal = parseFloat(g); let maxScore = parseFloat(hw.maxScore); let halfScore = maxScore / 2;
            if(gradeVal > maxScore || gradeVal < 0) return showToast(`الدرجة غير منطقية!`, 'error');
            let oldGrade = hw.grades[student.code] !== undefined ? parseFloat(hw.grades[student.code]) : null;
            if (oldGrade !== null) { if (oldGrade >= maxScore - 3) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 10); else if (oldGrade >= halfScore) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 5); }
            if (gradeVal >= maxScore - 3) student.behaviorPoints = (student.behaviorPoints || 0) + 10; else if (gradeVal >= halfScore) student.behaviorPoints = (student.behaviorPoints || 0) + 5;
            hw.grades[student.code] = g; 
            localStorage.setItem("homeworks", JSON.stringify(homeworks)); localStorage.setItem("students", JSON.stringify(students));
            renderGradesTable(hw, "hw-grades-list", saveHwGrade, currentActiveHwId, 'hw'); showToast(`تم رصد ${g} لـ ${student.name}`);
            document.getElementById('hwBarcodeCode').value = ''; document.getElementById('hwBarcodeGrade').value = ''; document.getElementById('hwBarcodeCode').focus();
        }
    }
};

window.saveHwGrade = function(code) {
    const hw = homeworks.find(h => h.id === currentActiveHwId); const student = students.find(s => s.code === code); if(!student) return;
    const v = document.getElementById(`grade_${code}`).value;
    if(v !== "") {
        let gradeVal = parseFloat(v); let maxScore = parseFloat(hw.maxScore); let halfScore = maxScore / 2;
        if(gradeVal > maxScore || gradeVal < 0) return showToast(`الدرجة غير منطقية!`, 'error');
        let oldGrade = hw.grades[code] !== undefined ? parseFloat(hw.grades[code]) : null;
        if (oldGrade !== null) { if (oldGrade >= maxScore - 3) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 10); else if (oldGrade >= halfScore) student.behaviorPoints = Math.max(0, (student.behaviorPoints || 0) - 5); }
        if (gradeVal >= maxScore - 3) student.behaviorPoints = (student.behaviorPoints || 0) + 10; else if (gradeVal >= halfScore) student.behaviorPoints = (student.behaviorPoints || 0) + 5;
        hw.grades[code] = v; localStorage.setItem("homeworks", JSON.stringify(homeworks)); localStorage.setItem("students", JSON.stringify(students)); 
        renderGradesTable(hw, "hw-grades-list", saveHwGrade, currentActiveHwId, 'hw'); showToast("تم حفظ الدرجة ✅");
    }
};

document.getElementById('examBarcodeCode')?.addEventListener('keypress', function(e) { if (e.key === 'Enter') { e.preventDefault(); let val = this.value.trim(); if (val === "") return; let student = findStudentByCodeOrName(val); const ex = exams.find(e => e.id === currentActiveExamId); if (!student) { showToast("الطالب غير موجود!", "error"); this.value = ''; return; } if (ex && student.group !== ex.group) { showToast("الطالب ليس في هذه المجموعة!", "error"); this.value = ''; return; } document.getElementById('examBarcodeGrade')?.focus(); } });
document.getElementById('examBarcodeGrade')?.addEventListener('keypress', function(e) { if (e.key === 'Enter') { e.preventDefault(); if(typeof submitExamBarcodeGrade === 'function') submitExamBarcodeGrade(); } });
document.getElementById('hwBarcodeCode')?.addEventListener('keypress', function(e) { if (e.key === 'Enter') { e.preventDefault(); let val = this.value.trim(); if (val === "") return; let student = findStudentByCodeOrName(val); const hw = homeworks.find(h => h.id === currentActiveHwId); if (!student) { showToast("الطالب غير موجود!", "error"); this.value = ''; return; } if (hw && student.group !== hw.group) { showToast("الطالب ليس في هذه المجموعة!", "error"); this.value = ''; return; } document.getElementById('hwBarcodeGrade')?.focus(); } });
document.getElementById('hwBarcodeGrade')?.addEventListener('keypress', function(e) { if (e.key === 'Enter') { e.preventDefault(); if(typeof submitHwBarcodeGrade === 'function') submitHwBarcodeGrade(); } });

// ==========================================
// 8. الخزنة والماليات (خصم المدرس)
// ==========================================
window.filterSessionsForFinance = function() {
    const group = document.getElementById('financeGroupSelect').value; 
    const finSelect = document.getElementById("financeSessionSelect");
    finSelect.innerHTML = "<option value=''>اختر الحصة...</option>";
    if(group) { [...classSessions].reverse().filter(s => s.group === group).forEach(s => { finSelect.innerHTML += `<option value="${s.id}">${s.date} - ${s.topic}</option>`; }); }
};

window.getMonthlyStatus = function(student) {
    const mp = monthlyPayments[student.code];
    if (!mp) return { hasMonthly: false, remaining: 0, total: 0, used: 0, exhausted: false };
    const groupSessions = classSessions.filter(s => s.group === student.group).sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    const paymentIdx = groupSessions.findIndex(s => s.id === mp.paymentSessionId);
    let used; if (paymentIdx !== -1) { used = groupSessions.slice(paymentIdx).length; } else { const paymentDate = new Date(mp.paymentDate); used = groupSessions.filter(s => new Date(s.date || 0) >= paymentDate).length; }
    const total = mp.sessionsCovered; const remaining = total - used;
    return { hasMonthly: true, remaining: Math.max(0, remaining), total: total, used: used, exhausted: remaining <= 0 };
};

window.renderFinanceTable = function() {
    const sessionId = document.getElementById("financeSessionSelect").value;
    const sessionFee = parseFloat(document.getElementById("financeStudentFee").value) || 0;
    const monthlyFee = parseFloat(document.getElementById("financeMonthlyFee").value) || 0;
    const teacherCutPerStudent = parseFloat(document.getElementById("financeTeacherFee").value) || 0;
    const tbody = document.getElementById("finance-list");

    if (!sessionId) return tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 30px; color: var(--text-muted);">يرجى اختيار الحصة أولاً</td></tr>`;

    const session = classSessions.find(s => s.id === sessionId); if (!session) return;
    const groupStudents = students.filter(s => s.group === session.group);
    if (groupStudents.length === 0) return tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 30px; color: var(--text-muted);">لا يوجد طلاب في هذه المجموعة</td></tr>`;

    const recordKey = `fin_session_${sessionId}`; if (!financeRecords[recordKey]) financeRecords[recordKey] = {};
    tbody.innerHTML = "";
    let totalIncome = 0, incomeFromSessions = 0, incomeFromMonths = 0, totalAttended = 0; let studentsNeedPayment = 0, studentsCovered = 0;

    groupStudents.forEach(student => {
        const attendanceStatus = session.attendance[student.code] || 'none';
        let attBadge = `<span style="color:var(--text-muted)">لم يسجل</span>`;
        if (attendanceStatus === 'present' || attendanceStatus === 'late') { attBadge = `<span style="color:${attendanceStatus === 'present' ? 'var(--success-color)' : '#f59e0b'}; font-weight:bold;">${attendanceStatus === 'present' ? 'حاضر' : 'متأخر'}</span>`; totalAttended++; } 
        else if (attendanceStatus === 'absent') { attBadge = `<span style="color:var(--danger-color); font-weight:bold;">غائب</span>`; }

        const monthlyStatus = getMonthlyStatus(student);
        let studentPayment = financeRecords[recordKey][student.code];
        let isPaid = false, payType = 'session', payAmount = 0;

        if (typeof studentPayment === 'object' && studentPayment !== null) { isPaid = studentPayment.status === 'paid'; payType = studentPayment.type || 'session'; payAmount = studentPayment.amount || 0; } 
        else if (studentPayment === 'paid') { isPaid = true; payType = 'session'; payAmount = sessionFee; }

        const isCoveredByMonthly = monthlyStatus.hasMonthly && !monthlyStatus.exhausted && !isPaid;
        const subscriptionEnded = monthlyStatus.hasMonthly && monthlyStatus.exhausted && !isPaid;

        if (subscriptionEnded) studentsNeedPayment++; if (isCoveredByMonthly) studentsCovered++;
        if (isPaid) { totalIncome += payAmount; if (payType === 'session') incomeFromSessions += payAmount; else incomeFromMonths += payAmount; }

        const nameStyle = subscriptionEnded ? 'color: var(--danger-color); font-weight: bold; font-size: 15px;' : '';
        let subBadge = '';
        if (isCoveredByMonthly) { subBadge = monthlyStatus.remaining === 1 ? `<div style="font-size: 11px; color: #f59e0b; margin-top: 3px; font-weight: bold;">⚠️ آخر حصة في الاشتراك! (${monthlyStatus.used}/${monthlyStatus.total})</div>` : `<div style="font-size: 11px; color: var(--success-color); margin-top: 3px;">✅ مشترك - متبقي ${monthlyStatus.remaining}/${monthlyStatus.total} حصة</div>`; } 
        else if (subscriptionEnded) { subBadge = `<div style="font-size: 11px; color: var(--danger-color); margin-top: 3px; font-weight: bold;">🔴 انتهى الاشتراك! دفع ${monthlyStatus.total} حصص - محتاج تجديد</div>`; }

        let typeSelect = `<select id="payType_${student.code}" class="custom-input" style="padding: 5px; height: 35px; width: 90px; margin: 0;" ${(isPaid || isCoveredByMonthly) ? 'disabled' : ''}><option value="session" ${payType === 'session' ? 'selected' : ''}>بالحصة</option><option value="month" ${payType === 'month' ? 'selected' : ''}>بالشهر</option></select>`;
        let actionBtn = "";
        if (isPaid) { actionBtn = `<div style="display: flex; gap: 10px; align-items: center; justify-content: flex-end;"><span style="color: var(--success-color); font-weight: bold; font-size: 13px;">مُحصل (${payAmount} ج)</span><button class="icon-btn danger" style="padding: 5px 10px;" onclick="cancelPayment('${recordKey}', '${student.code}')" title="إلغاء التحصيل">إلغاء ❌</button></div>`; } 
        else if (isCoveredByMonthly) { actionBtn = `<span style="color: var(--success-color); font-weight: bold; font-size: 13px;">✅ مغطى بالاشتراك</span>`; } 
        else { let btnText = subscriptionEnded ? "تجديد الاشتراك ⚠️" : "استلام نقدية 💰"; let btnColor = subscriptionEnded ? "var(--danger-color)" : "var(--primary-color)"; let btnAnimation = subscriptionEnded ? "animation: pulse-red 1.5s infinite;" : ""; actionBtn = `<button class="save-btn" style="margin: 0; background: ${btnColor}; padding: 8px 15px; width: auto; ${btnAnimation}" onclick="confirmPayment('${recordKey}', '${student.code}')">${btnText}</button>`; }

        let rowBg = isPaid ? 'background: rgba(16, 185, 129, 0.05);' : (isCoveredByMonthly ? 'background: rgba(16, 185, 129, 0.02);' : (subscriptionEnded ? 'background: rgba(239, 68, 68, 0.08);' : ''));
        tbody.innerHTML += `<tr style="${rowBg}"><td style="font-weight: bold; color: var(--primary-color);">${student.code}</td><td style="${nameStyle}">${student.name}${subBadge}</td><td>${attBadge}</td><td>${typeSelect}</td><td style="text-align: left;">${actionBtn}</td></tr>`;
    });

    const totalTeacherCut = totalAttended * teacherCutPerStudent;
    renderSessionExpensesList(sessionId);
    const totalExtraExpenses = expenses.filter(e => e.sessionId === sessionId).reduce((sum, e) => sum + parseFloat(e.amount), 0);
    const netProfit = totalIncome - totalTeacherCut - totalExtraExpenses;

    document.getElementById("total-income").innerText = `${totalIncome} ج.م`; document.getElementById("income-details").innerText = `حصة: ${incomeFromSessions} ج | شهر: ${incomeFromMonths} ج`;
    document.getElementById("total-center-cut").innerText = `${totalTeacherCut} ج.م`; document.getElementById("attendance-details").innerText = `حاضر: ${totalAttended} طلاب × ${teacherCutPerStudent} ج`;
    document.getElementById("total-expenses").innerText = `${totalExtraExpenses} ج.م`;
    let profitEl = document.getElementById("net-profit"); profitEl.innerText = `${netProfit} ج.م`; profitEl.style.color = netProfit >= 0 ? "var(--primary-color)" : "var(--danger-color)";
    let subSummaryEl = document.getElementById("subscription-summary"); if (subSummaryEl) { subSummaryEl.innerHTML = `<span style="color: var(--success-color);">✅ مغطى: ${studentsCovered}</span><span style="margin: 0 10px; color: var(--text-muted);">|</span><span style="color: var(--danger-color);">🔴 محتاج تجديد: ${studentsNeedPayment}</span>`; }
};

window.openQuickPaymentModal = function(student) {
    document.getElementById("qpStudentName").innerText = student.name; document.getElementById("qpStudentCode").value = student.code;
    let monthlyStatus = getMonthlyStatus(student); let statusEl = document.getElementById("qpStudentStatus");
    const recordKey = `fin_session_${currentActiveSessionId}`; let alreadyPaid = false;
    if(financeRecords[recordKey] && financeRecords[recordKey][student.code] && financeRecords[recordKey][student.code].status === 'paid') alreadyPaid = true;
    if(alreadyPaid) { statusEl.innerText = "✅ دافع هذه الحصة بالفعل"; statusEl.style.color = "var(--success-color)"; } 
    else if(monthlyStatus.hasMonthly && !monthlyStatus.exhausted) { statusEl.innerText = `✅ مغطى بالاشتراك الشهري (متبقي ${monthlyStatus.remaining} حصص)`; statusEl.style.color = "var(--success-color)"; } 
    else if (monthlyStatus.hasMonthly && monthlyStatus.exhausted) { statusEl.innerText = `🔴 انتهى اشتراكه الشهري! بحاجة لتجديد`; statusEl.style.color = "var(--danger-color)"; } 
    else { statusEl.innerText = `⚠️ لم يتم الدفع`; statusEl.style.color = "#f59e0b"; }
    updateQpAmount(); openModal("quickPaymentModal");
};

window.updateQpAmount = function() { let type = document.getElementById("qpPayType").value; let sessionFee = parseFloat(document.getElementById("financeStudentFee")?.value) || 50; let monthFee = parseFloat(document.getElementById("financeMonthlyFee")?.value) || 200; document.getElementById("qpAmount").value = type === 'session' ? sessionFee : monthFee; };

window.confirmQuickPayment = function() {
    let code = document.getElementById("qpStudentCode").value; let type = document.getElementById("qpPayType").value; let amount = parseFloat(document.getElementById("qpAmount").value) || 0;
    const recordKey = `fin_session_${currentActiveSessionId}`; if (!financeRecords[recordKey]) financeRecords[recordKey] = {};
    financeRecords[recordKey][code] = { status: 'paid', type: type, amount: amount, date: new Date().toISOString() };
    if (type === 'month') { let sessionsPerMonth = parseFloat(document.getElementById("financeSessionsPerMonth")?.value) || 4; monthlyPayments[code] = { paymentDate: new Date().toISOString(), paymentSessionId: currentActiveSessionId, sessionsCovered: sessionsPerMonth, amount: amount }; localStorage.setItem("monthlyPayments", JSON.stringify(monthlyPayments)); }
    localStorage.setItem("financeRecords", JSON.stringify(financeRecords));
    if (typeof renderFinanceTable === "function") renderFinanceTable();
    let st = students.find(s => s.code === code); addSystemLog("تحصيل سريع 💰", `تحصيل ${amount} ج.م من الطالب ${st ? st.name : code} (${type === 'month' ? 'شهر' : 'حصة'})`);
    showToast(`تم تحصيل ${amount} ج.م بنجاح! 💸`); closeModal("quickPaymentModal"); setTimeout(() => document.getElementById('attendanceBarcode').focus(), 100);
};

window.skipQuickPayment = function() { closeModal("quickPaymentModal"); setTimeout(() => document.getElementById('attendanceBarcode').focus(), 100); };
window.confirmPayment = function(recordKey, studentCode) { const payType = document.getElementById(`payType_${studentCode}`).value; const sessionFee = parseFloat(document.getElementById("financeStudentFee").value) || 0; const monthlyFee = parseFloat(document.getElementById("financeMonthlyFee").value) || 0; const sessionsPerMonth = parseFloat(document.getElementById("financeSessionsPerMonth")?.value) || 4; const amount = payType === 'session' ? sessionFee : monthlyFee; const sessionId = recordKey.replace('fin_session_', ''); financeRecords[recordKey][studentCode] = { status: 'paid', type: payType, amount: amount, date: new Date().toISOString() }; if (payType === 'month') { monthlyPayments[studentCode] = { paymentDate: new Date().toISOString(), paymentSessionId: sessionId, sessionsCovered: sessionsPerMonth, amount: monthlyFee }; localStorage.setItem("monthlyPayments", JSON.stringify(monthlyPayments)); showToast(`تم تحصيل ${amount} ج.م - اشتراك شهري 💸`); } else { showToast(`تم تحصيل ${amount} ج.م - دفع بالحصة 💸`); } localStorage.setItem("financeRecords", JSON.stringify(financeRecords)); renderFinanceTable(); };
window.cancelPayment = function(recordKey, studentCode) { if (!confirm("إلغاء التحصيل؟")) return; const oldPayment = financeRecords[recordKey][studentCode]; if (oldPayment && typeof oldPayment === 'object' && oldPayment.type === 'month') { delete monthlyPayments[studentCode]; localStorage.setItem("monthlyPayments", JSON.stringify(monthlyPayments)); showToast("تم إلغاء الاشتراك الشهري"); } else { showToast("تم إلغاء الدفع"); } financeRecords[recordKey][studentCode] = { status: 'unpaid', type: 'session', amount: 0 }; localStorage.setItem("financeRecords", JSON.stringify(financeRecords)); renderFinanceTable(); };
window.addSessionExpense = function() { const sessionId = document.getElementById("financeSessionSelect").value; if (!sessionId) return showToast("اختر الحصة أولاً!", "error"); const desc = document.getElementById("expDesc").value.trim(); const amount = parseFloat(document.getElementById("expAmount").value); if (!desc || !amount || amount <= 0) return showToast("أدخل بند ومبلغ صحيح!", "error"); expenses.push({ id: "exp_" + Date.now(), sessionId, desc, amount }); localStorage.setItem("expenses", JSON.stringify(expenses)); document.getElementById("expDesc").value = ""; document.getElementById("expAmount").value = ""; renderFinanceTable(); showToast("تمت إضافة المصروف 📉"); };
window.renderSessionExpensesList = function(sessionId) { const tbody = document.getElementById("expenses-list"); if (!tbody) return; const sessionExpenses = expenses.filter(e => e.sessionId === sessionId); tbody.innerHTML = ""; if (sessionExpenses.length === 0) { tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color: var(--text-muted);">لا توجد مصروفات إضافية</td></tr>`; return; } sessionExpenses.forEach(exp => { tbody.innerHTML += `<tr><td>${exp.desc}</td><td style="color: var(--danger-color); font-weight: bold;">${exp.amount} ج</td><td><button class="icon-btn danger" onclick="deleteExpense('${exp.id}')">🗑️</button></td></tr>`; }); };
window.deleteExpense = function(expId) { if (!confirm("حذف المصروف؟")) return; expenses = expenses.filter(e => e.id !== expId); localStorage.setItem("expenses", JSON.stringify(expenses)); renderFinanceTable(); };

// ==========================================
// 9. إدارة الكتب والعهد
// ==========================================
window.renderBooksTable = function() {
    const tbody = document.getElementById("books-list"); if (!tbody) return; tbody.innerHTML = "";
    const filterText = document.getElementById("searchBooksInput")?.value.toLowerCase() || "";
    let totalExpected = 0, totalReceived = 0, totalRemaining = 0;

    books.forEach(book => {
        const searchString = (book.bookName + " " + book.teacherName).toLowerCase();
        if (filterText && !searchString.includes(filterText)) return;

        let commission = book.commissionType === 'percentage' ? (book.price * book.commissionValue / 100) : book.commissionValue;
        let netPrice = book.price - commission;
        let expected = netPrice * book.quantity;
        let received = book.receivedAmount || 0;
        let remaining = expected - received;

        totalExpected += expected; totalReceived += received; totalRemaining += remaining;

        let commText = book.commissionType === 'percentage' ? `${book.commissionValue}%` : `${book.commissionValue} ج`;
        let remainingStyle = remaining === 0 ? `color: var(--success-color); font-weight: bold;` : (remaining < 0 ? `color: var(--primary-color);` : `color: var(--danger-color); font-weight: bold;`);

        tbody.innerHTML += `<tr><td><strong>${book.bookName}</strong></td><td><span style="color: #0ea5e9; font-weight: bold;">${book.teacherName}</span></td><td>${book.quantity}</td><td>${book.price} ج</td><td>${commText}</td><td>${expected} ج</td><td style="color: var(--success-color); font-weight: bold;">${received} ج</td><td style="${remainingStyle}">${remaining} ج</td><td><button class="btn-present" style="background-color: var(--success-color);" onclick="openReceivePaymentModal('${book.id}')">استلام 💰</button><button class="icon-btn admin-only" style="margin-right: 5px;" onclick="openEditBookModal('${book.id}')">✏️</button><button class="icon-btn danger admin-only" onclick="deleteBookRecord('${book.id}')">🗑️</button></td></tr>`;
    });

    if (document.getElementById("books-total-expected")) {
        document.getElementById("books-total-expected").innerText = totalExpected + " ج.م";
        document.getElementById("books-total-received").innerText = totalReceived + " ج.م";
        document.getElementById("books-total-remaining").innerText = totalRemaining + " ج.م";
    }
};

window.searchBooks = renderBooksTable;

document.getElementById("addBookForm")?.addEventListener("submit", function(e) {
    e.preventDefault();
    books.push({
        id: Date.now().toString() + "_b",
        bookName: document.getElementById("bookNameInput").value.trim(),
        teacherName: document.getElementById("bookTeacherInput").value.trim(),
        quantity: parseFloat(document.getElementById("bookQuantityInput").value),
        price: parseFloat(document.getElementById("bookPriceInput").value),
        commissionValue: parseFloat(document.getElementById("bookCommissionValue").value),
        commissionType: document.getElementById("bookCommissionType").value,
        receivedAmount: 0
    });
    localStorage.setItem("books", JSON.stringify(books));
    closeModal('addBookModal'); this.reset(); renderBooksTable(); showToast("تم تسجيل العهدة!");
});

window.openReceivePaymentModal = function(id) { document.getElementById("receiveBookId").value = id; document.getElementById("receiveBookAmount").value = ""; openModal("receiveBookPaymentModal"); };
document.getElementById("receiveBookPaymentForm")?.addEventListener("submit", function(e) {
    e.preventDefault(); const id = document.getElementById("receiveBookId").value; const amount = parseFloat(document.getElementById("receiveBookAmount").value); const book = books.find(b => b.id === id);
    if (book) { book.receivedAmount += amount; localStorage.setItem("books", JSON.stringify(books)); addSystemLog("استلام نقدية 💰", `مبلغ ${amount} ج.م من المدرس ${book.teacherName} (كتاب: ${book.bookName})`); closeModal("receiveBookPaymentModal"); renderBooksTable(); showToast(`تم استلام ${amount} ج.م!`); }
});

window.deleteBookRecord = function(id) { customConfirm("حذف العهدة؟", () => { books = books.filter(b => b.id !== id); localStorage.setItem("books", JSON.stringify(books)); renderBooksTable(); showToast("تم الحذف!"); }); };
window.openEditBookModal = function(id) { const book = books.find(b => b.id === id); if(book) { document.getElementById('editBookId').value = book.id; document.getElementById('editBookName').value = book.bookName; document.getElementById('editBookTeacher').value = book.teacherName; document.getElementById('editBookQuantity').value = book.quantity; document.getElementById('editBookPrice').value = book.price; document.getElementById('editBookCommissionValue').value = book.commissionValue; document.getElementById('editBookCommissionType').value = book.commissionType; openModal('editBookModal'); } };
document.getElementById('editBookForm')?.addEventListener('submit', function(e) {
    e.preventDefault(); const id = document.getElementById('editBookId').value; const bookIndex = books.findIndex(b => b.id === id);
    if(bookIndex > -1) { books[bookIndex].bookName = document.getElementById('editBookName').value.trim(); books[bookIndex].teacherName = document.getElementById('editBookTeacher').value.trim(); books[bookIndex].quantity = parseFloat(document.getElementById('editBookQuantity').value); books[bookIndex].price = parseFloat(document.getElementById('editBookPrice').value); books[bookIndex].commissionValue = parseFloat(document.getElementById('editBookCommissionValue').value); books[bookIndex].commissionType = document.getElementById('editBookCommissionType').value; localStorage.setItem("books", JSON.stringify(books)); closeModal('editBookModal'); renderBooksTable(); showToast("تم تعديل العهدة!"); }
});

// ==========================================
// الرسوم البيانية (Dashboard)
// ==========================================
window.renderDashboardCharts = function() {
    if(typeof updateParentLinkUI === "function") updateParentLinkUI(); 
    if(sessionStorage.getItem("isLoggedIn") !== "true") return;
    document.getElementById("total-students").innerText = students.length;
    document.getElementById("total-groups").innerText = groups.length;
    
    const textColor = getComputedStyle(document.documentElement).getPropertyValue('--text-main').trim() || '#fff';
    const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim() || '#3b82f6';
    
    const ctxAtt = document.getElementById('attendanceChart')?.getContext('2d');
    if(ctxAtt) {
        if(attendanceChartInstance) attendanceChartInstance.destroy();
        const sessionsByDate = {};
        classSessions.forEach(s => {
            if(!sessionsByDate[s.date]) { sessionsByDate[s.date] = { expected: 0, attended: 0 }; }
            const groupStudentsCount = students.filter(st => st.group === s.group).length;
            const presentCount = Object.values(s.attendance).filter(v => v === 'present').length;
            sessionsByDate[s.date].expected += groupStudentsCount;
            sessionsByDate[s.date].attended += presentCount;
        });
        const sortedDates = Object.keys(sessionsByDate).sort((a,b) => new Date(a) - new Date(b)).slice(-7);
        const sessionLabels = sortedDates.map(d => d.substring(5)); 
        const sessionData = sortedDates.map(d => { const exp = sessionsByDate[d].expected; return exp > 0 ? Math.round((sessionsByDate[d].attended / exp) * 100) : 0; });
        attendanceChartInstance = new Chart(ctxAtt, { type: 'line', data: { labels: sessionLabels, datasets: [{ label: 'متوسط الحضور (%)', data: sessionData, borderColor: primaryColor, backgroundColor: 'rgba(59, 130, 246, 0.2)', borderWidth: 3, fill: true, tension: 0.3 }] }, options: { plugins: { legend: { labels: { color: textColor } } }, scales: { x: { ticks: { color: textColor } }, y: { ticks: { color: textColor }, min: 0, max: 100 } } } });
    }

    const ctxGrp = document.getElementById('groupsChart')?.getContext('2d');
    if(ctxGrp) {
        if(groupsChartInstance) groupsChartInstance.destroy();
        const groupLabels = groups.map(g => g.name); 
        const groupData = groups.map(g => students.filter(s => s.group === g.name).length); 
        const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];
        groupsChartInstance = new Chart(ctxGrp, { type: 'doughnut', data: { labels: groupLabels, datasets: [{ data: groupData, backgroundColor: colors, borderWidth: 0 }] }, options: { plugins: { legend: { position: 'bottom', labels: { color: textColor } } } } });
    }

    if(isAssistantMode) return; 

    const ctxFin = document.getElementById('financeChart')?.getContext('2d');
    if(ctxFin) {
        if(financeChartInstance) financeChartInstance.destroy();
        const monthlyData = {}; const defaultStudentFee = 50; const defaultTeacherFee = 10;
        classSessions.forEach(s => { const month = s.date.substring(0, 7); if(!monthlyData[month]) monthlyData[month] = { income: 0, expenses: 0, net: 0 }; });
        Object.keys(financeRecords).forEach(key => {
            if(key.startsWith('fin_session_')) {
                const sessionId = key.replace('fin_session_', ''); const session = classSessions.find(s => s.id === sessionId);
                if(session) {
                    const month = session.date.substring(0, 7); if(!monthlyData[month]) monthlyData[month] = { income: 0, expenses: 0, net: 0 };
                    let paidCount = 0; Object.values(financeRecords[key]).forEach(status => { if(status.status === 'paid') paidCount++; });
                    monthlyData[month].income += paidCount * defaultStudentFee; monthlyData[month].expenses += paidCount * defaultTeacherFee;
                }
            }
        });
        expenses.forEach(ex => {
            const session = classSessions.find(s => s.id === ex.sessionId);
            if(session) { const month = session.date.substring(0, 7); if(!monthlyData[month]) monthlyData[month] = { income: 0, expenses: 0, net: 0 }; monthlyData[month].expenses += parseFloat(ex.amount); }
        });
        Object.keys(monthlyData).forEach(m => { monthlyData[m].net = monthlyData[m].income - monthlyData[m].expenses; });
        const sortedMonths = Object.keys(monthlyData).sort();
        financeChartInstance = new Chart(ctxFin, { type: 'bar', data: { labels: sortedMonths, datasets: [ { label: 'الإيرادات', data: sortedMonths.map(m => monthlyData[m].income), backgroundColor: '#10b981' }, { label: 'المصروفات', data: sortedMonths.map(m => monthlyData[m].expenses), backgroundColor: '#ef4444' }, { label: 'الربح', data: sortedMonths.map(m => monthlyData[m].net), backgroundColor: '#3b82f6' } ] }, options: { plugins: { legend: { labels: { color: textColor } } }, scales: { x: { ticks: { color: textColor } }, y: { ticks: { color: textColor } } } } });
    }
};

function updateParentLinkUI() {
    const linkInput = document.getElementById("parentPortalLink");
    const currentKey = localStorage.getItem("licenseKey");
    if (linkInput && currentKey) linkInput.value = `https://ma9248290-collab.github.io/system-EduTRack-1.0.1/parent.html?id=${currentKey}`;
}

function copyParentLink() {
    const linkInput = document.getElementById("parentPortalLink");
    if (!linkInput || !linkInput.value) return;
    linkInput.select(); linkInput.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(linkInput.value).then(() => { showToast("تم نسخ الرابط! 🚀"); }).catch(err => { showToast("فشل النسخ", "error"); });
}

// الرصد الصوتي
let isListening = false; let speechRecog = null;
function toggleVoiceRecognition(mode, inputId) {
    if (navigator.brave && navigator.brave.isBrave) return showToast("Brave يمنع الرصد الصوتي. استخدم Chrome", "error");
    const btn = document.getElementById(`voiceBtn_${mode}`); const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return showToast("متصفحك لا يدعم.", "error");
    if (isListening) { isListening = false; if(speechRecog) speechRecog.stop(); btn.classList.remove('pulse-mic'); btn.innerText = "🎙️ رصد بالصوت"; return; }
    speechRecog = new SpeechRecognition(); speechRecog.lang = 'ar-EG'; speechRecog.continuous = true;
    speechRecog.onstart = function() { isListening = true; btn.classList.add('pulse-mic'); btn.innerText = "يستمع الآن..."; };
    speechRecog.onresult = function(event) { const transcript = event.results[event.results.length - 1][0].transcript.trim(); processVoiceCommand(transcript, mode, inputId); };
    speechRecog.onerror = function(event) { isListening = false; btn.classList.remove('pulse-mic'); btn.innerText = "🎙️ رصد بالصوت"; };
    speechRecog.onend = function() { if (isListening) { try { speechRecog.start(); } catch(e) {} } else { btn.classList.remove('pulse-mic'); btn.innerText = "🎙️ رصد بالصوت"; } };
    try { speechRecog.start(); } catch(e) {}
}

function processVoiceCommand(text, mode, inputId) {
    let activeGroupId = mode === 'attendance' ? classSessions.find(s => s.id === currentActiveSessionId)?.group : (mode === 'exam' ? exams.find(e => e.id === currentActiveExamId)?.group : homeworks.find(h => h.id === currentActiveHwId)?.group);
    if(!activeGroupId) return;
    let matchedStudent = null;
    for(let st of students.filter(s => s.group === activeGroupId)) {
        const nameParts = normalizeArabicName(st.name).split(' ');
        if(nameParts.length >= 2 && normalizeArabicName(text).includes(nameParts[0]) && normalizeArabicName(text).includes(nameParts[nameParts.length-1])) { matchedStudent = st; break; } 
        else if(normalizeArabicName(text).includes(nameParts[0])) { matchedStudent = st; break; }
    }
    if(!matchedStudent) return showToast(`لم أتعرف على الطالب!`, "error");

    if(mode === 'attendance') {
        if(text.includes('غايب')) { markAttendance(matchedStudent.code, 'absent'); showToast(`🎙️ غياب: ${matchedStudent.name}`); } 
        else { markAttendance(matchedStudent.code, 'present'); showToast(`🎙️ حضور: ${matchedStudent.name}`); }
    } else {
        let gradeMatch = text.match(/\d+/); let finalGrade = gradeMatch ? gradeMatch[0] : null;
        if(finalGrade !== null) { document.getElementById(inputId).value = matchedStudent.code; if(mode === 'exam') { document.getElementById('examBarcodeGrade').value = finalGrade; submitExamBarcodeGrade(); } else { document.getElementById('hwBarcodeGrade').value = finalGrade; submitHwBarcodeGrade(); } }
    }
}

// مسح الداتا
window.manageClearAction = function(type) {
    const enteredPin = prompt("⚠️ تنبيه أمني حساس!\nالرجاء إدخال الرقم السري للإدارة (Admin PIN) لتأكيد الحذف:");
    if (enteredPin === null) return; 
    const currentAdminPin = localStorage.getItem("adminPin") || "1234";
    if (enteredPin !== currentAdminPin) return showToast("الرقم السري للإدارة غير صحيح! تم كنسل العملية.", "error");

    if (type === 'students') { students = []; localStorage.setItem("students", JSON.stringify(students)); renderTable(); showToast("تم حذف سجلات جميع الطلاب 🗑️"); } 
    else if (type === 'groups') { groups = []; localStorage.setItem("groups", JSON.stringify(groups)); students.forEach(s => s.group = ""); localStorage.setItem("students", JSON.stringify(students)); renderTable(); if (typeof renderGroupCards === "function") renderGroupCards(); showToast("تم مسح المجموعات 🗑️"); } 
    else if (type === 'level') { const levelVal = document.getElementById("clearLevelSelect").value; if (!levelVal) return showToast("الرجاء اختيار المرحلة!", "error"); students = students.filter(s => s.level !== levelVal); localStorage.setItem("students", JSON.stringify(students)); renderTable(); showToast(`تم مسح جميع طلاب مرحلة [${levelVal}] 🗑️`); } 
    else if (type === 'behavior') { students.forEach(s => s.behaviorPoints = 0); localStorage.setItem("students", JSON.stringify(students)); renderTable(); showToast("تم تصفير نقاط السلوك 🌟"); } 
    else if (type === 'all') {
        students = []; groups = []; classSessions = []; exams = []; homeworks = []; financeRecords = {}; expenses = []; schedule = []; books = []; teachers = [];
        ["students", "groups", "classSessions", "exams", "homeworks", "financeRecords", "expenses", "schedule", "books", "teachers"].forEach(k => localStorage.setItem(k, JSON.stringify(eval(k))));
        location.reload();
    }
    if (typeof syncDataToBot === "function") syncDataToBot();
};