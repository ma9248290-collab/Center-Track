const { app, BrowserWindow } = require('electron');
const path = require('path');

// تشغيل السيرفر بتاع الواتساب في الخلفية تلقائياً
require('./server.js');

function createWindow () {
    // إعدادات نافذة البرنامج (المقاسات)
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        title: "EduTrack System",
        // icon: path.join(__dirname, 'icon.ico'), // لو عندك أيقونة شيل العلامتين (//)
        autoHideMenuBar: true, // إخفاء الشريط العلوي بتاع المتصفح
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false
        }
    });

    // تكبير الشاشة بالكامل عند الفتح
    win.maximize();

    // فتح ملف الواجهة بتاعك
    win.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

const { autoUpdater } = require('electron-updater');
const { dialog } = require('electron');

// أول ما البرنامج يفتح ويحمل، خليه يدور على تحديثات
app.on('ready', () => {
    autoUpdater.checkForUpdatesAndNotify();
});

// لما يلاقي تحديث جديد
autoUpdater.on('update-available', () => {
    dialog.showMessageBox({
        type: 'info',
        title: 'تحديث جديد 🚀',
        message: 'لقينا تحديث جديد لـ EduTrack، جاري التحميل في الخلفية...',
        buttons: ['تمام']
    });
});

// لما التحديث يخلص تحميل
autoUpdater.on('update-downloaded', () => {
    dialog.showMessageBox({
        type: 'info',
        title: 'اكتمل التحميل ✅',
        message: 'تم تحميل التحديث بنجاح. البرنامج هيقفل ويفتح عشان يطبق التحديث.',
        buttons: ['تثبيت وإعادة تشغيل']
    }).then(() => {
        autoUpdater.quitAndInstall(); // دي اللي بتقفل وتسطب الجديد
    });
});